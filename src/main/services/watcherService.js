import chokidar from 'chokidar'
import { join, basename, extname } from 'path'

export function createProjectWatcher({
  watch = (...args) => chokidar.watch(...args),
  log = (error) => console.error('[Watcher]', error.message)
} = {}) {
  let active = null
  const close = (record) => {
    if (!record?.watcher) return Promise.resolve()
    try {
      return Promise.resolve(record.watcher.close()).catch(log)
    } catch (error) {
      log(error)
      return Promise.resolve()
    }
  }
  const stopWatcher = () => {
    const previous = active
    active = null // Invalidate queued events before asynchronous close finishes.
    return close(previous)
  }
  const startWatcher = (projectPath, onUpdate) => {
    void stopWatcher()
    const record = { projectPath, watcher: null, lastError: '' }
    active = record
    const report = (value) => {
      const error = value instanceof Error ? value : new Error(String(value))
      if (active !== record || record.lastError === error.message) return
      record.lastError = error.message
      log(error)
      try {
        Promise.resolve(onUpdate({ type: 'error', projectPath, error: error.message })).catch(log)
      } catch (callbackError) {
        log(callbackError)
      }
    }
    try {
      record.watcher = watch([join(projectPath, 'Documents'), join(projectPath, 'Notes')], {
        ignored: /(^|[/\\])\../,
        persistent: true,
        ignoreInitial: true,
        depth: 1
      })
      const update = (type, filePath) => {
        if (active !== record || basename(filePath).startsWith('~$')) return
        if (!['.docx', '.txt'].includes(extname(filePath).toLowerCase())) return
        try {
          record.lastError = ''
          Promise.resolve(onUpdate({ type, filePath, projectPath })).catch(report)
        } catch (error) {
          report(error)
        }
      }
      for (const type of ['add', 'change', 'unlink'])
        record.watcher.on(type, (filePath) => update(type, filePath))
      record.watcher.on('error', report)
      return true
    } catch (error) {
      report(error)
      return false
    }
  }
  return { startWatcher, stopWatcher }
}
const service = createProjectWatcher()
export const startWatcher = service.startWatcher
export const stopWatcher = service.stopWatcher
export default service
