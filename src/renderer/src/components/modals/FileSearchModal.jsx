import React, { useState, useEffect, useRef, useMemo } from 'react'
import { Search, FileText, File, Hash } from 'lucide-react'
import { useStore } from '../../store/store'

const FileSearchModal = () => {
    const isOpen = useStore((state) => state.isFileSearchOpen)
    const closeFileSearch = useStore((state) => state.closeFileSearch)
    const items = useStore((state) => state.items)
    const openTab = useStore((state) => state.openTab)

    const [query, setQuery] = useState('')
    const [selectedIndex, setSelectedIndex] = useState(0)
    const inputRef = useRef(null)
    const listRef = useRef(null)

    // Focus input when opened
    useEffect(() => {
        if (isOpen) {
            setTimeout(() => inputRef.current?.focus(), 50)
        } else {
            setQuery('')
            setSelectedIndex(0)
        }
    }, [isOpen])

    // Flatten items to searchable list
    const searchableFiles = useMemo(() => {
        return Object.values(items)
            .filter(item => item.type === 'file')
            .map(item => ({
                id: item.id,
                title: item.name || 'Untitled', // Changed from item.title to item.name
                type: 'file',
                preview: typeof item.content === 'string'
                    ? item.content.slice(0, 100).replace(/<[^>]*>?/gm, '')
                    : 'Content available' // Fallback for JSON/Object content
            }))
    }, [items])

    // Filter items
    const filteredItems = useMemo(() => {
        if (!query) return searchableFiles
        const lowerQuery = query.toLowerCase()
        return searchableFiles.filter(file =>
            file.title.toLowerCase().includes(lowerQuery) ||
            (file.preview && file.preview.toLowerCase().includes(lowerQuery))
        )
    }, [searchableFiles, query])

    // Reset selection on query change
    useEffect(() => {
        setSelectedIndex(0)
    }, [query])

    // Handle Navigation
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (!isOpen) return

            if (e.key === 'ArrowDown') {
                e.preventDefault()
                setSelectedIndex(prev => (prev + 1) % filteredItems.length)
            } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setSelectedIndex(prev => (prev - 1 + filteredItems.length) % filteredItems.length)
            } else if (e.key === 'Enter') {
                e.preventDefault()
                if (filteredItems[selectedIndex]) {
                    handleSelect(filteredItems[selectedIndex].id)
                }
            } else if (e.key === 'Escape') {
                e.preventDefault()
                closeFileSearch()
            }
        }

        if (isOpen) {
            window.addEventListener('keydown', handleKeyDown)
        }
        return () => window.removeEventListener('keydown', handleKeyDown)
    }, [isOpen, filteredItems, selectedIndex])

    // Scroll active item into view
    useEffect(() => {
        if (listRef.current) {
            const activeItem = listRef.current.children[selectedIndex]
            if (activeItem) {
                activeItem.scrollIntoView({ block: 'nearest' })
            }
        }
    }, [selectedIndex])


    const handleSelect = (id) => {
        openTab(id)
        closeFileSearch()
    }

    if (!isOpen) return null

    return (
        <div className="fixed inset-0 z-[100] flex items-start justify-center pt-[15vh] bg-black/20 backdrop-blur-sm" onClick={closeFileSearch}>
            <div
                className="w-[600px] max-w-[90vw] rounded-xl shadow-2xl overflow-hidden border transform transition-all duration-200 scale-100 opacity-100"
                style={{
                    background: 'var(--modal-bg)',
                    borderColor: 'var(--modal-border)',
                    color: 'var(--modal-text)'
                }}
                onClick={e => e.stopPropagation()}
            >
                <div className="flex items-center px-4 py-3 border-b" style={{ borderColor: 'var(--modal-border)' }}>
                    <Search size={18} className="mr-3" style={{ color: 'var(--modal-text-dim)' }} />
                    <input
                        ref={inputRef}
                        type="text"
                        placeholder="Search files by name..."
                        className="flex-1 bg-transparent border-none outline-none text-[15px] placeholder-gray-400"
                        style={{ color: 'var(--modal-text)' }}
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                    />
                    <div className="flex gap-1">
                        <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-medium rounded border" style={{ background: 'var(--modal-surface)', borderColor: 'var(--modal-border)', color: 'var(--modal-text-dim)' }}>ESC</kbd>
                    </div>
                </div>

                <ul ref={listRef} className="max-h-[400px] overflow-y-auto py-2">
                    {filteredItems.length === 0 ? (
                        <div className="px-4 py-8 text-center text-gray-400 text-sm">
                            No files found
                        </div>
                    ) : (
                        filteredItems.map((file, index) => (
                            <li
                                key={file.id}
                                className={`
                            px-4 py-2 flex items-center gap-3 cursor-pointer mx-2 rounded-md transition-colors
                        `}
                                style={{
                                    background: index === selectedIndex ? 'var(--modal-hover)' : 'transparent',
                                    color: index === selectedIndex ? 'var(--modal-text)' : 'var(--modal-text-dim)'
                                }}
                                onClick={() => handleSelect(file.id)}
                                onMouseEnter={() => setSelectedIndex(index)}
                            >
                                <FileText size={16} style={{ color: index === selectedIndex ? 'var(--modal-text)' : 'var(--modal-text-dim)' }} />
                                <div className="flex-1 min-w-0">
                                    <div className="text-[14px] font-medium truncate">{file.title}</div>
                                    {file.preview && (
                                        <div className="text-[12px] truncate" style={{ opacity: 0.7 }}>
                                            {file.preview}
                                        </div>
                                    )}
                                </div>
                                {index === selectedIndex && (
                                    <span className="text-[10px] opacity-70">Enter</span>
                                )}
                            </li>
                        ))
                    )}
                </ul>
                <div className="px-4 py-1.5 border-t text-[10px] flex justify-between" style={{ background: 'var(--modal-surface)', borderColor: 'var(--modal-border)', color: 'var(--modal-text-dim)' }}>
                    <span>{filteredItems.length} files</span>
                    <span>Use ↑↓ to navigate</span>
                </div>
            </div>
        </div>
    )
}

export default FileSearchModal
