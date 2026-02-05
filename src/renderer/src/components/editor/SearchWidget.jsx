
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
            const isCtrlF = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f'
            const isAltF = e.altKey && e.key.toLowerCase() === 'f'

            if (isCtrlF || isAltF) {
                e.preventDefault()
                e.stopPropagation()
                // Toggle Logic
                if (isVisible) {
                    closeSearch()
                    // Refocus editor when closing via shortcut
                    editor?.commands.focus()
                } else {
                    openSearch()
                }
            }
            if (e.key === 'Escape') {
                closeSearch()
                editor?.commands.focus()
            }
        }

        window.addEventListener('keydown', handleKeyDown, true)
        return () => window.removeEventListener('keydown', handleKeyDown, true)
    }, [isVisible, editor]) // Add dependencies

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

    if (!isMounted) return null

    return (
        <div
            className={`
                absolute top-14 z-50
                flex items-center gap-2
                bg-white dark:bg-[#202124]
                shadow-[0_1px_3px_0_rgba(60,64,67,0.3),0_4px_8px_3px_rgba(60,64,67,0.15)]
                rounded-[24px] px-3 py-1.5
                border border-transparent dark:border-stone-700
                transition-all duration-300 ease-in-out origin-top-right
                ${isVisible ? 'opacity-100 scale-100 translate-y-0' : 'opacity-0 scale-95 -translate-y-4'}
            `}
            style={{ right: '1.5rem', ...style }}
            onTransitionEnd={onTransitionEnd}
            onClick={(e) => e.stopPropagation()} // Prevent focus stealing
        >
            <div className="flex items-center gap-2 pl-1">
                <Search size={18} className="text-stone-500 dark:text-stone-400" />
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
                        text-[14px] w-32
                        text-stone-800 dark:text-stone-200 
                        placeholder-stone-500 dark:placeholder-stone-400
                    "
                />
            </div>

            <div className="flex items-center gap-1 border-l border-stone-300 dark:border-stone-600 pl-2">
                {(matchCount.total > 0 || searchTerm) && (
                    <span className="text-[12px] text-stone-500 whitespace-nowrap min-w-[3rem] text-center">
                        {matchCount.current} of {matchCount.total}
                    </span>
                )}

                <button
                    onClick={findPrev}
                    className="p-1.5 hover:bg-stone-100 dark:hover:bg-stone-700 rounded-full text-stone-600 dark:text-stone-400 transition-colors"
                    title="Previous match (Shift+Enter)"
                >
                    <ArrowUp size={18} />
                </button>

                <button
                    onClick={findNext}
                    className="p-1.5 hover:bg-stone-100 dark:hover:bg-stone-700 rounded-full text-stone-600 dark:text-stone-400 transition-colors"
                    title="Next match (Enter)"
                >
                    <ArrowDown size={18} />
                </button>

                <button
                    onClick={closeSearch}
                    className="p-1.5 ml-1 hover:bg-stone-100 dark:hover:bg-stone-700 rounded-full text-stone-500 transition-colors"
                >
                    <X size={18} />
                </button>
            </div>
        </div>
    )
}

export default SearchWidget
