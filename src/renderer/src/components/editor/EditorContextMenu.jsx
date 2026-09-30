import PropTypes from 'prop-types'
import { useLayoutEffect, useEffect, useRef, useState, useCallback } from 'react'
import {
  Scissors,
  Copy,
  ClipboardPaste,
  Maximize,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Trash2,
  Link2Off,
  EyeOff,
  MessageSquarePlus
} from 'lucide-react'
import { useStore } from '../../store/store'
const EditorContextMenu = ({ editor, position, onClose, spellCheckData, grammarCheckData }) => {
  const openCommentsSidebar = useStore((state) => state.openCommentsSidebar)
  const menuRef = useRef(null)
  const [isClosing, setIsClosing] = useState(false)
  const handleClose = useCallback(() => {
    setIsClosing(true)
    setTimeout(() => {
      onClose()
    }, 150)
  }, [onClose])
  useLayoutEffect(() => {
    if (menuRef.current) {
      const rect = menuRef.current.getBoundingClientRect()
      let { x, y } = position

      // Horizontal adjustment
      if (x + rect.width > window.innerWidth) {
        x = window.innerWidth - rect.width - 10
      }

      // Vertical adjustment
      if (y + rect.height > window.innerHeight) {
        y = window.innerHeight - rect.height - 10
      }
      menuRef.current.style.left = `${x}px`
      menuRef.current.style.top = `${y}px`

      // Calculate origin relative to the new coordinates
      // This ensures the animation grows exactly from the cursor position
      const originX = position.x - x
      const originY = position.y - y
      menuRef.current.style.transformOrigin = `${originX}px ${originY}px`
    }
  }, [position])
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        handleClose()
      }
    }
    // Also close on scroll or generic click
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [handleClose])
  if (!editor) return null

  // Selection State
  const { empty } = editor.state.selection
  const hasSelection = !empty

  // Spell Check Actions

  // Clipboard Actions
  const handleCut = () => {
    // Tiptap doesn't have a direct 'cut' command without clipboard API access usually,
    // but in Electron/Chrome document.execCommand('cut') works or we use the API.
    // However, the best way for 'Cut' in Tiptap is to copy then delete.
    // Or try standard execution.
    document.execCommand('cut')
    // Fallback if that fails but usually works in electron renderer if focused
    if (hasSelection) editor.chain().deleteSelection().run()
    onClose()
  }
  const handleCopy = () => {
    document.execCommand('copy')
    onClose()
  }
  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText()
      if (text) {
        editor.chain().focus().insertContent(text).run()
      }
    } catch (err) {
      console.error('Paste failed:', err)
      // Fallback or notify user
    }
    onClose()
  }
  const handleSelectAll = () => {
    editor.chain().focus().selectAll().run()
    onClose()
  }
  const handleDelete = () => {
    editor.chain().focus().deleteSelection().run()
    onClose()
  }

  // Formatting Actions
  const toggleMark = (mark) => {
    editor.chain().focus().toggleMark(mark).run()
    handleClose()
  }
  return (
    <div
      ref={menuRef}
      style={{
        top: position.y,
        left: position.x
      }}
      className={`fixed z-[100] w-56 bg-white dark:bg-neutral-800 rounded-lg shadow-xl border border-gray-100 dark:border-neutral-700 py-1.5 flex flex-col gap-0.5
        ${isClosing ? 'animate-out fade-out zoom-out-95 duration-150' : 'animate-in fade-in zoom-in-95 duration-100'}
      `}
    >
      {/* Spell Check Suggestions */}
      {spellCheckData && (spellCheckData.suggestions.length > 0 || spellCheckData.originalWord) && (
        <>
          {spellCheckData.suggestions.slice(0, 3).map((suggestion, index) => (
            <button
              key={index}
              onClick={() => {
                const { from, to } = editor.state.selection
                editor
                  .chain()
                  .focus()
                  .insertContentAt(
                    {
                      from,
                      to
                    },
                    suggestion
                  )
                  .run()
                handleClose()
              }}
              className="w-full text-left px-3 py-1.5 text-sm font-medium text-gray-900 dark:text-gray-100 hover:bg-blue-50 dark:hover:bg-blue-900/30 hover:text-blue-600 dark:hover:text-blue-400"
            >
              {suggestion}
            </button>
          ))}
          {/* No suggestions state */}
          {spellCheckData.suggestions.length === 0 && (
            <div className="px-3 py-1.5 text-xs text-gray-400 italic">No suggestions</div>
          )}

          <button
            onClick={() => {
              spellCheckData.onAddToDictionary()
              handleClose()
            }}
            className="w-full text-left px-3 py-1.5 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-neutral-700 flex items-center gap-2"
          >
            <div className="w-5 flex justify-center opacity-70">
              <span className="text-xs font-bold">+</span>
            </div>
            <span>Add to Dictionary</span>
          </button>

          {spellCheckData.onIgnoreOnce && spellCheckData.onIgnoreAll && (
            <div className="flex w-full divide-x divide-gray-100 dark:divide-neutral-700 hover:bg-gray-100 dark:hover:bg-neutral-700 rounded-md transition-colors my-0.5">
              <button
                onClick={() => {
                  spellCheckData.onIgnoreOnce()
                  handleClose()
                }}
                className="flex-1 px-3 py-1.5 text-sm font-medium text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-gray-100 flex items-center justify-center gap-1.5 transition-colors"
                title="Ignore this specific occurrence"
              >
                <EyeOff size={13} className="opacity-70" />
                <span>Ignore Once</span>
              </button>
              <button
                onClick={() => {
                  spellCheckData.onIgnoreAll()
                  handleClose()
                }}
                className="flex-1 px-3 py-1.5 text-sm font-medium text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-gray-100 flex items-center justify-center gap-1.5 transition-colors"
                title="Ignore all occurrences in this file"
              >
                <EyeOff size={13} className="opacity-70" />
                <span>Ignore All</span>
              </button>
            </div>
          )}

          <div className="h-px bg-gray-100 dark:bg-neutral-700 my-1 mx-2" />
        </>
      )}

      {/* Grammar Check Suggestions */}
      {grammarCheckData && (
        <>
          {grammarCheckData.suggestions.length > 0 && (
            <div className="px-3 py-1 text-[10px] font-semibold text-gray-400 uppercase tracking-tight opacity-70">
              Grammar Suggestions
            </div>
          )}
          {grammarCheckData.suggestions.slice(0, 3).map((suggestion, index) => (
            <button
              key={index}
              onClick={() => {
                const { from, to } = editor.state.selection
                editor
                  .chain()
                  .focus()
                  .insertContentAt(
                    {
                      from,
                      to
                    },
                    suggestion
                  )
                  .run()
                handleClose()
              }}
              className="w-full text-left px-3 py-1.5 text-sm font-medium text-gray-900 dark:text-gray-100 hover:bg-emerald-50 dark:hover:bg-emerald-900/30 hover:text-emerald-600 dark:hover:text-emerald-400"
            >
              <span className="opacity-70 mr-1.5">Change to:</span>
              {suggestion}
            </button>
          ))}
          {grammarCheckData.message && grammarCheckData.suggestions.length === 0 && (
            <div className="px-3 py-1.5 text-xs text-gray-500 bg-gray-50/50 dark:bg-neutral-900/50 border-y border-gray-100/50 dark:border-neutral-700/50 my-0.5">
              <span className="font-semibold block mb-0.5 text-orange-500 dark:text-orange-400">
                Issue:
              </span>
              {grammarCheckData.message}
            </div>
          )}
          {grammarCheckData.onIgnoreOnce && grammarCheckData.onIgnoreAll && (
            <div className="flex w-full divide-x divide-gray-100 dark:divide-neutral-700 hover:bg-gray-100 dark:hover:bg-neutral-700 rounded-md transition-colors my-0.5">
              <button
                onClick={() => {
                  grammarCheckData.onIgnoreOnce()
                  handleClose()
                }}
                className="flex-1 px-3 py-1.5 text-sm font-medium text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-gray-100 flex items-center justify-center gap-1.5 transition-colors text-center"
                title="Ignore this specific occurrence"
              >
                <EyeOff size={13} className="opacity-70" />
                <span>Ignore Once</span>
              </button>
              <button
                onClick={() => {
                  grammarCheckData.onIgnoreAll()
                  handleClose()
                }}
                className="flex-1 px-3 py-1.5 text-sm font-medium text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-gray-100 flex items-center justify-center gap-1.5 transition-colors text-center"
                title="Ignore all occurrences in this file"
              >
                <EyeOff size={13} className="opacity-70" />
                <span>Ignore All</span>
              </button>
            </div>
          )}
          <div className="h-px bg-gray-100 dark:bg-neutral-700 my-1 mx-2" />
        </>
      )}

      {/* Link Actions */}
      {editor.isActive('link') && (
        <>
          <button
            onClick={() => {
              editor.chain().focus().unsetLink().run()
              handleClose()
            }}
            className="w-full text-left px-3 py-1.5 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-neutral-700 flex items-center gap-2.5"
          >
            <div className="w-5 flex justify-center text-gray-500 dark:text-gray-400">
              <Link2Off size={14} className="opacity-70" />
            </div>
            <span>Remove Link</span>
          </button>
          <div className="h-px bg-gray-100 dark:bg-neutral-700 my-1 mx-2" />
        </>
      )}

      {hasSelection && (
        <div className="px-2 py-1.5 mb-1.5 border-b border-gray-100 dark:border-neutral-700 flex justify-between gap-1">
          <button
            onClick={() => toggleMark('bold')}
            className={`p-1.5 rounded hover:bg-gray-100 dark:hover:bg-neutral-700 transition-colors ${editor.isActive('bold') ? 'bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400' : 'text-gray-600 dark:text-neutral-400'}`}
            title="Bold"
          >
            <Bold size={16} />
          </button>
          <button
            onClick={() => toggleMark('italic')}
            className={`p-1.5 rounded hover:bg-gray-100 dark:hover:bg-neutral-700 transition-colors ${editor.isActive('italic') ? 'bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400' : 'text-gray-600 dark:text-neutral-400'}`}
            title="Italic"
          >
            <Italic size={16} />
          </button>
          <button
            onClick={() => toggleMark('underline')}
            className={`p-1.5 rounded hover:bg-gray-100 dark:hover:bg-neutral-700 transition-colors ${editor.isActive('underline') ? 'bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400' : 'text-gray-600 dark:text-neutral-400'}`}
            title="Underline"
          >
            <Underline size={16} />
          </button>
          <button
            onClick={() => toggleMark('strike')}
            className={`p-1.5 rounded hover:bg-gray-100 dark:hover:bg-neutral-700 transition-colors ${editor.isActive('strike') ? 'bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400' : 'text-gray-600 dark:text-neutral-400'}`}
            title="Strikethrough"
          >
            <Strikethrough size={16} />
          </button>
        </div>
      )}

      {hasSelection && (
        <button
          onClick={() => {
            const id = crypto.randomUUID()
            editor
              .chain()
              .focus()
              .setComment({
                id,
                text: '',
                timestamp: Date.now()
              })
              .run()
            openCommentsSidebar()
            handleClose()
          }}
          className="w-full text-left px-3 py-1.5 text-sm text-yellow-700 dark:text-yellow-400 hover:bg-yellow-50 dark:hover:bg-yellow-900/20 flex items-center gap-2.5 font-medium"
        >
          <div className="w-5 flex justify-center text-yellow-600 dark:text-yellow-500">
            <MessageSquarePlus size={14} />
          </div>
          <span>Add Comment</span>
        </button>
      )}

      {/* Std Actions */}
      {hasSelection && (
        <button
          onClick={handleCut}
          className="w-full text-left px-3 py-1.5 text-sm text-gray-700 dark:text-neutral-300 hover:bg-gray-100 dark:hover:bg-neutral-700 flex items-center gap-2.5"
        >
          <div className="w-5 flex justify-center text-gray-500 dark:text-gray-400">
            <Scissors size={14} className="opacity-70" />
          </div>
          <span>Cut</span>
          <span className="ml-auto text-xs text-gray-400">Ctrl+X</span>
        </button>
      )}

      {hasSelection && (
        <button
          onClick={handleCopy}
          className="w-full text-left px-3 py-1.5 text-sm text-gray-700 dark:text-neutral-300 hover:bg-gray-100 dark:hover:bg-neutral-700 flex items-center gap-2.5"
        >
          <div className="w-5 flex justify-center text-gray-500 dark:text-gray-400">
            <Copy size={14} className="opacity-70" />
          </div>
          <span>Copy</span>
          <span className="ml-auto text-xs text-gray-400">Ctrl+C</span>
        </button>
      )}

      <button
        onClick={handlePaste}
        className="w-full text-left px-3 py-1.5 text-sm text-gray-700 dark:text-neutral-300 hover:bg-gray-100 dark:hover:bg-neutral-700 flex items-center gap-2.5"
      >
        <div className="w-5 flex justify-center text-gray-500 dark:text-gray-400">
          <ClipboardPaste size={14} className="opacity-70" />
        </div>
        <span>Paste</span>
        {/* Paste shortcut hint often Ctrl+V */}
        <span className="ml-auto text-xs text-gray-400">Ctrl+V</span>
      </button>

      {hasSelection && (
        <button
          onClick={handleDelete}
          className="w-full text-left px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 flex items-center gap-2.5"
        >
          <div className="w-5 flex justify-center text-red-500 dark:text-red-400">
            <Trash2 size={14} className="opacity-70" />
          </div>
          <span>Delete</span>
          <span className="ml-auto text-xs text-red-400">Del</span>
        </button>
      )}

      <div className="h-px bg-gray-100 dark:bg-neutral-700 my-1 mx-2" />

      <button
        onClick={handleSelectAll}
        className="w-full text-left px-3 py-1.5 text-sm text-gray-700 dark:text-neutral-300 hover:bg-gray-100 dark:hover:bg-neutral-700 flex items-center gap-2.5"
      >
        <div className="w-5 flex justify-center text-gray-500 dark:text-gray-400">
          <Maximize size={14} className="opacity-70" />
        </div>
        <span>Select All</span>
        <span className="ml-auto text-xs text-gray-400">Ctrl+A</span>
      </button>
    </div>
  )
}
EditorContextMenu.propTypes = {
  editor: PropTypes.object,
  grammarCheckData: PropTypes.object,
  onClose: PropTypes.func,
  position: PropTypes.object,
  spellCheckData: PropTypes.object
}
export default EditorContextMenu
