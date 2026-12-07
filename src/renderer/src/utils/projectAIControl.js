let controller = new AbortController()
export function projectAISignal() {
  return controller.signal
}
export function abortProjectAI() {
  controller.abort(new Error('Project AI paused'))
  controller = new AbortController()
}
