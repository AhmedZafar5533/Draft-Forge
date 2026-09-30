/**
 * Snapshot Manager Service (Worker Facade)
 * Offloads heavy lifting to snapshotWorker.js
 */
import { Worker } from 'worker_threads'
import { join } from 'path'
import { v4 as uuidv4 } from 'uuid'
import { existsSync, rmSync } from 'fs' // Minimal FS for deleteSnapshots

let worker = null
const pendingRequests = new Map()

const WORKER_CODE = `
const { parentPort } = require('worker_threads')
const { join } = require('path')
const {
    existsSync,
    mkdirSync,
    writeFileSync,
    readFileSync,
    rmSync,
    appendFileSync
} = require('fs')
const { gzipSync, gunzipSync } = require('zlib')
const { createPatch, applyPatch } = require('rfc6902')
const { createHash } = require('crypto')

// Constants
const SNAPSHOT_DIR_NAME = '.snapshots'
const MAX_SNAPSHOTS = 10

// In-memory buffer (Worker Side)
const memoryStore = {}

/**
 * Helper: Parse JSON safely
 */
const tryParse = (str) => {
    try {
        return JSON.parse(str)
    } catch {
        return {}
    }
}

/**
 * Helper: Get Snapshot Directory
 */
const getSnapshotDir = (projectPath, fileId) => {
    return join(projectPath, SNAPSHOT_DIR_NAME, fileId)
}

/**
 * Helper: Get Index
 */
const getIndex = (dir) => {
    const p = join(dir, 'index.json')
    if (!existsSync(p)) return []
    try {
        const data = JSON.parse(readFileSync(p, 'utf-8'))
        return Array.isArray(data) ? data : []
    } catch {
        return []
    }
}

/**
 * Helper: Update Index
 */
const updateIndex = (dir, entry) => {
    const p = join(dir, 'index.json')
    const idx = getIndex(dir)
    idx.push(entry)
    writeFileSync(p, JSON.stringify(idx, null, 2))
}

/**
 * Helper: Get Diffs After Timestamp
 */
const getDiffsAfter = (snapshotDir, time) => {
    const logPath = join(snapshotDir, 'commits.log')
    if (!existsSync(logPath)) return []

    const fileContent = readFileSync(logPath, 'utf-8')
    const lines = fileContent.split('\\n').filter((l) => l.trim())

    return lines
        .map((l) => {
            try {
                return JSON.parse(l)
            } catch {
                return null
            }
        })
        .filter((d) => d && d.timestamp > time)
}

/**
 * Core: Ensure Initialized
 */
const ensureInitialized = (projectPath, fileId) => {
    const cacheKey = JSON.stringify([projectPath, fileId])
    if (memoryStore[cacheKey]) {
        memoryStore[cacheKey].lastAccessed = Date.now()
        return memoryStore[cacheKey]
    }

    const snapshotDir = getSnapshotDir(projectPath, fileId)
    let storeEntry = null

    if (!existsSync(snapshotDir)) {
        storeEntry = { content: {}, lastVersionId: 0 }
    } else {
        const index = getIndex(snapshotDir)
        if (index.length === 0) {
            storeEntry = { content: {}, lastVersionId: 0 }
        } else {
            // Load last snapshot
            const lastSnapEntry = index[index.length - 1]
            let content = {}

            try {
                const snapPath = join(snapshotDir, \`\${lastSnapEntry.id}.json.gz\`)
                if (existsSync(snapPath)) {
                    const compressed = readFileSync(snapPath)
                    content = JSON.parse(gunzipSync(compressed).toString())
                }
            } catch (e) {
                console.error('[Worker] Failed to load base snapshot:', e)
            }

            // Apply diffs
            const diffs = getDiffsAfter(snapshotDir, lastSnapEntry.timestamp)
            diffs.forEach((diff) => {
                applyPatch(content, diff.changes)
            })

            storeEntry = {
                content,
                lastVersionId: lastSnapEntry.versionId + diffs.length
            }
        }
    }

    storeEntry.lastAccessed = Date.now()
    memoryStore[cacheKey] = storeEntry

    // Prune worker in-memory cache to keep at most 3 documents
    const keys = Object.keys(memoryStore)
    if (keys.length > 3) {
        let oldestKey = null
        let oldestTime = Infinity
        for (const key of keys) {
            if (memoryStore[key].lastAccessed < oldestTime) {
                oldestTime = memoryStore[key].lastAccessed
                oldestKey = key
            }
        }
        if (oldestKey) {
            delete memoryStore[oldestKey]
        }
        if (global.gc) {
            try {
                global.gc()
            } catch (e) {}
        }
    }

    return memoryStore[cacheKey]
}

/**
 * HANDLERS
 */

const handlers = {
    saveDiff: ({ projectPath, fileId, newContent }) => {
        const cacheKey = JSON.stringify([projectPath, fileId])
        try {
            const snapshotDir = getSnapshotDir(projectPath, fileId)
            if (!existsSync(snapshotDir)) mkdirSync(snapshotDir, { recursive: true })

            const currentState = ensureInitialized(projectPath, fileId)
            const oldContent = currentState.content
            const newObj = typeof newContent === 'string' ? tryParse(newContent) : newContent

            const patch = createPatch(oldContent, newObj)
            if (patch.length === 0) return { success: true, skipped: true }

            const diffEntry = {
                timestamp: Date.now(),
                changes: patch
            }

            const logPath = join(snapshotDir, 'commits.log')
            appendFileSync(logPath, JSON.stringify(diffEntry) + '\\n')

            memoryStore[cacheKey].content = newObj
            return { success: true }
        } catch (e) {
            console.error('[Worker] saveDiff error:', e)
            return { success: false, error: e.message }
        }
    },

    createSnapshot: ({ projectPath, fileId, content, label, isManual }) => {
        const cacheKey = JSON.stringify([projectPath, fileId])
        try {
            const snapshotDir = getSnapshotDir(projectPath, fileId)
            if (!existsSync(snapshotDir)) mkdirSync(snapshotDir, { recursive: true })

            // Init/Sync memory store
            if (!memoryStore[cacheKey]) {
                memoryStore[cacheKey] = { content: {}, lastVersionId: 0, lastAccessed: Date.now() }
            } else {
                memoryStore[cacheKey].lastAccessed = Date.now()
            }

            const contentObj = typeof content === 'string' ? tryParse(content) : content

            // Deduplication
            const newJsonStr = JSON.stringify(contentObj)
            const currentHash = createHash('sha256').update(newJsonStr).digest('hex')

            const index = getIndex(snapshotDir)
            if (index.length > 0) {
                const lastEntry = index[index.length - 1]
                try {
                    const p = join(snapshotDir, \`\${lastEntry.id}.json.gz\`)
                    if (existsSync(p)) {
                        const compressed = readFileSync(p)
                        const lastJson = gunzipSync(compressed).toString()
                        const lastHash = createHash('sha256').update(lastJson).digest('hex')
                        if (lastHash === currentHash) {
                            return { success: true, skipped: true, snapshotId: lastEntry.id }
                        }
                    }
                } catch (e) { }
            }

            const timestamp = Date.now()
            const versionId = (memoryStore[cacheKey]?.lastVersionId || 0) + 1
            const snapshotId = \`snap-\${versionId}-\${timestamp}\`

            const compressed = gzipSync(Buffer.from(newJsonStr, 'utf-8'))
            writeFileSync(join(snapshotDir, \`\${snapshotId}.json.gz\`), compressed)

            updateIndex(snapshotDir, {
                id: snapshotId,
                versionId,
                timestamp,
                label: label || (isManual ? 'Manual Version' : 'Auto-Snapshot'),
                type: isManual ? 'manual' : 'auto',
                size: compressed.length,
                compressed: true
            })

            memoryStore[cacheKey] = { content: contentObj, lastVersionId: versionId, lastAccessed: Date.now() }

            // Prune logic
            if (index.length >= MAX_SNAPSHOTS) {
               const freshIndex = getIndex(snapshotDir)
                if (freshIndex.length > MAX_SNAPSHOTS) {
                    const deleteCount = freshIndex.length - MAX_SNAPSHOTS
                    const victim = freshIndex.splice(0, deleteCount)
                    victim.forEach(v => {
                        try {
                            const p = join(snapshotDir, \`\${v.id}.json.gz\`)
                            if (existsSync(p)) rmSync(p)
                        } catch (e) { }
                    })
                    writeFileSync(join(snapshotDir, 'index.json'), JSON.stringify(freshIndex, null, 2))
                }
            }

            return { success: true, snapshotId }
        } catch (e) {
            return { success: false, error: e.message }
        }
    },

    getSnapshots: ({ projectPath, fileId }) => {
        const d = getSnapshotDir(projectPath, fileId)
        if (!existsSync(d)) return []
        return getIndex(d)
    },

    getSnapshotContent: ({ projectPath, fileId, snapshotId }) => {
        try {
            const snapshotDir = getSnapshotDir(projectPath, fileId)
            const index = getIndex(snapshotDir)
            const entry = index.find(e => e.id === snapshotId)
            if (!entry) return { success: false, error: 'Snapshot not found' }

            const filePath = join(snapshotDir, \`\${entry.id}.json.gz\`)
            if (!existsSync(filePath)) return { success: false, error: 'File missing' }

            const compressed = readFileSync(filePath)
            const jsonStr = gunzipSync(compressed).toString()
            return { success: true, content: JSON.parse(jsonStr) }
        } catch (e) {
            return { success: false, error: e.message }
        }
    },

    pruneDuplicates: ({ projectPath, fileId }) => {
        return { success: true, pruned: 0 }
    },

    clearCache: ({ fileId }) => {
        if (fileId) {
            for (const key of Object.keys(memoryStore)) if (JSON.parse(key)[1] === fileId) delete memoryStore[key]
        } else {
            for (const key in memoryStore) {
                delete memoryStore[key]
            }
        }
        if (global.gc) {
            try {
                global.gc()
            } catch (e) {}
        }
        return { success: true }
    }
}

// Message Listener
parentPort.on('message', async ({ id, type, payload }) => {
    if (handlers[type]) {
        try {
            const result = await handlers[type](payload)
            parentPort.postMessage({ id, result })
        } catch (e) {
            parentPort.postMessage({ id, error: e.message })
        }
    } else {
        parentPort.postMessage({ id, error: \`Unknown type \${type}\` })
    }
})
`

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
  // Delete entire folder.
  // Doing it in Main thread is acceptable as it's a rare destructive action.
  const SNAPSHOT_DIR_NAME = '.snapshots'
  const d = join(projectPath, SNAPSHOT_DIR_NAME, fileId)
  try {
    if (existsSync(d)) rmSync(d, { recursive: true, force: true })
    return { success: true }
  } catch (e) {
    return { success: false, error: e.message }
  }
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
