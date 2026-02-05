import React, { useLayoutEffect, useEffect, useRef, useState } from 'react'
import {
  Scissors,
  Copy,
  ClipboardPaste,
  Maximize,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Trash2
} from 'lucide-react'

const EditorContextMenu = ({ editor, position, onClose, spellCheckData }) => {
  const menuRef = useRef(null)

  const [isClosing, setIsClosing] = useState(false)
  const [coords, setCoords] = useState(position)
  const [origin, setOrigin] = useState('top left')

  const handleClose = () => {
      setIsClosing(true)
      setTimeout(() => {
          onClose()
      }, 150)
  }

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
         
         setCoords({ x, y })
         
         // Calculate origin relative to the new coordinates
         // This ensures the animation grows exactly from the cursor position
         const originX = position.x - x
         const originY = position.y - y
         setOrigin(`${originX}px ${originY}px`)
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
  }, [onClose])

  if (!editor) return null

  // Selection State
  const { from, to, empty } = editor.state.selection
  const hasSelection = !empty

  // Spell Check Actions
  const handleReplace = (suggestion) => {
    if (spellCheckData && editor) {
        const { from, to } = spellCheckData.range
        editor.chain().focus()
            .insertContentAt({ from, to }, suggestion)
            .run()
    }

    handleClose()
  }

  const handleIgnore = async () => {
       // Just close for now, as ignore usually requires session state in specific sidebar
       // But we can trigger a re-scan or add to session ignore set if we had access.
       // For now, let's treat "Ignore" as just closing.
       // Actually, we can add to ignored words if we exposed that action.
       onClose()
  }

  const handleAddToDictionary = async () => {
      if (spellCheckData) {
          await window.api.spellcheck.add(spellCheckData.word)
      }
      onClose()
  }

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
      style={{ top: coords.y, left: coords.x, transformOrigin: origin }}
      className={`fixed z-[100] w-56 bg-white dark:bg-neutral-800 rounded-lg shadow-xl border border-gray-100 dark:border-neutral-700 py-1.5 flex flex-col gap-0.5
        ${isClosing ? 'animate-out fade-out zoom-out-95 duration-150' : 'animate-in fade-in zoom-in-95 duration-100'}
      `}
    >
        {/* Spell Check Suggestions */}
        {spellCheckData && (
            <div className="flex flex-col border-b border-gray-100 dark:border-neutral-700 pb-1 mb-1">
                <div className="px-3 py-1 text-xs font-bold text-red-500 dark:text-red-400 opacity-80 select-none">
                    {spellCheckData.word}
                </div>
                {spellCheckData.suggestions.length > 0 ? (
                    spellCheckData.suggestions.slice(0, 3).map(s => (
                        <button
                            key={s}
                            onClick={() => handleReplace(s)}
                            className="w-full text-left px-3 py-1.5 text-sm font-medium text-gray-800 dark:text-gray-200 hover:bg-blue-50 dark:hover:bg-blue-900/30 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                        >
                            {s}
                        </button>
                    ))
                ) : (
                    <div className="px-3 py-1.5 text-xs text-gray-400 italic">No suggestions</div>
                )}
                
                <div className="flex flex-col mt-1">
                    <button onClick={handleAddToDictionary} className="w-full text-left px-3 py-1.5 text-xs text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-700">
                        Add to Dictionary
                    </button>
                </div>
            </div>
        )}

        {/* Formatting - Only if selection exists */}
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

export default EditorContextMenu
