import React, { useState, useEffect, useRef, useCallback } from 'react'
import {
    Search,
    FileText,
    ChevronRight,
    Loader2,
    X,
    PanelRightClose,
    SearchX,
    Sparkles
} from 'lucide-react'
import { useStore } from '../../store/store'

/* ─── Match Snippet ────────────────────────────────────────────── */
const HighlightedSnippet = React.memo(({ snippet, query }) => {
    if (!query) return <span>{snippet}</span>

    const parts = snippet.split(new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'))

    return (
        <>
            {parts.map((part, i) =>
                part.toLowerCase() === query.toLowerCase() ? (
                    <mark
                        key={i}
                        className="
              bg-amber-100/80 dark:bg-amber-900/30
              text-amber-800 dark:text-amber-200
              font-semibold
              rounded-[3px] px-[2px] py-[1px]
              ring-1 ring-amber-200/50 dark:ring-amber-700/30
            "
                        style={{ textDecoration: 'none' }}
                    >
                        {part}
                    </mark>
                ) : (
                    <span key={i}>{part}</span>
                )
            )}
        </>
    )
})

/* ─── Single Match Row ─────────────────────────────────────────── */
const MatchRow = React.memo(({ match, query, index, onClick }) => {
    return (
        <button
            onClick={() => onClick(index)}
            className="
        w-full text-left
        px-2.5 py-2
        text-[12px] leading-relaxed
        rounded-md
        cursor-pointer
        transition-all duration-150
        group/match
        border border-transparent
      "
            style={{ color: 'var(--color-notion-text-dim)' }}
            onMouseEnter={(e) => {
                e.currentTarget.style.background = 'var(--color-notion-hover)'
                e.currentTarget.style.borderColor = 'color-mix(in srgb, var(--color-notion-border) 40%, transparent)'
            }}
            onMouseLeave={(e) => {
                e.currentTarget.style.background = 'transparent'
                e.currentTarget.style.borderColor = 'transparent'
            }}
        >
            <span className="font-mono text-[11.5px] break-words">
                <span className="opacity-30">…</span>
                <HighlightedSnippet snippet={match.snippet} query={query} />
                <span className="opacity-30">…</span>
            </span>
        </button>
    )
})

/* ─── File Result Group ────────────────────────────────────────── */
const FileResult = React.memo(({ result, query, onResultClick }) => {
    const [expanded, setExpanded] = useState(true)
    const matchCount = result.matches.length

    return (
        <div className="mb-1">
            {/* File header */}
            <div
                className="
          flex items-center gap-1.5
          px-3 py-[6px] mx-1.5
          rounded-md
          cursor-pointer select-none
          transition-colors duration-150
          group/file
        "
                onClick={() => setExpanded(!expanded)}
                style={{ color: 'var(--color-notion-text)' }}
                onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--color-notion-hover)' }}
                onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent' }}
            >
                {/* Chevron */}
                <ChevronRight
                    size={12}
                    strokeWidth={2.5}
                    className="
            flex-shrink-0
            text-stone-300 dark:text-stone-600
            group-hover/file:text-stone-400 dark:group-hover/file:text-stone-500
            transition-all duration-150 ease-out
          "
                    style={{ transform: expanded ? 'rotate(90deg)' : 'rotate(0deg)' }}
                />

                {/* File icon */}
                <FileText
                    size={13}
                    strokeWidth={1.5}
                    className="flex-shrink-0 text-stone-400 dark:text-stone-500"
                />

                {/* File name */}
                <span className="text-[13px] font-medium truncate flex-1 min-w-0">
                    {result.name}
                </span>

                {/* Match count badge */}
                <span className="
          flex-shrink-0
          text-[10px] font-bold tabular-nums
          px-1.5 py-[1px] rounded-md
          bg-stone-100 dark:bg-stone-800
          text-stone-400 dark:text-stone-500
        ">
                    {matchCount}
                </span>
            </div>

            {/* Matches */}
            <div
                className="overflow-hidden transition-all duration-200 ease-out"
                style={{
                    maxHeight: expanded ? `${matchCount * 60 + 16}px` : '0px',
                    opacity: expanded ? 1 : 0
                }}
            >
                <div className="ml-5 mr-2 pl-3 py-1 space-y-0.5 relative">
                    {/* Vertical connector line */}
                    <div
                        className="absolute left-0 top-1 bottom-1 w-px"
                        style={{ background: 'color-mix(in srgb, var(--color-notion-border) 50%, transparent)' }}
                    />

                    {result.matches.map((match, idx) => (
                        <MatchRow
                            key={idx}
                            match={match}
                            query={query}
                            index={match.index}
                            onClick={(matchIndex) => onResultClick(result.fileId, matchIndex)}
                        />
                    ))}
                </div>
            </div>
        </div>
    )
})

/* ─── Search Sidebar ───────────────────────────────────────────── */
const SearchSidebar = () => {
    const {
        isSearchSidebarOpen,
        closeSearchSidebar,
        setProjectSearchResults,
        projectSearchResults,
        isSearching,
        setSearching,
        setSearchTarget,
        rightSidebarWidth,
        setRightSidebarWidth,
        windowWidth
    } = useStore()

    const [query, setQuery] = useState('')
    const [isFocused, setIsFocused] = useState(false)
    const inputRef = useRef(null)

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

    // Focus input on open
    useEffect(() => {
        if (isSearchSidebarOpen) {
            setTimeout(() => inputRef.current?.focus(), 100)
        }
    }, [isSearchSidebarOpen])

    const handleSearch = useCallback((e) => {
        const val = e.target.value
        setQuery(val)
        if (val.length < 2) {
            setProjectSearchResults([])
        }
    }, [setProjectSearchResults])

    const clearSearch = useCallback(() => {
        setQuery('')
        setProjectSearchResults([])
        inputRef.current?.focus()
    }, [setProjectSearchResults])

    // Debounced search
    useEffect(() => {
        const timer = setTimeout(async () => {
            if (query.length >= 2) {
                setSearching(true)
                try {
                    const results = await window.api.project.search({ query })
                    setProjectSearchResults(results)
                } catch (err) {
                    console.error('Search failed', err)
                } finally {
                    setSearching(false)
                }
            } else {
                setSearching(false)
            }
        }, 400)
        return () => clearTimeout(timer)
    }, [query, setSearching, setProjectSearchResults])

    const handleResultClick = useCallback((fileId, matchIndex) => {
        const state = useStore.getState()
        if (!state.openTabs.includes(fileId)) {
            state.addOpenTab(fileId)
        } else {
            state.setActiveTabId(fileId)
            useStore.setState({ selectedItemId: fileId })
        }
        setSearchTarget({
            fileId,
            query,
            index: matchIndex,
            length: query.length,
            timestamp: Date.now()
        })
    }, [query, setSearchTarget])

    const totalMatches = projectSearchResults.reduce(
        (acc, curr) => acc + curr.matches.length,
        0
    )

    if (!isSearchSidebarOpen) return null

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
            <div
                className="flex-shrink-0"
                style={{ borderBottom: '1px solid var(--color-notion-border)' }}
            >
                {/* Title row */}
                <div className="flex items-center justify-between px-4 pt-4 pb-2.5">
                    <div className="flex items-center gap-2.5">
                        <div className="
              w-6 h-6 rounded-md flex items-center justify-center
              bg-stone-100 dark:bg-stone-800
            ">
                            <Search size={12} strokeWidth={2.5} className="text-stone-500 dark:text-stone-400" />
                        </div>
                        <div>
                            <h2
                                className="text-[13px] font-semibold leading-tight"
                                style={{ color: 'var(--color-notion-text)' }}
                            >
                                Search
                            </h2>
                            <p
                                className="text-[10px] mt-0.5 leading-tight"
                                style={{ color: 'var(--color-notion-text-dim)' }}
                            >
                                {query.length >= 2
                                    ? isSearching
                                        ? 'Searching…'
                                        : totalMatches > 0
                                            ? `${totalMatches} result${totalMatches !== 1 ? 's' : ''} in ${projectSearchResults.length} file${projectSearchResults.length !== 1 ? 's' : ''}`
                                            : 'No results'
                                    : 'Find across all files'
                                }
                            </p>
                        </div>
                    </div>

                    <button
                        onClick={closeSearchSidebar}
                        className="
              p-1.5 rounded-md cursor-pointer
              text-stone-400 hover:text-stone-600
              dark:text-stone-500 dark:hover:text-stone-300
              hover:bg-stone-100 dark:hover:bg-stone-800
              transition-colors duration-150
            "
                        aria-label="Close search"
                    >
                        <PanelRightClose size={15} />
                    </button>
                </div>

                {/* Search input */}
                <div className="px-3 pb-3">
                    <div
                        className={`
              relative flex items-center
              rounded-lg border
              transition-all duration-200
              ${isFocused
                                ? 'ring-[1.5px] ring-blue-500/20 dark:ring-blue-400/15 border-blue-300/50 dark:border-blue-600/30'
                                : ''
                            }
            `}
                        style={{
                            background: 'var(--color-notion-bg)',
                            borderColor: isFocused ? undefined : 'var(--color-notion-border)'
                        }}
                    >
                        <Search
                            size={13}
                            strokeWidth={2}
                            className="absolute left-2.5 pointer-events-none flex-shrink-0"
                            style={{ color: isFocused ? 'var(--color-notion-text)' : 'var(--color-notion-text-dim)', opacity: isFocused ? 0.7 : 0.4 }}
                        />

                        <input
                            ref={inputRef}
                            type="text"
                            value={query}
                            onChange={handleSearch}
                            onFocus={() => setIsFocused(true)}
                            onBlur={() => setIsFocused(false)}
                            className="
                w-full pl-8 pr-8 py-2
                text-[13px]
                bg-transparent
                outline-none
                placeholder:text-stone-300 dark:placeholder:text-stone-600
              "
                            style={{ color: 'var(--color-notion-text)' }}
                            placeholder="Search workspace…"
                            spellCheck={false}
                        />

                        {/* Right side: spinner or clear */}
                        <div className="absolute right-2 flex items-center">
                            {isSearching ? (
                                <Loader2
                                    size={13}
                                    className="animate-spin text-stone-400 dark:text-stone-500"
                                />
                            ) : query.length > 0 ? (
                                <button
                                    onClick={clearSearch}
                                    className="
                    p-0.5 rounded cursor-pointer
                    text-stone-300 dark:text-stone-600
                    hover:text-stone-500 dark:hover:text-stone-400
                    hover:bg-stone-100 dark:hover:bg-stone-800
                    transition-colors duration-150
                  "
                                >
                                    <X size={12} strokeWidth={2} />
                                </button>
                            ) : null}
                        </div>
                    </div>

                    {/* Keyboard hint */}
                    {query.length === 0 && (
                        <div
                            className="flex items-center gap-1.5 mt-2 px-0.5"
                            style={{ color: 'var(--color-notion-text-dim)', opacity: 0.4 }}
                        >
                            <span className="text-[10px]">Min 2 characters to search</span>
                        </div>
                    )}
                </div>
            </div>

            {/* ── Results ── */}
            <div
                className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden"
                style={{
                    scrollbarWidth: 'thin',
                    scrollbarColor: 'color-mix(in srgb, var(--color-notion-text-dim) 15%, transparent) transparent'
                }}
            >
                {/* Empty state: not searched yet */}
                {query.length < 2 && !isSearching && (
                    <div className="flex flex-col items-center justify-center h-full pb-16 opacity-50">
                        <div className="
              w-14 h-14 rounded-2xl mb-4
              flex items-center justify-center
              bg-stone-100/80 dark:bg-stone-800/50
              border border-stone-200/50 dark:border-stone-700/30
            ">
                            <Search
                                size={22}
                                strokeWidth={1.5}
                                className="text-stone-300 dark:text-stone-600"
                            />
                        </div>
                        <p
                            className="text-[13px] font-medium mb-1"
                            style={{ color: 'var(--color-notion-text-dim)' }}
                        >
                            Search your project
                        </p>
                        <p className="text-[11px] text-stone-400 dark:text-stone-600 text-center max-w-[180px] leading-relaxed">
                            Find text across all documents in your workspace
                        </p>
                    </div>
                )}

                {/* Loading skeleton */}
                {isSearching && projectSearchResults.length === 0 && (
                    <div className="px-3 py-4 space-y-3">
                        {[1, 2, 3].map((i) => (
                            <div key={i} className="space-y-1.5">
                                <div
                                    className="h-5 rounded-md animate-pulse w-3/4"
                                    style={{
                                        background: 'var(--color-notion-hover)',
                                        animationDelay: `${i * 100}ms`
                                    }}
                                />
                                <div
                                    className="h-4 rounded-md animate-pulse w-full ml-5"
                                    style={{
                                        background: 'var(--color-notion-hover)',
                                        animationDelay: `${i * 100 + 50}ms`
                                    }}
                                />
                                <div
                                    className="h-4 rounded-md animate-pulse w-5/6 ml-5"
                                    style={{
                                        background: 'var(--color-notion-hover)',
                                        animationDelay: `${i * 100 + 100}ms`
                                    }}
                                />
                            </div>
                        ))}
                    </div>
                )}

                {/* No results */}
                {projectSearchResults.length === 0 && query.length >= 2 && !isSearching && (
                    <div className="flex flex-col items-center justify-center h-full pb-16 opacity-50">
                        <div className="
              w-14 h-14 rounded-2xl mb-4
              flex items-center justify-center
              bg-stone-100/80 dark:bg-stone-800/50
              border border-stone-200/50 dark:border-stone-700/30
            ">
                            <SearchX
                                size={22}
                                strokeWidth={1.5}
                                className="text-stone-300 dark:text-stone-600"
                            />
                        </div>
                        <p
                            className="text-[13px] font-medium mb-1"
                            style={{ color: 'var(--color-notion-text-dim)' }}
                        >
                            No matches found
                        </p>
                        <p className="text-[11px] text-stone-400 dark:text-stone-600 text-center max-w-[180px] leading-relaxed">
                            Try different keywords or check your spelling
                        </p>
                    </div>
                )}

                {/* Results list */}
                {projectSearchResults.length > 0 && (
                    <div className="py-2">
                        {projectSearchResults.map((fileResult) => (
                            <FileResult
                                key={fileResult.fileId}
                                result={fileResult}
                                query={query}
                                onResultClick={handleResultClick}
                            />
                        ))}
                    </div>
                )}
            </div>

            {/* ── Footer ── */}
            {projectSearchResults.length > 0 && (
                <div
                    className="flex-shrink-0 px-4 py-2.5"
                    style={{ borderTop: '1px solid var(--color-notion-border)' }}
                >
                    <div
                        className="flex items-center gap-2 text-[10.5px]"
                        style={{ color: 'var(--color-notion-text-dim)', opacity: 0.5 }}
                    >
                        <div className="w-1 h-1 rounded-full bg-blue-400/60 dark:bg-blue-500/40 flex-shrink-0" />
                        <span>Click a match to navigate to it</span>
                    </div>
                </div>
            )}
        </div>
    )
}

export default SearchSidebar