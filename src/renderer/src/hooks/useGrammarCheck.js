import { useState, useEffect, useRef, useCallback } from 'react'

/**
 * useGrammarCheck — Dedicated grammar/style analysis hook
 *
 * Architecture:
 * - Owns a dedicated Web Worker instance (grammar.worker.js)
 * - 1000ms debounce (grammar is passive/less urgent than spelling)
 * - Stale Request Protection via versionRef
 *
 * @param {string} fullText - The full document text
 * @returns {{ issues: Array, isLoading: boolean, issueCount: number }}
 */
export function useGrammarCheck(fullText) {
    const [issues, setIssues] = useState([])
    const [isLoading, setIsLoading] = useState(false)

    const workerRef = useRef(null)
    const versionRef = useRef(0)
    const debounceRef = useRef(null)

    // Initialize worker on mount
    useEffect(() => {
        workerRef.current = new Worker(
            new URL('../workers/grammar.worker.js', import.meta.url),
            { type: 'module' }
        )

        workerRef.current.onmessage = (e) => {
            const { issues: resultIssues, requestId } = e.data

            // Stale request protection: discard if text changed since request
            if (requestId !== versionRef.current) return

            setIssues(resultIssues || [])
            setIsLoading(false)
        }

        workerRef.current.onerror = (err) => {
            console.error('[useGrammarCheck] Worker error:', err)
            setIsLoading(false)
        }

        return () => {
            if (workerRef.current) {
                workerRef.current.terminate()
                workerRef.current = null
            }
            if (debounceRef.current) {
                clearTimeout(debounceRef.current)
            }
        }
    }, [])

    // Debounced analysis on text change
    useEffect(() => {
        // Increment version on every text change
        versionRef.current += 1
        const currentVersion = versionRef.current

        if (debounceRef.current) {
            clearTimeout(debounceRef.current)
        }

        if (!fullText || !fullText.trim()) {
            setIssues([])
            setIsLoading(false)
            return
        }

        setIsLoading(true)

        debounceRef.current = setTimeout(() => {
            if (!workerRef.current) return

            // Double-check version hasn't changed during debounce wait
            if (currentVersion !== versionRef.current) return

            workerRef.current.postMessage({
                text: fullText,
                requestId: currentVersion
            })
        }, 1000) // 1 second debounce

        return () => {
            if (debounceRef.current) {
                clearTimeout(debounceRef.current)
            }
        }
    }, [fullText])

    return {
        issues,
        isLoading,
        issueCount: issues.length
    }
}

export default useGrammarCheck
