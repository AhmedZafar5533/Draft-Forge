const pending = new Set()
const queues = new Map()
const failed = new Map()
const locked = new Set()

export function isDocumentLocked(id) {
  return locked.has(id)
}

export function lockDocument(id) {
  if (locked.has(id)) throw new Error('This chapter is already being updated')
  locked.add(id)
  const editorVersions = []
  window.dispatchEvent(
    new CustomEvent('writing:lock', {
      detail: {
        id,
        locked: true,
        capture: (editor, content) => editorVersions.push({ editor, content })
      }
    })
  )
  const release = () => {
    locked.delete(id)
    window.dispatchEvent(new CustomEvent('writing:lock', { detail: { id, locked: false } }))
  }
  release.editorVersions = editorVersions
  return release
}

export function persistDocument(id, write, { retryOnFlush = true } = {}) {
  const task = (queues.get(id) || Promise.resolve())
    .catch(() => {})
    .then(write)
    .then((result) => {
      if (result?.success !== true) {
        if (retryOnFlush) failed.set(id, write)
        return result || { success: false, error: 'Save was not acknowledged' }
      }
      failed.delete(id)
      if (typeof window !== 'undefined')
        window.dispatchEvent(new CustomEvent('writing:saved', { detail: { id } }))
      return result
    })
    .catch((error) => {
      if (retryOnFlush) failed.set(id, write)
      throw error
    })
  queues.set(id, task)
  pending.add(task)
  task
    .finally(() => {
      pending.delete(task)
      if (queues.get(id) === task) queues.delete(id)
    })
    .catch(() => {})
  return task
}

export async function flushPendingSaves() {
  const promises = []
  window.dispatchEvent(
    new CustomEvent('writing:flush', {
      detail: { waitUntil: (promise) => promises.push(promise) }
    })
  )
  const results = await Promise.all(promises)
  if (results.some((result) => result?.success === false))
    throw new Error('Some documents could not be saved')
  while (pending.size) {
    const writes = await Promise.all([...pending])
    if (writes.some((result) => result?.success === false))
      throw new Error('Some documents could not be saved')
  }
  if (failed.size) {
    const retries = await Promise.all([...failed].map(([id, write]) => persistDocument(id, write)))
    if (retries.some((result) => result?.success !== true))
      throw new Error('Some documents could not be saved')
  }
}
