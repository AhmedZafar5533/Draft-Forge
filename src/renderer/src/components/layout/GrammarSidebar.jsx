import React, { useState, useCallback, useEffect, useRef, memo, useMemo } from 'react'
import { List } from 'react-window'
import {
    AlertCircle,
    Info,
    X,
    Check,
    Loader2,
    ChevronRight,
    ArrowRight,
    Sparkles,
    SpellCheck,
    PanelRightClose
} from 'lucide-react'
import { useStore } from '../../store/store'

const getIssueKey = (issue, index) => `${issue.source}-${issue.start}-${index}`

/* ─── Issue type config ────────────────────────────────────────── */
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

/* ─── Issue Row ────────────────────────────────────────────────── */
const GrammarRow = memo(({
    index,
    style,
    issues,
    selectedKey,
    onItemClick,
    fullTextLength,
    onApplySuggestion,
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
                    className={`
            relative h-full rounded-lg overflow-hidden cursor-pointer
            transition-all duration-200 ease-out
            group/card
            ${isSelected
                            ? 'ring-[1.5px] ring-stone-200/80 dark:ring-stone-700/60'
                            : ''
                        }
          `}
                    style={{
                        background: isSelected
                            ? 'var(--color-notion-bg)'
                            : 'var(--color-notion-surface)',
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
                        className={`
              absolute top-0 left-0 w-[3px] h-full
              ${config.accent}
              transition-opacity duration-200
              ${isSelected ? 'opacity-100' : 'opacity-40 group-hover/card:opacity-70'}
            `}
                    />

                    {/* Main content */}
                    <div className="pl-4 pr-3.5 pt-2.5 pb-2.5">
                        <div className="flex items-start gap-2.5">
                            {/* Icon */}
                            <div className={`
                shrink-0 mt-[1px] flex items-center justify-center
                w-[22px] h-[22px] rounded-md
                ${config.iconBg} ${config.iconColor}
                transition-transform duration-200
                ${isSelected ? 'scale-110' : 'scale-100'}
              `}>
                                <Icon size={12} strokeWidth={2.5} />
                            </div>

                            <div className="min-w-0 flex-1">
                                {/* Message */}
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
                                        className={`
                      shrink-0 mt-[3px]
                      transition-all duration-200 ease-out
                      ${isSelected
                                                ? 'rotate-90 text-stone-400 dark:text-stone-500'
                                                : 'text-stone-300 dark:text-stone-700 group-hover/card:text-stone-400'
                                            }
                    `}
                                    />
                                </div>

                                {/* Context snippet */}
                                <div
                                    className="mt-1.5 text-[11.5px] leading-relaxed break-words font-mono"
                                    style={{ color: 'var(--color-notion-text-dim)' }}
                                >
                                    <span className="opacity-30">…</span>
                                    <span className="opacity-50">{issue.context?.before}</span>
                                    <mark className={`
                    mx-0.5 inline-block rounded-[4px] px-1 py-[1px]
                    no-underline font-semibold font-sans
                    ${config.markBg} ${config.markText}
                  `}>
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
                                {/* Suggestions */}
                                {issue.expected && issue.expected.length > 0 && (
                                    <div className="mb-2.5">
                                        <div className="text-[10px] uppercase tracking-[0.08em] font-bold mb-1.5 flex items-center gap-1.5"
                                            style={{ color: 'var(--color-notion-text-dim)', opacity: 0.6 }}
                                        >
                                            <Sparkles size={9} />
                                            Suggestions
                                        </div>
                                        <div className="space-y-1">
                                            {issue.expected.map((suggestion, i) => (
                                                <button
                                                    key={i}
                                                    onClick={(e) => {
                                                        e.stopPropagation()
                                                        if (onApplySuggestion) onApplySuggestion(issue, suggestion)
                                                    }}
                                                    className="
                            flex items-center gap-2 w-full text-left
                            px-2.5 py-[7px] text-[12.5px] font-medium
                            rounded-md cursor-pointer
                            transition-all duration-150
                            border
                            group/sug
                          "
                                                    style={{
                                                        color: 'var(--color-notion-text)',
                                                        background: 'color-mix(in srgb, var(--color-notion-bg) 50%, transparent)',
                                                        borderColor: 'color-mix(in srgb, var(--color-notion-border) 60%, transparent)'
                                                    }}
                                                    onMouseEnter={(e) => {
                                                        e.currentTarget.style.background = 'var(--color-notion-hover)'
                                                        e.currentTarget.style.borderColor = 'var(--color-notion-border)'
                                                    }}
                                                    onMouseLeave={(e) => {
                                                        e.currentTarget.style.background = 'color-mix(in srgb, var(--color-notion-bg) 50%, transparent)'
                                                        e.currentTarget.style.borderColor = 'color-mix(in srgb, var(--color-notion-border) 60%, transparent)'
                                                    }}
                                                >
                                                    <span className="
                            shrink-0 flex items-center justify-center
                            w-[18px] h-[18px] rounded-md
                            bg-emerald-50 dark:bg-emerald-900/20
                            group-hover/sug:bg-emerald-100 dark:group-hover/sug:bg-emerald-900/30
                            transition-colors duration-150
                          ">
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

                                {/* Meta */}
                                <div className="flex items-center gap-2 text-[10.5px]">
                                    <span className={`
                    inline-flex items-center gap-1
                    px-1.5 py-[2px] rounded-md
                    text-[10px] font-bold uppercase tracking-wider
                    ${config.badgeBg} ${config.badgeText}
                  `}>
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
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
})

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
            
            // Only update the issues list if we are NOT loading (meaning the scan is fresh)
            // or if we currently have no issues (initial state). This prevents old results
            // from being re-applied while the rescan is happening.
            setIssues(prev => {
                // ONLY update from the external event if the scan is finished (!loading).
                // This protects our optimistic local state (including removals) while a 
                // new scan is processing in the background.
                if (!loading) {
                    return newIssues || []
                }
                return prev // Keep the current list while loading
            })

            setIsLoading(!!loading)
            setFullText(text || '')
        }
        window.addEventListener('grammar:results', handleResults)
        return () => window.removeEventListener('grammar:results', handleResults)
    }, [])

    const issueCount = issues.length
    const [selectedKey, setSelectedKey] = useState(null)

    useEffect(() => {
        setSelectedKey(null)
    }, [activeTabId])

    const handleItemClick = useCallback((issue, index) => {
        const key = getIssueKey(issue, index)
        if (selectedKey === key) {
            setSelectedKey(null)
            return
        }
        setSelectedKey(key)
        window.dispatchEvent(new CustomEvent('grammar:scrollTo', {
            detail: { start: issue.start, end: issue.end }
        }))
    }, [selectedKey])

    const handleApplySuggestion = useCallback((issue, suggestion) => {
        // Optimistically remove the issue from the list to improve perceived speed
        setIssues(prev => prev.filter(i => i !== issue))

        window.dispatchEvent(new CustomEvent('grammar:applySuggestion', {
            detail: { start: issue.start, end: issue.end, replacement: suggestion }
        }))
    }, [])

    const containerRef = useRef(null)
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


    const getRowHeight = useCallback(
        (index) => {
            const issue = issues[index]
            if (!issue) return 96
            if (issue.end > fullText.length) return 48

            const isSelected = selectedKey === getIssueKey(issue, index)
            const collapsed = 96

            if (!isSelected) return collapsed

            const hasSuggestions = issue.expected && issue.expected.length > 0
            const suggestionCount = hasSuggestions ? issue.expected.length : 0

            let expandedExtra = 24 + 28 + 12
            if (hasSuggestions) {
                expandedExtra += 24 + (suggestionCount * 38)
            }

            return collapsed + expandedExtra
        },
        [selectedKey, issues, fullText.length]
    )

    const grammarCount = issues.filter(i => i.type === 'grammar').length
    const styleCount = issues.filter(i => i.type === 'style').length

    const rowProps = useMemo(() => ({
        issues,
        selectedKey,
        onItemClick: handleItemClick,
        onApplySuggestion: handleApplySuggestion,
        fullTextLength: fullText.length,
    }), [issues, selectedKey, handleItemClick, handleApplySuggestion, fullText.length])

    if (!isGrammarSidebarOpen) return null

    return (
        <div
            ref={sidebarRef}
            className="h-full flex flex-col border-l relative"
            style={{
                width: isOverlayMode ? 320 : rightSidebarWidth,
                ...(isOverlayMode ? { position: 'fixed', right: 0, top: '32px', height: 'calc(100vh - 32px)', zIndex: 50 } : {}),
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
                            ${isResizing
                                ? 'bg-blue-500/60 scale-y-100'
                                : 'bg-transparent group-hover/resize:bg-blue-400/40 scale-y-75 group-hover/resize:scale-y-100'
                            }
                        `}
                    />
                </div>
            )}
            {/* ── Header ── */}
            <div data-grammar-header className="shrink-0">
                <div
                    className="flex items-center justify-between px-4 pt-4 pb-3"
                    style={{ borderBottom: '1px solid var(--color-notion-border)' }}
                >
                    <div className="flex items-center gap-2.5">
                        <div className="
              w-6 h-6 rounded-md flex items-center justify-center
              bg-amber-50 dark:bg-amber-900/20
            ">
                            <SpellCheck size={13} className="text-amber-500 dark:text-amber-400" />
                        </div>
                        <div>
                            <h2
                                className="text-[13px] font-semibold leading-tight"
                                style={{ color: 'var(--color-notion-text)' }}
                            >
                                Writing Check
                            </h2>
                            <p className="text-[10px] mt-0.5 leading-tight" style={{ color: 'var(--color-notion-text-dim)' }}>
                                {isLoading
                                    ? 'Analyzing…'
                                    : issueCount > 0
                                        ? `${issueCount} issue${issueCount !== 1 ? 's' : ''} found`
                                        : 'No issues'
                                }
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-1">
                        {isLoading && (
                            <div className="p-1">
                                <Loader2 size={14} className="animate-spin text-amber-400 dark:text-amber-500" />
                            </div>
                        )}
                        <button
                            onClick={closeGrammarSidebar}
                            className="
                p-1.5 rounded-md cursor-pointer
                text-stone-400 hover:text-stone-600
                dark:text-stone-500 dark:hover:text-stone-300
                hover:bg-stone-100 dark:hover:bg-stone-800
                transition-colors duration-150
              "
                            aria-label="Close grammar sidebar"
                        >
                            <PanelRightClose size={15} />
                        </button>
                    </div>
                </div>

                {/* Summary badges */}
                {issueCount > 0 && !isLoading && (
                    <div
                        className="flex items-center gap-2 px-4 py-2"
                        style={{ borderBottom: '1px solid var(--color-notion-border)' }}
                    >
                        {grammarCount > 0 && (
                            <span className="
                inline-flex items-center gap-1.5
                text-[11px] font-semibold
                text-amber-600 dark:text-amber-400
                bg-amber-50 dark:bg-amber-900/15
                px-2 py-[3px] rounded-md
              ">
                                <span className="w-[5px] h-[5px] rounded-full bg-amber-400 dark:bg-amber-500" />
                                {grammarCount} grammar
                            </span>
                        )}
                        {styleCount > 0 && (
                            <span className="
                inline-flex items-center gap-1.5
                text-[11px] font-semibold
                text-blue-600 dark:text-blue-400
                bg-blue-50 dark:bg-blue-900/15
                px-2 py-[3px] rounded-md
              ">
                                <span className="w-[5px] h-[5px] rounded-full bg-blue-400 dark:bg-blue-500" />
                                {styleCount} style
                            </span>
                        )}
                    </div>
                )}
            </div>

            {/* ── Content ── */}
            <div className="flex-1 min-h-0">
                {isLoading && issues.length === 0 ? (
                    /* Loading state */
                    <div className="h-full flex flex-col items-center justify-center pb-12">
                        <div className="
              w-14 h-14 rounded-2xl mb-4
              flex items-center justify-center
              bg-amber-50/80 dark:bg-amber-900/15
              border border-amber-100/60 dark:border-amber-800/20
            ">
                            <Loader2 size={22} strokeWidth={1.5} className="animate-spin text-amber-400 dark:text-amber-500" />
                        </div>
                        <p
                            className="text-[13px] font-medium mb-1"
                            style={{ color: 'var(--color-notion-text-dim)' }}
                        >
                            Analyzing your writing
                        </p>
                        <p className="text-[11px] text-stone-400 dark:text-stone-600">
                            Checking grammar & style…
                        </p>

                        {/* Animated skeleton cards */}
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
                ) : issues.length === 0 ? (
                    /* All clear state */
                    <div className="h-full flex flex-col items-center justify-center pb-12">
                        <div className="
              w-14 h-14 rounded-2xl mb-4
              flex items-center justify-center
              bg-emerald-50/80 dark:bg-emerald-900/15
              border border-emerald-100/60 dark:border-emerald-800/20
            ">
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
                            No grammar or style issues found in your text
                        </p>
                    </div>
                ) : (
                    /* Issue list */
                    <List
                        listRef={listRef}
                        style={{ height: listHeight }}
                        rowCount={issues.length}
                        rowHeight={getRowHeight}
                        rowComponent={GrammarRow}
                        rowProps={rowProps}
                        overscanCount={5}
                    />
                )}
            </div>

            {/* ── Footer ── */}
            {issues.length > 0 && (
                <div
                    data-grammar-footer
                    className="shrink-0 px-4 py-2.5"
                    style={{ borderTop: '1px solid var(--color-notion-border)' }}
                >
                    <div
                        className="flex items-center gap-2 text-[10.5px]"
                        style={{ color: 'var(--color-notion-text-dim)', opacity: 0.6 }}
                    >
                        <div className="w-1 h-1 rounded-full bg-amber-400/70 dark:bg-amber-500/50" />
                        <span>Click to highlight · Apply suggestions directly</span>
                    </div>
                </div>
            )}
        </div>
    )
}

export default GrammarSidebar