import { randomUUID } from 'node:crypto'

// One uploader at a time. A persisted revision changes for every acknowledged
// local change; completing an older upload never marks newer work backed up.
export function createBackupQueue({
  read,
  write,
  backup,
  publish = () => {},
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  delay = 10000,
  retryDelay = 30000
}) {
  const records = new Map()
  let project = null,
    enabled = false,
    timer = null,
    running = null
  const record = (path) => {
    if (!records.has(path)) {
      const saved = read(path)
      if (
        saved &&
        (saved.version !== 1 ||
          typeof saved.revision !== 'string' ||
          (saved.backedUpRevision !== null && typeof saved.backedUpRevision !== 'string') ||
          (saved.lastSuccessAt !== null && !Number.isFinite(saved.lastSuccessAt)) ||
          typeof saved.lastError !== 'string')
      )
        throw new Error('Backup progress is unreadable; the original file was preserved')
      records.set(
        path,
        saved || {
          version: 1,
          revision: randomUUID(),
          backedUpRevision: null,
          lastSuccessAt: null,
          lastError: ''
        }
      )
    }
    return records.get(path)
  }
  const dirty = (value) => value.revision !== value.backedUpRevision
  function status() {
    if (!project) return { status: 'idle', projectPath: null, pending: false, lastSuccessAt: null }
    const value = record(project)
    return {
      projectPath: project,
      pending: dirty(value),
      lastSuccessAt: value.lastSuccessAt,
      revision: value.revision,
      backedUpRevision: value.backedUpRevision,
      message: value.lastError,
      status:
        running?.project === project
          ? 'syncing'
          : value.lastError
            ? 'error'
            : dirty(value)
              ? 'pending'
              : 'success'
    }
  }
  function emit() {
    publish(status())
  }
  function cancelTimer() {
    if (timer !== null) clearTimer(timer)
    timer = null
  }
  function schedule(wait = delay) {
    cancelTimer()
    if (!enabled || !project || running || !dirty(record(project))) return
    timer = setTimer(() => {
      timer = null
      void runNow()
    }, wait)
    timer?.unref?.()
  }
  function markDirty(path) {
    const value = { ...record(path), revision: randomUUID() }
    records.set(path, value)
    try {
      write(path, value)
    } catch (error) {
      value.lastError = `Backup progress could not be saved: ${error.message}`
      throw error
    } finally {
      if (path === project) {
        emit()
        schedule()
      }
    }
  }
  async function runNow() {
    if (!project || !enabled)
      return {
        status: 'error',
        message: 'Cloud backup is unavailable. Sign in and check the recovery key.'
      }
    if (running) {
      const previous = running
      const result = await previous.promise
      return previous.project === project ? result : runNow()
    }
    cancelTimer()
    const path = project,
      revision = record(path).revision
    let resolve
    const promise = new Promise((done) => {
      resolve = done
    })
    running = { project: path, promise }
    emit()
    let result
    try {
      result = await backup(path)
      if (result?.status !== 'success')
        throw new Error(result?.message || 'Backup did not complete')
      const value = {
        ...record(path),
        backedUpRevision: revision,
        lastSuccessAt: result.time || Date.now(),
        lastError: ''
      }
      write(path, value)
      records.set(path, value)
      result = { ...result, pending: dirty(value) }
    } catch (error) {
      const value = { ...record(path), lastError: error.message }
      records.set(path, value)
      try {
        write(path, value)
      } catch (failure) {
        value.lastError += `; progress could not be saved: ${failure.message}`
      }
      result = { status: 'error', message: value.lastError, pending: true }
    } finally {
      running = null
      resolve(result)
      emit()
      // Conflicts need an explicit restore/reconciliation, not repeated uploads.
      if (!/backup changed|version is unknown|restore to a separate/i.test(result?.message || ''))
        schedule(result?.status === 'error' ? retryDelay : delay)
    }
    return result
  }
  return {
    status,
    markDirty,
    runNow,
    setProject(path) {
      cancelTimer()
      project = path
      if (path) record(path)
      emit()
      schedule()
    },
    setEnabled(value) {
      enabled = value
      cancelTimer()
      emit()
      schedule()
    },
    dispose() {
      enabled = false
      cancelTimer()
    }
  }
}
