/**
 * useCharacters.js
 * React hook for the Character Tracker feature.
 * Wraps the IPC calls to `characters:extract` and `characters:getForProject`.
 */

import { useState, useCallback } from 'react'

/**
 * @returns {{
 *   characters: Array<{id, full_name, last_doc_id, last_snippet}>,
 *   isExtracting: boolean,
 *   error: string|null,
 *   extractCharacters: (text: string, docId: string, projectId: string) => Promise<void>,
 *   fetchCharacters: (projectId: string) => Promise<void>
 * }}
 */
export function useCharacters() {
  const [characters, setCharacters] = useState([])
  const [isExtracting, setIsExtracting] = useState(false)
  const [error, setError] = useState(null)

  /**
   * Run the NLP extraction pipeline for a chapter, then refresh the list.
   */
  const extractCharacters = useCallback(async (text, docId, projectId) => {
    if (!text || !docId || !projectId) return
    setIsExtracting(true)
    setError(null)
    try {
      await window.api.characters.extract(text, docId, projectId)
      // Re-fetch after successful extraction
      const result = await window.api.characters.getForProject(projectId)
      setCharacters(result ?? [])
    } catch (err) {
      console.error('[useCharacters] extract error:', err)
      setError(err.message ?? 'Extraction failed')
    } finally {
      setIsExtracting(false)
    }
  }, [])

  /**
   * Fetch the current character list for a project without running extraction.
   */
  const fetchCharacters = useCallback(async (projectId) => {
    if (!projectId) return
    try {
      const result = await window.api.characters.getForProject(projectId)
      setCharacters(result ?? [])
    } catch (err) {
      console.error('[useCharacters] fetch error:', err)
      setError(err.message ?? 'Fetch failed')
    }
  }, [])

  return { characters, isExtracting, error, extractCharacters, fetchCharacters }
}
