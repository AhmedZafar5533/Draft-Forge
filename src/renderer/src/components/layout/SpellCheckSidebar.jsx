import React, { useState, useCallback, useEffect, useRef, memo, useMemo } from 'react'
import { List } from 'react-window'
import { SpellCheck, X, RefreshCw, Check, Plus, Loader2, AlertCircle } from 'lucide-react'
import { useStore } from '../../store/store'
import spellCheckService from '../../services/SpellCheckService'

const getErrorKey = (error) => `${error.word}-${error.globalStart}`

const MAX_VISIBLE_SUGGESTIONS = 6

const SpellCheckRow = memo(({
    index,
    style,
    errors,
    selectedKey,
    suggestions,
    loadingSuggestions,
    onItemClick,
    onSuggestionClick,
    onAddToDictionary,
    fullTextLength,
}) => {
    const error = errors[index]
    if (!error) return null

    // Stale error check
    if (error.globalEnd > fullTextLength) {
        return (
            <div style={style} className="px-3 py-1.5">
                <div className="px-3 py-2.5 text-xs text-gray-400 dark:text-gray-500 italic rounded-lg bg-gray-50 dark:bg-neutral-800/50">
                    (stale error — text changed)
                </div>
            </div>
        )
    }

    const errorKey = getErrorKey(error)
    const isSelected = selectedKey === errorKey
    const { word, context } = error
    const visibleSuggestions = suggestions.slice(0, MAX_VISIBLE_SUGGESTIONS)

    return (
        <div style={style} className="px-3 py-1">
            <div
                className={`rounded-xl transition-all duration-200 cursor-pointer h-full ${isSelected
                    ? 'shadow-md shadow-gray-200/60 dark:shadow-black/30 ring-1 ring-gray-200/80 dark:ring-neutral-700/80'
                    : 'hover:shadow-sm ring-1 ring-gray-100 dark:ring-neutral-800 hover:ring-gray-200 dark:hover:ring-neutral-700'
                    }`}
                style={{
                    background: isSelected ? 'var(--color-notion-bg)' : 'var(--color-notion-surface)',
                    borderColor: 'var(--color-notion-border)'
                }}
                onMouseEnter={(e) => { if (!isSelected) e.currentTarget.style.background = 'var(--color-notion-hover)'; }}
                onMouseLeave={(e) => { if (!isSelected) e.currentTarget.style.background = 'var(--color-notion-surface)'; }}
                onClick={() => onItemClick(error)}
            >
                <div className="px-3.5 pt-3 pb-2.5">
                    <div className="flex items-start gap-2.5">
                        <span className="shrink-0 mt-0.5 inline-flex items-center justify-center w-5 h-5 rounded-md bg-red-50 dark:bg-red-900/20 text-[10px] font-bold text-red-500 dark:text-red-400 ring-1 ring-red-100 dark:ring-red-800/30">
                            {index + 1}
                        </span>
                        <div className="text-[13px] leading-relaxed break-words min-w-0" style={{ color: 'var(--color-notion-text-dim)' }}>
                            <span style={{ opacity: 0.7 }}>…{context.before}</span>
                            <span className="relative mx-0.5 inline-block">
                                <span className="text-red-600 dark:text-red-400 font-semibold bg-red-50 dark:bg-red-900/25 rounded-md px-1.5 py-0.5 ring-1 ring-red-200/60 dark:ring-red-700/40">
                                    {word}
                                </span>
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
                                    <Loader2 size={13} className="animate-spin text-blue-400" />
                                    <span>Finding suggestions…</span>
                                </div>
                            ) : visibleSuggestions.length > 0 ? (
                                <div>
                                    <div className="text-[10px] uppercase tracking-wider font-semibold mb-1.5 px-1" style={{ color: 'var(--color-notion-text-dim)' }}>
                                        Suggestions
                                    </div>
                                    {visibleSuggestions.map((suggestion) => (
                                        <button
                                            key={suggestion}
                                            className="flex items-center gap-2.5 w-full text-left px-2.5 py-1.5 text-[13px] font-medium rounded-lg transition-all duration-150 group"
                                            style={{ color: 'var(--color-notion-text)' }}
                                            onMouseEnter={(e) => e.currentTarget.style.background = 'var(--color-notion-hover)'}
                                            onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                                            onClick={(e) => {
                                                e.stopPropagation()
                                                onSuggestionClick(error, suggestion)
                                            }}
                                        >
                                            <span className="shrink-0 flex items-center justify-center w-5 h-5 rounded-md bg-green-50 dark:bg-green-900/20 group-hover:bg-green-100 dark:group-hover:bg-green-900/30 transition-colors">
                                                <Check size={11} strokeWidth={3} className="text-green-500 dark:text-green-400" />
                                            </span>
                                            <span className="truncate">{suggestion}</span>
                                        </button>
                                    ))}
                                    {suggestions.length > MAX_VISIBLE_SUGGESTIONS && (
                                        <div className="text-[10px] text-gray-400 dark:text-gray-500 px-2.5 pt-1">
                                            +{suggestions.length - MAX_VISIBLE_SUGGESTIONS} more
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
                                className="flex items-center gap-2.5 w-full text-left px-2.5 py-1.5 mt-1.5 text-xs rounded-lg transition-all duration-150 group"
                                style={{ color: 'var(--color-notion-text-dim)' }}
                                onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--color-notion-hover)'; e.currentTarget.style.color = 'var(--color-notion-text)'; }}
                                onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--color-notion-text-dim)'; }}
                                onClick={(e) => {
                                    e.stopPropagation()
                                    onAddToDictionary(word)
                                }}
                            >
                                <span className="shrink-0 flex items-center justify-center w-5 h-5 rounded-md bg-gray-100 dark:bg-neutral-700/50 group-hover:bg-blue-100 dark:group-hover:bg-blue-900/30 transition-colors">
                                    <Plus size={11} strokeWidth={2.5} className="group-hover:text-blue-500" />
                                </span>
                                Add "{word}" to dictionary
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    )
})

const SpellCheckSidebar = () => {
    const {
        isSpellCheckSidebarOpen,
        closeSpellCheckSidebar,
        rightSidebarWidth,
        setRightSidebarWidth,
        windowWidth
    } = useStore()

    // Subscribe to SpellCheckService (read-only)
    const [errors, setErrors] = useState([])
    const [isLoading, setIsLoading] = useState(false)
    const [fullTextLength, setFullTextLength] = useState(0)

    const [selectedKey, setSelectedKey] = useState(null)
    const [suggestions, setSuggestions] = useState([])
    const [loadingSuggestions, setLoadingSuggestions] = useState(false)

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

    // Subscribe to service updates
    useEffect(() => {
        const handleUpdate = (documentId, newErrors, loading) => {
            // CRITICAL FIX: Ignore updates for background documents
            if (documentId !== spellCheckService.activeDocumentId) return

            setErrors(newErrors || [])
            setIsLoading(loading)
            // Estimate text length from last error position
            if (newErrors && newErrors.length > 0) {
                const lastError = newErrors[newErrors.length - 1]
                setFullTextLength(Math.max(fullTextLength, lastError.globalEnd + 100))
            }
        }

        // Subscribe immediately emits current state to the callback
        const unsubscribe = spellCheckService.subscribe(handleUpdate)

        return unsubscribe
    }, [])

    // Auto-select first error when loading completes
    const prevLoadingRef = useRef(false)

    useEffect(() => {
        const wasLoading = prevLoadingRef.current
        prevLoadingRef.current = isLoading

        if (wasLoading && !isLoading && errors.length > 0 && !selectedKey) {
            const firstError = errors[0]
            const key = getErrorKey(firstError)
            setSelectedKey(key)
            setLoadingSuggestions(true)
            setSuggestions([])
            spellCheckService.getSuggestions(firstError.word)
                .then(result => setSuggestions(result || []))
                .catch(() => setSuggestions([]))
                .finally(() => setLoadingSuggestions(false))
        }
    }, [isLoading, errors, selectedKey])

    const handleItemClick = useCallback(async (error) => {
        const key = getErrorKey(error)
        if (selectedKey === key) {
            setSelectedKey(null)
            setSuggestions([])
            return
        }
        setSelectedKey(key)

        // Navigate editor to this error
        window.dispatchEvent(new CustomEvent('spellcheck:scrollTo', {
            detail: { globalStart: error.globalStart, globalEnd: error.globalEnd, word: error.word }
        }))

        setLoadingSuggestions(true)
        setSuggestions([])
        try {
            const result = await spellCheckService.getSuggestions(error.word)
            setSuggestions(result || [])
        } catch (err) {
            console.error('[SpellCheckSidebar] Failed to get suggestions:', err)
            setSuggestions([])
        } finally {
            setLoadingSuggestions(false)
        }
    }, [selectedKey])

    const handleSuggestionClick = useCallback((error, suggestion) => {
        setErrors(prev => prev.filter(e => e !== error))
        window.dispatchEvent(new CustomEvent('spellcheck:replace', {
            detail: {
                globalStart: error.globalStart,
                globalEnd: error.globalEnd,
                replacement: suggestion,
                word: error.word
            }
        }))
        setSelectedKey(null)
        setSuggestions([])
    }, [])

    const handleAddToDictionary = useCallback(async (word) => {
        setErrors(prev => prev.filter(e => e.word !== word))
        try {
            // Use service to add word (filters errors without rescan)
            await spellCheckService.addWordToDictionary(word)
        } catch (err) {
            console.error('[SpellCheckSidebar] Failed to add word:', err)
        } finally {
            setSelectedKey(null)
            setSuggestions([])
        }
    }, [])

    const handleRefresh = useCallback(() => {
        spellCheckService.refreshDocument()
    }, [])

    const containerRef = useRef(null)
    const listRef = useRef(null)
    const [listHeight, setListHeight] = useState(500)

    useEffect(() => {
        const updateHeight = () => {
            if (sidebarRef.current) {
                const height = sidebarRef.current.clientHeight - 92
                setListHeight(Math.max(height, 200))
            }
        }
        updateHeight()
        window.addEventListener('resize', updateHeight)
        return () => window.removeEventListener('resize', updateHeight)
    }, [])

    // Force react-window to re-measure rows when selection or suggestions change
    useEffect(() => {
        if (listRef.current) {
            listRef.current.resetAfterIndex?.(0, false)
        }
    }, [selectedKey, suggestions, loadingSuggestions])

    const getRowHeight = useCallback(
        (index) => {
            const error = errors[index]
            if (error && selectedKey === getErrorKey(error)) {
                const base = 62
                const divider = 20
                const addBtn = 42
                const buffer = 24

                if (loadingSuggestions) {
                    return base + divider + 36 + addBtn + buffer
                }

                const count = Math.min(suggestions.length, MAX_VISIBLE_SUGGESTIONS)

                if (count === 0) {
                    return base + divider + 34 + addBtn + buffer
                }

                const labelHeight = 28
                const perSuggestion = 36
                const overflow = suggestions.length > MAX_VISIBLE_SUGGESTIONS ? 22 : 0
                const suggestionsBlock = labelHeight + count * perSuggestion + overflow

                return base + divider + suggestionsBlock + addBtn + buffer
            }
            return 66
        },
        [selectedKey, errors, suggestions, loadingSuggestions]
    )

    const rowProps = useMemo(() => ({
        errors,
        selectedKey,
        suggestions,
        loadingSuggestions,
        onItemClick: handleItemClick,
        onSuggestionClick: handleSuggestionClick,
        onAddToDictionary: handleAddToDictionary,
        fullTextLength,
    }), [errors, selectedKey, suggestions, loadingSuggestions, handleItemClick, handleSuggestionClick, handleAddToDictionary, fullTextLength])

    if (!isSpellCheckSidebarOpen) return null

    return (
        <div
            ref={sidebarRef}
            className="w-80 h-full flex flex-col border-l shadow-xl shadow-gray-200/50 dark:shadow-black/30 relative"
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
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b shrink-0" style={{ background: 'var(--color-notion-sidebar)', borderBottomColor: 'var(--color-notion-border)' }}>
                <div className="flex items-center gap-2">
                    <SpellCheck size={18} className="text-gray-500 dark:text-gray-400" />
                    <span className="text-sm font-semibold" style={{ color: 'var(--color-notion-text)' }}>Spelling</span>
                    {errors.length > 0 && (
                        <span className="text-xs bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 px-2 py-0.5 rounded-full font-medium">
                            {errors.length}
                        </span>
                    )}
                </div>
                <div className="flex items-center gap-1">
                    <button
                        onClick={handleRefresh}
                        className="p-1.5 rounded-lg transition-colors"
                        style={{ color: 'var(--color-notion-text-dim)' }}
                        onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--color-notion-hover)'}
                        onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                        title="Refresh"
                    >
                        <RefreshCw size={16} className={isLoading ? 'animate-spin' : ''} />
                    </button>
                    <button
                        onClick={closeSpellCheckSidebar}
                        className="p-1.5 rounded-lg transition-colors"
                        style={{ color: 'var(--color-notion-text-dim)' }}
                        onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--color-notion-hover)'}
                        onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                        title="Close"
                    >
                        <X size={16} />
                    </button>
                </div>
            </div>

            {/* Content */}
            <div className="flex-1 min-h-0">
                {isLoading && errors.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-gray-400 dark:text-gray-500">
                        <Loader2 size={24} className="animate-spin mb-2" />
                        <span className="text-sm">Checking spelling...</span>
                    </div>
                ) : errors.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-gray-400 dark:text-gray-500 px-4 text-center">
                        <div className="w-14 h-14 rounded-2xl bg-green-50 dark:bg-green-900/15 flex items-center justify-center mb-3 ring-1 ring-green-100 dark:ring-green-800/30">
                            <Check size={26} strokeWidth={2.5} className="text-green-500 dark:text-green-400" />
                        </div>
                        <span className="text-sm font-medium text-gray-600 dark:text-gray-300">No spelling errors found</span>
                        <span className="text-xs mt-1">Your document looks great!</span>
                    </div>
                ) : (
                    <List
                        listRef={listRef}
                        style={{ height: listHeight }}
                        rowCount={errors.length}
                        rowHeight={getRowHeight}
                        rowComponent={SpellCheckRow}
                        rowProps={rowProps}
                        overscanCount={5}
                    />
                )}
            </div>

            {/* Footer */}
            {errors.length > 0 && (
                <div className="px-4 py-2 border-t shrink-0" style={{ background: 'var(--color-notion-sidebar)', borderTopColor: 'var(--color-notion-border)' }}>
                    <div className="flex items-center gap-2 text-xs text-gray-400">
                        <AlertCircle size={12} />
                        <span>Click an error to see suggestions</span>
                    </div>
                </div>
            )}
        </div>
    )
}

export default SpellCheckSidebar