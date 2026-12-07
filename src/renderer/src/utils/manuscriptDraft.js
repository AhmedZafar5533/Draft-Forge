import { textToProseMirrorDoc } from './textUtils.js'

function requireSuccess(result, fallback) {
  if (result?.success === true) return result
  const error = new Error(result?.error || fallback)
  error.code = result?.code || 'SAVE_FAILED'
  throw error
}

// One controller per draft retains a newly created chapter across failed-save retries.
export function createDraftApplication({
  getProject,
  getStore,
  api,
  flush,
  lock,
  initialCreatedSource = null,
  onCreated = () => {}
}) {
  let createdSource = initialCreatedSource
  let applying = false
  const assertProject = (source) => {
    const project = getProject()
    if (!project?.manifest?.id || (source && source.projectId !== project.manifest.id)) {
      const error = new Error('Open the project that owns this draft before applying it')
      error.code = 'PROJECT_CHANGED'
      throw error
    }
    return project
  }
  async function captureSource(fileId, projectId) {
    await flush()
    const project = assertProject(projectId ? { projectId } : null)
    const result = requireSuccess(
      await api.file.read(fileId, project.manifest.id),
      'Could not read the current chapter'
    )
    assertProject({ projectId: project.manifest.id })
    return {
      projectId: project.manifest.id,
      fileId,
      expectedRevision: result.revision,
      content: result.content
    }
  }
  async function apply(source, content, title) {
    assertProject(source)
    if (!source?.expectedRevision) throw new Error('Review the current chapter before applying')
    const release = lock(source.fileId)
    try {
      const current = requireSuccess(
        await api.file.read(source.fileId, source.projectId),
        'Could not read the current chapter'
      )
      assertProject(source)
      if (current.revision !== source.expectedRevision) {
        const error = new Error(
          'This chapter changed after the draft was prepared. Review the current version.'
        )
        error.code = 'CONFLICT'
        throw error
      }
      const doc = textToProseMirrorDoc(content, title)
      const result = requireSuccess(
        await getStore().replaceItemContent(source.fileId, doc, {
          projectId: source.projectId,
          expectedRevision: source.expectedRevision,
          label: `Before AI Rewrite (${new Date().toLocaleTimeString()})`
        }),
        'The chapter could not be saved'
      )
      window.dispatchEvent(
        new CustomEvent('editor:applyContent', {
          detail: {
            fileId: source.fileId,
            content: doc,
            previousContent: current.content,
            editorVersions: release.editorVersions,
            saved: true,
            revision: result.revision
          }
        })
      )
      return { ...result, fileId: source.fileId }
    } finally {
      release()
    }
  }
  async function once(operation) {
    if (applying) throw new Error('This draft is already being saved')
    applying = true
    try {
      return await operation()
    } finally {
      applying = false
    }
  }
  return {
    captureSource,
    rewrite: (source, content, title) =>
      once(async () => {
        await flush()
        return apply(source, content, title)
      }),
    create: ({ projectId, folderId, title, content }) =>
      once(async () => {
        await flush()
        const project = assertProject({ projectId })
        if (!createdSource) {
          const result = requireSuccess(
            await getStore().addItem(folderId, 'file', title),
            'Could not create the chapter'
          )
          if (!result.id) throw new Error('The created chapter has no identity')
          createdSource = { fileId: result.id, projectId: project.manifest.id }
          onCreated(createdSource)
        }
        if (!createdSource.expectedRevision) {
          createdSource = await captureSource(createdSource.fileId, project.manifest.id)
          onCreated(createdSource)
        }
        return apply(createdSource, content, title)
      })
  }
}
