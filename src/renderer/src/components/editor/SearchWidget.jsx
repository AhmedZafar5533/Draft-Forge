
import React, { useEffect, useState, useRef } from 'react'
import { Search, ArrowUp, ArrowDown, X } from 'lucide-react'
import { useStore } from '../../store/store'

const SearchWidget = ({ editor, style }) => {
    const [searchTerm, setSearchTerm] = useState('')
    const [isMounted, setIsMounted] = useState(false) // Controls mounting
    const [isVisible, setIsVisible] = useState(false) // Controls opacity/transform
    const [matchCount, setMatchCount] = useState({ current: 0, total: 0 })
    const inputRef = useRef(null)

    const activeSnapshot = useStore((state) => state.activeSnapshot)
    const shouldClearOnClose = useRef(true)
    const wasOpenBeforeSnapshot = useRef(false)

    // Initialize searchTerm from editor storage if exists
    useEffect(() => {
        if (editor && editor.storage.search?.searchTerm) {
            setSearchTerm(editor.storage.search.searchTerm)
        }
    }, [editor, isMounted])

    const [replaceTerm, setReplaceTerm] = useState('')
    const [isReplaceVisible, setIsReplaceVisible] = useState(false)

    // Handle Open/Close Logic
    const openSearch = () => {
        setIsMounted(true)
        shouldClearOnClose.current = true
        // Small delay to allow mount before transitioning in
        requestAnimationFrame(() => {
            setIsVisible(true)
            // Focus after animation starts
            setTimeout(() => inputRef.current?.focus(), 100)
        })
    }

    const closeSearch = (suspended = false) => {
        shouldClearOnClose.current = !suspended
        setIsVisible(false) // Trigger exit animation
        setIsReplaceVisible(false)
    }

    // Handle Snapshot View Toggle
    useEffect(() => {
        if (activeSnapshot) {
            if (isVisible) {
                wasOpenBeforeSnapshot.current = true
                closeSearch(true) // Suspend
            }
        } else {
            if (wasOpenBeforeSnapshot.current) {
                openSearch()
                wasOpenBeforeSnapshot.current = false
            }
        }
    }, [activeSnapshot])

    // Handle Transition End
    const onTransitionEnd = () => {
        if (!isVisible) {
            setIsMounted(false) // Unmount after animation

            if (shouldClearOnClose.current) {
                setSearchTerm('')
                setReplaceTerm('')
                if (editor) {
                    editor.commands.clearSearch()
                    editor.commands.focus()
                }
            }
        }
    }

    // Bind Shortcuts
    useEffect(() => {
        const handleKeyDown = (e) => {
            const isCtrlF = (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'f'
            const isAltF = e.altKey && !e.shiftKey && e.key.toLowerCase() === 'f'
            const isCtrlH = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'h' // Replace shortcut

            if (isCtrlF || isAltF) {
                e.preventDefault()
                e.stopPropagation()
                // Toggle Logic
                if (isVisible && !isReplaceVisible) {
                    closeSearch()
                    editor?.commands.focus()
                } else {
                    openSearch()
                    // If opening via Ctrl+F, ensure replace is closed or kept? Usually Ctrl+F implies find only.
                    // But if it was already open, maybe just focus input.
                    // For now, let's keep it simple.
                }
            }

            if (isCtrlH) {
                e.preventDefault()
                e.stopPropagation()
                openSearch()
                setIsReplaceVisible(true)
                // Focus replace input?
            }

            if (e.key === 'Escape') {
                closeSearch()
                editor?.commands.focus()
            }
        }

        window.addEventListener('keydown', handleKeyDown, true)
        return () => window.removeEventListener('keydown', handleKeyDown, true)
    }, [isVisible, isReplaceVisible, editor]) // Add dependencies

    // Sync with Editor Storage
    useEffect(() => {
        if (!editor) return

        const updateMatchCount = () => {
            const storage = editor.storage.search
            if (storage) {
                setMatchCount({
                    current: storage.currentIndex + 1,
                    total: storage.results.length
                })
            }
        }

        updateMatchCount()
        editor.on('transaction', updateMatchCount)
        return () => editor.off('transaction', updateMatchCount)
    }, [editor])

    const updateSearch = (term) => {
        setSearchTerm(term)
        editor?.commands.setSearchTerm(term)
    }

    const findNext = () => editor?.commands.findNext()
    const findPrev = () => editor?.commands.findPrevious()
    const replace = () => {
        editor?.commands.replace(replaceTerm)
        findNext() // Move to next match after replace
    }
    const replaceAll = () => editor?.commands.replaceAll(replaceTerm)

    if (!isMounted) return null

    return (
        <div
            className={`
                absolute top-14 z-50
                flex flex-col gap-2
                bg-white dark:bg-[#202124]
                shadow-[0_1px_3px_0_rgba(60,64,67,0.3),0_4px_8px_3px_rgba(60,64,67,0.15)]
                rounded-[12px] p-1.5
                border border-transparent dark:border-stone-700
                transition-all duration-300 ease-in-out origin-top-right
                ${isVisible ? 'opacity-100 scale-100 translate-y-0' : 'opacity-0 scale-95 -translate-y-4'}
            `}
            style={{ right: '1.5rem', ...style }}
            onTransitionEnd={onTransitionEnd}
            onClick={(e) => e.stopPropagation()} // Prevent focus stealing
        >
            {/* Find Row */}
            <div className="flex items-center gap-2 px-1">
                <button
                    onClick={() => setIsReplaceVisible(!isReplaceVisible)}
                    className={`p-1 rounded-sm hover:bg-stone-100 dark:hover:bg-stone-700 transition-colors ${isReplaceVisible ? 'bg-stone-100 dark:bg-stone-700' : ''}`}
                    title="Toggle Replace"
                >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`transition-transform duration-200 ${isReplaceVisible ? 'rotate-90' : 'rotate-0'}`}>
                        <polyline points="9 18 15 12 9 6"></polyline>
                    </svg>
                </button>

                <input
                    ref={inputRef}
                    type="text"
                    value={searchTerm}
                    onChange={(e) => updateSearch(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                            if (e.shiftKey) findPrev()
                            else findNext()
                        }
                    }}
                    placeholder="Find"
                    className="
                        bg-transparent border-none outline-none 
                        text-[13px] w-32
                        text-stone-800 dark:text-stone-200 
                        placeholder-stone-500 dark:placeholder-stone-400
                    "
                />

                <div className="flex items-center gap-0.5 border-l border-stone-300 dark:border-stone-600 pl-2">
                    {(matchCount.total > 0 || searchTerm) && (
                        <span className="text-[10px] text-stone-500 whitespace-nowrap min-w-[3rem] text-center select-none">
                            {matchCount.current} / {matchCount.total}
                        </span>
                    )}

                    <button
                        onClick={findPrev}
                        className="p-1 hover:bg-stone-100 dark:hover:bg-stone-700 rounded-md text-stone-600 dark:text-stone-400 transition-colors"
                        title="Previous match (Shift+Enter)"
                    >
                        <ArrowUp size={14} />
                    </button>

                    <button
                        onClick={findNext}
                        className="p-1 hover:bg-stone-100 dark:hover:bg-stone-700 rounded-md text-stone-600 dark:text-stone-400 transition-colors"
                        title="Next match (Enter)"
                    >
                        <ArrowDown size={14} />
                    </button>

                    <button
                        onClick={closeSearch}
                        className="p-1 ml-0.5 hover:bg-stone-100 dark:hover:bg-stone-700 rounded-md text-stone-500 transition-colors"
                    >
                        <X size={14} />
                    </button>
                </div>
            </div>

            {/* Replace Row */}
            {isReplaceVisible && (
                <div className="flex items-center gap-2 px-1 pb-0.5 animate-in fade-in slide-in-from-top-1 duration-200">
                    <div className="w-[18px]"></div> {/* Spacer for chevron alignment */}
                    <input
                        type="text"
                        value={replaceTerm}
                        onChange={(e) => setReplaceTerm(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                                replace()
                            }
                        }}
                        placeholder="Replace"
                        className="
                            bg-transparent border-none outline-none 
                            text-[13px] w-32
                            text-stone-800 dark:text-stone-200 
                            placeholder-stone-500 dark:placeholder-stone-400
                        "
                    />
                    <div className="flex items-center gap-1 border-l border-stone-300 dark:border-stone-600 pl-2">
                        <button
                            onClick={replace}
                            className="p-1 hover:bg-stone-100 dark:hover:bg-stone-700 rounded-md text-stone-600 dark:text-stone-400 transition-colors"
                            title="Replace (Enter)"
                        >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"></path></svg>
                        </button>
                        <button
                            onClick={replaceAll}
                            className="p-1 hover:bg-stone-100 dark:hover:bg-stone-700 rounded-md text-stone-600 dark:text-stone-400 transition-colors"
                            title="Replace All"
                        >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="4 14 10 14 10 20"></polyline><polyline points="20 10 14 10 14 4"></polyline><line x1="14" y1="10" x2="21" y2="3"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>
                        </button>
                    </div>
                </div>
            )}
        </div>
    )
}

export default SearchWidget
