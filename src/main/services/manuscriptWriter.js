import { createHash } from 'node:crypto'
import { serializeManuscript } from '../../shared/manuscriptContent.js'

// This revision includes formatting and title, unlike the AI plain-text source hash.
export function manuscriptRevision(content) {
  return createHash('sha256').update(serializeManuscript(content)).digest('hex')
}

export function createManuscriptWriter({ getProject, readFile, writeFile, createSnapshot }) {
  const queues = new Map()
  const failure = (error, code = 'SAVE_FAILED') => ({ success: false, error, code })
  function enqueue(fileId, projectId, operation) {
    const project = getProject()
    if (!project?.path || !project.manifest)
      return Promise.resolve(failure('No project loaded', 'PROJECT_CHANGED'))
    if (projectId && projectId !== project.manifest.id)
      return Promise.resolve(failure('The draft belongs to another project', 'PROJECT_CHANGED'))
    const key = JSON.stringify([project.path, fileId])
    const isCurrent = () => {
      const current = getProject()
      return current?.path === project.path && current?.manifest?.id === project.manifest.id
    }
    const task = (queues.get(key) || Promise.resolve())
      .catch(() => {})
      .then(async () => {
        if (!isCurrent()) return failure('Project changed before saving', 'PROJECT_CHANGED')
        const item = getProject().manifest.tree[fileId]
        if (!item || !['file', 'note'].includes(item.type))
          return failure('Document no longer exists', 'NOT_FOUND')
        return operation(project.path, item, isCurrent)
      })
      .catch((error) => failure(error.message))
    queues.set(key, task)
    task.finally(() => {
      if (queues.get(key) === task) queues.delete(key)
    })
    return task
  }
  return {
    read: (fileId, projectId) =>
      enqueue(fileId, projectId, async (path, item) => {
        const result = await readFile(path, item)
        return result?.success
          ? { ...result, revision: manuscriptRevision(result.content) }
          : result
      }),
    write: (fileId, content, options = {}) =>
      enqueue(fileId, options.projectId, (path, item) => writeFile(path, item, content, options)),
    replace: (fileId, content, { projectId, expectedRevision, label } = {}) => {
      if (!projectId || !expectedRevision)
        return Promise.resolve(
          failure('Review the chapter version before replacing it', 'CONFLICT')
        )
      return enqueue(fileId, projectId, async (path, item, isCurrent) => {
        if (item.type !== 'file') return failure('Select a manuscript chapter', 'NOT_FOUND')
        const filePath = item.filePath
        const current = await readFile(path, item)
        if (!current?.success) return current || failure('Could not read the current chapter')
        if (manuscriptRevision(current.content) !== expectedRevision)
          return failure(
            'This chapter changed after the draft was prepared. Review the current version.',
            'CONFLICT'
          )
        const snapshot = await createSnapshot(path, fileId, current.content, label, true)
        if (!snapshot?.success)
          return failure(
            snapshot?.error || 'Could not create the safety snapshot',
            'SNAPSHOT_FAILED'
          )
        if (!isCurrent()) return failure('Project changed before replacement', 'PROJECT_CHANGED')
        if (getProject().manifest.tree[fileId]?.filePath !== filePath)
          return failure('Chapter moved or was removed before replacement', 'CONFLICT')
        // A snapshot runs in a worker. Recheck after it returns, before the synchronous JSON write.
        const checked = await readFile(path, item)
        if (!checked?.success || manuscriptRevision(checked.content) !== expectedRevision)
          return failure(
            'The chapter changed while its safety snapshot was being created',
            'CONFLICT'
          )
        if (!isCurrent()) return failure('Project changed before replacement', 'PROJECT_CHANGED')
        const result = await writeFile(path, item, content, { jsonOnly: true, allowEmpty: true })
        if (!result?.success) return result || failure('Chapter write was not acknowledged')
        return { ...result, revision: manuscriptRevision(content), snapshotId: snapshot.snapshotId }
      })
    }
  }
}
