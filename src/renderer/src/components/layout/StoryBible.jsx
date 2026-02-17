import React, { useState, useCallback, useRef, useEffect } from 'react'
import PropTypes from 'prop-types'
import {
  ChevronRight,
  Trash2,
  FileText,
  PanelRightClose,
  X,
  StickyNote
} from 'lucide-react'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import { useStore } from '../../store/store'
import SearchableDropdown from '../ui/SearchableDropdown'
import { useShallow } from 'zustand/react/shallow'

/**
 * Mini Note Editor component (optimized selector)
 */
const NoteEditor = React.memo(({ noteId, shouldFocus, onInvokeSelection }) => {
  const content = useStore(
    useCallback((state) => state.items[noteId]?.content, [noteId])
  )
  const updateItemContent = useStore((state) => state.updateItemContent)
  const loadNoteContent = useStore((state) => state.loadNoteContent)

  const saveTimeoutRef = useRef(null)
  const lastSavedContent = useRef('')
  const [isLoaded, setIsLoaded] = useState(false)

  // Load content on mount if missing
  useEffect(() => {
    let mounted = true
    if (content === undefined && !isLoaded) {
      loadNoteContent(noteId).then(() => {
        if (mounted) setIsLoaded(true)
      })
    } else {
      setIsLoaded(true)
    }
    return () => {
      mounted = false
    }
  }, [noteId, content, loadNoteContent, isLoaded])

  const editor = useEditor({
    extensions: [StarterKit, Placeholder.configure({ placeholder: 'Write your note...' })],
    content: content || '',
    editable: true,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class:
          'prose prose-sm prose-stone dark:prose-invert focus:outline-none min-h-[60px] max-h-[200px] overflow-y-auto text-sm cursor-text',
        spellcheck: 'true'
      }
    }
  })

  // Attach focus handler to ensure selection invocation works reliably
  useEffect(() => {
    if (!editor) return
    const handleFocus = () => {
      if (onInvokeSelection) onInvokeSelection()
    }
    editor.on('focus', handleFocus)
    return () => {
      editor.off('focus', handleFocus)
    }
  }, [editor, onInvokeSelection])

  // Auto-focus when shouldFocus is true
  useEffect(() => {
    if (editor && shouldFocus) {
      // Small delay to ensure render is complete and sidebar transition is done
      const t = setTimeout(() => {
        if (!editor.isFocused) {
          editor.commands.focus('end')
        }
      }, 50)
      return () => clearTimeout(t)
    }
  }, [editor, shouldFocus])

  // Load content when note content changes from store
  useEffect(() => {
    if (!editor) return
    // protect against undefined content
    const currentContent = content ?? ''
    if (lastSavedContent.current !== currentContent && editor.getHTML() !== currentContent) {
      // setContent will push an update; update lastSavedContent to avoid immediate save loop
      editor.commands.setContent(currentContent)
      lastSavedContent.current = currentContent
    }
  }, [editor, content])

  // Save on edit with debounce
  useEffect(() => {
    if (!editor) return

    const handleUpdate = () => {
      const cur = editor.getHTML()
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current)

      saveTimeoutRef.current = setTimeout(() => {
        if (cur !== lastSavedContent.current) {
          updateItemContent(noteId, cur)
          lastSavedContent.current = cur
        }
      }, 500)
    }

    editor.on('update', handleUpdate)
    return () => {
      editor.off('update', handleUpdate)
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current)
    }
  }, [editor, noteId, updateItemContent])

  return <EditorContent editor={editor} />
})

NoteEditor.propTypes = {
  noteId: PropTypes.string.isRequired,
  shouldFocus: PropTypes.bool,
  onInvokeSelection: PropTypes.func
}

/**
 * Priority definitions (Notion-like accurate replica — compact + readable)
 *
 * Pill characteristics:
 *  - compact: text-xs, px-2.5, py-0.5, rounded-full
 *  - subtle border + slightly saturated pastel background in light mode
 *  - darker toned pill in dark mode with readable text
 *  - consistent min/max width for selector wrapper so it doesn't resize or clip
 */
const PRIORITIES = {
  low: {
    label: 'Low',
    pillClass:
      'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-600 border border-emerald-200/60 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-700/40'
  },
  medium: {
    label: 'Medium',
    pillClass:
      'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-600 border border-amber-200/60 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-700/40'
  },
  high: {
    label: 'High',
    pillClass:
      'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-rose-50 text-rose-500 border border-rose-200/60 dark:bg-rose-900/30 dark:text-rose-300 dark:border-rose-700/40'
  },
  critical: {
    label: 'Critical',
    pillClass:
      'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-violet-50 text-violet-500 border border-violet-200/60 dark:bg-violet-900/30 dark:text-violet-300 dark:border-violet-700/40'
  }
}

/**
 * NoteCard component - Notion-like pills + stable selector sizing
 */
const NoteCard = React.memo(({ noteId }) => {
  const note = useStore(useCallback((state) => state.items[noteId], [noteId]))
  const closeNote = useStore((state) => state.closeNote)
  const deleteItem = useStore((state) => state.deleteItem)
  const updateItemPriority = useStore((state) => state.updateItemPriority)
  const selectedItemId = useStore((state) => state.selectedItemId)
  const selectItem = useStore((state) => state.selectItem)

  // Get parent name for context
  const parentName = useStore(useCallback((state) => {
    if (!note || !note.parent) return null
    return state.items[note.parent]?.name
  }, [note]))

  const [isExpanded, setIsExpanded] = useState(true)
  const [isContentExpanded, setIsContentExpanded] = useState(false)
  const [isOverflowing, setIsOverflowing] = useState(false)
  const contentRef = useRef(null)

  useEffect(() => {
    if (contentRef.current) {
      // Check if content height exceeds limit (e.g. 150px)
      setIsOverflowing(contentRef.current.scrollHeight > 150)
    }
  }, [note?.content, isExpanded])

  if (!note) return null

  const priority = note.priority || 'low'
  const isSelected = selectedItemId === noteId

  const STYLES = {
    low: {
      border: 'border-emerald-200/50 dark:border-emerald-800/40',
      ring: 'ring-emerald-300/60 dark:ring-emerald-600/40',
      hoverBorder: 'hover:border-emerald-300/60 dark:hover:border-emerald-700/50'
    },
    medium: {
      border: 'border-amber-200/50 dark:border-amber-800/40',
      ring: 'ring-amber-300/60 dark:ring-amber-600/40',
      hoverBorder: 'hover:border-amber-300/60 dark:hover:border-amber-700/50'
    },
    high: {
      border: 'border-rose-200/50 dark:border-rose-800/40',
      ring: 'ring-rose-300/60 dark:ring-rose-600/40',
      hoverBorder: 'hover:border-rose-300/60 dark:hover:border-rose-700/50'
    },
    critical: {
      border: 'border-violet-200/50 dark:border-violet-800/40',
      ring: 'ring-violet-300/60 dark:ring-violet-600/40',
      hoverBorder: 'hover:border-violet-300/60 dark:hover:border-violet-700/50'
    }
  }

  const style = STYLES[priority] || STYLES.low

  return (
    <div
      onClick={() => {
        if (!isSelected) selectItem(noteId)
      }}
      className={`
        relative rounded-xl border w-full transition-all duration-200 ease-in-out
        group overflow-hidden
        ${isSelected
          ? `ring-1 ${style.ring} ${style.border} shadow-md translate-y-[0px]`
          : `${style.hoverBorder} hover:shadow-sm`
        }
      `}
      style={{
        background: 'var(--color-notion-bg)',
        borderColor: isSelected ? undefined : 'var(--color-notion-border)'
      }}
    >
      {/* Header */}
      <div
        className={`
          flex items-center justify-between px-3 py-2.5 rounded-t-xl
          border-b
        `}
        style={{
          background: 'var(--color-notion-sidebar)',
          borderColor: 'var(--color-notion-border)'
        }}
      >
        <div className="flex items-center gap-2 flex-1 min-w-0">
          {/* Expand / Collapse chevron */}
          <button
            onClick={(e) => {
              e.stopPropagation()
              setIsExpanded(!isExpanded)
            }}
            className="cursor-pointer text-stone-400 hover:text-stone-600 dark:hover:text-stone-300 transition-all flex-shrink-0"
            aria-label={isExpanded ? 'Collapse note' : 'Expand note'}
          >
            <ChevronRight
              size={14}
              className="transition-transform duration-200 ease-out"
              style={{ transform: isExpanded ? 'rotate(90deg)' : 'rotate(0deg)' }}
            />
          </button>

          {/* Title + Notion-style compact pill */}
          <div className="flex items-center gap-3 flex-1 min-w-0 justify-between">
            <span className="text-sm font-semibold truncate min-w-0" style={{ color: 'var(--color-notion-text)' }}>
              {note.name}
            </span>

            {/* Priority pill dropdown wrapper:
                inline-block prevents layout shifts;
                min/max width ensures pill is always fully visible but not huge
            */}
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex-shrink-0 inline-block min-w-[64px] max-w-[110px] align-middle"
              style={{ lineHeight: '1' }}
            >
              <SearchableDropdown
                value={priority}
                options={Object.entries(PRIORITIES).map(([key, config]) => ({
                  value: key,
                  label: config.label
                }))}
                onChange={(val) => updateItemPriority(noteId, val)}
                // let the dropdown menu render in portal; keep label sizing stable
                width="w-auto"
                renderValue={(opt) => {
                  const p = PRIORITIES[opt.value] || PRIORITIES.low
                  return (
                    <span
                      className={`${p.pillClass} truncate`}
                      aria-hidden
                    >
                      {p.label}
                    </span>
                  )
                }}
                renderOption={(opt) => {
                  const key = opt.value ?? opt
                  const p = PRIORITIES[key] || PRIORITIES.low
                  // keep menu items compact and aligned
                  return (
                    <div className="py-1">
                      <span className={`${p.pillClass} truncate`}>{p.label}</span>
                    </div>
                  )
                }}
                placeholder="Priority"
                usePortal={true}
              />
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 opacity-40 group-hover:opacity-100 transition-opacity">
          <button
            onClick={(e) => {
              e.stopPropagation()
              deleteItem(noteId)
            }}
            className="cursor-pointer p-1 text-stone-400 dark:text-neutral-500 hover:text-red-500 dark:hover:text-red-400 transition-colors"
            title="Delete Note"
            aria-label="Delete note"
          >
            <Trash2 size={13} />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation()
              closeNote(noteId)
            }}
            className="cursor-pointer p-1 text-stone-400 dark:text-neutral-500 hover:text-stone-600 dark:hover:text-neutral-300 transition-colors"
            title="Close Note"
            aria-label="Close note"
          >
            <X size={13} />
          </button>
        </div>
      </div>



      {/* Parent Context Label */}
      {
        parentName && (
          <div className="px-3 pb-2 text-[10px] text-stone-400 dark:text-stone-500 flex items-center gap-1">
            <span className="opacity-70">linked to</span>
            <span className="font-medium truncate max-w-[150px]">{parentName}</span>
          </div>
        )
      }

      {/* Editor – smooth expand/collapse */}
      <div
        className="overflow-hidden transition-all duration-250 ease-in-out"
        style={{
          maxHeight: isExpanded ? '500px' : '0px',
          opacity: isExpanded ? 1 : 0
        }}
      >
        {/* Content Container with Truncation */}
        <div
          ref={contentRef}
          className={`px-3 pb-3 bg-transparent rounded-b-xl transition-all duration-300 ${!isContentExpanded && isOverflowing ? 'max-h-[150px] overflow-hidden mask-linear-fade' : ''
            }`}
          style={!isContentExpanded && isOverflowing ? {
            maskImage: 'linear-gradient(to bottom, black 60%, transparent 100%)',
            WebkitMaskImage: 'linear-gradient(to bottom, black 60%, transparent 100%)'
          } : {}}
        >
          <NoteEditor
            noteId={noteId}
            shouldFocus={isSelected}
            onInvokeSelection={() => {
              if (!isSelected) selectItem(noteId)
            }}
          />
        </div>

        {/* Show More / Show Less Button */}
        {isOverflowing && (
          <button
            onClick={(e) => {
              e.stopPropagation()
              setIsContentExpanded(!isContentExpanded)
            }}
            className="w-full text-center py-1 text-[10px] uppercase font-bold tracking-wider hover:bg-black/5 dark:hover:bg-white/5 transition-colors text-stone-400 hover:text-stone-600 dark:text-stone-500 dark:hover:text-stone-300 border-t border-stone-100 dark:border-stone-800/50"
          >
            {isContentExpanded ? 'Show Less' : 'Show More'}
          </button>
        )}
      </div>
    </div >
  )
})

NoteCard.propTypes = {
  noteId: PropTypes.string.isRequired
}

/**
 * StoryBible sidebar component
 */
const StoryBible = () => {
  const {
    isBibleOpen,
    toggleBible,
    bibleWidth,
    setBibleWidth,
    windowWidth,
    isSplitView,
    openNotes,
    items,
    activeTabId
  } = useStore()

  const isCompactView = windowWidth < 900
  const isOverlayMode = isCompactView || isSplitView
  const [isResizing, setIsResizing] = useState(false)
  const sidebarRef = useRef(null)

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
        const containerRight = window.innerWidth
        const newWidth = containerRight - e.clientX
        if (newWidth >= 200 && newWidth <= 500) {
          setBibleWidth(newWidth)
        }
      }
    },
    [isResizing, setBibleWidth]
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

  // Get active file name for header
  const activeFile = items[activeTabId]

  // Sort notes by priority
  const PRIORITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 }
  const sortedNotes = [...(openNotes || [])].sort((aId, bId) => {
    const a = items[aId]
    const b = items[bId]
    if (!a || !b) return 0

    const pA = PRIORITY_ORDER[a.priority] ?? 3
    const pB = PRIORITY_ORDER[b.priority] ?? 3

    return pA - pB
  })

  // Compact/mobile/split overlay styles
  const overlayStyles = isOverlayMode
    ? {
      position: 'fixed',
      right: 0,
      top: 0,
      height: '100vh',
      zIndex: 40
    }
    : {}

  return (
    <>
      {/* Toggle Button (Visible when closed) */}
      {!isBibleOpen && (
        <button
          onClick={toggleBible}
          className={`
            ${isCompactView ? 'fixed' : 'absolute'} right-0 top-1/2 -translate-y-1/2 z-50 
            border
            p-2.5 rounded-l-md shadow-sm 
            hover:pl-3.5 transition-all duration-200
          `}
          style={{
            background: 'var(--color-notion-bg)',
            borderColor: 'var(--color-notion-border)',
            color: 'var(--color-notion-text-dim)'
          }}
          onMouseEnter={(e) => { e.currentTarget.style.color = 'var(--color-notion-text)'; e.currentTarget.style.background = 'var(--color-notion-hover)'; }}
          onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--color-notion-text-dim)'; e.currentTarget.style.background = 'var(--color-notion-bg)'; }}
          aria-label="Open Story Bible"
        >
          <FileText size={18} />
        </button>
      )}

      {/* Sidebar */}
      <aside
        ref={sidebarRef}
        style={{
          width: isBibleOpen ? (isCompactView ? 280 : bibleWidth) : 0,
          ...overlayStyles,
          background: 'var(--color-notion-sidebar)',
          borderLeftColor: 'var(--color-notion-border)'
        }}
        className={`
          flex-shrink-0 flex flex-col relative
          border-l
          pt-8 px-4
          shadow-[inset_6px_0px_15px_-8px_rgba(0,0,0,0.03)] dark:shadow-[inset_6px_0px_15px_-8px_rgba(0,0,0,0.2)]
          transition-all duration-300 ease-out
          ${!isBibleOpen ? 'opacity-0 overflow-hidden px-0' : ''}
          ${isCompactView ? 'shadow-2xl' : ''}
        `}
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-4 px-1">
          <div className="flex items-center gap-2">
            <FileText size={14} className="text-gray-400" />
            <h2 className="text-[12px] font-semibold uppercase tracking-wide" style={{ color: 'var(--color-notion-text-dim)' }}>
              Story Bible
            </h2>
          </div>
          <button
            onClick={toggleBible}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors p-1 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-[3px]"
            aria-label="Close Story Bible"
          >
            <PanelRightClose size={16} />
          </button>
        </div>

        {/* Active File Context */}
        {activeFile && (
          <div className="mb-4 text-[12px] text-gray-500 dark:text-gray-400 px-1">
            Context:{' '}
            <span className="font-medium text-gray-800 dark:text-gray-200">{activeFile.name}</span>
          </div>
        )}

        {/* Scene Notes Section */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden custom-scrollbar p-2">
          {openNotes.length === 0 ? (
            <div className="p-8 flex flex-col items-center justify-center text-center opacity-40">
              <StickyNote size={32} className="mb-2" />
              <div className="text-sm">No notes connected</div>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {sortedNotes.map((noteId) => (
                <NoteCard key={noteId} noteId={noteId} />
              ))}
            </div>
          )}
        </div>

        {/* Resize Handle (desktop only, not in compact view) */}
        {!isCompactView && (
          <div
            onMouseDown={startResizing}
            className={`
              absolute top-0 left-0 w-1 h-full cursor-col-resize
              hover:bg-blue-500/50 transition-colors
              ${isResizing ? 'bg-blue-500' : 'bg-transparent'}
            `}
            role="separator"
            aria-orientation="vertical"
          />
        )}
      </aside>
    </>
  )
}

export default StoryBible
