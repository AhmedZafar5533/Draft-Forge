/**
 * Snapshot Manager Service (Worker Facade)
 * Runs the shared snapshot worker source off the main thread.
 */
import { Worker } from 'worker_threads'
import { v4 as uuidv4 } from 'uuid'
import WORKER_CODE from './snapshotWorker.js'

let worker = null
const pendingRequests = new Map()

const initWorker = () => {
  // Use inline worker code to avoid file resolution issues in bundled main process
  // Worker inherits GC capabilities from the main process's --expose-gc flag.
  worker = new Worker(WORKER_CODE, {
    eval: true,
    execArgv: []
  })

  worker.on('message', ({ id, result, error }) => {
    const resolve = pendingRequests.get(id)
    if (resolve) {
      if (error) {
        console.error('[SnapshotManager] Worker reported error:', error)
        resolve({ success: false, error })
      } else {
        resolve(result)
      }
      pendingRequests.delete(id)
    }
  })

  const current = worker
  const failPending = (error) => {
    if (worker !== current) return
    worker = null
    for (const resolve of pendingRequests.values()) resolve({ success: false, error })
    pendingRequests.clear()
  }
  worker.on('error', (err) => failPending(err.message))
  worker.on('exit', (code) => failPending(`Snapshot worker exited (${code})`))

  console.log('[SnapshotManager] Worker initialized (Inline)')
}

const sendToWorker = (type, payload) => {
  if (!worker) initWorker()

  return new Promise((resolve) => {
    const id = uuidv4()
    // Timeout fallback (30s)
    const timeout = setTimeout(() => {
      if (pendingRequests.has(id)) {
        pendingRequests.delete(id)
        resolve({ success: false, error: 'Worker timed out' })
      }
    }, 30000)

    pendingRequests.set(id, (result) => {
      clearTimeout(timeout)
      resolve(result)
    })

    try {
      worker.postMessage({ id, type, payload })
    } catch (error) {
      pendingRequests.get(id)?.({ success: false, error: error.message })
      pendingRequests.delete(id)
    }
  })
}

export const createSnapshot = (projectPath, fileId, content, label = null, isManual = false) => {
  return sendToWorker('createSnapshot', { projectPath, fileId, content, label, isManual })
}

export const saveDiff = (projectPath, fileId, newContent) => {
  return sendToWorker('saveDiff', { projectPath, fileId, newContent })
}

export const getSnapshotContent = (projectPath, fileId, snapshotId) => {
  return sendToWorker('getSnapshotContent', { projectPath, fileId, snapshotId })
}

export const getSnapshots = (projectPath, fileId) => {
  return sendToWorker('getSnapshots', { projectPath, fileId })
}

export const deleteSnapshots = (projectPath, fileId) => {
  return sendToWorker('deleteSnapshots', { projectPath, fileId })
}

export const shouldCreateAutoSnapshot = () => true

export const pruneDuplicates = (projectPath, fileId) => {
  return sendToWorker('pruneDuplicates', { projectPath, fileId })
}

export const clearCache = (fileId = null) => {
  return sendToWorker('clearCache', { fileId })
}

export async function shutdown() {
  if (worker) await worker.terminate()
}

export default {
  shutdown,
  createSnapshot,
  saveDiff,
  getSnapshotContent,
  getSnapshots,
  deleteSnapshots,
  shouldCreateAutoSnapshot,
  pruneDuplicates,
  clearCache
}
