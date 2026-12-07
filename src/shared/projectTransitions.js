// Execute project changes in invocation order. A failed change must not block the next one.
export function createProjectTransitionQueue() {
  let tail = Promise.resolve()
  return (operation) => {
    const result = tail.then(operation)
    tail = result.catch(() => {})
    return result
  }
}
