import { useState, useEffect, useRef, useCallback, useMemo } from 'react'

/**
 * useIncrementalSpellCheck - Paragraph-level incremental spell checking hook
 *
 * This hook implements a high-performance spell checker that:
 * 1. Splits text into paragraphs
 * 2. Diffs paragraphs against previous render to find changes
 * 3. Only sends changed paragraphs to the Main Process for checking
 * 4. Caches errors for unchanged paragraphs
 * 5. Calculates global indices for UI rendering
 *
 * @param {string} fullText - The complete document text
 * @param {Object} options - Configuration options
 * @param {number} options.debounceMs - Debounce delay in ms (default: 300)
 * @returns {Object} { errors, isLoading, errorCount, refreshAll }
 */
export function useIncrementalSpellCheck(fullText, options = {}) {
    const { debounceMs = 300 } = options

    // State: Simple trigger to force re-renders when cache updates
    const [cacheVersion, setCacheVersion] = useState(0)
    const [isLoading, setIsLoading] = useState(false)

    const debounceTimerRef = useRef(null)
    const abortControllerRef = useRef(null)

    // Cache: Map of paragraph text -> Error[]
    const contentCacheRef = useRef(new Map())

    // Split text into chunks (memoized)
    const chunks = useMemo(() => {
        if (!fullText) return []

        const result = []
        let currentIndex = 0
        const MAX_CHUNK_SIZE = 1000

        while (currentIndex < fullText.length) {
            let limit = Math.min(currentIndex + MAX_CHUNK_SIZE, fullText.length)

            // Prioritize newlines
            let nextNewline = fullText.indexOf('\n', currentIndex)
            if (nextNewline !== -1 && nextNewline < limit) {
                result.push(fullText.slice(currentIndex, nextNewline + 1))
                currentIndex = nextNewline + 1
                continue
            }

            // Fallback to spaces
            if (limit < fullText.length) {
                let lastSpace = fullText.lastIndexOf(' ', limit)
                if (lastSpace > currentIndex) {
                    result.push(fullText.slice(currentIndex, lastSpace + 1))
                    currentIndex = lastSpace + 1
                    continue
                }
            }

            // Cut at limit
            result.push(fullText.slice(currentIndex, limit))
            currentIndex = limit
        }
        return result
    }, [fullText])

    // Check spelling for specific paragraphs
    const checkParagraphs = useCallback(
        async (paragraphsToCheck, signal, onProgress) => {
            if (!window.api?.spell) return

            const uncachedIndices = []

            // Identify which paragraphs need checking (not in cache)
            paragraphsToCheck.forEach((text, idx) => {
                if (text && text.trim() && !contentCacheRef.current.has(text)) {
                    uncachedIndices.push(idx)
                }
            })

            // If everything is cached, return
            if (uncachedIndices.length === 0) return

            // Process uncached in batches
            const BATCH_SIZE = 5

            for (let i = 0; i < uncachedIndices.length; i += BATCH_SIZE) {
                if (signal?.aborted) return

                const batch = uncachedIndices.slice(i, i + BATCH_SIZE)

                // Process batch
                const batchResults = await Promise.all(
                    batch.map(async (idx) => {
                        const text = paragraphsToCheck[idx]
                        try {
                            const errors = await window.api.spell.checkParagraph(text)
                            return { text, errors }
                        } catch (err) {
                            console.error(`[SpellCheck] Error checking paragraph ${idx}:`, err)
                            return { text, errors: [] }
                        }
                    })
                )

                // Update cache
                let hasUpdates = false
                for (const { text, errors } of batchResults) {
                    if (text && !signal.aborted) {
                        contentCacheRef.current.set(text, errors)
                        hasUpdates = true
                    }
                }

                // Notify UI
                if (hasUpdates) {
                    if (onProgress) onProgress()
                }

                // Yield
                if (i + BATCH_SIZE < uncachedIndices.length) {
                    await new Promise(resolve => setTimeout(resolve, 50))
                }
            }
        },
        []
    )

    // Main effect
    useEffect(() => {
        if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current)
        if (abortControllerRef.current) abortControllerRef.current.abort()

        if (!fullText) {
            setCacheVersion(v => v + 1)
            return
        }

        debounceTimerRef.current = setTimeout(async () => {
            abortControllerRef.current = new AbortController()
            setIsLoading(true)

            try {
                // Determine what to check: pass ALL chunks, let function filter by cache
                // We pass 'chunks' which is stable for this render.
                await checkParagraphs(chunks, abortControllerRef.current.signal, () => {
                    setCacheVersion(v => v + 1)
                })
            } catch (err) {
                if (err.name !== 'AbortError') console.error(err)
            } finally {
                setIsLoading(false)
            }
        }, debounceMs)

        return () => {
            if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current)
        }
    }, [fullText, chunks, debounceMs, checkParagraphs])

    // Calculate errors from Cache
    const errors = useMemo(() => {
        // We depend on 'cacheVersion' to force re-calc when cache updates
        // eslint-disable-next-line
        const _v = cacheVersion

        const flatErrors = []
        let offset = 0

        for (let chunkIdx = 0; chunkIdx < chunks.length; chunkIdx++) {
            const chunkText = chunks[chunkIdx]

            // Get from cache (or empty if pending/missing)
            const chunkErrors = contentCacheRef.current.get(chunkText) || []

            for (const error of chunkErrors) {
                const globalStart = offset + error.localIndex

                flatErrors.push({
                    word: error.word,
                    localIndex: error.localIndex,
                    globalStart,
                    globalEnd: globalStart + error.length,
                    paragraphIndex: chunkIdx,
                    context: {
                        before: chunkText.slice(Math.max(0, error.localIndex - 20), error.localIndex),
                        after: chunkText.slice(error.localIndex + error.length, Math.min(chunkText.length, error.localIndex + error.length + 20))
                    }
                })
            }
            offset += chunkText.length
        }
        return flatErrors
    }, [chunks, cacheVersion])

    const refreshAll = useCallback(() => {
        contentCacheRef.current.clear()
        setCacheVersion(v => v + 1)
    }, [])

    // Remove a specific word from all cached errors (for "Add to Dictionary")
    const removeWord = useCallback((wordToRemove) => {
        const lowerWord = wordToRemove.toLowerCase()
        for (const [text, errors] of contentCacheRef.current.entries()) {
            const filtered = errors.filter(e => e.word.toLowerCase() !== lowerWord)
            if (filtered.length !== errors.length) {
                contentCacheRef.current.set(text, filtered)
            }
        }
        setCacheVersion(v => v + 1)
    }, [])

    return {
        errors,
        isLoading,
        errorCount: errors.length,
        refreshAll,
        removeWord
    }
}

export default useIncrementalSpellCheck
