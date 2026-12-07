import { useState, useEffect } from 'react'
import { useStore } from '../store/store'
import { grammarPluginKey } from '../extensions/GrammarHighlight'
import { normalisePluginIssues } from '../utils/grammarIssues'

const EMPTY = []
export function useGrammarCheck(fileId, editor, isActive = true) {
  const [result, setResult] = useState({ issues: [], fullText: '', isLoading: true })
  const includeOptional = useStore((s) => s.grammarIncludeOptional)
  const ignoredIssues = useStore((s) => s.ignoredGrammarIssues[fileId] || EMPTY)
  const ignoredIssuesAll = useStore((s) => s.ignoredGrammarIssuesAll[fileId] || EMPTY)

  useEffect(() => {
    if (!editor || editor.isDestroyed || !isActive) return
    const read = ({ transaction } = {}) => {
      if (transaction && !transaction.docChanged && !transaction.getMeta(grammarPluginKey)) return
      const state = grammarPluginKey.getState(editor.state)
      if (!state) return
      if (state.pending || state.checkedDoc !== editor.state.doc) {
        setResult({
          issues: [],
          fullText: '',
          isLoading: true,
          fileId,
          editor,
          doc: editor.state.doc
        })
        return
      }
      setResult({
        ...normalisePluginIssues(state.rawIssues, editor.state.doc),
        isLoading: false,
        fileId,
        editor,
        doc: editor.state.doc
      })
    }
    editor.on('transaction', read)
    // Both ignore actions update highlights and cards in the same transaction.
    editor.view.dispatch(
      editor.state.tr.setMeta(grammarPluginKey, {
        ignoredIssues,
        ignoredIssuesAll,
        options: { includeOptional }
      })
    )
    read()
    const refresh = () => {
      if (!editor.isDestroyed)
        editor.view.dispatch(editor.state.tr.setMeta(grammarPluginKey, { forceRefresh: true }))
    }
    window.addEventListener('grammar:forceExtract', refresh)
    return () => {
      editor.off('transaction', read)
      window.removeEventListener('grammar:forceExtract', refresh)
    }
  }, [fileId, editor, isActive, ignoredIssues, ignoredIssuesAll, includeOptional])

  const current =
    result.fileId === fileId && result.editor === editor && result.doc === editor?.state?.doc
  return current
    ? {
        issues: result.issues,
        fullText: result.fullText,
        isLoading: result.isLoading,
        issueCount: result.issues.length
      }
    : { issues: EMPTY, fullText: '', isLoading: !!isActive, issueCount: 0 }
}
export default useGrammarCheck
