import React, { useState, useEffect, useRef } from 'react'
import { Search, FileText, ChevronRight, ChevronDown, Loader2, X } from 'lucide-react'
import { useStore } from '../../store/store'

const SearchSidebar = () => {
    const isSearchSidebarOpen = useStore((state) => state.isSearchSidebarOpen)
    const closeSearchSidebar = useStore((state) => state.closeSearchSidebar)
    const setProjectSearchResults = useStore((state) => state.setProjectSearchResults)
    const projectSearchResults = useStore((state) => state.projectSearchResults)
    const isSearching = useStore((state) => state.isSearching)
    const setSearching = useStore((state) => state.setSearching)
    const setSearchTarget = useStore((state) => state.setSearchTarget)

    const [query, setQuery] = useState('')
    const inputRef = useRef(null)

    // Focus input on open
    useEffect(() => {
        if (isSearchSidebarOpen) {
            setTimeout(() => inputRef.current?.focus(), 100)
        }
    }, [isSearchSidebarOpen])

    const handleSearch = async (e) => {
        const val = e.target.value
        setQuery(val)

        if (val.length < 2) {
            setProjectSearchResults([])
            return
        }
    }

    // Debounced search effect
    useEffect(() => {
        const timer = setTimeout(async () => {
            if (query.length >= 2) {
                setSearching(true)
                try {
                    const results = await window.api.project.search({ query })
                    setProjectSearchResults(results)
                } catch (err) {
                    console.error("Search failed", err)
                } finally {
                    // Only turn off searching if query hasn't changed (race condition check not needed as much with 
                    // effect cleanup but good for UI stability)
                    setSearching(false)
                }
            } else {
                setSearching(false)
            }
        }, 500)

        return () => clearTimeout(timer)
    }, [query])

    const handleResultClick = (fileId, matchIndex) => {
        const state = useStore.getState()

        // Open tab if not already open
        if (!state.openTabs.includes(fileId)) {
            state.addOpenTab(fileId)
        } else {
            state.setActiveTabId(fileId)
            // Ensure it's selected in the tree for context
            useStore.setState({ selectedItemId: fileId })
        }

        // Trigger navigation
        setSearchTarget({
            fileId,
            query,
            index: matchIndex,
            length: query.length,
            timestamp: Date.now()
        })
    }

    return (
        <div
            className="h-full flex flex-col border-l w-80 shadow-xl"
            style={{
                background: 'var(--color-notion-sidebar)',
                borderLeftColor: 'var(--color-notion-border)'
            }}
        >
            {/* Header */}
            <div className="p-4 border-b flex flex-col gap-3" style={{ background: 'var(--color-notion-sidebar)', borderBottomColor: 'var(--color-notion-border)' }}>
                <div className="flex items-center justify-between">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-stone-500">Search</h2>
                    <button onClick={closeSearchSidebar} className="text-stone-400 hover:text-stone-600 dark:hover:text-stone-200">
                        <X size={16} />
                    </button>
                </div>

                <div className="relative">
                    <Search className="absolute left-2.5 top-2.5 text-stone-400" size={14} />
                    <input
                        ref={inputRef}
                        type="text"
                        value={query}
                        onChange={handleSearch}
                        className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border outline-none focus:ring-2 ring-blue-500/20 transition-all"
                        style={{
                            background: 'var(--color-notion-bg)',
                            borderColor: 'var(--color-notion-border)',
                            color: 'var(--color-notion-text)'
                        }}
                        placeholder="Search workspace..."
                    />
                    <Search
                        size={14}
                        className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        style={{ color: 'var(--color-notion-text-dim)' }}
                    />
                    {isSearching && (
                        <div className="absolute right-2.5 top-2.5">
                            <Loader2 className="animate-spin text-stone-400" size={14} />
                        </div>
                    )}
                </div>

                {projectSearchResults.length > 0 && (
                    <div className="text-xs text-stone-500">
                        {projectSearchResults.reduce((acc, curr) => acc + curr.matches.length, 0)} results in {projectSearchResults.length} files
                    </div>
                )}
            </div>

            {/* Results List */}
            <div className="flex-1 overflow-y-auto">
                {projectSearchResults.length === 0 && query.length >= 2 && !isSearching ? (
                    <div className="p-8 text-center text-stone-400 text-sm">
                        No results found
                    </div>
                ) : (
                    <div className="py-2">
                        {projectSearchResults.map((fileResult) => (
                            <FileResult
                                key={fileResult.fileId}
                                result={fileResult}
                                onResultClick={handleResultClick}
                            />
                        ))}
                    </div>
                )}
            </div>
        </div>
    )
}

const FileResult = ({ result, onResultClick }) => {
    const [expanded, setExpanded] = useState(true)

    return (
        <div>
            <div
                className="flex items-center gap-1 px-2 py-1 hover:bg-stone-200 dark:hover:bg-stone-800 cursor-pointer select-none group"
                onClick={() => setExpanded(!expanded)}
            >
                <button className="text-stone-400 group-hover:text-stone-600 dark:group-hover:text-stone-300">
                    {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </button>
                <FileText size={14} className="text-stone-400" />
                <span className="text-sm font-medium text-stone-700 dark:text-stone-300 truncate">
                    {result.name}
                </span>
                <span className="ml-auto text-xs text-stone-400 bg-stone-200 dark:bg-stone-700 px-1.5 rounded-full">
                    {result.matches.length}
                </span>
            </div>

            {expanded && (
                <div className="ml-6 border-l border-stone-200 dark:border-stone-700 pl-2 mt-1 mb-2 space-y-1">
                    {result.matches.map((match, idx) => {
                        // Highlight logic
                        const query = (useStore.getState().searchTarget?.query || '').toLowerCase()
                        const parts = match.snippet.split(new RegExp(`(${query})`, 'gi'))

                        return (
                            <div
                                key={idx}
                                className="text-xs text-stone-500 dark:text-stone-400 cursor-pointer hover:bg-stone-100 dark:hover:bg-stone-800/50 p-1.5 rounded block font-mono break-all"
                                onClick={() => onResultClick(result.fileId, match.index)}
                                title={`Match at index ${match.index}`}
                            >
                                {parts.map((part, i) =>
                                    part.toLowerCase() === query ? (
                                        <span key={i} className="bg-yellow-200 dark:bg-yellow-900/50 text-stone-900 dark:text-stone-100 font-semibold px-0.5 rounded">
                                            {part}
                                        </span>
                                    ) : (
                                        <span key={i}>{part}</span>
                                    )
                                )}
                            </div>
                        )
                    })}
                </div>
            )}
        </div>
    )
}

export default SearchSidebar
