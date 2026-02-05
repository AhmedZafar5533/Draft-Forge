import React, { useState, useEffect, useRef } from 'react'
import { Check, BookOpen, Ban, X } from 'lucide-react'

const SpellCheckMenu = () => {
  const [visible, setVisible] = useState(false)
  const [position, setPosition] = useState({ x: 0, y: 0 })
  const [data, setData] = useState({ misspelledWord: '', suggestions: [] })
  
  const menuRef = useRef(null)

  useEffect(() => {
    if (!window.api?.spellcheck) return

   const removeListener = window.api.spellcheck.onShow((params) => {
       // Smart Positioning: Prevent clipping
       let x = params.x
       let y = params.y
       
       const width = 220 
       if (x + width > window.innerWidth) {
           x = x - width
       }

       // Check vertical clipping
       const heightEstimate = 250
       const shouldFlip = y + heightEstimate > window.innerHeight
       
       // If flipping, we position based on bottom distance
       const finalY = shouldFlip ? window.innerHeight - y : y
       
       setPosition({ x, y: finalY, placement: shouldFlip ? 'top' : 'bottom' })
       
       setData({ 
           misspelledWord: params.misspelledWord, 
           suggestions: params.suggestions || []
       })
       setVisible(true)
    })

    const handleGlobalClick = () => {
        if (visible) setVisible(false)
    }
    window.addEventListener('click', handleGlobalClick)
    return () => window.removeEventListener('click', handleGlobalClick)
  }, [visible])

  const handleReplace = (word) => {
      window.api.spellcheck.replace(word)
      setVisible(false)
  }

  const handleAdd = () => {
      window.api.spellcheck.add(data.misspelledWord)
      setVisible(false)
  }

  if (!visible) return null

  return (
    <div 
      ref={menuRef}
      className="fixed z-[100] min-w-[200px] bg-white/95 dark:bg-[#1e1e1e]/95 backdrop-blur-md border border-stone-200 dark:border-neutral-700 shadow-xl rounded-xl p-1.5 animate-in fade-in zoom-in-95 duration-100 flex flex-col gap-1 text-left"
      style={{ 
        top: position.placement === 'top' ? 'auto' : position.y + 10, 
        bottom: position.placement === 'top' ? position.y + 10 : 'auto',
        left: position.x 
      }}
    >
       {/* Header */}
       <div className="flex items-center justify-between px-2 py-1.5 border-b border-stone-100 dark:border-white/5 mb-1">
          <span className="text-xs font-bold text-red-500 dark:text-red-400 truncate max-w-[150px]">
             {data.misspelledWord}
          </span>
       </div>
       
       {/* Suggestions */}
       {data.suggestions.length > 0 ? (
          data.suggestions.slice(0, 4).map(suggestion => (
              <button
                key={suggestion}
                onClick={() => handleReplace(suggestion)}
                className="flex items-center gap-2 w-full text-left px-2 py-1.5 text-sm font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-white/10 rounded-lg transition-colors group"
              >
                <Check size={14} className="opacity-0 group-hover:opacity-100 text-green-500 transition-opacity" />
                {suggestion}
              </button>
          ))
       ) : (
          <div className="px-2 py-2 text-xs text-stone-400 italic">No suggestions found</div>
       )}
       
       <div className="h-[1px] bg-stone-100 dark:bg-white/10 my-0.5" />
       
       {/* Actions */}
       <button
            onClick={handleAdd}
            className="flex items-center gap-2 w-full text-left px-2 py-1.5 text-xs text-stone-500 dark:text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-white/10 rounded-lg transition-colors"
        >
            <Ban size={12} />
            Ignore All
        </button>
        <button
            onClick={handleAdd}
            className="flex items-center gap-2 w-full text-left px-2 py-1.5 text-xs text-stone-500 dark:text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-white/10 rounded-lg transition-colors"
        >
            <BookOpen size={12} />
            Add to Dictionary
        </button>
    </div>
  )
}

export default SpellCheckMenu
