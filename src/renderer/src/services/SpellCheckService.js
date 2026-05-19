/**
 * SpellCheckService - Persistent Document Spellcheck Service
 * Optimized with Web Worker for off-main-thread processing
 */

import SpellCheckWorker from '../workers/spellcheck.worker?worker'
import useStore from '../store/store'

const MAX_CACHED_DOCS = 10
const DEBOUNCE_MS = 400
const BATCH_SIZE = 20 // Optimized for worker
const BATCH_DELAY_MS = 20

class SpellCheckService {
    constructor() {
        // Document registry: documentId → { flatErrors, lastAccess }
        // Note: Chunks and raw text are managed by the worker
        this.documents = new Map()

        // Currently active document
        this.activeDocumentId = null

        // Suggestion cache: word → suggestions[] (Keep on main thread for UI responsiveness)
        this.suggestionCache = new Map()

        // Dictionary version counter
        this.dictionaryVersion = 0
        this.ignoreVersion = 0

        // Subscribers for UI updates
        this.subscribers = new Set()

        // Debounce timers per document
        this.debounceTimers = new Map()
        this._pendingTexts = new Map()

        // Abort controllers per document
        this.abortControllers = new Map()

        // Loading state per document
        this.loadingState = new Map()

        // Initialize Worker
        this.worker = new SpellCheckWorker()
        this.worker.onmessage = this._handleWorkerMessage.bind(this)

        // Throttling for UI updates
        this._emitThrottleTimers = new Map()
    }

    /**
     * Handle messages from the worker
     */
    _handleWorkerMessage(e) {
        const { type, payload } = e.data

        switch (type) {
            case 'CHECK_WORDS':
                this._handleCheckWords(payload)
                break

            case 'COMMIT':
                this._handleCommit(payload)
                break

            case 'BATCH_COMMIT':
                // Multiple documents updated (e.g. dictionary add)
                for (const item of payload) {
                    this._handleCommit(item)
                }
                break
        }
    }

    /**
     * Handle results commit from worker
     */
    _handleCommit({ documentId, errors }) {
        const doc = this.documents.get(documentId)
        if (!doc && !this.loadingState.get(documentId)) {
            // Document might have been evicted or cleared, but revive it if it was loading
            this.documents.set(documentId, {
                flatErrors: errors,
                lastAccess: Date.now()
            })
        } else if (doc) {
            doc.flatErrors = errors
            doc.lastAccess = Date.now()
        } else {
            // New document
            this.documents.set(documentId, {
                flatErrors: errors,
                lastAccess: Date.now()
            })
        }

        // Check if this concludes a load
        const controller = this.abortControllers.get(documentId)
        if (!controller || !controller.signal.aborted) {
            this.loadingState.set(documentId, false)
            this._emit(documentId) // Always emit final result immediately
        }

        // Enforce document cache size limit
        this._maybeEvict()
    }

    /**
     * Handle batch word check request from worker
     */
    async _handleCheckWords({ documentId, words }) {
        const controller = this.abortControllers.get(documentId)
        if (!controller || controller.signal.aborted) return

        try {
            // Batch IPC call - check all unique words at once
            const misspelled = await window.api.spell.checkWords(words)

            if (controller.signal.aborted) return

            // Return results to worker
            this.worker.postMessage({
                type: 'CHECK_WORDS_RESULT',
                payload: {
                    documentId,
                    misspelled: misspelled || [], // Words confirmed as misspelled
                    checkedWords: words          // The original list we checked
                }
            })
        } catch (e) {
            console.error('[SpellCheckService] Word check error:', e)
            // On error, we could retry or just ignore. 
            // Worker will likely re-request on next edit.
        }
    }

    /**
     * Subscribe to updates
     */
    subscribe(callback) {
        this.subscribers.add(callback)

        // Immediately emit current state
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
     * Emit update to subscribers (throttled)
     */
    _emit(documentId) {
        // Throttle ALL updates to max ~3Hz to prevent rapid sidebar re-renders
        if (this._emitThrottleTimers.has(documentId)) return

        const timer = setTimeout(() => {
            this._emitThrottleTimers.delete(documentId)
            this._emitNow(documentId)
        }, 300)

        this._emitThrottleTimers.set(documentId, timer)
    }

    _emitNow(documentId) {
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

    setActiveDocument(documentId) {
        this.activeDocumentId = documentId
        const doc = this.documents.get(documentId)
        if (doc) {
            doc.lastAccess = Date.now()
        }
        this._emitNow(documentId)
    }

    getErrors(documentId = null) {
        const docId = documentId || this.activeDocumentId
        if (!docId) return []
        const doc = this.documents.get(docId)
        return doc?.flatErrors || []
    }

    isLoading(documentId = null) {
        const docId = documentId || this.activeDocumentId
        return this.loadingState.get(docId) || false
    }

    updateDocument(documentId, text) {
        if (!documentId) return

        if (!this._pendingTexts) {
            this._pendingTexts = new Map()
        }
        this._pendingTexts.set(documentId, text)

        const existingTimer = this.debounceTimers.get(documentId)
        if (existingTimer) {
            clearTimeout(existingTimer)
        }

        const timer = setTimeout(() => {
            const latestText = this._pendingTexts.get(documentId)
            this._pendingTexts.delete(documentId)
            if (latestText !== undefined) {
                this._processDocument(documentId, latestText)
            }
        }, DEBOUNCE_MS)

        this.debounceTimers.set(documentId, timer)
    }

    _processDocument(documentId, text) {
        const existingController = this.abortControllers.get(documentId)
        if (existingController) {
            existingController.abort()
        }

        const abortController = new AbortController()
        this.abortControllers.set(documentId, abortController)

        this.loadingState.set(documentId, true)
        this._emit(documentId)

        const ignoredWords = Array.from(new Set(useStore.getState().ignoredSpellIssues[documentId] || []))
        const ignoredWordsOnce = Array.from(new Set(useStore.getState().ignoredSpellIssuesOnce[documentId] || []))

        this.worker.postMessage({
            type: 'PROCESS_DOCUMENT',
            payload: { documentId, text, ignoredWords, ignoredWordsOnce }
        })
    }

    /**
     * Incremental update — send only the changed paragraph to the worker.
     * Used on every edit instead of re-processing the full document.
     */
    updateParagraph(documentId, paragraphText, paragraphOffset, fullLength) {
        if (!documentId) return

        // If we have no prior state for this doc, fall back to full scan
        if (!this.documents.has(documentId)) {
            // We need full text for first scan — caller should use updateDocument
            return
        }

        // Cancel any pending full-document debounce
        const existingTimer = this.debounceTimers.get(documentId)
        if (existingTimer) {
            clearTimeout(existingTimer)
            this.debounceTimers.delete(documentId)
        }
        if (this._pendingTexts) {
            this._pendingTexts.delete(documentId)
        }

        // Ensure abort controller exists
        if (!this.abortControllers.has(documentId)) {
            this.abortControllers.set(documentId, new AbortController())
        }

        const ignoredWords = Array.from(new Set(useStore.getState().ignoredSpellIssues[documentId] || []))
        const ignoredWordsOnce = Array.from(new Set(useStore.getState().ignoredSpellIssuesOnce[documentId] || []))

        this.worker.postMessage({
            type: 'UPDATE_PARAGRAPH',
            payload: {
                documentId,
                paragraphText,
                paragraphOffset,
                fullLength,
                ignoredWords,
                ignoredWordsOnce
            }
        })
    }

    /**
     * JSON-based document update — main thread only calls getJSON() (fast, no string concat).
     * Text extraction from JSON happens in the WORKER (off main thread).
     */
    updateDocumentJSON(documentId, json) {
        if (!documentId || !json) return

        const existingTimer = this.debounceTimers.get(documentId)
        if (existingTimer) clearTimeout(existingTimer)

        const timer = setTimeout(() => {
            this.debounceTimers.delete(documentId)

            const existingController = this.abortControllers.get(documentId)
            if (existingController) existingController.abort()

            const abortController = new AbortController()
            this.abortControllers.set(documentId, abortController)

            this.loadingState.set(documentId, true)
            this._emit(documentId)

            const ignoredWords = Array.from(new Set(useStore.getState().ignoredSpellIssues[documentId] || []))
            const ignoredWordsOnce = Array.from(new Set(useStore.getState().ignoredSpellIssuesOnce[documentId] || []))

            this.worker.postMessage({
                type: 'PROCESS_DOCUMENT_JSON',
                payload: { documentId, json, ignoredWords, ignoredWordsOnce }
            })
        }, DEBOUNCE_MS)

        this.debounceTimers.set(documentId, timer)
    }

    async addWordToDictionary(word) {
        if (!word) return

        this.dictionaryVersion++

        try {
            await window.api?.spell?.addWord(word)
        } catch (e) {
            console.error('[SpellCheckService] Failed to add word:', e)
        }

        this.suggestionCache.clear()

        // Tell worker to filter errors
        this.worker.postMessage({
            type: 'DICTIONARY_UPDATE',
            payload: { word }
        })
    }

    ignoreWord(documentId, word) {
        if (!documentId || !word) return

        this.suggestionCache.delete(word)
        this.ignoreVersion++

        this.worker.postMessage({
            type: 'IGNORE_WORD',
            payload: { documentId, word }
        })
    }

    ignoreWordOnce(documentId, word, hash) {
        if (!documentId || !word || !hash) return

        this.suggestionCache.delete(word)
        this.ignoreVersion++

        this.worker.postMessage({
            type: 'IGNORE_WORD_ONCE',
            payload: { documentId, hash }
        })
    }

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

    refreshDocument(documentId = null) {
        const docId = documentId || this.activeDocumentId
        if (!docId) return

        this.loadingState.set(docId, true)
        this._emit(docId)

        const ignoredWords = Array.from(new Set(useStore.getState().ignoredSpellIssues[docId] || []))
        const ignoredWordsOnce = Array.from(new Set(useStore.getState().ignoredSpellIssuesOnce[docId] || []))

        this.worker.postMessage({
            type: 'REFRESH_DOCUMENT',
            payload: { documentId: docId, ignoredWords, ignoredWordsOnce }
        })
    }

    clearDocument(documentId) {
        this.documents.delete(documentId)
        this.debounceTimers.delete(documentId)
        this.loadingState.delete(documentId)

        const controller = this.abortControllers.get(documentId)
        if (controller) {
            controller.abort()
            this.abortControllers.delete(documentId)
        }

        const timer = this._emitThrottleTimers.get(documentId)
        if (timer) {
            clearTimeout(timer)
            this._emitThrottleTimers.delete(documentId)
        }

        this.worker.postMessage({
            type: 'CLEAR_DOCUMENT',
            payload: { documentId }
        })
    }

    _maybeEvict() {
        if (this.documents.size <= MAX_CACHED_DOCS) return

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

    clearAll() {
        this.documents.clear()
        this.suggestionCache.clear()
        this.activeDocumentId = null
        this.dictionaryVersion = 0
        this.worker.postMessage({ type: 'CLEAR_ALL' })
    }
}

const spellCheckService = new SpellCheckService()

export default spellCheckService
export { spellCheckService }
