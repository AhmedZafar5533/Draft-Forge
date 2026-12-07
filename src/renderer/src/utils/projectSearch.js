// The generation and project scope must both match before a response can alter
// results or the loading indicator. Old requests need not support cancellation.
export function createProjectSearch({ read, publish, busy, report, getProject }) {
  let generation = 0
  return {
    cancel() {
      generation++
      publish(null)
      busy(false)
    },
    async run(query, projectPath) {
      const request = ++generation
      const current = () => request === generation && getProject() === projectPath
      if (!query || query.length < 2) {
        if (current()) {
          publish(null)
          busy(false)
        }
        return
      }
      busy(true)
      try {
        const response = await read(query, projectPath)
        if (current()) publish(response)
      } catch (error) {
        if (current()) {
          publish(null)
          report(error)
        }
      } finally {
        if (current()) busy(false)
      }
    }
  }
}
