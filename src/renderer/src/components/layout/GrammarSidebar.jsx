import React, { useState, useCallback, useEffect, useRef, memo } from 'react'
import { List } from 'react-window'
import { AlertCircle, Info, X, Check, Loader2, BookOpen, ChevronRight, ArrowRight, Sparkles } from 'lucide-react'
import { useStore } from '../../store/store'
import useGrammarCheck from '../../hooks/useGrammarCheck'

const getIssueKey = (issue, index) => `${issue.source}-${issue.start}-${index}`

const GrammarRow = memo(({
    index,
    style,
    issues,
    selectedKey,
    onItemClick,
    fullTextLength,
}) => {
    const issue = issues[index]
    if (!issue) return null

    // Stale issue check
    if (issue.end > fullTextLength) {
        return (
            <div style={style}>
                <div className="mx-3 my-1 px-4 py-3 text-xs italic rounded-xl border border-dashed"
                    style={{
                        color: 'var(--color-notion-text-dim)',
                        background: 'var(--color-notion-surface)',
                        borderColor: 'var(--color-notion-border)'
                    }}
                >
                    Issue outdated — text has changed
                </div>
            </div>
        )
    }

    const issueKey = getIssueKey(issue, index)
    const isSelected = selectedKey === issueKey
    const isGrammar = issue.type === 'grammar'
    const Icon = isGrammar ? AlertCircle : Info

    return (
        <div style={style}>
            <div className="px-3 py-[3px] h-full">
                <div
                    className={`
                        h-full rounded-xl overflow-hidden cursor-pointer
                        transition-all duration-200 ease-out
                        border
                        ${isSelected
                            ? isGrammar
                                ? 'shadow-md shadow-amber-50 dark:shadow-black/20'
                                : 'shadow-md shadow-blue-50 dark:shadow-black/20'
                            : 'hover:shadow-sm'
                        }
                    `}
                    style={{
                        background: isSelected ? 'var(--color-notion-bg)' : 'var(--color-notion-surface)',
                        borderColor: isSelected
                            ? (isGrammar ? 'var(--color-notion-border)' : 'var(--color-notion-border)')
                            : 'var(--color-notion-border)'
                    }}
                    onMouseEnter={(e) => { if (!isSelected) e.currentTarget.style.background = 'var(--color-notion-hover)' }}
                    onMouseLeave={(e) => { if (!isSelected) e.currentTarget.style.background = 'var(--color-notion-surface)' }}
                    onClick={() => onItemClick(issue, index)}
                >
                    {/* Top accent line */}
                    <div className={`h-[2px] ${isGrammar
                        ? 'bg-gradient-to-r from-amber-300 via-amber-400 to-orange-300 dark:from-amber-500 dark:via-amber-500 dark:to-orange-500'
                        : 'bg-gradient-to-r from-blue-300 via-blue-400 to-indigo-300 dark:from-blue-500 dark:via-blue-500 dark:to-indigo-500'
                        } ${isSelected ? 'opacity-100' : 'opacity-40'} transition-opacity duration-200`}
                    />

                    <div className="px-3.5 pt-2.5 pb-2.5">
                        <div className="flex items-start gap-2.5">
                            {/* Icon */}
                            <div className={`
                                shrink-0 mt-[1px] flex items-center justify-center w-6 h-6 rounded-lg
                                ${isGrammar
                                    ? 'bg-amber-50 dark:bg-amber-900/20 text-amber-500 dark:text-amber-400'
                                    : 'bg-blue-50 dark:bg-blue-900/20 text-blue-500 dark:text-blue-400'
                                }
                            `}>
                                <Icon size={13} strokeWidth={2.5} />
                            </div>

                            <div className="min-w-0 flex-1">
                                {/* Message + chevron */}
                                <div className="flex items-start justify-between gap-1.5">
                                    <p className="text-[13px] font-semibold leading-snug pr-1" style={{ color: 'var(--color-notion-text)' }}>
                                        {issue.message}
                                    </p>
                                    <ChevronRight
                                        size={13}
                                        strokeWidth={2}
                                        className={`shrink-0 mt-[3px] text-gray-300 dark:text-gray-600 transition-transform duration-200 ${isSelected ? 'rotate-90' : ''}`}
                                    />
                                </div>

                                {/* Context */}
                                <div className="mt-1.5 text-[11.5px] leading-relaxed break-words" style={{ color: 'var(--color-notion-text-dim)' }}>
                                    <span style={{ opacity: 0.5 }}>…</span>
                                    <span style={{ opacity: 0.7 }}>{issue.context?.before}</span>
                                    <mark className={`
                                        mx-0.5 inline-block rounded px-1 py-[1px] no-underline font-semibold
                                        ${isGrammar
                                            ? 'bg-amber-100/70 dark:bg-amber-900/25 text-amber-700 dark:text-amber-300'
                                            : 'bg-blue-100/70 dark:bg-blue-900/25 text-blue-700 dark:text-blue-300'
                                        }
                                    `}>
                                        {issue.actual}
                                    </mark>
                                    <span style={{ opacity: 0.7 }}>{issue.context?.after}</span>
                                    <span style={{ opacity: 0.5 }}>…</span>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Expanded */}
                    {isSelected && (
                        <div className="px-3.5 pb-3.5">
                            <div className="border-t pt-3 ml-[34px]" style={{ borderColor: 'var(--color-notion-border)' }}>
                                {/* Suggestions */}
                                {issue.expected && issue.expected.length > 0 && (
                                    <div className="mb-3">
                                        <div className="text-[10px] uppercase tracking-widest font-bold text-gray-400 dark:text-gray-500 mb-2 flex items-center gap-1.5">
                                            <Sparkles size={10} className="text-gray-300 dark:text-gray-600" />
                                            Suggestions
                                        </div>
                                        <div className="space-y-1.5">
                                            {issue.expected.map((suggestion, i) => (
                                                <div
                                                    key={i}
                                                    className="
                                                        flex items-center gap-2 w-full text-left
                                                        px-2.5 py-2 text-[13px] font-medium
                                                        text-gray-700 dark:text-gray-200
                                                        bg-emerald-50/50 dark:bg-emerald-900/10
                                                        hover:bg-emerald-100/60 dark:hover:bg-emerald-900/20
                                                        rounded-lg transition-colors duration-150 group
                                                        border border-emerald-100/60 dark:border-emerald-800/20
                                                    "
                                                >
                                                    <span className="shrink-0 flex items-center justify-center w-5 h-5 rounded-md bg-emerald-100 dark:bg-emerald-900/30 group-hover:bg-emerald-200/70 dark:group-hover:bg-emerald-800/40 transition-colors">
                                                        <ArrowRight size={10} strokeWidth={2.5} className="text-emerald-600 dark:text-emerald-400" />
                                                    </span>
                                                    <span className="truncate">{suggestion}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {/* Meta */}
                                <div className="flex items-center gap-2 text-[11px]">
                                    <span className={`
                                        px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider
                                        ${isGrammar
                                            ? 'bg-amber-50 dark:bg-amber-900/15 text-amber-500 dark:text-amber-400'
                                            : 'bg-blue-50 dark:bg-blue-900/15 text-blue-500 dark:text-blue-400'
                                        }
                                    `}>
                                        {issue.type}
                                    </span>
                                    <span className="text-gray-300 dark:text-gray-600">·</span>
                                    <span className="text-gray-400 dark:text-gray-500 truncate">{issue.source}</span>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
})

const GrammarSidebar = () => {
    const isGrammarSidebarOpen = useStore(useCallback((s) => s.isGrammarSidebarOpen, []))
    const closeGrammarSidebar = useStore(useCallback((s) => s.closeGrammarSidebar, []))
    const activeTabId = useStore(useCallback((s) => s.activeTabId, []))
    const activeItem = useStore(useCallback((s) => s.activeTabId ? s.items[s.activeTabId] : null, []))

    const [fullText, setFullText] = useState('')

    useEffect(() => {
        if (!isGrammarSidebarOpen || !activeItem?.content) {
            setFullText('')
            return
        }

        // Parse JSON content to text, matching editor structure exactly.
        // - Textblocks (p, h1, codeBlock): join children with ''
        // - Containers (doc, list, quote): join children with '\n'
        // - Leaf blocks (hr, image): ignore (return null)
        const TEXTBLOCKS = new Set(['paragraph', 'heading', 'codeBlock', 'title', 'subheading'])

        const extractText = (node) => {
            if (!node) return null
            if (typeof node === 'string') return node
            if (node.text) return node.text
            if (node.type === 'hardBreak') return '\n'

            // Handle nodes with no content
            if (!node.content || !Array.isArray(node.content) || node.content.length === 0) {
                // If it's a textblock type (even empty), return empty string to preserve the block existence
                if (TEXTBLOCKS.has(node.type)) return ''
                // If it's a non-textblock leaf (HR, image), ignore it (return null)
                return null
            }

            // Recursively transform children
            const childTexts = node.content.map(extractText).filter(t => t !== null)

            // Determine if this node is a textblock (inline content) or container (block content)
            // Heuristic: check if the first child is text/break or another block
            const firstChild = node.content[0]
            const isTextContainer = firstChild.type === 'text' || firstChild.type === 'hardBreak'

            if (isTextContainer) {
                return childTexts.join('')
            } else {
                return childTexts.join('\n')
            }
        }

        const text = extractText(activeItem.content)
        setFullText(text || '')
    }, [activeItem?.content, isGrammarSidebarOpen])

    const { issues, isLoading, issueCount } = useGrammarCheck(fullText)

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

    const containerRef = useRef(null)
    const listRef = useRef(null)
    const [listHeight, setListHeight] = useState(500)

    useEffect(() => {
        const updateHeight = () => {
            if (containerRef.current) {
                // Measure actual available space
                const container = containerRef.current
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
        if (containerRef.current) ro.observe(containerRef.current)

        return () => ro.disconnect()
    }, [issueCount, issues.length])

    const getRowHeight = useCallback(
        (index) => {
            const issue = issues[index]
            if (!issue) return 96

            // Stale
            if (issue.end > fullText.length) return 56

            const isSelected = selectedKey === getIssueKey(issue, index)

            // Collapsed: accent(2) + padTop(10) + content(~56) + padBot(10) + outerPad(6) = ~84
            // But message can wrap, so give more room
            const collapsed = 100

            if (!isSelected) return collapsed

            // Expanded extra:
            // separator + padding top = 24
            // suggestions label = 28
            // each suggestion = 42 (36 + 6 spacing)
            // meta row = 28
            // padding bottom = 14
            const hasSuggestions = issue.expected && issue.expected.length > 0
            const suggestionCount = hasSuggestions ? issue.expected.length : 0

            let expandedExtra = 24 + 28 + 14 // separator + meta + bottom
            if (hasSuggestions) {
                expandedExtra += 28 + (suggestionCount * 42)
            }

            return collapsed + expandedExtra
        },
        [selectedKey, issues, fullText.length]
    )

    const grammarCount = issues.filter(i => i.type === 'grammar').length
    const styleCount = issues.filter(i => i.type === 'style').length

    const rowProps = {
        issues,
        selectedKey,
        onItemClick: handleItemClick,
        fullTextLength: fullText.length,
    }

    if (!isGrammarSidebarOpen) return null

    return (
        <div
            ref={containerRef}
            className="w-80 h-full flex flex-col border-l"
            style={{
                background: 'var(--color-notion-sidebar)',
                borderLeftColor: 'var(--color-notion-border)'
            }}
        >
            {/* Header */}
            <div data-grammar-header className="shrink-0">
                <div className="flex items-center justify-between px-4 py-3 border-b" style={{ background: 'var(--color-notion-sidebar)', borderBottomColor: 'var(--color-notion-border)' }}>
                    <div className="flex items-center gap-2">
                        <BookOpen size={18} className="text-amber-500 dark:text-amber-400" />
                        <span className="text-sm font-semibold" style={{ color: 'var(--color-notion-text)' }}>Style & Grammar</span>
                        {issueCount > 0 && (
                            <span className="text-xs bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 px-2 py-0.5 rounded-full font-medium">
                                {issueCount}
                            </span>
                        )}
                        {isLoading && (
                            <Loader2 size={14} className="animate-spin text-amber-400 dark:text-amber-500" />
                        )}
                    </div>
                    <button
                        onClick={closeGrammarSidebar}
                        className="p-1.5 rounded-lg transition-colors cursor-pointer"
                        style={{ color: 'var(--color-notion-text-dim)' }}
                        onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'var(--color-notion-hover)'; e.currentTarget.style.color = 'var(--color-notion-text)'; }}
                        onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = 'var(--color-notion-text-dim)'; }}
                        title="Close"
                    >
                        <X size={16} />
                    </button>
                </div>

                {/* Summary badges */}
                {issueCount > 0 && (
                    <div className="flex items-center gap-2 px-4 py-2 border-b" style={{ background: 'var(--color-notion-surface)', borderBottomColor: 'var(--color-notion-border)' }}>
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/15 px-2.5 py-1 rounded-lg">
                            <AlertCircle size={11} />
                            {grammarCount} grammar
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/15 px-2.5 py-1 rounded-lg">
                            <Info size={11} />
                            {styleCount} style
                        </span>
                    </div>
                )}
            </div>

            {/* Content */}
            <div className="flex-1 min-h-0">
                {isLoading && issues.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-gray-400 dark:text-gray-500">
                        <div className="w-14 h-14 rounded-2xl bg-amber-50 dark:bg-amber-900/10 flex items-center justify-center mb-3">
                            <Loader2 size={24} className="animate-spin text-amber-400" />
                        </div>
                        <span className="text-sm font-medium text-gray-500 dark:text-gray-400">Analyzing your writing…</span>
                        <span className="text-xs mt-1 text-gray-400 dark:text-gray-500">Checking style & grammar</span>
                    </div>
                ) : issues.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-gray-400 dark:text-gray-500 px-4 text-center">
                        <div className="w-14 h-14 rounded-2xl bg-green-50 dark:bg-green-900/15 flex items-center justify-center mb-3 ring-1 ring-green-100 dark:ring-green-800/30">
                            <Check size={26} strokeWidth={2.5} className="text-green-500 dark:text-green-400" />
                        </div>
                        <span className="text-sm font-medium text-gray-600 dark:text-gray-300">No issues found</span>
                        <span className="text-xs mt-1">Your writing looks great!</span>
                    </div>
                ) : (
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

            {/* Footer */}
            {issues.length > 0 && (
                <div data-grammar-footer className="shrink-0 px-4 py-2 border-t" style={{ background: 'var(--color-notion-sidebar)', borderColor: 'var(--color-notion-border)' }}>
                    <div className="flex items-center gap-2 text-[11px] text-gray-400 dark:text-gray-500">
                        <div className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                        <span>Click an issue to highlight in editor</span>
                    </div>
                </div>
            )}
        </div>
    )
}

export default GrammarSidebar