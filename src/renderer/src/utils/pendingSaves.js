const pending = new Set()
const queues = new Map()

export function persistDocument(id, write) {
  const task = (queues.get(id) || Promise.resolve())
    .catch(() => {})
    .then(write)
    .then((result) => {
      if (result?.success !== false && typeof window !== 'undefined')
        window.dispatchEvent(new CustomEvent('writing:saved', { detail: { id } }))
      return result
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
}
