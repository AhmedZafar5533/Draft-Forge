import { useState, useCallback, useEffect, useRef, useMemo } from 'react'
import { List, useDynamicRowHeight } from 'react-window'
import {
  Check,
  Loader2,
  SpellCheck,
  PanelRightClose,
  RefreshCw,
  BookOpen,
  Pencil
} from 'lucide-react'
import { useStore } from '../../store/store'
import spellCheckService from '../../services/SpellCheckService'

import { GrammarRow, SpellRow } from '../ui/ProofreadingCard'
import { getIssueKey, getErrorKey } from '../../utils/proofreading'

const WritingAssistantSidebar = () => {
  const isWritingAssistantOpen = useStore((s) => s.isWritingAssistantOpen)
  const writingAssistantTab = useStore((s) => s.writingAssistantTab)
  const setWritingAssistantTab = useStore((s) => s.setWritingAssistantTab)
  const closeWritingAssistant = useStore((s) => s.closeWritingAssistant)
  const activeTabId = useStore((s) => s.activeTabId)
  const rightSidebarWidth = useStore((s) => s.rightSidebarWidth)
  const setRightSidebarWidth = useStore((s) => s.setRightSidebarWidth)
  const windowWidth = useStore((s) => s.windowWidth)
  const ignoreGrammarIssueOnce = useStore((s) => s.ignoreGrammarIssueOnce)
  const ignoreGrammarIssueAll = useStore((s) => s.ignoreGrammarIssueAll)
  const ignoreSpellIssueOnce = useStore((s) => s.ignoreSpellIssueOnce)
  const ignoreSpellIssueAll = useStore((s) => s.ignoreSpellIssueAll)

  const includeOptional = useStore((s) => s.grammarIncludeOptional)
  const setIncludeOptional = useStore((s) => s.setGrammarIncludeOptional)

  const isOverlayMode = windowWidth < 900

  /* ── Resize ── */
  const sidebarRef = useRef(null)
  const contentRef = useRef(null)
  const [isResizing, setIsResizing] = useState(false)
  const startResizing = useCallback((e) => {
    e.preventDefault()
    setIsResizing(true)
  }, [])
  const stopResizing = useCallback(() => setIsResizing(false), [])
  const resize = useCallback(
    (e) => {
      if (isResizing && sidebarRef.current) {
        const w = window.innerWidth - e.clientX
        if (w >= 280 && w <= 600) setRightSidebarWidth(w)
      }
    },
    [isResizing, setRightSidebarWidth]
  )

  useEffect(() => {
    if (!isResizing) return
    window.addEventListener('mousemove', resize)
    window.addEventListener('mouseup', stopResizing)
    return () => {
      window.removeEventListener('mousemove', resize)
      window.removeEventListener('mouseup', stopResizing)
    }
  }, [isResizing, resize, stopResizing])

  /* ── List layout helper ── */
  const [listHeight, setListHeight] = useState(500)
  useEffect(() => {
    const update = () => {
      if (sidebarRef.current) {
        const avail = contentRef.current?.clientHeight || sidebarRef.current.clientHeight
        setListHeight(Math.max(avail, 200))
      }
    }
    update()
    const ro = new ResizeObserver(update)
    if (contentRef.current) ro.observe(contentRef.current)
    return () => ro.disconnect()
  }, [writingAssistantTab, isWritingAssistantOpen])

  /* ────────────────────────────────────────────────────────────
       GRAMMAR STATE
    ──────────────────────────────────────────────────────────── */
  const [grammarIssues, setGrammarIssues] = useState([])
  const [grammarLoading, setGrammarLoading] = useState(true)
  const [grammarFullText, setGrammarFullText] = useState('')
  const [grammarSelected, setGrammarSelected] = useState(null)
  const grammarListRef = useRef(null)

  useEffect(() => {
    setGrammarSelected(null)
    setGrammarIssues([])
    setGrammarFullText('')
    setGrammarLoading(true)
  }, [activeTabId])

  useEffect(() => {
    const handle = (e) => {
      const { issues, isLoading, fullText, fileId } = e.detail || {}
      if (fileId && fileId !== useStore.getState().activeTabId) return
      setGrammarIssues(issues || [])
      setGrammarLoading(!!isLoading)
      setGrammarFullText(fullText || '')
    }
    window.addEventListener('grammar:results', handle)
    return () => window.removeEventListener('grammar:results', handle)
  }, [])

  const handleGrammarClick = useCallback(
    (issue, index) => {
      const key = getIssueKey(issue, index)
      if (grammarSelected === key) {
        setGrammarSelected(null)
        return
      }
      setGrammarSelected(key)
      window.dispatchEvent(
        new CustomEvent('grammar:scrollTo', { detail: { start: issue.start, end: issue.end } })
      )
    },
    [grammarSelected]
  )

  const handleGrammarApply = useCallback((issue, suggestion) => {
    setGrammarSelected(null)
    window.dispatchEvent(
      new CustomEvent('grammar:applySuggestion', {
        detail: {
          start: issue.start,
          end: issue.end,
          replacement: suggestion,
          actual: issue.actual,
          fileId: useStore.getState().activeTabId
        }
      })
    )
  }, [])

  const grammarRowHeight = useDynamicRowHeight({ defaultRowHeight: 100, key: activeTabId })

  /* ────────────────────────────────────────────────────────────
       SPELL STATE
    ──────────────────────────────────────────────────────────── */
  const [spellErrors, setSpellErrors] = useState([])
  const [spellLoading, setSpellLoading] = useState(false)
  const [spellFullTextLen, setSpellFullTextLen] = useState(0)
  const [spellSelected, setSpellSelected] = useState(null)
  const [spellSuggestions, setSpellSuggestions] = useState([])
  const [spellLoadingSugg, setSpellLoadingSugg] = useState(false)
  const spellListRef = useRef(null)
  const spellRowHeight = useDynamicRowHeight({ defaultRowHeight: 100, key: activeTabId })

  useEffect(() => {
    const unsub = spellCheckService.subscribe((docId, errors, loading) => {
      if (docId !== useStore.getState().activeTabId) return
      setSpellErrors(errors || [])
      setSpellLoading(loading)
      setSpellFullTextLen(errors?.reduce((end, error) => Math.max(end, error.globalEnd), 0) || 0)
    })
    return unsub
  }, [])

  // Resolve suggestions from selection with cancellation; a slower earlier
  // request must not replace the suggestions on the currently selected card.
  useEffect(() => {
    let cancelled = false
    const error = spellErrors.find((item) => getErrorKey(item) === spellSelected)
    setSpellSuggestions([])
    setSpellLoadingSugg(!!error)
    if (!error) return
    spellCheckService
      .getSuggestions(error.word)
      .then((suggestions) => {
        if (!cancelled) setSpellSuggestions(suggestions || [])
      })
      .catch(() => {
        if (!cancelled) setSpellSuggestions([])
      })
      .finally(() => {
        if (!cancelled) setSpellLoadingSugg(false)
      })
    return () => {
      cancelled = true
    }
  }, [spellSelected, spellErrors, activeTabId])

  useEffect(() => {
    setSpellSelected(null)
    setSpellSuggestions([])
    const errors = spellCheckService.getErrors(activeTabId)
    setSpellErrors(errors)
    setSpellLoading(spellCheckService.isLoading(activeTabId))
    setSpellFullTextLen(errors.reduce((end, error) => Math.max(end, error.globalEnd), 0))
  }, [activeTabId])

  const handleSpellClick = useCallback(
    (error) => {
      const key = getErrorKey(error)
      if (spellSelected === key) {
        setSpellSelected(null)
        setSpellSuggestions([])
        return
      }
      setSpellSelected(key)
      window.dispatchEvent(
        new CustomEvent('spellcheck:scrollTo', {
          detail: {
            globalStart: error.globalStart,
            globalEnd: error.globalEnd,
            word: error.word,
            fileId: activeTabId
          }
        })
      )
    },
    [spellSelected, activeTabId]
  )

  const handleSpellSuggestion = useCallback((error, suggestion) => {
    setSpellErrors((prev) => prev.filter((e) => e !== error))
    window.dispatchEvent(
      new CustomEvent('spellcheck:replace', {
        detail: {
          globalStart: error.globalStart,
          globalEnd: error.globalEnd,
          replacement: suggestion,
          word: error.word,
          fileId: spellCheckService.activeDocumentId
        }
      })
    )
    setSpellSelected(null)
    setSpellSuggestions([])
  }, [])

  const handleAddToDict = useCallback(async (word) => {
    setSpellErrors((prev) => prev.filter((e) => e.word !== word))
    try {
      await spellCheckService.addWordToDictionary(word)
    } catch (e) {
      console.error(e)
    } finally {
      setSpellSelected(null)
      setSpellSuggestions([])
    }
  }, [])

  const handleSpellIgnoreOnce = useCallback(
    (error) => {
      setSpellErrors((prev) => prev.filter((e) => e !== error))
      setSpellSelected(null)
      setSpellSuggestions([])
      ignoreSpellIssueOnce(activeTabId, error)
    },
    [ignoreSpellIssueOnce, activeTabId]
  )

  const handleSpellIgnoreAll = useCallback(
    (word) => {
      setSpellErrors((prev) => prev.filter((e) => e.word !== word))
      setSpellSelected(null)
      setSpellSuggestions([])
      ignoreSpellIssueAll(activeTabId, word)
    },
    [ignoreSpellIssueAll, activeTabId]
  )

  const handleRefreshSpell = useCallback(() => spellCheckService.refreshDocument(), [])

  /* ── counts ── */
  const grammarCount = grammarIssues.filter((i) => i.type === 'grammar').length
  const styleCount = grammarIssues.filter((i) => i.type === 'style').length
  const isGrammarTab = writingAssistantTab === 'grammar'
  const isSpellTab = writingAssistantTab === 'spelling'

  /* ── not mounted ── */

  /* ── row props ── */
  const grammarRowProps = useMemo(
    () => ({
      issues: grammarIssues,
      selectedKey: grammarSelected,
      onItemClick: handleGrammarClick,
      onApplySuggestion: handleGrammarApply,
      onIgnoreOnce: (issue) => ignoreGrammarIssueOnce(activeTabId, issue),
      onIgnoreAll: (issue) => ignoreGrammarIssueAll(activeTabId, issue),
      fullTextLength: grammarFullText.length
    }),
    [
      grammarIssues,
      grammarSelected,
      handleGrammarClick,
      handleGrammarApply,
      ignoreGrammarIssueOnce,
      ignoreGrammarIssueAll,
      activeTabId,
      grammarFullText.length
    ]
  )

  const spellRowProps = useMemo(
    () => ({
      errors: spellErrors,
      selectedKey: spellSelected,
      suggestions: spellSuggestions,
      loadingSuggestions: spellLoadingSugg,
      onItemClick: handleSpellClick,
      onSuggestionClick: handleSpellSuggestion,
      onAddToDictionary: handleAddToDict,
      onIgnoreOnce: handleSpellIgnoreOnce,
      onIgnoreAll: handleSpellIgnoreAll,
      fullTextLength: spellFullTextLen
    }),
    [
      spellErrors,
      spellSelected,
      spellSuggestions,
      spellLoadingSugg,
      handleSpellClick,
      handleSpellSuggestion,
      handleAddToDict,
      handleSpellIgnoreOnce,
      handleSpellIgnoreAll,
      spellFullTextLen
    ]
  )

  /* ────────────────────────────────────────────────────────────
       RENDER
    ──────────────────────────────────────────────────────────── */
  const activeIssueCount = isGrammarTab ? grammarIssues.length : spellErrors.length
  const isLoading = isGrammarTab
    ? grammarLoading && grammarIssues.length === 0
    : spellLoading && spellErrors.length === 0

  if (!isWritingAssistantOpen) return null

  return (
    <div
      ref={sidebarRef}
      className="h-full flex flex-col border-l relative"
      style={{
        width: isOverlayMode ? 320 : rightSidebarWidth,
        ...(isOverlayMode
          ? { position: 'fixed', right: 0, top: '32px', height: 'calc(100vh - 32px)', zIndex: 50 }
          : {}),
        background: 'var(--color-notion-sidebar)',
        borderLeftColor: 'var(--color-notion-border)'
      }}
    >
      {/* ── Resize handle ── */}
      {!isOverlayMode && (
        <div
          onMouseDown={startResizing}
          className={`absolute top-0 left-0 w-[5px] h-full cursor-col-resize z-10 flex items-center justify-center group/resize transition-colors duration-150 ${isResizing ? 'bg-blue-500/40' : 'hover:bg-blue-500/20'}`}
        >
          <div
            className={`w-[3px] h-8 rounded-full transition-all duration-200 ${isResizing ? 'bg-blue-500/60 scale-y-100' : 'bg-transparent group-hover/resize:bg-blue-400/40 scale-y-75 group-hover/resize:scale-y-100'}`}
          />
        </div>
      )}

      {/* ── Header ── */}
      <div data-wa-header className="shrink-0">
        {/* Title row */}
        <div
          className="flex items-center justify-between px-4 pt-3.5 pb-3"
          style={{ borderBottom: '1px solid var(--color-notion-border)' }}
        >
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-md flex items-center justify-center bg-violet-50 dark:bg-violet-900/20">
              <BookOpen size={13} className="text-violet-500 dark:text-violet-400" />
            </div>
            <div>
              <h2
                className="text-[13px] font-semibold leading-tight"
                style={{ color: 'var(--color-notion-text)' }}
              >
                Writing Assistant
              </h2>
              <p
                className="text-[10px] mt-0.5 leading-tight"
                style={{ color: 'var(--color-notion-text-dim)' }}
              >
                {isGrammarTab
                  ? grammarLoading
                    ? 'Analyzing…'
                    : grammarIssues.length > 0
                      ? `${grammarIssues.length} issue${grammarIssues.length !== 1 ? 's' : ''}`
                      : 'No issues'
                  : spellLoading
                    ? 'Checking…'
                    : spellErrors.length > 0
                      ? `${spellErrors.length} error${spellErrors.length !== 1 ? 's' : ''}`
                      : 'No errors'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {/* Loading spinner */}
            {isGrammarTab && grammarLoading && (
              <div className="p-1">
                <Loader2 size={14} className="animate-spin text-amber-400" />
              </div>
            )}
            {isSpellTab && spellLoading && (
              <div className="p-1">
                <Loader2 size={14} className="animate-spin text-red-400" />
              </div>
            )}
            {/* Spell refresh */}
            {isSpellTab && (
              <button
                onClick={handleRefreshSpell}
                className="p-1.5 rounded-md cursor-pointer transition-colors duration-150 text-stone-400 hover:text-stone-600 dark:text-stone-500 dark:hover:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
                title="Refresh spell check"
              >
                <RefreshCw size={14} className={spellLoading ? 'animate-spin' : ''} />
              </button>
            )}
            {/* Close */}
            <button
              onClick={closeWritingAssistant}
              className="p-1.5 rounded-md cursor-pointer transition-colors duration-150 text-stone-400 hover:text-stone-600 dark:text-stone-500 dark:hover:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
              aria-label="Close writing assistant"
            >
              <PanelRightClose size={15} />
            </button>
          </div>
        </div>

        {/* Tab switcher */}
        <div
          className="flex px-3 pt-2 pb-0 gap-1.5"
          style={{ borderBottom: '1px solid var(--color-notion-border)' }}
        >
          {/* Grammar & Style tab */}
          <button
            onClick={() => setWritingAssistantTab('grammar')}
            className={`flex items-center gap-1.5 px-3 py-2 text-[12px] font-semibold rounded-t-md transition-all duration-150 relative border-b-2 ${isGrammarTab ? 'border-amber-400 dark:border-amber-500' : 'border-transparent'}`}
            style={{
              color: isGrammarTab ? 'var(--color-notion-text)' : 'var(--color-notion-text-dim)'
            }}
          >
            <Pencil
              size={11}
              strokeWidth={2.5}
              className={isGrammarTab ? 'text-amber-500 dark:text-amber-400' : ''}
            />
            Grammar
            {grammarIssues.length > 0 && (
              <span
                className={`ml-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full ${isGrammarTab ? 'bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400' : 'bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400'}`}
              >
                {grammarIssues.length}
              </span>
            )}
          </button>

          {/* Spelling tab */}
          <button
            onClick={() => setWritingAssistantTab('spelling')}
            className={`flex items-center gap-1.5 px-3 py-2 text-[12px] font-semibold rounded-t-md transition-all duration-150 border-b-2 ${isSpellTab ? 'border-red-400 dark:border-red-500' : 'border-transparent'}`}
            style={{
              color: isSpellTab ? 'var(--color-notion-text)' : 'var(--color-notion-text-dim)'
            }}
          >
            <SpellCheck
              size={11}
              strokeWidth={2.5}
              className={isSpellTab ? 'text-red-500 dark:text-red-400' : ''}
            />
            Spelling
            {spellErrors.length > 0 && (
              <span
                className={`ml-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full ${isSpellTab ? 'bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400' : 'bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400'}`}
              >
                {spellErrors.length}
              </span>
            )}
          </button>
        </div>

        {isGrammarTab && (
          <label
            className="flex items-center gap-2 px-4 py-2 text-[11px] cursor-pointer"
            style={{ color: 'var(--color-notion-text-dim)' }}
          >
            <input
              type="checkbox"
              checked={includeOptional}
              onChange={(event) => setIncludeOptional(event.target.checked)}
              className="accent-blue-500"
            />
            Show optional style suggestions
          </label>
        )}
        {/* Sub-badges */}
        {isGrammarTab && grammarIssues.length > 0 && !grammarLoading && (
          <div
            className="flex items-center gap-2 px-4 py-2"
            style={{ borderBottom: '1px solid var(--color-notion-border)' }}
          >
            {grammarCount > 0 && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/15 px-2 py-[3px] rounded-md">
                <span className="w-[5px] h-[5px] rounded-full bg-amber-400 dark:bg-amber-500" />
                {grammarCount} grammar
              </span>
            )}
            {styleCount > 0 && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/15 px-2 py-[3px] rounded-md">
                <span className="w-[5px] h-[5px] rounded-full bg-blue-400 dark:bg-blue-500" />
                {styleCount} style
              </span>
            )}
          </div>
        )}
      </div>

      {/* ── Content ── */}
      <div ref={contentRef} className="flex-1 min-h-0">
        {isLoading ? (
          /* Loading */
          <div className="h-full flex flex-col items-center justify-center pb-12">
            <div
              className={`w-14 h-14 rounded-2xl mb-4 flex items-center justify-center border ${isGrammarTab ? 'bg-amber-50/80 dark:bg-amber-900/15 border-amber-100/60 dark:border-amber-800/20' : 'bg-red-50/80 dark:bg-red-900/15 border-red-100/60 dark:border-red-800/20'}`}
            >
              <Loader2
                size={22}
                strokeWidth={1.5}
                className={`animate-spin ${isGrammarTab ? 'text-amber-400' : 'text-red-400'}`}
              />
            </div>
            <p
              className="text-[13px] font-medium mb-1"
              style={{ color: 'var(--color-notion-text-dim)' }}
            >
              {isGrammarTab ? 'Analyzing your writing' : 'Checking spelling'}
            </p>
            <p className="text-[11px] text-stone-400 dark:text-stone-600">
              {isGrammarTab ? 'Checking grammar & style…' : 'Scanning for misspellings…'}
            </p>
            <div className="w-full px-4 mt-6 space-y-2 opacity-30">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="rounded-lg h-16 animate-pulse"
                  style={{
                    background: 'var(--color-notion-hover)',
                    animationDelay: `${i * 150}ms`
                  }}
                />
              ))}
            </div>
          </div>
        ) : activeIssueCount === 0 ? (
          /* All clear */
          <div className="h-full flex flex-col items-center justify-center pb-12">
            <div className="w-14 h-14 rounded-2xl mb-4 flex items-center justify-center bg-emerald-50/80 dark:bg-emerald-900/15 border border-emerald-100/60 dark:border-emerald-800/20">
              <Check
                size={24}
                strokeWidth={2.5}
                className="text-emerald-500 dark:text-emerald-400"
              />
            </div>
            <p
              className="text-[13px] font-medium mb-1"
              style={{ color: 'var(--color-notion-text)' }}
            >
              Looking great
            </p>
            <p className="text-[11px] text-stone-400 dark:text-stone-600 text-center max-w-[180px] leading-relaxed">
              {isGrammarTab ? 'No grammar or style issues found' : 'No spelling errors found'}
            </p>
          </div>
        ) : isGrammarTab ? (
          /* Grammar list */
          <List
            listRef={grammarListRef}
            style={{ height: listHeight }}
            rowCount={grammarIssues.length}
            rowHeight={grammarRowHeight}
            rowComponent={GrammarRow}
            rowProps={grammarRowProps}
            overscanCount={5}
          />
        ) : (
          /* Spell list */
          <List
            listRef={spellListRef}
            style={{ height: listHeight }}
            rowCount={spellErrors.length}
            rowHeight={spellRowHeight}
            rowComponent={SpellRow}
            rowProps={spellRowProps}
            overscanCount={5}
          />
        )}
      </div>

      {/* ── Footer ── */}
      {activeIssueCount > 0 && (
        <div
          data-wa-footer
          className="shrink-0 px-4 py-2.5"
          style={{ borderTop: '1px solid var(--color-notion-border)' }}
        >
          <div
            className="flex items-center gap-2 text-[10.5px]"
            style={{ color: 'var(--color-notion-text-dim)', opacity: 0.6 }}
          >
            <div
              className={`w-1 h-1 rounded-full ${isGrammarTab ? 'bg-amber-400/70 dark:bg-amber-500/50' : 'bg-red-400/70 dark:bg-red-500/50'}`}
            />
            <span>
              {isGrammarTab
                ? 'Click to highlight · Apply suggestions directly'
                : 'Click an error to see suggestions'}
            </span>
          </div>
        </div>
      )}
    </div>
  )
}

export default WritingAssistantSidebar
