// Shared worker source. Kept inline at runtime so packaged builds need no worker-file lookup.
const SNAPSHOT_WORKER_CODE = `
const { parentPort } = require('worker_threads')
const { join } = require('path')
const {
    existsSync,
    mkdirSync,
    writeFileSync,
    readFileSync,
    rmSync,
    appendFileSync, openSync, closeSync, fsyncSync, renameSync, readdirSync
} = require('fs')
const { gzipSync, gunzipSync } = require('zlib')
const { createPatch, applyPatch } = require('rfc6902')
const { createHash, randomUUID } = require('crypto')

// Constants
const SNAPSHOT_DIR_NAME = '.snapshots'
const MAX_SNAPSHOTS = 10

// In-memory buffer (Worker Side)
const memoryStore = {}

/**
 * Helper: Parse JSON safely
 */
const parseContent = (value) => {
    const content = typeof value === 'string' ? JSON.parse(value) : value
    if (!content || typeof content !== 'object' || Array.isArray(content))
        throw new Error('Version content must be a document object')
    return content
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
const atomicWrite = (file, value) => {
    const temp = file + '.' + randomUUID() + '.tmp'
    const fd = openSync(temp, 'wx', 0o600)
    try { writeFileSync(fd, value); fsyncSync(fd) } finally { closeSync(fd) }
    renameSync(temp, file)
    if (process.platform !== 'win32') {
        const parent = openSync(require('path').dirname(file), 'r')
        try { fsyncSync(parent) } finally { closeSync(parent) }
    }
}
const getIndex = (dir) => {
    const p = join(dir, 'index.json')
    let entries = []
    if (existsSync(p)) {
        entries = JSON.parse(readFileSync(p, 'utf-8'))
        if (!Array.isArray(entries) || entries.some(e => !e || !/^snap-\\d+-\\d+$/.test(e.id) ||
            !Number.isSafeInteger(e.versionId) || e.versionId < 1 ||
            !Number.isSafeInteger(e.timestamp) || e.timestamp < 0 ||
            e.id !== 'snap-' + e.versionId + '-' + e.timestamp))
            throw new Error('Version history is unreadable; its files were preserved')
    }
    if (existsSync(dir)) for (const file of readdirSync(dir)) {
        const match = file.match(/^(snap-(\\d+)-(\\d+))\\.json\\.gz$/)
        if (match && !entries.some(entry => entry.id === match[1])) {
            const data = readFileSync(join(dir, file))
            parseContent(JSON.parse(gunzipSync(data).toString()))
            entries.push({ id: match[1], versionId: Number(match[2]), timestamp: Number(match[3]), type: 'manual', label: 'Recovered Version', size: data.length, compressed: true })
        }
    }
    return entries.sort((a,b) => a.timestamp - b.timestamp || a.versionId - b.versionId)
}
const updateIndex = (dir, entry) => {
    const entries = getIndex(dir).filter(item => item.id !== entry.id)
    entries.push(entry)
    atomicWrite(join(dir, 'index.json'), JSON.stringify(entries))
}

/**
 * Helper: Get Diffs After Timestamp
 */
const getDiffsAfter = (snapshotDir, time, versionId = 0) => {
    const logPath = join(snapshotDir, 'commits.log')
    if (!existsSync(logPath)) return []
    const lines = readFileSync(logPath, 'utf-8').split('\\n').filter(l => l.trim())
    return lines.map(line => {
        const diff = JSON.parse(line)
        if (!diff || !Number.isFinite(diff.timestamp) || !Array.isArray(diff.changes) ||
            (diff.versionId != null && (!Number.isSafeInteger(diff.versionId) || diff.versionId < 1)))
            throw new Error('Version history contains an invalid change; its files were preserved')
        return diff
    }).filter(diff => diff.versionId != null ? diff.versionId > versionId : diff.timestamp > time)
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

    const index = existsSync(snapshotDir) ? getIndex(snapshotDir) : []
    const latest = index[index.length - 1]
    let content = {}
    let lastVersionId = 0
    if (latest) {
        const snapPath = join(snapshotDir, latest.id + '.json.gz')
        if (!existsSync(snapPath))
            throw new Error('Version history base is missing; its files were preserved')
        content = parseContent(JSON.parse(gunzipSync(readFileSync(snapPath)).toString()))
        lastVersionId = latest.versionId
    }
    const diffs = getDiffsAfter(snapshotDir, latest?.timestamp || 0, lastVersionId)
    for (const diff of diffs) {
        const errors = applyPatch(content, diff.changes)
        if (errors.some(Boolean))
            throw new Error('Version history changes cannot be applied; its files were preserved')
        lastVersionId = diff.versionId ?? lastVersionId + 1
    }
    storeEntry = { content, lastVersionId }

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
            const newObj = parseContent(newContent)

            const patch = createPatch(oldContent, newObj)
            if (patch.length === 0) return { success: true, skipped: true }

            const diffEntry = {
                timestamp: Date.now(),
                versionId: currentState.lastVersionId + 1,
                changes: patch
            }

            const logPath = join(snapshotDir, 'commits.log')
            const descriptor = openSync(logPath, 'a', 0o600)
            try { appendFileSync(descriptor, JSON.stringify(diffEntry) + '\\n'); fsyncSync(descriptor) } finally { closeSync(descriptor) }

            memoryStore[cacheKey].content = newObj
            memoryStore[cacheKey].lastVersionId = diffEntry.versionId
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

            // Validate any existing baseline before extending its history.
            const currentState = ensureInitialized(projectPath, fileId)

            const contentObj = parseContent(content)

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
                        if (lastHash === currentHash && getDiffsAfter(snapshotDir, lastEntry.timestamp, lastEntry.versionId).length === 0 && (!isManual || lastEntry.type !== 'manual' || lastEntry.label === label)) {
                            if (isManual && lastEntry.type !== 'manual') {
                                lastEntry.type = 'manual'; lastEntry.label = label || 'Manual Version'
                                atomicWrite(join(snapshotDir, 'index.json'), JSON.stringify(index))
                            }
                            currentState.content = contentObj
                            currentState.lastVersionId = lastEntry.versionId
                            return { success: true, skipped: true, snapshotId: lastEntry.id }
                        }
                    }
                } catch (e) { }
            }

            const timestamp = Date.now()
            const versionId = Math.max(memoryStore[cacheKey]?.lastVersionId || 0, ...index.map(e => e.versionId || 0)) + 1
            const snapshotId = \`snap-\${versionId}-\${timestamp}\`

            const compressed = gzipSync(Buffer.from(newJsonStr, 'utf-8'))
            atomicWrite(join(snapshotDir, \`\${snapshotId}.json.gz\`), compressed)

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

            // Named/manual versions are pinned. Publish the retained index before cleanup.
            const freshIndex = getIndex(snapshotDir)
            const automatic = freshIndex.filter(e => e.type === 'auto')
            const victims = automatic.slice(0, Math.max(0, automatic.length - MAX_SNAPSHOTS))
            const retained = freshIndex.filter(e => !victims.some(v => v.id === e.id))
            atomicWrite(join(snapshotDir, 'index.json'), JSON.stringify(retained))
            for (const victim of victims) {
                try { rmSync(join(snapshotDir, victim.id + '.json.gz')) } catch (error) { }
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

    deleteSnapshots: ({ projectPath, fileId }) => {
        const dir = getSnapshotDir(projectPath, fileId)
        rmSync(dir, { recursive: true, force: true })
        delete memoryStore[JSON.stringify([projectPath, fileId])]
        return { success: true }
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

export default SNAPSHOT_WORKER_CODE
