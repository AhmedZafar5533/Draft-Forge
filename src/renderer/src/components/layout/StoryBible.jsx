import React, { useState, useCallback, useRef, useEffect } from 'react'
import PropTypes from 'prop-types'
import {
  ChevronRight,
  ChevronDown,
  MoreHorizontal,
  FileText,
  PanelRightClose,
  X,
  Trash2,
  StickyNote
} from 'lucide-react'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import { useStore } from '../../store/store'
import SearchableDropdown from '../ui/SearchableDropdown'

// Mini editor component for a single note - Optimized Selector
// Note editor component
const NoteEditor = React.memo(({ noteId, shouldFocus, onInvokeSelection }) => {
  const content = useStore(useCallback((state) => state.items[noteId]?.content, [noteId]))
  const updateItemContent = useStore((state) => state.updateItemContent)
  const loadNoteContent = useStore((state) => state.loadNoteContent)

  const saveTimeoutRef = useRef(null)
  const lastSavedContent = useRef('')
  const [isLoaded, setIsLoaded] = useState(false)

  // Load content on mount if missing
  useEffect(() => {
    if (content === undefined && !isLoaded) {
      loadNoteContent(noteId).then(() => setIsLoaded(true))
    } else {
      setIsLoaded(true)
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
    },
    // SELECT ITEM ON FOCUS
    onFocus: () => {
        if (onInvokeSelection) onInvokeSelection()
    }
  })

  // Auto-focus when shouldFocus is true
  useEffect(() => {
    if (editor && shouldFocus) {
      // Small delay to ensure render is complete and sidebar transition is done
      setTimeout(() => {
        if (!editor.isFocused) {
             editor.commands.focus('end')
        }
      }, 50)
    }
  }, [editor, shouldFocus])

  // Load content when note changes
  useEffect(() => {
    if (!editor) return
    if (lastSavedContent.current !== content && editor.getHTML() !== content) {
      editor.commands.setContent(content)
      lastSavedContent.current = content
    }
  }, [editor, content])

  // Save on edit with debounce
  useEffect(() => {
    if (!editor) return

    const handleUpdate = () => {
      const content = editor.getHTML()
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current)

      saveTimeoutRef.current = setTimeout(() => {
        if (content !== lastSavedContent.current) {
          updateItemContent(noteId, content)
          lastSavedContent.current = content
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

// Priority Definitions
const PRIORITIES = {
  low: {
    label: 'Low',
    color: 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300 border-green-200 dark:border-green-800'
  },
  medium: {
    label: 'Medium',
    color: 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
  },
  high: {
    label: 'High',
    color: 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800'
  },
  critical: {
    label: 'Critical',
    color: 'bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800'
  }
}

// Note card component - Optimized Selector
const NoteCard = React.memo(({ noteId }) => {
  const note = useStore(useCallback((state) => state.items[noteId], [noteId]))
  const closeNote = useStore((state) => state.closeNote)
  const deleteItem = useStore((state) => state.deleteItem)
  const updateItemPriority = useStore((state) => state.updateItemPriority)
  const selectedItemId = useStore((state) => state.selectedItemId)
  const selectItem = useStore((state) => state.selectItem) // ADDED: To switch selection on click

  const [isExpanded, setIsExpanded] = useState(true)

  if (!note) return null

  const priority = note.priority || 'low'
  const isSelected = selectedItemId === noteId

  // Clean, Minimalist Styling
  
  const STYLES = {
    low: {
      border: 'border-green-200 dark:border-green-900',
      ring: 'ring-green-400 dark:ring-green-500',
      tag: 'bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-400 border border-green-200 dark:border-green-800',
      hoverBorder: 'hover:border-green-300 dark:hover:border-green-700'
    },
    medium: {
      border: 'border-amber-200 dark:border-amber-900',
      ring: 'ring-amber-400 dark:ring-amber-500',
      tag: 'bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400 border border-amber-200 dark:border-amber-800',
      hoverBorder: 'hover:border-amber-300 dark:hover:border-amber-700'
    },
    high: {
      border: 'border-red-200 dark:border-red-900',
      ring: 'ring-red-400 dark:ring-red-500',
      tag: 'bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-400 border border-red-200 dark:border-red-800',
      hoverBorder: 'hover:border-red-300 dark:hover:border-red-700'
    },
    critical: {
      border: 'border-purple-200 dark:border-purple-900',
      ring: 'ring-purple-400 dark:ring-purple-500',
      tag: 'bg-purple-50 text-purple-700 dark:bg-purple-900/20 dark:text-purple-400 border border-purple-200 dark:border-purple-800',
      hoverBorder: 'hover:border-purple-300 dark:hover:border-purple-700'
    }
  }

  const style = STYLES[priority] || STYLES.low
  
  return (
    <div
      onClick={() => { if (!isSelected) selectItem(noteId) }}
      className={`
        relative rounded-xl border mb-3 mx-1 mt-1 transition-all duration-200 ease-in-out
        bg-white dark:bg-[#1e1e1e] group
        ${isSelected 
            ? `ring-1 ${style.ring} ${style.border} shadow-md translate-y-[0px]` 
            : `border-stone-200 dark:border-neutral-800 ${style.hoverBorder} hover:shadow-sm`
        }
      `}
    >
      {/* Header */}
      <div
        className={`
          flex items-center justify-between px-3 py-2.5 rounded-t-xl
          bg-stone-50/30 dark:bg-neutral-900/30
          border-b border-stone-100 dark:border-neutral-800
        `}
      >
        <div className="flex items-center gap-2">
          <button
            onClick={(e) => { e.stopPropagation(); setIsExpanded(!isExpanded); }}
            className="cursor-pointer text-stone-400 hover:text-stone-600 dark:hover:text-stone-300 transition-colors"
          >
            {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
          
          <div className="flex items-center gap-2.5">
            <span className={`text-sm font-semibold text-stone-700 dark:text-stone-200 truncate max-w-[130px]`}>
                {note.name}
            </span>
            {/* Minimal Pill Tag */}
            <span className={`text-[9px] uppercase tracking-wider font-bold px-1.5 py-[2px] rounded-sm ${style.tag}`}>
              {priority}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Priority Selector - Only show on hover or selection to reduce clutter */}
          <div className={`transition-opacity duration-200 ${isSelected || isExpanded ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
             <SearchableDropdown
                value={priority}
                options={Object.entries(PRIORITIES).map(([key, config]) => ({
                value: key,
                label: config.label
                }))}
                onChange={(val) => updateItemPriority(noteId, val)}
                width="w-24"
                renderValue={(opt) => (
                <div className="flex items-center justify-end">
                   {/* Tiny dot indicator */}
                   <div className={`w-2 h-2 rounded-full mr-1.5 ${PRIORITIES[opt.value]?.color.split(' ')[0]}`} />
                   <span className="text-xs text-stone-500">Edit</span>
                </div>
                )}
                placeholder="Priority"
            />
          </div>

          <div className="flex items-center gap-1 opacity-40 group-hover:opacity-100 transition-opacity">
            <button
              onClick={(e) => { e.stopPropagation(); deleteItem(noteId); }}
              className="cursor-pointer p-1 text-stone-400 dark:text-neutral-500 hover:text-red-500 dark:hover:text-red-400 transition-colors"
              title="Delete Note"
            >
              <Trash2 size={13} />
            </button>
            <button
              onClick={(e) => { e.stopPropagation(); closeNote(noteId); }}
              className="cursor-pointer p-1 text-stone-400 dark:text-neutral-500 hover:text-stone-600 dark:hover:text-neutral-300 transition-colors"
              title="Close Note"
            >
              <X size={13} />
            </button>
          </div>
        </div>
      </div>

      {/* Editor */}
      {isExpanded && (
        <div className="p-3 bg-transparent rounded-b-xl">
          <NoteEditor 
             noteId={noteId} 
             shouldFocus={isSelected} 
             onInvokeSelection={() => { if (!isSelected) selectItem(noteId) }}
          />
        </div>
      )}
    </div>
  )
})

NoteCard.propTypes = {
  noteId: PropTypes.string.isRequired
}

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
    activeTabId,
    updateItemPriority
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

  React.useEffect(() => {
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

    const pA = PRIORITIES[a.priority]?.order ?? PRIORITY_ORDER[a.priority] ?? 3
    const pB = PRIORITIES[b.priority]?.order ?? PRIORITY_ORDER[b.priority] ?? 3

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
            bg-white dark:bg-[#1C1C1C] border border-[var(--color-notion-border)] dark:border-[var(--color-notion-dark-border)]
            p-2.5 rounded-l-md shadow-sm 
            text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 
            hover:pl-3.5 transition-all duration-200
          `}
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
          ...overlayStyles
        }}
        className={`
          flex-shrink-0 flex flex-col relative
          border-l border-stone-200/60 dark:border-neutral-700/60 
          bg-stone-50 dark:bg-neutral-900 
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
            <h2 className="text-[12px] font-semibold text-[var(--color-notion-text-dim)] uppercase tracking-wide">
              Story Bible
            </h2>
          </div>
          <button
            onClick={toggleBible}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors p-1 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-[3px]"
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
        <div className="flex-1 overflow-y-auto custom-scrollbar">
          {openNotes.length === 0 ? (
            <div className="p-8 flex flex-col items-center justify-center text-center opacity-40">
              <StickyNote size={32} className="mb-2" />
              <div className="text-sm">No notes connected</div>
            </div>
          ) : (
            sortedNotes.map((noteId) => <NoteCard key={noteId} noteId={noteId} />)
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
          />
        )}
      </aside>
    </>
  )
}

export default StoryBible
