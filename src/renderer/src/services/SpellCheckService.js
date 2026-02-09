/**
 * SpellCheckService - Persistent Document Spellcheck Service
 *
 * A singleton service that lives outside React components and manages:
 * 1. Document registry keyed by stable documentId (file paths)
 * 2. Chunk-based processing with content hashing
 * 3. Per-chunk result caching
 * 4. Dictionary version tracking
 * 5. Suggestion caching
 * 6. LRU eviction for memory management
 * 7. Event emitter for UI subscriptions
 *
 * CRITICAL INVARIANTS:
 * - UI components consume results; they NEVER cause scans
 * - Sidebar open/close does NOTHING to spellcheck state
 * - File switch reads cached results instantly
 * - Dictionary updates filter errors without rescanning
 */

const MAX_CACHED_DOCS = 10
const MAX_CHUNK_SIZE = 1000
const DEBOUNCE_MS = 400
const BATCH_SIZE = 5
const BATCH_DELAY_MS = 50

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
 * Each chunk retains position info for global offset calculation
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

        // Fallback to spaces for word boundaries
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

class SpellCheckService {
    constructor() {
        // Document registry: documentId → { chunks, chunkMap, flatErrors, lastAccess }
        this.documents = new Map()

        // Currently active document
        this.activeDocumentId = null

        // Content hash → errors cache (shared across documents for identical content)
        this.contentCache = new Map()

        // Suggestion cache: word → suggestions[]
        this.suggestionCache = new Map()

        // Dictionary version counter (increments on word add)
        this.dictionaryVersion = 0

        // Subscribers for UI updates
        this.subscribers = new Set()

        // Debounce timers per document
        this.debounceTimers = new Map()

        // Abort controllers per document
        this.abortControllers = new Map()

        // Loading state per document
        this.loadingState = new Map()
    }

    /**
     * Subscribe to updates (for UI components)
     * @param {Function} callback - Called with (documentId, errors, isLoading)
     * @returns {Function} Unsubscribe function
     */
    subscribe(callback) {
        this.subscribers.add(callback)

        // Immediately emit current state to new subscriber
        if (this.activeDocumentId) {
            const doc = this.documents.get(this.activeDocumentId)
            const errors = doc?.flatErrors || []
            const isLoading = this.loadingState.get(this.activeDocumentId) || false
            try {
                callback(this.activeDocumentId, errors, isLoading)
            } catch (e) {
                console.error('[SpellCheckService] Subscriber error:', e)
            }
        }

        return () => this.subscribers.delete(callback)
    }

    /**
     * Emit update to all subscribers
     */
    _emit(documentId) {
        const doc = this.documents.get(documentId)
        const errors = doc?.flatErrors || []
        const isLoading = this.loadingState.get(documentId) || false

        for (const callback of this.subscribers) {
            try {
                callback(documentId, errors, isLoading)
            } catch (e) {
                console.error('[SpellCheckService] Subscriber error:', e)
            }
        }
    }

    /**
     * Set the active document (called on file switch)
     * This does NOT trigger any scanning - just switches context
     */
    setActiveDocument(documentId) {
        this.activeDocumentId = documentId

        // Update last access time for LRU
        const doc = this.documents.get(documentId)
        if (doc) {
            doc.lastAccess = Date.now()
        }

        // Emit so UI can read cached data
        this._emit(documentId)
    }

    /**
     * Get errors for a document (read-only, never triggers scan)
     */
    getErrors(documentId = null) {
        const docId = documentId || this.activeDocumentId
        if (!docId) return []

        const doc = this.documents.get(docId)
        return doc?.flatErrors || []
    }

    /**
     * Check if currently loading
     */
    isLoading(documentId = null) {
        const docId = documentId || this.activeDocumentId
        return this.loadingState.get(docId) || false
    }

    /**
     * Update document text (called by editor on changes)
     * This is the ONLY method that triggers spellchecking
     */
    updateDocument(documentId, text) {
        if (!documentId) return

        // Store the latest text for this document (used when debounce fires)
        if (!this._pendingTexts) {
            this._pendingTexts = new Map()
        }
        this._pendingTexts.set(documentId, text)

        // Clear existing debounce timer
        const existingTimer = this.debounceTimers.get(documentId)
        if (existingTimer) {
            clearTimeout(existingTimer)
        }

        // NOTE: We do NOT abort here - let the current scan finish
        // The debounce ensures we don't spam new scans
        // Only abort when the new scan actually starts

        // Debounce the update
        const timer = setTimeout(() => {
            const latestText = this._pendingTexts.get(documentId)
            this._pendingTexts.delete(documentId)
            if (latestText !== undefined) {
                this._processDocument(documentId, latestText)
            }
        }, DEBOUNCE_MS)

        this.debounceTimers.set(documentId, timer)
    }

    /**
     * Process document: diff chunks and check only changed ones
     */
    async _processDocument(documentId, text) {
        // Abort any previous in-progress check for this document
        const existingController = this.abortControllers.get(documentId)
        if (existingController) {
            existingController.abort()
        }

        const abortController = new AbortController()
        this.abortControllers.set(documentId, abortController)

        // Set loading state
        this.loadingState.set(documentId, true)
        this._emit(documentId)

        try {
            const newChunks = splitIntoChunks(text)
            const cached = this.documents.get(documentId)

            // Build chunk map for quick lookup
            const newChunkMap = new Map()
            for (const chunk of newChunks) {
                newChunkMap.set(chunk.id, chunk)
            }

            // Identify chunks that need checking (hash changed or new)
            const chunksToCheck = []
            for (const chunk of newChunks) {
                // Check content cache first (shared across documents)
                if (this.contentCache.has(chunk.hash)) {
                    chunk.errors = this.contentCache.get(chunk.hash)
                    continue
                }

                // Check if we had this chunk before with same hash in the document cache
                const oldChunk = cached?.chunkMap?.get(chunk.id)
                // CRITICAL FIX: Only reuse if errors are strictly defined (not undefined/null)
                // This prevents treating an aborted/incomplete scan as "no errors"
                if (oldChunk && oldChunk.hash === chunk.hash && oldChunk.errors) {
                    chunk.errors = oldChunk.errors
                    continue
                }

                // Need to check this chunk
                if (chunk.text && chunk.text.trim()) {
                    chunksToCheck.push(chunk)
                } else {
                    chunk.errors = []
                }
            }

            // Process uncached chunks in batches
            if (chunksToCheck.length > 0 && !abortController.signal.aborted) {
                await this._checkChunks(chunksToCheck, abortController.signal, () => {
                    // Progress callback: rebuild and emit after each batch
                    this._rebuildDocument(documentId, newChunks, newChunkMap)
                    this._emit(documentId)
                })
            }

            // Final rebuild
            if (!abortController.signal.aborted) {
                this._rebuildDocument(documentId, newChunks, newChunkMap)
                this._maybeEvict()
            }
        } catch (e) {
            if (e.name !== 'AbortError') {
                console.error('[SpellCheckService] Processing error:', e)
            }
        } finally {
            this.loadingState.set(documentId, false)
            this._emit(documentId)
        }
    }

    /**
     * Check chunks via IPC in batches
     */
    async _checkChunks(chunks, signal, onProgress) {
        if (!window.api?.spell) return

        for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
            if (signal?.aborted) return

            const batch = chunks.slice(i, i + BATCH_SIZE)

            // Process batch in parallel
            const results = await Promise.all(
                batch.map(async (chunk) => {
                    try {
                        const errors = await window.api.spell.checkParagraph(chunk.text)
                        return { chunk, errors: errors || [] }
                    } catch (e) {
                        console.error('[SpellCheckService] Chunk check error:', e)
                        return { chunk, errors: [] }
                    }
                })
            )

            // Update chunks and content cache
            for (const { chunk, errors } of results) {
                if (!signal?.aborted) {
                    chunk.errors = errors
                    this.contentCache.set(chunk.hash, errors)
                }
            }

            // Notify progress
            if (onProgress && !signal?.aborted) {
                onProgress()
            }

            // Yield between batches
            if (i + BATCH_SIZE < chunks.length && !signal?.aborted) {
                await new Promise(resolve => setTimeout(resolve, BATCH_DELAY_MS))
            }
        }
    }

    /**
     * Rebuild document cache with new chunks
     */
    _rebuildDocument(documentId, chunks, chunkMap) {
        // Build flat error list with global positions
        const flatErrors = []

        for (const chunk of chunks) {
            const chunkErrors = chunk.errors || []

            for (const error of chunkErrors) {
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

        this.documents.set(documentId, {
            chunks,
            chunkMap,
            flatErrors,
            lastAccess: Date.now()
        })
    }

    /**
     * Add word to dictionary - filters errors WITHOUT rescanning
     */
    async addWordToDictionary(word) {
        if (!word) return

        this.dictionaryVersion++
        const lowerWord = word.toLowerCase()

        // Call IPC to persist
        try {
            await window.api?.spell?.addWord(word)
        } catch (e) {
            console.error('[SpellCheckService] Failed to add word:', e)
        }

        // Filter matching errors from ALL cached documents
        for (const [docId, doc] of this.documents) {
            let changed = false

            for (const chunk of doc.chunks) {
                const before = chunk.errors?.length || 0
                chunk.errors = (chunk.errors || []).filter(
                    e => e.word.toLowerCase() !== lowerWord
                )
                if (chunk.errors.length !== before) {
                    changed = true
                }
            }

            if (changed) {
                // Rebuild flat errors
                const flatErrors = []
                for (const chunk of doc.chunks) {
                    for (const error of chunk.errors || []) {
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
                doc.flatErrors = flatErrors
            }
        }

        // Invalidate content cache entries containing this word
        for (const [hash, errors] of this.contentCache) {
            const filtered = errors.filter(e => e.word.toLowerCase() !== lowerWord)
            if (filtered.length !== errors.length) {
                this.contentCache.set(hash, filtered)
            }
        }

        // Clear suggestion cache (dictionary changed)
        this.suggestionCache.clear()

        // Emit update for active document
        if (this.activeDocumentId) {
            this._emit(this.activeDocumentId)
        }
    }

    /**
     * Get suggestions for a word (cached or fetched lazily)
     */
    async getSuggestions(word) {
        if (!word) return []

        const cached = this.suggestionCache.get(word)
        if (cached !== undefined) return cached

        try {
            const suggestions = await window.api?.spell?.getSuggestions(word) || []
            this.suggestionCache.set(word, suggestions)
            return suggestions
        } catch (e) {
            console.error('[SpellCheckService] Failed to get suggestions:', e)
            return []
        }
    }

    /**
     * Force refresh a document (clears cache for that doc)
     */
    refreshDocument(documentId = null) {
        const docId = documentId || this.activeDocumentId
        if (!docId) return

        const doc = this.documents.get(docId)
        if (!doc) return

        // Clear chunk errors and rebuild
        for (const chunk of doc.chunks) {
            // Remove from content cache
            this.contentCache.delete(chunk.hash)
            chunk.errors = undefined
        }

        // Rebuild the full text and trigger reprocess
        const fullText = doc.chunks.map(c => c.text).join('')
        this._processDocument(docId, fullText)
    }

    /**
     * Clear cache for a specific document
     */
    clearDocument(documentId) {
        this.documents.delete(documentId)
        this.debounceTimers.delete(documentId)
        this.loadingState.delete(documentId)

        const controller = this.abortControllers.get(documentId)
        if (controller) {
            controller.abort()
            this.abortControllers.delete(documentId)
        }
    }

    /**
     * LRU eviction to prevent unbounded memory growth
     */
    _maybeEvict() {
        if (this.documents.size <= MAX_CACHED_DOCS) return

        // Find least recently accessed (excluding active)
        let oldest = { docId: null, time: Infinity }

        for (const [docId, doc] of this.documents) {
            if (docId !== this.activeDocumentId && doc.lastAccess < oldest.time) {
                oldest = { docId, time: doc.lastAccess }
            }
        }

        if (oldest.docId) {
            this.clearDocument(oldest.docId)
        }
    }

    /**
     * Clear all caches (on project close, etc.)
     */
    clearAll() {
        for (const [docId] of this.documents) {
            this.clearDocument(docId)
        }
        this.contentCache.clear()
        this.suggestionCache.clear()
        this.activeDocumentId = null
        this.dictionaryVersion = 0
    }
}

// Singleton instance
const spellCheckService = new SpellCheckService()

export default spellCheckService
export { spellCheckService }
