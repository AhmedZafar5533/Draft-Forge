import { recoveryStorageKey } from './crashRecovery.js'

// A fixed maximum window, rather than a trailing debounce: continuous typing
// still checkpoints once per interval. Serialization happens only on flush.
export function createRecoveryCheckpoint({
  fileId,
  projectPath,
  read,
  storage,
  onError = () => {},
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  interval = 1000
}) {
  let timer = null,
    pending = false,
    lastError = ''
  const cancel = () => {
    if (timer !== null) clearTimer(timer)
    timer = null
  }
  function flush() {
    cancel()
    if (!pending) return { success: true }
    try {
      storage.setItem(
        recoveryStorageKey({ projectPath, fileId }),
        JSON.stringify({ fileId, projectPath, content: read(), timestamp: Date.now() })
      )
      pending = false
      lastError = ''
      return { success: true }
    } catch (error) {
      if (lastError !== error.message)
        onError(`Recovery checkpoint failed: ${error.message}. Save your writing before closing.`)
      lastError = error.message
      return { success: false, error: error.message }
    }
  }
  return {
    flush,
    schedule() {
      pending = true
      if (timer === null) timer = setTimer(flush, interval)
    },
    saved() {
      cancel()
      pending = false
    },
    dispose() {
      flush()
      cancel()
    }
  }
}
