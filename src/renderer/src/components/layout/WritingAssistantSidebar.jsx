import PropTypes from 'prop-types'
import { useState, useCallback, useEffect, useRef, memo, useMemo } from 'react'
import { List } from 'react-window'
import {
  AlertCircle,
  Info,
  Check,
  Loader2,
  ChevronRight,
  ArrowRight,
  Sparkles,
  SpellCheck,
  PanelRightClose,
  RefreshCw,
  Plus,
  BookOpen,
  Pencil,
  Slash
} from 'lucide-react'
import { useStore } from '../../store/store'
import spellCheckService from '../../services/SpellCheckService'

/* ─────────────────────────────────────────────────────────────────
   SHARED HELPERS
───────────────────────────────────────────────────────────────── */
const getIssueKey = (issue, index) => `${issue.source}-${issue.start}-${index}`
const getErrorKey = (error) => `${error.word}-${error.globalStart}`
const MAX_SUGG = 6

/* ─────────────────────────────────────────────────────────────────
   GRAMMAR — type configs
───────────────────────────────────────────────────────────────── */
const ISSUE_TYPES = {
  grammar: {
    icon: AlertCircle,
    label: 'Grammar',
    accent: 'bg-amber-400/70 dark:bg-amber-500/60',
    iconBg: 'bg-amber-50 dark:bg-amber-900/20',
    iconColor: 'text-amber-500 dark:text-amber-400',
    markBg: 'bg-amber-100/60 dark:bg-amber-900/20',
    markText: 'text-amber-700 dark:text-amber-300',
    badgeBg: 'bg-amber-50 dark:bg-amber-900/15',
    badgeText: 'text-amber-600 dark:text-amber-400',
    dot: 'bg-amber-400 dark:bg-amber-500'
  },
  style: {
    icon: Info,
    label: 'Style',
    accent: 'bg-blue-400/70 dark:bg-blue-500/60',
    iconBg: 'bg-blue-50 dark:bg-blue-900/20',
    iconColor: 'text-blue-500 dark:text-blue-400',
    markBg: 'bg-blue-100/60 dark:bg-blue-900/20',
    markText: 'text-blue-700 dark:text-blue-300',
    badgeBg: 'bg-blue-50 dark:bg-blue-900/15',
    badgeText: 'text-blue-600 dark:text-blue-400',
    dot: 'bg-blue-400 dark:bg-blue-500'
  }
}

/* ─────────────────────────────────────────────────────────────────
   GRAMMAR ROW
───────────────────────────────────────────────────────────────── */
const GrammarRow = memo(
  ({
    index,
    style,
    issues,
    selectedKey,
    onItemClick,
    fullTextLength,
    onApplySuggestion,
    onIgnoreOnce,
    onIgnoreAll
  }) => {
    const issue = issues[index]
    if (!issue) return null

    if (issue.end > fullTextLength) {
      return (
        <div style={style}>
          <div className="px-3 py-[3px] h-full">
            <div
              className="h-full flex items-center gap-2 px-3.5 text-[12px] italic rounded-lg border border-dashed"
              style={{
                color: 'var(--color-notion-text-dim)',
                borderColor: 'var(--color-notion-border)',
                opacity: 0.5
              }}
            >
              <Info size={12} className="flex-shrink-0 opacity-50" />
              Issue outdated — text has changed
            </div>
          </div>
        </div>
      )
    }

    const issueKey = getIssueKey(issue, index)
    const isSelected = selectedKey === issueKey
    const config = ISSUE_TYPES[issue.type] || ISSUE_TYPES.style
    const Icon = config.icon

    return (
      <div style={style}>
        <div className="px-3 py-[3px] h-full">
          <div
            className={`relative h-full rounded-lg overflow-hidden cursor-pointer transition-all duration-200 ease-out group/card ${isSelected ? 'ring-[1.5px] ring-stone-200/80 dark:ring-stone-700/60' : ''}`}
            style={{
              background: isSelected ? 'var(--color-notion-bg)' : 'var(--color-notion-surface)',
              border: '1px solid color-mix(in srgb, var(--color-notion-border) 60%, transparent)'
            }}
            onMouseEnter={(e) => {
              if (!isSelected) e.currentTarget.style.background = 'var(--color-notion-hover)'
            }}
            onMouseLeave={(e) => {
              if (!isSelected) e.currentTarget.style.background = 'var(--color-notion-surface)'
            }}
            onClick={() => onItemClick(issue, index)}
          >
            {/* Left accent strip */}
            <div
              className={`absolute top-0 left-0 w-[3px] h-full ${config.accent} transition-opacity duration-200 ${isSelected ? 'opacity-100' : 'opacity-40 group-hover/card:opacity-70'}`}
            />

            {/* Main content */}
            <div className="pl-4 pr-3.5 pt-2.5 pb-2.5">
              <div className="flex items-start gap-2.5">
                <div
                  className={`shrink-0 mt-[1px] flex items-center justify-center w-[22px] h-[22px] rounded-md ${config.iconBg} ${config.iconColor} transition-transform duration-200 ${isSelected ? 'scale-110' : 'scale-100'}`}
                >
                  <Icon size={12} strokeWidth={2.5} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-1.5">
                    <p
                      className="text-[13px] font-semibold leading-snug pr-1"
                      style={{ color: 'var(--color-notion-text)' }}
                    >
                      {issue.message}
                    </p>
                    <ChevronRight
                      size={12}
                      strokeWidth={2.5}
                      className={`shrink-0 mt-[3px] transition-all duration-200 ease-out ${isSelected ? 'rotate-90 text-stone-400 dark:text-stone-500' : 'text-stone-300 dark:text-stone-700 group-hover/card:text-stone-400'}`}
                    />
                  </div>
                  <div
                    className="mt-1.5 text-[11.5px] leading-relaxed break-words font-mono"
                    style={{ color: 'var(--color-notion-text-dim)' }}
                  >
                    <span className="opacity-30">…</span>
                    <span className="opacity-50">{issue.context?.before}</span>
                    <mark
                      className={`mx-0.5 inline-block rounded-[4px] px-1 py-[1px] no-underline font-semibold font-sans ${config.markBg} ${config.markText}`}
                    >
                      {issue.actual}
                    </mark>
                    <span className="opacity-50">{issue.context?.after}</span>
                    <span className="opacity-30">…</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Expanded panel */}
            {isSelected && (
              <div className="pl-4 pr-3.5 pb-3">
                <div
                  className="border-t pt-2.5 ml-[30px]"
                  style={{ borderColor: 'var(--color-notion-border)' }}
                >
                  {issue.expected && issue.expected.length > 0 && (
                    <div className="mb-2.5">
                      <div
                        className="text-[10px] uppercase tracking-[0.08em] font-bold mb-1.5 flex items-center gap-1.5"
                        style={{ color: 'var(--color-notion-text-dim)', opacity: 0.6 }}
                      >
                        <Sparkles size={9} /> Suggestions
                      </div>
                      <div className="space-y-1">
                        {issue.expected.map((suggestion, i) => (
                          <button
                            key={i}
                            onClick={(e) => {
                              e.stopPropagation()
                              if (onApplySuggestion) onApplySuggestion(issue, suggestion)
                            }}
                            className="flex items-center gap-2 w-full text-left px-2.5 py-[7px] text-[12.5px] font-medium rounded-md cursor-pointer transition-all duration-150 border group/sug"
                            style={{
                              color: 'var(--color-notion-text)',
                              background:
                                'color-mix(in srgb, var(--color-notion-bg) 50%, transparent)',
                              borderColor:
                                'color-mix(in srgb, var(--color-notion-border) 60%, transparent)'
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.background = 'var(--color-notion-hover)'
                              e.currentTarget.style.borderColor = 'var(--color-notion-border)'
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.background =
                                'color-mix(in srgb, var(--color-notion-bg) 50%, transparent)'
                              e.currentTarget.style.borderColor =
                                'color-mix(in srgb, var(--color-notion-border) 60%, transparent)'
                            }}
                          >
                            <span className="shrink-0 flex items-center justify-center w-[18px] h-[18px] rounded-md bg-emerald-50 dark:bg-emerald-900/20 group-hover/sug:bg-emerald-100 dark:group-hover/sug:bg-emerald-900/30 transition-colors duration-150">
                              <ArrowRight
                                size={10}
                                strokeWidth={2.5}
                                className="text-emerald-500 dark:text-emerald-400"
                              />
                            </span>
                            <span className="truncate">{suggestion}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-[2px] rounded-md text-[10px] font-bold uppercase tracking-wider ${config.badgeBg} ${config.badgeText}`}
                      >
                        <span className={`w-[4px] h-[4px] rounded-full ${config.dot}`} />
                        {issue.type}
                      </span>
                      <span
                        className="truncate"
                        style={{ color: 'var(--color-notion-text-dim)', opacity: 0.5 }}
                      >
                        {issue.source}
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          if (onIgnoreOnce) onIgnoreOnce(issue)
                        }}
                        className="flex items-center gap-1.5 px-2 py-1 rounded-md transition-all duration-150 group/ignore"
                        style={{ color: 'var(--color-notion-text-dim)', opacity: 0.6 }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.background = 'var(--color-notion-hover)'
                          e.currentTarget.style.opacity = '1'
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = 'transparent'
                          e.currentTarget.style.opacity = '0.6'
                        }}
                      >
                        <Slash
                          size={10}
                          strokeWidth={2.5}
                          className="group-hover/ignore:text-amber-500 transition-colors"
                        />
                        <span>Ignore Once</span>
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          if (onIgnoreAll) onIgnoreAll(issue)
                        }}
                        className="flex items-center gap-1.5 px-2 py-1 rounded-md transition-all duration-150 group/ignore"
                        style={{ color: 'var(--color-notion-text-dim)', opacity: 0.6 }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.background = 'var(--color-notion-hover)'
                          e.currentTarget.style.opacity = '1'
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = 'transparent'
                          e.currentTarget.style.opacity = '0.6'
                        }}
                      >
                        <Slash
                          size={10}
                          strokeWidth={2.5}
                          className="group-hover/ignore:text-red-500 transition-colors"
                        />
                        <span>Ignore All</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    )
  }
)
GrammarRow.displayName = 'GrammarRow'

GrammarRow.propTypes = {
  fullTextLength: PropTypes.number,
  index: PropTypes.number,
  issues: PropTypes.array,
  onApplySuggestion: PropTypes.func,
  onIgnoreAll: PropTypes.func,
  onIgnoreOnce: PropTypes.func,
  onItemClick: PropTypes.func,
  selectedKey: PropTypes.string,
  style: PropTypes.object
}

/* ─────────────────────────────────────────────────────────────────
   SPELL ROW
───────────────────────────────────────────────────────────────── */
const SpellRow = memo(
  ({
    index,
    style,
    errors,
    selectedKey,
    suggestions,
    loadingSuggestions,
    onItemClick,
    onSuggestionClick,
    onAddToDictionary,
    onIgnoreOnce,
    onIgnoreAll,
    fullTextLength
  }) => {
    const error = errors[index]
    if (!error) return null

    if (error.globalEnd > fullTextLength) {
      return (
        <div style={style} className="px-3 py-1.5">
          <div
            className="px-3 py-2.5 text-xs italic rounded-lg"
            style={{
              color: 'var(--color-notion-text-dim)',
              background: 'var(--color-notion-surface)',
              opacity: 0.6
            }}
          >
            (stale — text changed)
          </div>
        </div>
      )
    }

    const errorKey = getErrorKey(error)
    const isSelected = selectedKey === errorKey
    const { word, context } = error
    const visible = suggestions.slice(0, MAX_SUGG)

    return (
      <div style={style} className="px-3 py-1">
        <div
          className={`rounded-xl transition-all duration-200 cursor-pointer h-full ${isSelected ? 'ring-1 ring-red-200/60 dark:ring-red-800/40 shadow-sm' : 'ring-1 ring-gray-100 dark:ring-neutral-800 hover:ring-red-100 dark:hover:ring-red-900/30'}`}
          style={{
            background: isSelected ? 'var(--color-notion-bg)' : 'var(--color-notion-surface)'
          }}
          onMouseEnter={(e) => {
            if (!isSelected) e.currentTarget.style.background = 'var(--color-notion-hover)'
          }}
          onMouseLeave={(e) => {
            if (!isSelected) e.currentTarget.style.background = 'var(--color-notion-surface)'
          }}
          onClick={() => onItemClick(error)}
        >
          <div className="px-3.5 pt-3 pb-2.5">
            <div className="flex items-start gap-2.5">
              <span className="shrink-0 mt-0.5 inline-flex items-center justify-center w-5 h-5 rounded-md bg-red-50 dark:bg-red-900/20 text-[10px] font-bold text-red-500 dark:text-red-400 ring-1 ring-red-100 dark:ring-red-800/30">
                {index + 1}
              </span>
              <div
                className="text-[13px] leading-relaxed break-words min-w-0"
                style={{ color: 'var(--color-notion-text-dim)' }}
              >
                <span style={{ opacity: 0.7 }}>…{context.before}</span>
                <span className="mx-0.5 inline-block text-red-600 dark:text-red-400 font-semibold bg-red-50 dark:bg-red-900/25 rounded-md px-1.5 py-0.5 ring-1 ring-red-200/60 dark:ring-red-700/40">
                  {word}
                </span>
                <span style={{ opacity: 0.7 }}>{context.after}…</span>
              </div>
            </div>
          </div>

          {isSelected && (
            <div className="px-3.5 pb-3.5 pt-0.5">
              <div className="border-t pt-3" style={{ borderColor: 'var(--color-notion-border)' }}>
                {loadingSuggestions ? (
                  <div className="flex items-center gap-2.5 py-1.5 text-xs text-gray-400 dark:text-gray-500">
                    <Loader2 size={13} className="animate-spin text-red-400" />
                    Finding suggestions…
                  </div>
                ) : visible.length > 0 ? (
                  <div>
                    <div
                      className="text-[10px] uppercase tracking-wider font-semibold mb-1.5 px-1"
                      style={{ color: 'var(--color-notion-text-dim)' }}
                    >
                      Suggestions
                    </div>
                    {visible.map((s) => (
                      <button
                        key={s}
                        className="flex items-center gap-2.5 w-full text-left px-2.5 py-1.5 text-[13px] font-medium rounded-lg transition-all duration-150 group"
                        style={{ color: 'var(--color-notion-text)' }}
                        onMouseEnter={(e) =>
                          (e.currentTarget.style.background = 'var(--color-notion-hover)')
                        }
                        onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                        onClick={(e) => {
                          e.stopPropagation()
                          onSuggestionClick(error, s)
                        }}
                      >
                        <span className="shrink-0 flex items-center justify-center w-5 h-5 rounded-md bg-green-50 dark:bg-green-900/20 group-hover:bg-green-100 dark:group-hover:bg-green-900/30 transition-colors">
                          <Check
                            size={11}
                            strokeWidth={3}
                            className="text-green-500 dark:text-green-400"
                          />
                        </span>
                        <span className="truncate">{s}</span>
                      </button>
                    ))}
                    {suggestions.length > MAX_SUGG && (
                      <div className="text-[10px] text-gray-400 dark:text-gray-500 px-2.5 pt-1">
                        +{suggestions.length - MAX_SUGG} more
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center gap-2 py-1.5 text-xs text-gray-400 dark:text-gray-500 italic">
                    <AlertCircle size={12} className="shrink-0" />
                    No suggestions available
                  </div>
                )}

                <button
                  className="flex items-center gap-2.5 w-full text-left px-2.5 py-1.5 mt-1.5 text-xs rounded-lg transition-all duration-150"
                  style={{ color: 'var(--color-notion-text-dim)' }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'var(--color-notion-hover)'
                    e.currentTarget.style.color = 'var(--color-notion-text)'
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'transparent'
                    e.currentTarget.style.color = 'var(--color-notion-text-dim)'
                  }}
                  onClick={(e) => {
                    e.stopPropagation()
                    onAddToDictionary(word)
                  }}
                >
                  <span className="shrink-0 flex items-center justify-center w-5 h-5 rounded-md bg-gray-100 dark:bg-neutral-700/50 transition-colors">
                    <Plus size={11} strokeWidth={2.5} />
                  </span>
                  Add &quot;{word}&quot; to dictionary
                </button>
                <div className="flex gap-1.5 mt-0.5">
                  <button
                    className="flex-1 flex items-center justify-center gap-2 w-full text-center px-1.5 py-1.5 text-xs rounded-lg transition-all duration-150 group/ignore"
                    style={{ color: 'var(--color-notion-text-dim)' }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'var(--color-notion-hover)'
                      e.currentTarget.style.color = 'inherit'
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'transparent'
                      e.currentTarget.style.color = 'var(--color-notion-text-dim)'
                    }}
                    onClick={(e) => {
                      e.stopPropagation()
                      if (onIgnoreOnce) onIgnoreOnce(error)
                    }}
                  >
                    <Slash
                      size={10}
                      strokeWidth={2.5}
                      className="group-hover/ignore:text-amber-500 transition-colors"
                    />
                    Ignore Once
                  </button>
                  <button
                    className="flex-1 flex items-center justify-center gap-2 w-full text-center px-1.5 py-1.5 text-xs rounded-lg transition-all duration-150 group/ignore"
                    style={{ color: 'var(--color-notion-text-dim)' }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'var(--color-notion-hover)'
                      e.currentTarget.style.color = 'inherit'
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'transparent'
                      e.currentTarget.style.color = 'var(--color-notion-text-dim)'
                    }}
                    onClick={(e) => {
                      e.stopPropagation()
                      if (onIgnoreAll) onIgnoreAll(word)
                    }}
                  >
                    <Slash
                      size={10}
                      strokeWidth={2.5}
                      className="group-hover/ignore:text-red-500 transition-colors"
                    />
                    Ignore All
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    )
  }
)
SpellRow.displayName = 'SpellRow'

SpellRow.propTypes = {
  errors: PropTypes.array,
  fullTextLength: PropTypes.number,
  index: PropTypes.number,
  loadingSuggestions: PropTypes.bool,
  onAddToDictionary: PropTypes.func,
  onIgnoreAll: PropTypes.func,
  onIgnoreOnce: PropTypes.func,
  onItemClick: PropTypes.func,
  onSuggestionClick: PropTypes.func,
  selectedKey: PropTypes.string,
  style: PropTypes.object,
  suggestions: PropTypes.array
}

/* ─────────────────────────────────────────────────────────────────
   MAIN SIDEBAR
───────────────────────────────────────────────────────────────── */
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

  const isOverlayMode = windowWidth < 900

  /* ── Resize ── */
  const sidebarRef = useRef(null)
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
        const header = sidebarRef.current.querySelector('[data-wa-header]')
        const footer = sidebarRef.current.querySelector('[data-wa-footer]')
        const avail =
          sidebarRef.current.clientHeight -
          (header?.offsetHeight || 0) -
          (footer?.offsetHeight || 0)
        setListHeight(Math.max(avail, 200))
      }
    }
    update()
    const ro = new ResizeObserver(update)
    if (sidebarRef.current) ro.observe(sidebarRef.current)
    return () => ro.disconnect()
  }, [writingAssistantTab])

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
  }, [activeTabId])

  useEffect(() => {
    const handle = (e) => {
      const { issues, isLoading, fullText } = e.detail || {}
      setGrammarIssues((prev) => (!isLoading ? issues || [] : prev))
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
    setGrammarIssues((prev) => prev.filter((i) => i !== issue))
    window.dispatchEvent(
      new CustomEvent('grammar:applySuggestion', {
        detail: { start: issue.start, end: issue.end, replacement: suggestion }
      })
    )
  }, [])

  const getGrammarRowHeight = useCallback(
    (index) => {
      const issue = grammarIssues[index]
      if (!issue) return 96
      if (issue.end > grammarFullText.length) return 48
      if (grammarSelected !== getIssueKey(issue, index)) return 96
      const n = issue.expected?.length || 0
      return 96 + 24 + 28 + 12 + (n > 0 ? 24 + n * 38 : 0)
    },
    [grammarSelected, grammarIssues, grammarFullText.length]
  )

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
  const prevSpellLoadingRef = useRef(false)

  useEffect(() => {
    const unsub = spellCheckService.subscribe((docId, errors, loading) => {
      if (docId !== spellCheckService.activeDocumentId) return
      setSpellErrors(errors || [])
      setSpellLoading(loading)
      if (errors?.length > 0) {
        setSpellFullTextLen(Math.max(spellFullTextLen, errors[errors.length - 1].globalEnd + 100))
      }
    })
    return unsub
  }, []) // eslint-disable-line

  // Auto-select first error when load finishes
  useEffect(() => {
    const was = prevSpellLoadingRef.current
    prevSpellLoadingRef.current = spellLoading
    if (was && !spellLoading && spellErrors.length > 0 && !spellSelected) {
      const first = spellErrors[0]
      const key = getErrorKey(first)
      setSpellSelected(key)
      setSpellLoadingSugg(true)
      setSpellSuggestions([])
      spellCheckService
        .getSuggestions(first.word)
        .then((r) => setSpellSuggestions(r || []))
        .catch(() => setSpellSuggestions([]))
        .finally(() => setSpellLoadingSugg(false))
    }
  }, [spellLoading, spellErrors, spellSelected])

  // Reset list when selection/sugg change
  useEffect(() => {
    spellListRef.current?.resetAfterIndex?.(0, false)
  }, [spellSelected, spellSuggestions, spellLoadingSugg])

  const handleSpellClick = useCallback(
    async (error) => {
      const key = getErrorKey(error)
      if (spellSelected === key) {
        setSpellSelected(null)
        setSpellSuggestions([])
        return
      }
      setSpellSelected(key)
      window.dispatchEvent(
        new CustomEvent('spellcheck:scrollTo', {
          detail: { globalStart: error.globalStart, globalEnd: error.globalEnd, word: error.word }
        })
      )
      setSpellLoadingSugg(true)
      setSpellSuggestions([])
      try {
        setSpellSuggestions((await spellCheckService.getSuggestions(error.word)) || [])
      } catch {
        setSpellSuggestions([])
      } finally {
        setSpellLoadingSugg(false)
      }
    },
    [spellSelected]
  )

  const handleSpellSuggestion = useCallback((error, suggestion) => {
    setSpellErrors((prev) => prev.filter((e) => e !== error))
    window.dispatchEvent(
      new CustomEvent('spellcheck:replace', {
        detail: {
          globalStart: error.globalStart,
          globalEnd: error.globalEnd,
          replacement: suggestion,
          word: error.word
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

  const getSpellRowHeight = useCallback(
    (index) => {
      const err = spellErrors[index]
      if (!err || spellSelected !== getErrorKey(err)) return 66
      const base = 62,
        div = 20,
        addBtn = 42,
        ignoreBtn = 32,
        buf = 24
      if (spellLoadingSugg) return base + div + 36 + addBtn + ignoreBtn + buf
      const n = Math.min(spellSuggestions.length, MAX_SUGG)
      if (n === 0) return base + div + 34 + addBtn + ignoreBtn + buf
      const overflow = spellSuggestions.length > MAX_SUGG ? 22 : 0
      return base + div + 28 + n * 36 + overflow + addBtn + ignoreBtn + buf
    },
    [spellSelected, spellErrors, spellSuggestions, spellLoadingSugg]
  )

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
      <div className="flex-1 min-h-0">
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
            rowHeight={getGrammarRowHeight}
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
            rowHeight={getSpellRowHeight}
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
