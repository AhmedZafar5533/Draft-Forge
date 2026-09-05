import React, { useState, useCallback, useRef, useEffect } from 'react'
import PropTypes from 'prop-types'
import {
  ChevronRight,
  Trash2,
  FileText,
  PanelRightClose,
  X,
  StickyNote,
  BookOpen,
  Book,
  Check
} from 'lucide-react'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import { useStore } from '../../store/store'

/* ─── Priority config ──────────────────────────────────────────── */
const PRIORITIES = {
  low: {
    label: 'Low',
    dot: 'bg-emerald-400 dark:bg-emerald-500',
    pillBg: 'bg-emerald-50/80 dark:bg-emerald-950/40',
    pillText: 'text-emerald-600 dark:text-emerald-400',
    accent: 'bg-emerald-400/70 dark:bg-emerald-500/60',
    hoverBg: 'hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
  },
  medium: {
    label: 'Medium',
    dot: 'bg-amber-400 dark:bg-amber-500',
    pillBg: 'bg-amber-50/80 dark:bg-amber-950/40',
    pillText: 'text-amber-600 dark:text-amber-400',
    accent: 'bg-amber-400/70 dark:bg-amber-500/60',
    hoverBg: 'hover:bg-amber-50 dark:hover:bg-amber-950/30'
  },
  high: {
    label: 'High',
    dot: 'bg-rose-400 dark:bg-rose-500',
    pillBg: 'bg-rose-50/80 dark:bg-rose-950/40',
    pillText: 'text-rose-600 dark:text-rose-400',
    accent: 'bg-rose-400/70 dark:bg-rose-500/60',
    hoverBg: 'hover:bg-rose-50 dark:hover:bg-rose-950/30'
  },
  critical: {
    label: 'Critical',
    dot: 'bg-violet-400 dark:bg-violet-500',
    pillBg: 'bg-violet-50/80 dark:bg-violet-950/40',
    pillText: 'text-violet-600 dark:text-violet-400',
    accent: 'bg-violet-400/70 dark:bg-violet-500/60',
    hoverBg: 'hover:bg-violet-50 dark:hover:bg-violet-950/30'
  }
}

const PRIORITY_KEYS = ['low', 'medium', 'high', 'critical']

/* ─── Minimal Priority Dropdown ────────────────────────────────── */
const PriorityDropdown = React.memo(({ value, onChange }) => {
  const [isOpen, setIsOpen] = useState(false)
  const [closing, setClosing] = useState(false)
  const [focusedIndex, setFocusedIndex] = useState(-1)
  const containerRef = useRef(null)
  const menuRef = useRef(null)
  const triggerRef = useRef(null)

  const current = PRIORITIES[value] || PRIORITIES.low

  // Close with animation
  const closeMenu = useCallback(() => {
    setClosing(true)
    setTimeout(() => {
      setIsOpen(false)
      setClosing(false)
      setFocusedIndex(-1)
    }, 120)
  }, [])

  // Click outside
  useEffect(() => {
    if (!isOpen) return
    const handler = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        closeMenu()
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [isOpen, closeMenu])

  // Escape key
  useEffect(() => {
    if (!isOpen) return
    const handler = (e) => {
      if (e.key === 'Escape') {
        closeMenu()
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [isOpen, closeMenu])

  // Keyboard navigation
  const handleKeyDown = useCallback(
    (e) => {
      if (!isOpen) {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
          e.preventDefault()
          setIsOpen(true)
          setFocusedIndex(PRIORITY_KEYS.indexOf(value))
          return
        }
        return
      }

      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault()
          setFocusedIndex((prev) => (prev < PRIORITY_KEYS.length - 1 ? prev + 1 : 0))
          break
        case 'ArrowUp':
          e.preventDefault()
          setFocusedIndex((prev) => (prev > 0 ? prev - 1 : PRIORITY_KEYS.length - 1))
          break
        case 'Enter':
        case ' ':
          e.preventDefault()
          if (focusedIndex >= 0) {
            onChange(PRIORITY_KEYS[focusedIndex])
            closeMenu()
            triggerRef.current?.focus()
          }
          break
        default:
          break
      }
    },
    [isOpen, focusedIndex, value, onChange, closeMenu]
  )

  return (
    <div ref={containerRef} className="relative" onKeyDown={handleKeyDown}>
      {/* Trigger */}
      <button
        ref={triggerRef}
        onClick={(e) => {
          e.stopPropagation()
          if (isOpen) {
            closeMenu()
          } else {
            setIsOpen(true)
            setFocusedIndex(PRIORITY_KEYS.indexOf(value))
          }
        }}
        className={`
          inline-flex items-center gap-1.5 px-2 py-[3px] rounded-md
          text-[11px] font-medium cursor-pointer select-none
          transition-all duration-150 ease-out
          outline-none
          ${current.pillBg} ${current.pillText}
          hover:brightness-95 dark:hover:brightness-110
          focus-visible:ring-1 focus-visible:ring-stone-300 dark:focus-visible:ring-stone-600
          ${isOpen ? 'brightness-95 dark:brightness-110' : ''}
        `}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={`Priority: ${current.label}`}
      >
        <span
          className={`w-[5px] h-[5px] rounded-full ${current.dot} flex-shrink-0 transition-colors duration-200`}
        />
        <span>{current.label}</span>
        <svg
          width="8"
          height="8"
          viewBox="0 0 8 8"
          fill="none"
          className={`
            ml-0.5 opacity-40 flex-shrink-0
            transition-transform duration-200 ease-out
            ${isOpen ? 'rotate-180' : 'rotate-0'}
          `}
        >
          <path
            d="M1.5 3L4 5.5L6.5 3"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {/* Dropdown menu */}
      {isOpen && (
        <div
          ref={menuRef}
          role="listbox"
          aria-activedescendant={
            focusedIndex >= 0 ? `priority-${PRIORITY_KEYS[focusedIndex]}` : undefined
          }
          className={`
            absolute right-0 top-full mt-1 z-50
            min-w-[120px]
            rounded-lg
            border
            py-1
            shadow-lg shadow-black/[0.08] dark:shadow-black/[0.3]
            ${closing ? 'animate-dropdown-out' : 'animate-dropdown-in'}
          `}
          style={{
            background: 'var(--color-notion-bg)',
            borderColor: 'var(--color-notion-border)'
          }}
        >
          {PRIORITY_KEYS.map((key, idx) => {
            const p = PRIORITIES[key]
            const isActive = value === key
            const isFocused = focusedIndex === idx

            return (
              <button
                key={key}
                id={`priority-${key}`}
                role="option"
                aria-selected={isActive}
                onClick={(e) => {
                  e.stopPropagation()
                  onChange(key)
                  closeMenu()
                }}
                onMouseEnter={() => setFocusedIndex(idx)}
                className={`
                  w-full flex items-center gap-2 px-2.5 py-[6px]
                  text-[12px] cursor-pointer select-none
                  transition-colors duration-100 ease-out
                  outline-none
                  ${isFocused ? 'bg-stone-50 dark:bg-stone-800/60' : 'bg-transparent'}
                `}
              >
                {/* Dot */}
                <span
                  className={`
                    w-[6px] h-[6px] rounded-full flex-shrink-0
                    ${p.dot}
                    transition-transform duration-150
                    ${isFocused ? 'scale-125' : 'scale-100'}
                  `}
                />

                {/* Label */}
                <span
                  className={`
                    flex-1 text-left font-medium
                    transition-colors duration-100
                    ${isActive ? p.pillText : 'text-stone-600 dark:text-stone-300'}
                  `}
                >
                  {p.label}
                </span>

                {/* Check mark */}
                <span
                  className={`
                    flex-shrink-0
                    transition-all duration-150 ease-out
                    ${isActive ? `opacity-100 scale-100 ${p.pillText}` : 'opacity-0 scale-75'}
                  `}
                >
                  <Check size={11} strokeWidth={2.5} />
                </span>
              </button>
            )
          })}
        </div>
      )}

      {/* Inline keyframe styles */}
      <style>{`
        @keyframes dropdownIn {
          from {
            opacity: 0;
            transform: translateY(-4px) scale(0.97);
          }
          to {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }
        @keyframes dropdownOut {
          from {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
          to {
            opacity: 0;
            transform: translateY(-4px) scale(0.97);
          }
        }
        .animate-dropdown-in {
          animation: dropdownIn 140ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        .animate-dropdown-out {
          animation: dropdownOut 100ms ease-in forwards;
        }
      `}</style>
    </div>
  )
})

PriorityDropdown.propTypes = {
  value: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired
}

/* ─── Mini Note Editor ─────────────────────────────────────────── */
const NoteEditor = React.memo(({ noteId, shouldFocus, onInvokeSelection }) => {
  const content = useStore(useCallback((state) => state.items[noteId]?.content, [noteId]))
  const updateItemContent = useStore((state) => state.updateItemContent)
  const loadNoteContent = useStore((state) => state.loadNoteContent)

  const saveTimeoutRef = useRef(null)
  const lastSavedContent = useRef('')
  const [isLoaded, setIsLoaded] = useState(false)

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
    extensions: [StarterKit, Placeholder.configure({ placeholder: 'Start writing…' })],
    content: content || '',
    editable: true,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class:
          'prose prose-sm prose-stone dark:prose-invert focus:outline-none min-h-[48px] max-h-[200px] overflow-y-auto text-[13px] leading-relaxed cursor-text selection:bg-blue-100 dark:selection:bg-blue-900/40',
        spellcheck: 'true'
      }
    }
  })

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

  useEffect(() => {
    if (editor && shouldFocus) {
      const t = setTimeout(() => {
        if (!editor.isFocused) {
          editor.commands.focus('end')
        }
      }, 50)
      return () => clearTimeout(t)
    }
  }, [editor, shouldFocus])

  useEffect(() => {
    if (!editor) return
    const currentContent = content ?? ''
    if (lastSavedContent.current !== currentContent && editor.getHTML() !== currentContent) {
      editor.commands.setContent(currentContent)
      lastSavedContent.current = currentContent
    }
  }, [editor, content])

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

/* ─── Note Card ────────────────────────────────────────────────── */
const NoteCard = React.memo(({ noteId }) => {
  const note = useStore(useCallback((state) => state.items[noteId], [noteId]))
  const closeNote = useStore((state) => state.closeNote)
  const deleteItem = useStore((state) => state.deleteItem)
  const updateItemPriority = useStore((state) => state.updateItemPriority)
  const selectedItemId = useStore((state) => state.selectedItemId)
  const selectItem = useStore((state) => state.selectItem)

  const parentName = useStore(
    useCallback(
      (state) => {
        if (!note || !note.parent) return null
        return state.items[note.parent]?.name
      },
      [note]
    )
  )

  const [isExpanded, setIsExpanded] = useState(true)
  const [isContentExpanded, setIsContentExpanded] = useState(false)
  const [isOverflowing, setIsOverflowing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const contentRef = useRef(null)
  const deleteTimerRef = useRef(null)

  useEffect(() => {
    if (contentRef.current) {
      setIsOverflowing(contentRef.current.scrollHeight > 150)
    }
  }, [note?.content, isExpanded])

  useEffect(() => {
    if (confirmDelete) {
      deleteTimerRef.current = setTimeout(() => setConfirmDelete(false), 2500)
    }
    return () => {
      if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current)
    }
  }, [confirmDelete])

  if (!note) return null

  const priority = note.priority || 'low'
  const isSelected = selectedItemId === noteId
  const pConfig = PRIORITIES[priority] || PRIORITIES.low

  return (
    <div
      onClick={() => {
        if (!isSelected) selectItem(noteId)
      }}
      className={`
        relative rounded-lg w-full
        transition-all duration-200 ease-out
        group
        ${
          isSelected
            ? 'ring-[1.5px] ring-blue-500/30 dark:ring-blue-400/25'
            : 'hover:shadow-[0_2px_8px_-2px_rgba(0,0,0,0.08)] dark:hover:shadow-[0_2px_8px_-2px_rgba(0,0,0,0.3)]'
        }
      `}
      style={{
        background: 'var(--color-notion-bg)',
        border: '1px solid color-mix(in srgb, var(--color-notion-border) 60%, transparent)'
      }}
    >
      {/* Priority accent strip */}
      <div
        className={`absolute top-0 left-0 w-[3px] h-full rounded-l-lg ${pConfig.accent} transition-colors duration-200`}
      />

      {/* Header */}
      <div className="flex items-center justify-between pl-4 pr-2 py-2">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <button
            onClick={(e) => {
              e.stopPropagation()
              setIsExpanded(!isExpanded)
            }}
            className="
              cursor-pointer p-0.5 rounded
              text-stone-300 hover:text-stone-500
              dark:text-stone-600 dark:hover:text-stone-400
              transition-colors flex-shrink-0
            "
            aria-label={isExpanded ? 'Collapse note' : 'Expand note'}
          >
            <ChevronRight
              size={13}
              strokeWidth={2.5}
              className="transition-transform duration-200 ease-out"
              style={{
                transform: isExpanded ? 'rotate(90deg)' : 'rotate(0deg)'
              }}
            />
          </button>

          <span
            className="text-[13px] font-semibold truncate min-w-0 flex-1"
            style={{ color: 'var(--color-notion-text)' }}
          >
            {note.name}
          </span>
        </div>

        <div className="flex items-center gap-0.5 flex-shrink-0">
          {/* Priority dropdown */}
          <div onClick={(e) => e.stopPropagation()} className="flex-shrink-0 mr-1">
            <PriorityDropdown
              value={priority}
              onChange={(val) => updateItemPriority(noteId, val)}
            />
          </div>

          {/* Actions */}
          <div
            className="
              flex items-center gap-0
              opacity-0 group-hover:opacity-100
              transition-opacity duration-150
            "
          >
            <button
              onClick={(e) => {
                e.stopPropagation()
                if (confirmDelete) {
                  deleteItem(noteId)
                } else {
                  setConfirmDelete(true)
                }
              }}
              className={`
                cursor-pointer p-1 rounded transition-colors duration-150
                ${
                  confirmDelete
                    ? 'text-red-500 dark:text-red-400 bg-red-50 dark:bg-red-950/30'
                    : 'text-stone-300 dark:text-stone-600 hover:text-red-400 dark:hover:text-red-400'
                }
              `}
              title={confirmDelete ? 'Click again to confirm' : 'Delete note'}
              aria-label="Delete note"
            >
              <Trash2 size={12} strokeWidth={2} />
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation()
                closeNote(noteId)
              }}
              className="
                cursor-pointer p-1 rounded
                text-stone-300 dark:text-stone-600
                hover:text-stone-500 dark:hover:text-stone-400
                transition-colors duration-150
              "
              title="Close note"
              aria-label="Close note"
            >
              <X size={12} strokeWidth={2} />
            </button>
          </div>
        </div>
      </div>

      {/* Parent context */}
      {parentName && (
        <div className="pl-4 pr-3 pb-1.5 -mt-0.5">
          <span className="text-[10px] tracking-wide text-stone-400 dark:text-stone-500">
            in{' '}
            <span className="font-medium text-stone-500 dark:text-stone-400 truncate">
              {parentName}
            </span>
          </span>
        </div>
      )}

      {/* Body */}
      <div
        className="overflow-hidden transition-all duration-250 ease-[cubic-bezier(0.25,0.46,0.45,0.94)]"
        style={{
          maxHeight: isExpanded ? '500px' : '0px',
          opacity: isExpanded ? 1 : 0
        }}
      >
        <div
          className="
            mx-2 mb-2 rounded-md
            bg-stone-50/50 dark:bg-stone-800/20
            border border-stone-100/80 dark:border-stone-800/40
          "
        >
          <div
            ref={contentRef}
            className={`
              px-3 py-2.5 transition-all duration-300
              ${!isContentExpanded && isOverflowing ? 'max-h-[150px] overflow-hidden' : ''}
            `}
            style={
              !isContentExpanded && isOverflowing
                ? {
                    maskImage: 'linear-gradient(to bottom, black 55%, transparent 100%)',
                    WebkitMaskImage: 'linear-gradient(to bottom, black 55%, transparent 100%)'
                  }
                : {}
            }
          >
            <NoteEditor
              noteId={noteId}
              shouldFocus={isSelected}
              onInvokeSelection={() => {
                if (!isSelected) selectItem(noteId)
              }}
            />
          </div>

          {isOverflowing && (
            <button
              onClick={(e) => {
                e.stopPropagation()
                setIsContentExpanded(!isContentExpanded)
              }}
              className="
                w-full text-center py-1.5
                text-[10px] font-semibold tracking-wider uppercase
                text-stone-400 hover:text-stone-600
                dark:text-stone-500 dark:hover:text-stone-300
                border-t border-stone-100/80 dark:border-stone-800/40
                hover:bg-stone-100/50 dark:hover:bg-stone-800/30
                transition-colors duration-150
                rounded-b-md
              "
            >
              {isContentExpanded ? 'Show less' : 'Show more'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
})

NoteCard.propTypes = {
  noteId: PropTypes.string.isRequired
}

/* ─── Story Bible Sidebar ──────────────────────────────────────── */
const StoryBible = () => {
  const isBibleOpen = useStore((s) => s.isBibleOpen)
  const toggleBible = useStore((s) => s.toggleBible)
  const rightSidebarWidth = useStore((s) => s.rightSidebarWidth)
  const setRightSidebarWidth = useStore((s) => s.setRightSidebarWidth)
  const windowWidth = useStore((s) => s.windowWidth)
  const isSplitView = useStore((s) => s.isSplitView)
  const openNotes = useStore((s) => s.openNotes)
  const items = useStore((s) => s.items)
  const activeTabId = useStore((s) => s.activeTabId)
  const openTabs = useStore((s) => s.openTabs)
  const openTab = useStore((s) => s.openTab)

  const isCompactView = windowWidth < 900
  const isOverlayMode = isCompactView || isSplitView
  const [isResizing, setIsResizing] = useState(false)
  const [isContentVisible, setIsContentVisible] = useState(isBibleOpen)
  const sidebarRef = useRef(null)

  // Handle staged transition for opening/closing
  useEffect(() => {
    if (isBibleOpen) {
      // Small delay for opening: Sidebar starts expanding, then content fades in
      const timer = setTimeout(() => setIsContentVisible(true), 150)
      return () => clearTimeout(timer)
    } else {
      setIsContentVisible(false)
    }
  }, [isBibleOpen])

  const handleClose = useCallback(() => {
    // Stage 1: Fade out content
    setIsContentVisible(false)
    // Stage 2: After fade out, trigger sidebar collapse
    setTimeout(() => {
      toggleBible()
    }, 200)
  }, [toggleBible])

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
        if (newWidth >= 300 && newWidth <= 600) {
          setRightSidebarWidth(newWidth)
        }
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

  const activeFile = items[activeTabId]

  const PRIORITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 }
  const sortedNotes = [...(openNotes || [])]
    .filter((noteId) => {
      const note = items[noteId]
      if (!note) return false
      // Find the parent item of this note
      const parentId = Object.keys(items).find((key) => items[key]?.children?.includes(noteId))
      const parent = items[parentId]
      // If the parent is a file, it MUST be open in openTabs
      if (parent && parent.type === 'file') {
        return openTabs.includes(parentId)
      }
      return true
    })
    .sort((aId, bId) => {
      const a = items[aId]
      const b = items[bId]
      if (!a || !b) return 0
      const pA = PRIORITY_ORDER[a.priority] ?? 3
      const pB = PRIORITY_ORDER[b.priority] ?? 3
      return pA - pB
    })

  const overlayStyles = isOverlayMode
    ? { position: 'fixed', right: 0, top: '32px', height: 'calc(100vh - 32px)', zIndex: 40 }
    : {}

  return (
    <>
      {/* Toggle button */}
      {!isBibleOpen && (
        <button
          onClick={toggleBible}
          className={`
            ${isCompactView ? 'fixed' : 'absolute'}
            right-0 top-1/2 -translate-y-1/2 z-50
            flex items-center gap-1
            pl-2 pr-1.5 py-2.5
            rounded-l-lg border border-r-0
            shadow-sm
            hover:pl-3 hover:shadow-md
            transition-all duration-200 ease-out
          `}
          style={{
            background: 'var(--color-notion-bg)',
            borderColor: 'var(--color-notion-border)',
            color: 'var(--color-notion-text-dim)'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.color = 'var(--color-notion-text)'
            e.currentTarget.style.background = 'var(--color-notion-hover)'
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.color = 'var(--color-notion-text-dim)'
            e.currentTarget.style.background = 'var(--color-notion-bg)'
          }}
          aria-label="Open Story Bible"
        >
          <BookOpen size={15} />
          {openNotes?.length > 0 && (
            <span
              className="
                ml-0.5 min-w-[16px] h-4 px-1
                flex items-center justify-center
                text-[10px] font-bold rounded-full
                bg-blue-500/10 text-blue-500
                dark:bg-blue-400/15 dark:text-blue-400
              "
            >
              {openNotes.length}
            </span>
          )}
        </button>
      )}

      {/* Overlay backdrop */}
      {isBibleOpen && isOverlayMode && (
        <div
          onClick={handleClose}
          className="fixed inset-0 z-30 bg-black/20 dark:bg-black/40 backdrop-blur-[2px] transition-opacity duration-300"
        />
      )}

      {/* Sidebar */}
      <aside
        ref={sidebarRef}
        style={{
          width: isBibleOpen ? (isCompactView ? 300 : rightSidebarWidth) : 0,
          ...overlayStyles,
          background: 'var(--color-notion-sidebar)',
          borderLeftColor: 'var(--color-notion-border)'
        }}
        className={`
          flex-shrink-0 flex flex-col relative border-l
          transition-all duration-300 ease-[cubic-bezier(0.25,0.46,0.45,0.94)]
          ${!isBibleOpen ? 'overflow-hidden pointer-events-none' : ''}
          ${isCompactView ? 'shadow-2xl' : ''}
        `}
      >
        {/* Resize handle */}
        {!isCompactView && (
          <div
            onMouseDown={startResizing}
            className={`
              absolute top-0 left-0 w-[5px] h-full cursor-col-resize z-10
              flex items-center justify-center
              group/resize transition-colors duration-150
              ${isResizing ? 'bg-blue-500/40' : 'hover:bg-blue-500/20'}
            `}
            role="separator"
            aria-orientation="vertical"
          >
            <div
              className={`
                w-[3px] h-8 rounded-full transition-all duration-200
                ${
                  isResizing
                    ? 'bg-blue-500/60 scale-y-100'
                    : 'bg-transparent group-hover/resize:bg-blue-400/40 scale-y-75 group-hover/resize:scale-y-100'
                }
              `}
            />
          </div>
        )}

        {/* Content Wrapper for staged fade */}
        <div
          className={`
            flex flex-col h-full
            transition-opacity duration-210 ease-out
            ${isContentVisible && isBibleOpen ? 'opacity-100' : 'opacity-0'}
          `}
          style={{ width: isCompactView ? 300 : rightSidebarWidth }}
        >
          {/* Header */}
          <div
            className="flex items-center justify-between px-4 pt-5 pb-3"
            style={{ borderBottom: '1px solid var(--color-notion-border)' }}
          >
            <div className="flex items-center gap-2.5">
              <div className="w-6 h-6 rounded-md flex items-center justify-center bg-stone-100 dark:bg-stone-800">
                <BookOpen size={13} className="text-stone-500 dark:text-stone-400" />
              </div>
              <div>
                <h2
                  className="text-[13px] font-semibold leading-tight"
                  style={{ color: 'var(--color-notion-text)' }}
                >
                  Story Bible
                </h2>
                {activeFile && (
                  <p className="text-[10px] text-stone-400 dark:text-stone-500 mt-0.5 leading-tight">
                    {activeFile.name}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1">
              {sortedNotes?.length > 0 && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800 text-stone-400 dark:text-stone-500">
                  {sortedNotes.length}
                </span>
              )}
              <button
                onClick={() => openTab('ai-story-bible')}
                className="
                p-1.5 rounded-md
                text-stone-400 hover:text-indigo-500
                dark:text-stone-500 dark:hover:text-indigo-400
                hover:bg-stone-100 dark:hover:bg-stone-800
                transition-colors duration-150
              "
                title="Open full Story Bible"
                aria-label="Open full Story Bible"
              >
                <Book size={15} />
              </button>
              <button
                onClick={handleClose}
                className="
                p-1.5 rounded-md
                text-stone-400 hover:text-stone-600
                dark:text-stone-500 dark:hover:text-stone-300
                hover:bg-stone-100 dark:hover:bg-stone-800
                transition-colors duration-150
              "
                aria-label="Close Story Bible"
              >
                <PanelRightClose size={15} />
              </button>
            </div>
          </div>

          {/* Notes list */}
          <div
            className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-3"
            style={{
              scrollbarWidth: 'thin',
              scrollbarColor:
                'color-mix(in srgb, var(--color-notion-text-dim) 20%, transparent) transparent'
            }}
          >
            {sortedNotes.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full pb-16 opacity-60">
                <div className="w-14 h-14 rounded-2xl mb-4 flex items-center justify-center bg-stone-100/80 dark:bg-stone-800/50 border border-stone-200/50 dark:border-stone-700/30">
                  <StickyNote
                    size={22}
                    className="text-stone-300 dark:text-stone-600"
                    strokeWidth={1.5}
                  />
                </div>
                <p
                  className="text-[13px] font-medium mb-1"
                  style={{ color: 'var(--color-notion-text-dim)' }}
                >
                  No notes yet
                </p>
                <p className="text-[11px] text-stone-400 dark:text-stone-600 text-center max-w-[180px] leading-relaxed">
                  Notes linked to the current document will appear here
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                {sortedNotes.map((noteId) => (
                  <NoteCard key={noteId} noteId={noteId} />
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  )
}

export default StoryBible
