/**
 * spellcheck.worker.js
 * Background worker for heavy text processing (splitting, hashing, diffing)
 */

const MAX_CHUNK_SIZE = 1000

// Document Registry: Map<documentId, { chunks, chunkMap, flatErrors, textLength }>
const documents = new Map()

// Content Cache: Map<hash, errors> (Shared across all documents and sessions)
const contentCache = new Map()

/**
 * Fast deterministic hash for change detection
 */
function hashContent(text) {
    if (!text) return '0'
    let hash = 0
    for (let i = 0; i < text.length; i++) {
        hash = ((hash << 5) - hash) + text.charCodeAt(i)
        hash |= 0 // Convert to 32-bit integer
    }
    return text.length + '-' + hash.toString(36)
}

/**
 * Split document into logical chunks (paragraphs/lines)
 */
function splitIntoChunks(text) {
    if (!text) return []

    const result = []
    let currentIndex = 0

    while (currentIndex < text.length) {
        let limit = Math.min(currentIndex + MAX_CHUNK_SIZE, text.length)

        // Prioritize newlines for natural paragraph breaks
        let nextNewline = text.indexOf('\n', currentIndex)
        if (nextNewline !== -1 && nextNewline < limit) {
            const chunkText = text.slice(currentIndex, nextNewline + 1)
            result.push({
                id: result.length,
                text: chunkText,
                hash: hashContent(chunkText),
                startOffset: currentIndex
            })
            currentIndex = nextNewline + 1
            continue
        }

        // Fallback to spaces for word boundaries (if paragraph is gigantic)
        if (limit < text.length) {
            let lastSpace = text.lastIndexOf(' ', limit)
            if (lastSpace > currentIndex) {
                const chunkText = text.slice(currentIndex, lastSpace + 1)
                result.push({
                    id: result.length,
                    text: chunkText,
                    hash: hashContent(chunkText),
                    startOffset: currentIndex
                })
                currentIndex = lastSpace + 1
                continue
            }
        }

        // Cut at limit as fallback
        const chunkText = text.slice(currentIndex, limit)
        result.push({
            id: result.length,
            text: chunkText,
            hash: hashContent(chunkText),
            startOffset: currentIndex
        })
        currentIndex = limit
    }

    return result
}

/**
 * Rebuild flat error list from chunks
 */
function rebuildErrors(chunks) {
    const flatErrors = []

    for (const chunk of chunks) {
        if (!chunk.errors) continue

        for (const error of chunk.errors) {
            const globalStart = chunk.startOffset + error.localIndex

            flatErrors.push({
                word: error.word,
                localIndex: error.localIndex,
                globalStart,
                globalEnd: globalStart + error.length,
                chunkId: chunk.id,
                context: {
                    before: chunk.text.slice(Math.max(0, error.localIndex - 20), error.localIndex),
                    after: chunk.text.slice(
                        error.localIndex + error.length,
                        Math.min(chunk.text.length, error.localIndex + error.length + 20)
                    )
                }
            })
        }
    }
    return flatErrors
}

/**
 * Handle incoming messages
 */
self.onmessage = (e) => {
    const { type, payload } = e.data

    switch (type) {
        // Step 1: Process text, diff against cache, return chunks that need checking
        case 'PROCESS_DOCUMENT':
            handleProcessDocument(payload)
            break

        // Step 2: Main thread sends scan results, update cache and commit
        case 'UPDATE_RESULTS':
            handleUpdateResults(payload)
            break

        // Step 3: Dictionary update requires refiltering
        case 'DICTIONARY_UPDATE':
            handleDictionaryUpdate(payload)
            break

        case 'CLEAR_DOCUMENT':
            documents.delete(payload.documentId)
            break

        case 'CLEAR_ALL':
            documents.clear()
            contentCache.clear()
            break

        case 'REFRESH_DOCUMENT':
            handleRefreshDocument(payload)
            break
    }
}

function handleRefreshDocument({ documentId }) {
    const doc = documents.get(documentId)
    if (!doc) return

    // Clear cache for all chunks in this document
    for (const chunk of doc.chunks) {
        contentCache.delete(chunk.hash)
        chunk.errors = undefined
    }

    // Re-process like a new document
    // We reconstruct the full text from chunks to pass to logic
    // (Or we can just manually trigger the check flow)

    // Easier: Just treat all chunks as needing check
    const chunksToCheck = doc.chunks.map(chunk => ({
        id: chunk.id,
        text: chunk.text,
        hash: chunk.hash
    })).filter(c => c.text && c.text.trim())

    if (chunksToCheck.length > 0) {
        self.postMessage({
            type: 'CHUNKS_TO_CHECK',
            payload: {
                documentId,
                chunks: chunksToCheck,
                totalChunks: doc.chunks.length
            }
        })
    } else {
        self.postMessage({
            type: 'COMMIT',
            payload: {
                documentId,
                errors: []
            }
        })
    }
}

function handleProcessDocument({ documentId, text }) {
    const newChunks = splitIntoChunks(text)
    const cachedDoc = documents.get(documentId)

    const chunksToCheck = []
    const newChunkMap = new Map()

    for (const chunk of newChunks) {
        newChunkMap.set(chunk.id, chunk)

        // 1. Check shared content cache (fastest)
        if (contentCache.has(chunk.hash)) {
            chunk.errors = contentCache.get(chunk.hash)
            continue
        }

        // 2. Check previous document version (chunk diff)
        const oldChunk = cachedDoc?.chunkMap?.get(chunk.id)
        if (oldChunk && oldChunk.hash === chunk.hash && oldChunk.errors) {
            chunk.errors = oldChunk.errors
            // Update shared cache just in case
            contentCache.set(chunk.hash, chunk.errors)
            continue
        }

        // 3. Needs checking
        if (chunk.text && chunk.text.trim()) {
            chunksToCheck.push({
                id: chunk.id,
                text: chunk.text,
                hash: chunk.hash
            })
        } else {
            chunk.errors = []
        }
    }

    // Persist optimistic state
    documents.set(documentId, {
        chunks: newChunks,
        chunkMap: newChunkMap,
        flatErrors: rebuildErrors(newChunks), // Preliminary errors (mixed state)
        textLength: text.length
    })

    // Reply to main thread
    if (chunksToCheck.length > 0) {
        self.postMessage({
            type: 'CHUNKS_TO_CHECK',
            payload: {
                documentId,
                chunks: chunksToCheck,
                totalChunks: newChunks.length
            }
        })
    } else {
        // Nothing to check, everything cached
        self.postMessage({
            type: 'COMMIT',
            payload: {
                documentId,
                errors: rebuildErrors(newChunks)
            }
        })
    }
}

function handleUpdateResults({ documentId, results }) {
    const doc = documents.get(documentId)
    // If document was discarded or replaced during scan, ignore results
    if (!doc) return

    let changes = false

    for (const { chunkId, hash, errors } of results) {
        // Update shared cache
        contentCache.set(hash, errors)

        // Update document chunk if it still matches
        const chunk = doc.chunkMap.get(chunkId)
        if (chunk && chunk.hash === hash) {
            chunk.errors = errors
            changes = true
        }
    }

    if (changes) {
        // Rebuild flat errors
        doc.flatErrors = rebuildErrors(doc.chunks)

        self.postMessage({
            type: 'COMMIT',
            payload: {
                documentId,
                errors: doc.flatErrors
            }
        })
    }
}

function handleDictionaryUpdate({ word }) {
    const lowerWord = word.toLowerCase()
    let impactedDocs = []

    // 1. Filter shared cache
    for (const [hash, errors] of contentCache) {
        if (!errors) continue
        const filtered = errors.filter(e => e.word.toLowerCase() !== lowerWord)
        if (filtered.length !== errors.length) {
            contentCache.set(hash, filtered)
        }
    }

    // 2. Filter document chunks and rebuild
    for (const [docId, doc] of documents) {
        let docChanged = false
        for (const chunk of doc.chunks) {
            if (!chunk.errors) continue

            const originalLen = chunk.errors.length
            chunk.errors = chunk.errors.filter(e => e.word.toLowerCase() !== lowerWord)

            if (chunk.errors.length !== originalLen) {
                docChanged = true
            }
        }

        if (docChanged) {
            doc.flatErrors = rebuildErrors(doc.chunks)
            impactedDocs.push({
                documentId: docId,
                errors: doc.flatErrors
            })
        }
    }

    // 3. Notify main thread of multiple updates
    if (impactedDocs.length > 0) {
        self.postMessage({
            type: 'BATCH_COMMIT',
            payload: impactedDocs
        })
    }
}
