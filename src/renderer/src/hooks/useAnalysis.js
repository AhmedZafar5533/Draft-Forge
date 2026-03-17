/**
 * useAnalysis — React hook wrapping the AI analysis IPC API
 *
 * Provides async methods for embedding, consistency checking,
 * and semantic indexing, with loading/error state tracking.
 * No UI yet — this is purely infrastructure for Feature 2.
 */
import { useState, useCallback, useRef } from 'react'

export function useAnalysis() {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [ready, setReady] = useState(false)
  const pendingRef = useRef(0)

  /**
   * Helper: wrap an async IPC call with loading/error state.
   */
  const withState = useCallback(async (fn) => {
    pendingRef.current++
    setLoading(true)
    setError(null)

    try {
      const result = await fn()
      return result
    } catch (err) {
      const message = err?.message || 'Unknown analysis error'
      setError(message)
      console.error('[useAnalysis]', message)
      return null
    } finally {
      pendingRef.current--
      if (pendingRef.current === 0) {
        setLoading(false)
      }
    }
  }, [])

  /**
   * Initialize both AI models. Should be called once on startup or project open.
   */
  const initModels = useCallback(async () => {
    return withState(async () => {
      const result = await window.api.analysis.init()
      setReady(true)
      return result
    })
  }, [withState])

  /**
   * Embed a text string into a vector.
   * @param {string} text
   * @returns {Promise<{ vector: number[], dim: number } | null>}
   */
  const embed = useCallback(
    (text) => {
      return withState(() => window.api.analysis.embed(text))
    },
    [withState]
  )

  /**
   * Check consistency between a premise and hypothesis.
   * @param {string} premise
   * @param {string} hypothesis
   * @returns {Promise<{ label: string, score: number, isContradiction: boolean } | null>}
   */
  const checkConsistency = useCallback(
    (premise, hypothesis) => {
      return withState(() =>
        window.api.analysis.checkConsistency(premise, hypothesis)
      )
    },
    [withState]
  )

  /**
   * Index a chapter's sentences.
   * @param {string[]} sentences
   * @param {string} docId
   * @returns {Promise<{ indexed: number } | null>}
   */
  const indexChapter = useCallback(
    (sentences, docId) => {
      return withState(() =>
        window.api.analysis.indexChapter(sentences, docId)
      )
    },
    [withState]
  )

  /**
   * Search the semantic index.
   * @param {string} query
   * @param {number} topK
   * @returns {Promise<{ results: Array } | null>}
   */
  const searchIndex = useCallback(
    (query, topK = 5) => {
      return withState(() => window.api.analysis.searchIndex(query, topK))
    },
    [withState]
  )

  return {
    // State
    loading,
    error,
    ready,

    // Actions
    initModels,
    embed,
    checkConsistency,
    indexChapter,
    searchIndex
  }
}

export default useAnalysis
