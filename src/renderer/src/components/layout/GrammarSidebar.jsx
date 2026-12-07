import { useState, useCallback, useEffect, useRef, useMemo } from 'react'
import { List, useDynamicRowHeight } from 'react-window'
import { Check, Loader2, SpellCheck, PanelRightClose } from 'lucide-react'
import { useStore } from '../../store/store'
import { GrammarRow } from '../ui/ProofreadingCard'
import { getIssueKey } from '../../utils/proofreading'

/* ─── Grammar Sidebar ──────────────────────────────────────────── */
const GrammarSidebar = () => {
  const {
    isGrammarSidebarOpen,
    closeGrammarSidebar,
    activeTabId,
    rightSidebarWidth,
    setRightSidebarWidth,
    windowWidth
  } = useStore()
  const [fullText, setFullText] = useState('')
  const [issues, setIssues] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [isResizing, setIsResizing] = useState(false)
  const sidebarRef = useRef(null)
  const isOverlayMode = windowWidth < 900

  // --- Resizing ---
  const startResizing = useCallback((e) => {
    e.preventDefault()
    setIsResizing(true)
  }, [])
  const stopResizing = useCallback(() => {
    setIsResizing(false)
  }, [])
  const resize = useCallback(
    (e) => {
      if (isResizing && sidebarRef.current) {
        const newWidth = window.innerWidth - e.clientX
        if (newWidth >= 280 && newWidth <= 600) setRightSidebarWidth(newWidth)
      }
    },
    [isResizing, setRightSidebarWidth]
  )
  useEffect(() => {
    if (isResizing) {
      window.addEventListener('mousemove', resize)
      window.addEventListener('mouseup', stopResizing)
    }
    return () => {
      window.removeEventListener('mousemove', resize)
      window.removeEventListener('mouseup', stopResizing)
    }
  }, [isResizing, resize, stopResizing])
  useEffect(() => {
    const handleResults = (e) => {
      const { issues: newIssues, isLoading: loading, fullText: text } = e.detail || {}
      setIssues((prev) => {
        if (!loading) {
          return newIssues || []
        }
        return prev
      })
      setIsLoading(!!loading)
      setFullText(text || '')
    }
    window.addEventListener('grammar:results', handleResults)
    return () => window.removeEventListener('grammar:results', handleResults)
  }, [])
  const issueCount = issues.length
  const [selection, setSelection] = useState({ tab: activeTabId, key: null })
  const selectedKey = selection.tab === activeTabId ? selection.key : null
  const setSelectedKey = useCallback(
    (key) => setSelection({ tab: activeTabId, key }),
    [activeTabId]
  )
  const handleItemClick = useCallback(
    (issue, index) => {
      const key = getIssueKey(issue, index)
      if (selectedKey === key) {
        setSelectedKey(null)
        return
      }
      setSelectedKey(key)
      window.dispatchEvent(
        new CustomEvent('grammar:scrollTo', {
          detail: {
            start: issue.start,
            end: issue.end
          }
        })
      )
    },
    [selectedKey, setSelectedKey]
  )
  const handleApplySuggestion = useCallback((issue, suggestion) => {
    setIssues((prev) => prev.filter((i) => i !== issue))
    window.dispatchEvent(
      new CustomEvent('grammar:applySuggestion', {
        detail: {
          start: issue.start,
          end: issue.end,
          actual: issue.actual,
          replacement: suggestion
        }
      })
    )
  }, [])
  useRef(null)
  const listRef = useRef(null)
  const [listHeight, setListHeight] = useState(500)
  useEffect(() => {
    const updateHeight = () => {
      if (sidebarRef.current) {
        const container = sidebarRef.current
        const header = container.querySelector('[data-grammar-header]')
        const footer = container.querySelector('[data-grammar-footer]')
        const headerH = header?.offsetHeight || 0
        const footerH = footer?.offsetHeight || 0
        const available = container.clientHeight - headerH - footerH
        setListHeight(Math.max(available, 200))
      }
    }
    updateHeight()
    const ro = new ResizeObserver(updateHeight)
    if (sidebarRef.current) ro.observe(sidebarRef.current)
    return () => ro.disconnect()
  }, [issueCount, issues.length])
  const rowHeight = useDynamicRowHeight({ defaultRowHeight: 100 })
  const grammarCount = issues.filter((i) => i.type === 'grammar').length
  const styleCount = issues.filter((i) => i.type === 'style').length
  const rowProps = useMemo(
    () => ({
      issues,
      selectedKey,
      onItemClick: handleItemClick,
      onApplySuggestion: handleApplySuggestion,
      fullTextLength: fullText.length
    }),
    [issues, selectedKey, handleItemClick, handleApplySuggestion, fullText.length]
  )
  if (!isGrammarSidebarOpen) return null
  const hasIssues = issueCount > 0 && !isLoading
  return (
    <div
      ref={sidebarRef}
      className="h-full flex flex-col border-l relative"
      style={{
        width: isOverlayMode ? 320 : rightSidebarWidth,
        ...(isOverlayMode
          ? {
              position: 'fixed',
              right: 0,
              top: '32px',
              height: 'calc(100vh - 32px)',
              zIndex: 50
            }
          : {}),
        background: 'var(--color-notion-sidebar)',
        borderLeftColor: 'var(--color-notion-border)'
      }}
    >
      {/* Resize Handle */}
      {!isOverlayMode && (
        <div
          onMouseDown={startResizing}
          className={`
            absolute top-0 left-0 w-[5px] h-full cursor-col-resize z-10
            flex items-center justify-center
            group/resize transition-colors duration-150
            ${isResizing ? 'bg-blue-500/40' : 'hover:bg-blue-500/20'}
          `}
        >
          <div
            className={`
              w-[3px] h-8 rounded-full transition-all duration-200
              ${isResizing ? 'bg-blue-500/60 scale-y-100' : 'bg-transparent group-hover/resize:bg-blue-400/40 scale-y-75 group-hover/resize:scale-y-100'}
            `}
          />
        </div>
      )}

      {/* ── Header ── */}
      <div
        data-grammar-header
        className="shrink-0 px-4 pt-3.5 pb-3"
        style={{
          borderBottom: '1px solid var(--color-notion-border)'
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <SpellCheck
              size={12}
              strokeWidth={2}
              className="text-amber-500 dark:text-amber-400 opacity-80 shrink-0"
            />
            <span
              className="text-[10.5px] font-semibold uppercase tracking-[0.14em]"
              style={{
                color: 'var(--color-notion-text-dim)'
              }}
            >
              Writing check
            </span>

            {isLoading && (
              <Loader2 size={11} className="animate-spin text-stone-400 dark:text-stone-500" />
            )}

            {hasIssues && (
              <>
                <span
                  className="text-[10.5px] opacity-40"
                  style={{
                    color: 'var(--color-notion-text-dim)'
                  }}
                >
                  ·
                </span>
                {grammarCount > 0 && (
                  <span className="text-[10.5px] font-mono text-amber-600 dark:text-amber-400 opacity-90">
                    {grammarCount} grammar
                  </span>
                )}
                {grammarCount > 0 && styleCount > 0 && (
                  <span
                    className="text-[10.5px] opacity-40"
                    style={{
                      color: 'var(--color-notion-text-dim)'
                    }}
                  >
                    ·
                  </span>
                )}
                {styleCount > 0 && (
                  <span className="text-[10.5px] font-mono text-blue-600 dark:text-blue-400 opacity-90">
                    {styleCount} style
                  </span>
                )}
              </>
            )}

            {!isLoading && !hasIssues && (
              <>
                <span
                  className="text-[10.5px] opacity-40"
                  style={{
                    color: 'var(--color-notion-text-dim)'
                  }}
                >
                  ·
                </span>
                <span className="text-[10.5px] font-mono text-emerald-600 dark:text-emerald-400 opacity-90">
                  clean
                </span>
              </>
            )}
          </div>

          <button
            onClick={closeGrammarSidebar}
            className="
              p-1 rounded cursor-pointer shrink-0
              text-stone-400 hover:text-stone-600
              dark:text-stone-500 dark:hover:text-stone-300
              hover:bg-stone-100 dark:hover:bg-stone-800
              transition-colors duration-150
            "
            aria-label="Close grammar sidebar"
          >
            <PanelRightClose size={14} />
          </button>
        </div>
      </div>

      {/* ── Content ── */}
      <div className="flex-1 min-h-0">
        {isLoading && issues.length === 0 /* Loading state — quiet, no giant icon box */ ? (
          <div className="h-full flex flex-col items-center justify-center pb-16 px-6">
            <Loader2
              size={16}
              strokeWidth={1.8}
              className="animate-spin text-amber-500/70 dark:text-amber-400/60 mb-3"
            />
            <p
              className="text-[12px] mb-0.5"
              style={{
                color: 'var(--color-notion-text-dim)'
              }}
            >
              Analyzing your writing
            </p>
            <p className="text-[10.5px] text-stone-400 dark:text-stone-600">
              Checking grammar & style…
            </p>

            <div className="w-full max-w-[240px] mt-6 space-y-1.5 opacity-25">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="rounded h-8 animate-pulse"
                  style={{
                    background: 'var(--color-notion-hover)',
                    animationDelay: `${i * 150}ms`
                  }}
                />
              ))}
            </div>
          </div>
        ) : issues.length === 0 /* All clear state — subtle, not celebratory */ ? (
          <div className="h-full flex flex-col items-center justify-center pb-16 px-6">
            <Check
              size={14}
              strokeWidth={2.2}
              className="text-emerald-500/70 dark:text-emerald-400/60 mb-3"
            />
            <p
              className="text-[12px] mb-0.5"
              style={{
                color: 'var(--color-notion-text)'
              }}
            >
              Looking great
            </p>
            <p className="text-[10.5px] text-stone-400 dark:text-stone-600 text-center max-w-[200px] leading-relaxed">
              No grammar or style issues found
            </p>
          </div> /* Issue list */
        ) : (
          <List
            listRef={listRef}
            style={{
              height: listHeight
            }}
            rowCount={issues.length}
            rowHeight={rowHeight}
            rowComponent={GrammarRow}
            rowProps={rowProps}
            overscanCount={5}
          />
        )}
      </div>
    </div>
  )
}
export default GrammarSidebar
