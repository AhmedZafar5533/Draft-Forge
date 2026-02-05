import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { X, Check, BookOpen, Ban, ArrowRight, RefreshCw, Layers } from 'lucide-react'
import { useStore } from '../../store/store'

const SpellCheckSidebar = ({ editor, onClose }) => {
  const { 
    spellCheckSidebarWidth, 
    setSpellCheckSidebarWidth,
    windowWidth
  } = useStore()
  
  const [errors, setErrors] = useState([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [isScanning, setIsScanning] = useState(false)
  
  // Session-based ignored words
  const [ignoredWords, setIgnoredWords] = useState(new Set())
  const [isResizing, setIsResizing] = useState(false)
  const sidebarRef = useRef(null)

  const isCompactView = windowWidth < 1200 // Match Story Bible breakpoint or standard 900? Let's check store.
  // Store uses 900 for sidebar collapsing. StoryBible might use bibleWidth.
  // We'll stick to a reasonable breakpoint or just use the width from store if we want consistency.
  // Binder uses 900. Let's use 900 for compact view consistency.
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
        // Right sidebar: width = windowWidth - mouseX
        const newWidth = window.innerWidth - e.clientX
        if (newWidth >= 280 && newWidth <= 500) setSpellCheckSidebarWidth(newWidth)
      }
    },
    [isResizing, setSpellCheckSidebarWidth]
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

  // --- Scanning ---

  const scanDocument = useCallback(async () => {
    if (!editor) return
    setIsScanning(true)
    const text = editor.getText()

    
    try {
        const results = await window.api.spellcheck.checkSpelling(text)
        // console.log('[Sidebar] Scan results:', results)
        
        // Filter out ignored words
        const filtered = results.filter(err => !ignoredWords.has(err.word))
        
        setErrors(filtered)
        // Reset index if out of bounds, but try to keep position if possible? 
        // Simpler to reset to 0 or stay at current if valid.
        setCurrentIndex(prev => Math.min(prev, Math.max(0, filtered.length - 1)))
    } catch (e) {
        console.error('Spellcheck failed:', e)
        useStore.getState().addNotification('error', 'Spellcheck failed')
    } finally {
        setIsScanning(false)
    }
  }, [editor, ignoredWords])

  // Initial Scan & Re-scan when ignored list changes
  useEffect(() => {
    scanDocument()
  }, [scanDocument])

  // Listen for editor updates
  const scanTimeoutRef = useRef(null)

  useEffect(() => {
    if (!editor) return

    const handleUpdate = () => {
      // Clear existing timeout
      if (scanTimeoutRef.current) {
        clearTimeout(scanTimeoutRef.current)
      }
      
      // Set new timeout (debounce)
      scanTimeoutRef.current = setTimeout(() => {
        scanDocument()
      }, 1000)
    }

    editor.on('update', handleUpdate)

    return () => {
      editor.off('update', handleUpdate)
      if (scanTimeoutRef.current) {
        clearTimeout(scanTimeoutRef.current)
      }
    }
  }, [editor, scanDocument])

  // --- Navigation & Highlighting ---

  const currentError = errors[currentIndex]

  // Highlight current error in editor
  useEffect(() => {
    if (!editor || !currentError) return
    
    // Select the error
    try {
        editor.commands.setTextSelection({
            from: currentError.index + 1,
            to: currentError.index + currentError.length + 1
        })
        editor.commands.scrollIntoView()
    } catch (e) {
        console.warn('Could not select error (document changed?)', e)
    }
  }, [editor, currentError]) // Only run when currentError changes

  // --- Context Extraction ---
  
  const contextSentence = useMemo(() => {
    if (!editor || !currentError) return null
    
    const text = editor.getText()
    const { index, length } = currentError
    
    // Simple sentence detection (look for . ! ? or line breaks)
    // Working backwards from error
    let start = index
    while (start > 0 && !/[.!?\n]/.test(text[start - 1])) {
        start--
    }
    
    // Working forwards from error
    let end = index + length
    while (end < text.length && !/[.!?\n]/.test(text[end])) {
        end++
    }
    
    const prefix = text.slice(start, index).trimStart()
    const suffix = text.slice(index + length, end + 1).trimEnd() // Include punctuation
    const word = text.slice(index, index + length)
    
    return { prefix, word, suffix }
  }, [editor, currentError])


  // --- Actions ---

  const nextError = () => {
    if (currentIndex < errors.length - 1) {
        setCurrentIndex(prev => prev + 1)
    } else {
        // Wrap around or finish? Let's stay at end or show "Done" state
        // If we just fixed the last one, errors.length will decrease, handled by effect
    }
  }

  const handleIgnore = () => {
      // Just move to next
      nextError()
  }

  const handleIgnoreAll = () => {
      if (!currentError) return
      setIgnoredWords(prev => {
          const next = new Set(prev)
          next.add(currentError.word)
          return next
      })
      // Scan will trigger automatically due to dependency
  }

  const handleAddToDictionary = async () => {
      if (!currentError) return
      await window.api.spellcheck.add(currentError.word)
      // This persists in Electron, so we should also ignore it locally for this session update
      // Or just re-scan (re-scan should clear it if Electron now accepts it)
      scanDocument()
  }

  const handleChange = (suggestion) => {
      if (!currentError) return
      
      // Replace text
      editor.chain()
        .focus()
        .insertContentAt(
            { from: currentError.index + 1, to: currentError.index + currentError.length + 1 }, 
            suggestion
        )
        .run()
      
      // Re-scan with delay
      setTimeout(scanDocument, 50)
  }

  const handleChangeAll = (suggestion) => {
      if (!currentError) return
      const targetWord = currentError.word
      
      // Find all occurrences of this word in current error list
      // We must sort descending by index to replace without breaking indices
      const occurrences = errors.filter(e => e.word === targetWord).sort((a, b) => b.index - a.index)
      
      editor.chain().focus()
      
      occurrences.forEach(err => {
          editor.commands.insertContentAt(
            { from: err.index + 1, to: err.index + err.length + 1 }, 
            suggestion
          )
      })
      
      editor.commands.run()
      
      setTimeout(scanDocument, 50)
  }

  // --- Render ---

  if (!editor) return null

  return (
    <div 
        ref={sidebarRef}
        style={{
            width: isOverlayMode ? 320 : spellCheckSidebarWidth,
            ...(isOverlayMode ? { position: 'fixed', right: 0, top: 0, height: '100vh', zIndex: 50 } : {}) // High z-index for overlay
        }}
        className={`flex flex-col bg-stone-50 dark:bg-neutral-900 border-l border-stone-200 dark:border-neutral-700 shadow-xl relative h-full`}
    >
      {/* Resize Handle (Left side) */}
      {!isOverlayMode && (
        <div
            onMouseDown={startResizing}
            className={`absolute top-0 left-0 w-1 h-full cursor-col-resize hover:bg-blue-500/50 transition-colors z-10 ${isResizing ? 'bg-blue-500' : 'bg-transparent'}`}
        />
      )}
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-stone-200 dark:border-neutral-700 bg-white dark:bg-neutral-800">
        <h2 className="font-serif font-medium text-stone-800 dark:text-stone-200 flex items-center gap-2">
            <Check className="text-blue-500" size={18} />
            Spell Check
        </h2>
        <button onClick={onClose} className="text-stone-400 hover:text-stone-600 dark:hover:text-stone-300">
          <X size={18} />
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
         {isScanning && !currentError ? (
             <div className="flex flex-col items-center justify-center p-8 text-stone-400 gap-2 animate-pulse">
                 <RefreshCw className="animate-spin" />
                 <span className="text-sm">Scanning...</span>
             </div>
         ) : errors.length === 0 ? (
             <div className="flex flex-col items-center justify-center p-8 text-green-600 dark:text-green-500 gap-3 text-center">
                 <div className="w-12 h-12 bg-green-100 dark:bg-green-900/30 rounded-full flex items-center justify-center">
                    <Check size={24} />
                 </div>
                 <div>
                    <h3 className="font-medium">All clear!</h3>
                    <p className="text-sm text-stone-500 dark:text-stone-400 mt-1">No spelling errors found.</p>
                 </div>
             </div>
         ) : currentError && (
             <>
                 {/* Progress */}
                 {/* <div className="text-xs text-stone-400 text-right">
                     Error {currentIndex + 1} of {errors.length}
                 </div> */}

                 {/* Context Card */}
                 <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl shadow-sm border border-stone-200 dark:border-neutral-700">
                     <div className="text-sm font-medium text-stone-400 uppercase tracking-wider mb-3 flex justify-between">
                        <span>Context</span>
                        <span>{currentIndex + 1} / {errors.length}</span>
                     </div>
                     
                     <div className="text-lg leading-relaxed text-stone-600 dark:text-stone-300 font-serif">
                         {contextSentence ? (
                            <>
                                {contextSentence.prefix}
                                <span className="bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 font-bold px-1 rounded mx-0.5 border-b-2 border-red-500 dark:border-red-400">
                                    {contextSentence.word}
                                </span>
                                {contextSentence.suffix}
                            </>
                         ) : (
                             <span className="text-red-600 font-bold">{currentError.word}</span>
                         )}
                     </div>
                 </div>

                 {/* Suggestions */}
                 <div className="flex flex-col gap-2">
                     <span className="text-xs font-semibold text-stone-500 uppercase px-1">Suggestions</span>
                     {currentError.suggestions.length > 0 ? (
                        currentError.suggestions.slice(0, 5).map(s => (
                             <div key={s} className="flex gap-1 group">
                                <button
                                    onClick={() => handleChange(s)}
                                    className="flex-1 bg-white dark:bg-neutral-800 hover:bg-blue-50 dark:hover:bg-blue-900/20 border border-stone-200 dark:border-neutral-700 hover:border-blue-200 dark:hover:border-blue-800 px-3 py-2.5 rounded-lg text-left text-sm font-medium text-stone-700 dark:text-stone-200 transition-all flex items-center gap-2"
                                >
                                    {s}
                                </button>
                                <button
                                    onClick={() => handleChangeAll(s)}
                                    className="px-2 bg-white dark:bg-neutral-800 hover:bg-blue-50 dark:hover:bg-blue-900/20 border border-stone-200 dark:border-neutral-700 hover:border-blue-200 dark:hover:border-blue-800 rounded-lg text-stone-400 hover:text-blue-600 dark:hover:text-blue-400 transition-all"
                                    title="Change All"
                                >
                                    <Layers size={16} />
                                </button>
                             </div>
                        ))
                     ) : (
                         <div className="p-4 bg-stone-50 dark:bg-neutral-800/50 rounded-lg text-sm text-stone-500 italic text-center border border-stone-100 dark:border-neutral-800">
                             No suggestions available
                         </div>
                     )}
                 </div>
                 
                 <div className="h-px bg-stone-200 dark:bg-neutral-700 my-1" />

                 {/* Secondary Actions */}
                 <div className="flex flex-col gap-2">
                    <button 
                        onClick={handleIgnore}
                        className="w-full flex items-center justify-between px-3 py-2 text-sm text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-neutral-800 rounded-lg transition-colors"
                    >
                        <span>Ignore Once</span>
                        <ArrowRight size={14} />
                    </button>
                    <button 
                        onClick={handleIgnoreAll}
                        className="w-full flex items-center justify-between px-3 py-2 text-sm text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-neutral-800 rounded-lg transition-colors"
                    >
                        <span>Ignore All</span>
                        <Layers size={14} />
                    </button>
                    <button 
                        onClick={handleAddToDictionary}
                        className="w-full flex items-center justify-between px-3 py-2 text-sm text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-neutral-800 rounded-lg transition-colors"
                    >
                        <span>Add to Dictionary</span>
                        <BookOpen size={14} />
                    </button>
                 </div>
             </>
         )}
      </div>
    </div>
  )
}

export default SpellCheckSidebar
