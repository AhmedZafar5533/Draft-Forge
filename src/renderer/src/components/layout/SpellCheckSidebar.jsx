import React, { useState, useEffect, useCallback } from 'react'
import { X, Check, BookOpen, Ban, ArrowRight, RefreshCw } from 'lucide-react'
import { useStore } from '../../store/store'

const SpellCheckSidebar = ({ editor, onClose }) => {
  const [errors, setErrors] = useState([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [isScanning, setIsScanning] = useState(true)

  // Scan Function
  const scanDocument = useCallback(async () => {
    if (!editor) return
    setIsScanning(true)
    const text = editor.getText()
    
    try {
        const results = await window.api.spellcheck.checkSpelling(text)
        setErrors(results)
        setCurrentIndex(0)
    } catch (e) {
        console.error('Spellcheck failed:', e)
    } finally {
        setIsScanning(false)
    }
  }, [editor])

  // Initial Scan
  useEffect(() => {
    scanDocument()
  }, [scanDocument])

  // Select Current Error
  useEffect(() => {
    if (!editor || errors.length === 0) return
    
    const error = errors[currentIndex]
    if (error) {
        // Highlight in Editor
        editor.commands.setTextSelection({
            from: error.index + 1, // TipTap is 1-indexed for text? No, standard ProseMirror indexing.
            to: error.index + error.length + 1
        })
        editor.commands.scrollIntoView()
    }
  }, [editor, errors, currentIndex])

  const handleIgnore = () => {
      // Move to next
      if (currentIndex < errors.length - 1) {
          setCurrentIndex(prev => prev + 1)
      } else {
          // Done
          setErrors([])
      }
  }

  const handleAddToDictionary = async () => {
      const error = errors[currentIndex]
      await window.api.spellcheck.add(error.word)
      // Re-scan or just remove this instance? 
      // Re-scan is safer to clear other instances of same word
      scanDocument()
  }

  const handleChange = (suggestion) => {
      const error = errors[currentIndex]
      
      // Replace text
      editor.commands.insertContentAt(
          { from: error.index + 1, to: error.index + error.length + 1 }, 
          suggestion
      )
      
      // Re-scan to update indices (shifting text)
      // Small delay to let editor update
      setTimeout(scanDocument, 100)
  }

  const currentError = errors[currentIndex]

  return (
    <div className="w-80 h-full flex flex-col bg-stone-50 dark:bg-neutral-900 border-l border-stone-200 dark:border-neutral-700 shadow-xl">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-stone-200 dark:border-neutral-700 bg-white dark:bg-neutral-800">
        <h2 className="font-serif font-medium text-stone-800 dark:text-stone-200">Spell Check</h2>
        <button onClick={onClose} className="text-stone-400 hover:text-stone-600 dark:hover:text-stone-300">
          <X size={18} />
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4">
         {isScanning ? (
             <div className="flex flex-col items-center justify-center h-40 text-stone-400 gap-2">
                 <RefreshCw className="animate-spin" />
                 <span className="text-sm">Scanning document...</span>
             </div>
         ) : errors.length === 0 ? (
             <div className="flex flex-col items-center justify-center h-40 text-green-600 dark:text-green-500 gap-2">
                 <Check size={32} />
                 <span className="font-medium">No spelling errors found!</span>
             </div>
         ) : (
             <div className="flex flex-col gap-4">
                 {/* Current Word Context */}
                 <div className="bg-white dark:bg-neutral-800 p-4 rounded-lg shadow-sm border border-stone-200 dark:border-neutral-700 text-center">
                     <span className="text-sm text-stone-500 uppercase tracking-widest mb-2 block">Misspelled</span>
                     <div className="text-2xl font-bold text-red-600 dark:text-red-400 mb-4 font-serif">
                         {currentError.word}
                     </div>
                     <div className="flex items-center justify-center gap-2 text-xs text-stone-400">
                         {currentIndex + 1} of {errors.length}
                     </div>
                 </div>

                 {/* Suggestions */}
                 <div className="flex flex-col gap-2">
                     <span className="text-xs font-semibold text-stone-500 uppercase">Suggestions</span>
                     {currentError.suggestions.slice(0, 5).map(s => (
                         <button
                            key={s}
                            onClick={() => handleChange(s)}
                            className="bg-white dark:bg-neutral-800 hover:bg-blue-50 dark:hover:bg-blue-900/20 border border-stone-200 dark:border-neutral-700 px-3 py-2.5 rounded-md text-left text-sm font-medium text-stone-700 dark:text-stone-200 transition-colors flex items-center gap-2 group"
                         >
                            <span className="w-1.5 h-1.5 rounded-full bg-blue-500 opacity-0 group-hover:opacity-100 transition-opacity" />
                            {s}
                         </button>
                     ))}
                 </div>
                 
                 <div className="h-px bg-stone-200 dark:bg-neutral-700 my-2" />

                 {/* Actions */}
                 <div className="grid grid-cols-2 gap-2">
                     <button 
                        onClick={handleIgnore}
                        className="flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-neutral-800 rounded-md border border-stone-200 dark:border-neutral-700 transition-colors"
                     >
                         <ArrowRight size={14} /> Ignore
                     </button>
                     <button 
                        onClick={handleAddToDictionary}
                        className="flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-neutral-800 rounded-md border border-stone-200 dark:border-neutral-700 transition-colors"
                     >
                         <BookOpen size={14} /> Add Pattern
                     </button>
                 </div>
             </div>
         )}
      </div>
    </div>
  )
}

export default SpellCheckSidebar
