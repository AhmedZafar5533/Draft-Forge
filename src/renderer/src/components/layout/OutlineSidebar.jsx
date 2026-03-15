import React, { useState, useEffect, useCallback, useRef } from 'react'
import { LayoutList, X, Hash, ChevronRight } from 'lucide-react'
import { useStore } from '../../store/store'

const OutlineSidebar = ({ editor }) => {
    const {
        isOutlineSidebarOpen,
        closeOutlineSidebar,
        rightSidebarWidth,
        setRightSidebarWidth,
        windowWidth
    } = useStore()

    const [headings, setHeadings] = useState([])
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

    const extractHeadings = useCallback((editorInstance) => {
        if (!editorInstance) return []
        const items = []
        editorInstance.state.doc.descendants((node, pos) => {
            if (node.type.name === 'heading') {
                items.push({
                    level: node.attrs.level,
                    text: node.textContent,
                    pos: pos
                })
            }
        })
        return items
    }, [])

    useEffect(() => {
        if (!editor) return

        const updateHeadings = () => {
            setHeadings(extractHeadings(editor))
        }

        updateHeadings()
        editor.on('update', updateHeadings)
        return () => {
            editor.off('update', updateHeadings)
        }
    }, [editor, extractHeadings])

    const scrollToHeading = (pos) => {
        if (!editor) return
        editor.commands.focus()
        editor.commands.setTextSelection(pos)
        editor.view.dispatch(editor.state.tr.scrollIntoView())
    }

    if (!isOutlineSidebarOpen) return null

    return (
        <div
            ref={sidebarRef}
            style={{
                width: isOverlayMode ? 320 : rightSidebarWidth,
                ...(isOverlayMode ? { position: 'fixed', right: 0, top: '32px', height: 'calc(100vh - 32px)', zIndex: 50 } : {}),
                background: 'var(--color-notion-sidebar)',
                borderLeftColor: 'var(--color-notion-border)'
            }}
            className="flex-shrink-0 flex flex-col border-l shadow-xl shadow-gray-200/50 dark:shadow-black/30 relative h-full"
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
                    <LayoutList size={18} className="text-gray-500 dark:text-gray-400" />
                    <span className="text-sm font-semibold" style={{ color: 'var(--color-notion-text)' }}>Outline</span>
                    {headings.length > 0 && (
                        <span className="text-xs opacity-50 font-medium ml-1">
                            {headings.length} sections
                        </span>
                    )}
                </div>
                <button
                    onClick={closeOutlineSidebar}
                    className="p-1.5 rounded-lg transition-colors hover:bg-[var(--color-notion-hover)] text-[var(--color-notion-text-dim)]"
                >
                    <X size={16} />
                </button>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto p-2 pt-4">
                {headings.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center px-6 opacity-40">
                        <Hash size={32} className="mb-3 opacity-20" />
                        <p className="text-xs leading-relaxed">
                            No headings found in this document.<br/>
                            Use headings (H1, H2, H3) to generate an outline.
                        </p>
                    </div>
                ) : (
                    <div className="space-y-0.5">
                        {headings.map((h, i) => (
                            <button
                                key={i}
                                onClick={() => scrollToHeading(h.pos)}
                                className={`
                                    w-full text-left px-3 py-2 rounded-lg text-[13px] 
                                    transition-all duration-150 flex items-start gap-2 group
                                    hover:bg-[var(--color-notion-hover)]
                                `}
                                style={{ 
                                    color: 'var(--color-notion-text)',
                                    paddingLeft: `${(h.level - 1) * 12 + 12}px`
                                }}
                            >
                                <ChevronRight 
                                    size={12} 
                                    className="mt-0.5 opacity-0 group-hover:opacity-40 transition-opacity shrink-0" 
                                />
                                <span className={`${h.level === 1 ? 'font-semibold' : 'font-medium'} line-clamp-2`}>
                                    {h.text || <span className="opacity-30 italic">Untitled Section</span>}
                                </span>
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {/* Footer */}
            <div className="px-4 py-3 border-t text-[10px] text-[var(--color-notion-text-dim)] flex items-center gap-2 opacity-50">
                <Hash size={10} />
                Structure aids focus
            </div>
        </div>
    )
}

export default OutlineSidebar
