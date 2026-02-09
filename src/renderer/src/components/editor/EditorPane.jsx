import React, { useEffect, useRef, useCallback, useMemo } from 'react'
import { FileText } from 'lucide-react'
import { useEditor, EditorContent } from '@tiptap/react'
import { useStore } from '../../store/store'
import SnapshotDiffView from './SnapshotDiffView'
import ConfirmationModal from '../ui/ConfirmationModal'
import EditorContextMenu from './EditorContextMenu'
import { getEditorExtensions } from './editorConfig'
import { shallow } from 'zustand/shallow'

const EditorPane = ({ fileId, isActive = true, onEditorReady }) => {
  // Atomic Selectors to prevent re-renders
  const updateItemContent = useStore((state) => state.updateItemContent)
  const setWordCount = useStore((state) => state.setWordCount)
  const closeSnapshotView = useStore((state) => state.closeSnapshotView)

  const fontFamily = useStore((state) => state.fontFamily)
  const fontSize = useStore((state) => state.fontSize)
  const isTypewriterMode = useStore((state) => state.isTypewriterMode)
  const isFocusMode = useStore((state) => state.isFocusMode)
  const activeSnapshot = useStore((state) => state.activeSnapshot)

  // Select specific item content safely
  const itemContent = useStore(useCallback((state) => state.items[fileId]?.content, [fileId]))
  const itemName = useStore(useCallback((state) => state.items[fileId]?.name, [fileId]))
  const itemType = useStore(useCallback((state) => state.items[fileId]?.type, [fileId]))
  const itemExists = useStore(useCallback((state) => !!state.items[fileId], [fileId]))

  const tabScrollPositions = useStore((state) => state.tabScrollPositions)
  const setScrollPosition = useStore((state) => state.setScrollPosition)

  const lastSavedContent = useRef('')
  const saveTimeoutRef = useRef(null)
  const editorContainerRef = useRef(null)

  // Memoize extensions
  const extensions = useMemo(() => getEditorExtensions(), [])

  // Create editor instance
  const editor = useEditor(
    {
      extensions,
      content: '',
      editorProps: {
        attributes: {
          class:
            'prose prose-lg prose-slate dark:prose-invert focus:outline-none max-w-none min-h-[50vh] prose-img:rounded-xl prose-headings:font-medium prose-p:leading-relaxed prose-a:no-underline hover:prose-a:underline',
          style: `font-family: "${fontFamily}", sans-serif; font-size: ${fontSize}px;`,
          spellcheck: 'false'
        }
      }
    },
    [extensions]
  ) // Dependency on memoized extensions

  // Notify parent when editor is ready
  useEffect(() => {
    if (editor && onEditorReady) {
      onEditorReady(editor)
    }
  }, [editor, onEditorReady])

  // Update editor styles when font settings change
  useEffect(() => {
    if (editor) {
      editor.setOptions({
        editorProps: {
          attributes: {
            class:
              'prose prose-lg prose-stone dark:prose-invert focus:outline-none max-w-none min-h-[70vh] prose-img:rounded-xl prose-headings:font-serif',
            style: `font-family: "${fontFamily}", serif; font-size: ${fontSize}px; line-height: 1.8;`,
            spellcheck: 'false'
          }
        }
      })
    }
  }, [editor, fontFamily, fontSize])

  // Handle external updates (e.g. Restore)
  useEffect(() => {
    if (!editor || !fileId || !itemExists) return

    // Detect external change
    if (itemContent && JSON.stringify(itemContent) !== JSON.stringify(lastSavedContent.current)) {
      // console.log('[Editor] External content update detected')

      // Preserve cursor position if possible?
      // Setting content resets cursor to start usually.
      // For restores, this is fine.
      editor.commands.setContent(itemContent)
      lastSavedContent.current = itemContent
    }
  }, [itemContent, fileId, editor, itemExists])

  // Load content when fileId changes - now via IPC
  useEffect(() => {
    if (!editor || !fileId) return

    const loadContent = async () => {
      try {
        const result = await window.api.file.read(fileId)
        if (result?.success) {
          const content = result.content || ''
          // Only update if content is different (avoid cursor jump)
          if (lastSavedContent.current !== content) {
            editor.commands.setContent(content)
            lastSavedContent.current = content
            // Sync store immediately so SnapshotDiffView has current content
            updateItemContent(fileId, content)

            lastSnapshotRef.current = {
              time: Date.now(),
              charCount: editor.getText().replace(/\s/g, '').length
            }
            // Auto-focus the editor if it's a new file open, but if restoring scroll, maybe not?
            // Actually, focusing grabs scroll.
            // If we want to restore scroll, we should do it AFTER focus or normalize it.
            editor.commands.focus()

            // Restore Scroll Position
            requestAnimationFrame(() => {
              const savedPos = useStore.getState().tabScrollPositions[fileId] || 0
              if (editorContainerRef.current) {
                editorContainerRef.current.scrollTop = savedPos
                // console.log('[Editor] Restored scroll:', savedPos)
              }
            })
          }
        } else {
          // Fallback to local state if IPC fails
          const content = itemContent || ''
          if (lastSavedContent.current !== content) {
            editor.commands.setContent(content)
            lastSavedContent.current = content
          }
        }
      } catch (error) {
        console.error('Failed to load file content:', error)
        useStore.getState().addNotification('error', `Failed to load content: ${error.message}`)
        // Fallback to local state
        const content = itemContent || ''
        if (lastSavedContent.current !== content) {
          editor.commands.setContent(content)
          lastSavedContent.current = content
        }
      }
    }

    loadContent()
  }, [editor, fileId])

  // Scroll Persistence: Save on unmount/change
  useEffect(() => {
    // Restore logic is handled in loadContent for initial load.
    // But what if we switch back to a loaded editor?
    // Tiptap useEditor might preserve instance, but loadContent re-runs on fileId change.

    return () => {
      // Save scroll position for the CURRENT fileId before it changes
      if (fileId && editorContainerRef.current) {
        const pos = editorContainerRef.current.scrollTop
        setScrollPosition(fileId, pos)
        // console.log('[Editor] Saved scroll for', fileId, pos)
      }
    }
  }, [fileId, setScrollPosition])

  // Title Logic
  const [title, setTitle] = React.useState(itemName || '')

  useEffect(() => {
    setTitle(itemName || '')
  }, [itemName])

  const titleTimeoutRef = useRef(null)
  const handleTitleChange = (e) => {
    const newName = e.target.value
    setTitle(newName)

    // Debounced Rename
    if (titleTimeoutRef.current) clearTimeout(titleTimeoutRef.current)
    titleTimeoutRef.current = setTimeout(() => {
      window.api.item.rename(fileId, newName)
    }, 500)
  }

  // Auto-resize title textarea
  const titleRef = useRef(null)
  useEffect(() => {
    if (titleRef.current) {
      titleRef.current.style.height = 'auto'
      titleRef.current.style.height = titleRef.current.scrollHeight + 'px'
    }
  }, [title])

  // Debounced save function
  const saveContent = useCallback(() => {
    if (!fileId || !editor) return

    // Clear pending save
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current)
    }

    // Debounce: save after 1000ms of no typing
    saveTimeoutRef.current = setTimeout(() => {
      const content = editor.getJSON()
      if (content) {
        updateItemContent(fileId, content)
        lastSavedContent.current = content
      }
    }, 1000)
  }, [fileId, editor, updateItemContent])

  // Debounced Word Count
  const updateWordCount = useCallback(() => {
    if (!editor) return
    const text = editor.getText()
    const words = text
      .trim()
      .split(/\s+/)
      .filter((w) => w.length > 0).length
    setWordCount(words)
  }, [editor, setWordCount])

  // Debounce ref for word count
  const wordCountTimeoutRef = useRef(null)

  const debouncedUpdateWordCount = useCallback(() => {
    if (wordCountTimeoutRef.current) clearTimeout(wordCountTimeoutRef.current)
    wordCountTimeoutRef.current = setTimeout(updateWordCount, 1000)
  }, [updateWordCount])

  const lastSnapshotRef = useRef({ time: Date.now(), charCount: 0 })
  const idleTimeoutRef = useRef(null)

  // Debounced diff save (2-3s)
  const diffSaveTimeoutRef = useRef(null)

  const saveDiff = useCallback(
    (content) => {
      window.api.snapshot.saveDiff(fileId, content).catch((e) => {
        console.error(e)
        // Silent fail for diffs usually, or maybe info?
        // useStore.getState().addNotification('error', 'Auto-save diff failed')
      })
    },
    [fileId]
  )

  const handleContentChange = useCallback(
    (editor, transaction) => {
      if (!fileId) return

      // OPTIMIZATION: Only proceed if document actually changed
      if (!transaction.docChanged) return

      const content = editor.getJSON()
      const text = editor.getText()

      // 1. Update Core Content (Debounced)
      saveContent()
      debouncedUpdateWordCount()

      // 2. Incremental Diff Save (Debounce 3s)
      if (diffSaveTimeoutRef.current) clearTimeout(diffSaveTimeoutRef.current)
      diffSaveTimeoutRef.current = setTimeout(() => {
        saveDiff(content)
      }, 3000)

      // 3. Snapshot Triggers (with Undo/Redo avoidance)

      // Ignore Undo/Redo operations
      const historyPlugin = editor.state.plugins.find((p) =>
        p.spec.key?.key?.startsWith('history$')
      )
      const isUndoRedo = historyPlugin && transaction?.getMeta(historyPlugin)

      if (isUndoRedo) {
        // console.log('[Editor] Skipped snapshot trigger (Undo/Redo detected)')
        const meaningfulText = text.replace(/\s/g, '')
        lastSnapshotRef.current = { time: Date.now(), charCount: meaningfulText.length }
        return
      }

      const now = Date.now()
      const timeSinceSnap = now - lastSnapshotRef.current.time

      // Calculate meaningful chars
      const meaningfulText = text.replace(/\s/g, '')
      const meaningfulCount = meaningfulText.length
      const charDiff = Math.abs(meaningfulCount - lastSnapshotRef.current.charCount)

      // a) Char Count Trigger (> 500 significant chars)
      if (charDiff > 500) {
        // console.log('[Editor] Snapshot trigger: Char threshold')
        createSnapshotWrapper(content, text)
        return
      }

      // b) Time Trigger (> 5 mins)
      if (timeSinceSnap > 300000) {
        // 5 mins
        // console.log('[Editor] Snapshot trigger: Time threshold')
        createSnapshotWrapper(content, text)
        return
      }

      // c) Idle Trigger (15s)
      if (idleTimeoutRef.current) clearTimeout(idleTimeoutRef.current)
      idleTimeoutRef.current = setTimeout(() => {
        // Re-calculate diff against CURRENT ref state
        const currentText = editor.getText()
        const meaningfulCurrent = currentText.replace(/\s/g, '').length
        const currentCharDiff = Math.abs(meaningfulCurrent - lastSnapshotRef.current.charCount)

        if (currentCharDiff > 50) {
          // console.log('[Editor] Snapshot trigger: Idle')
          createSnapshotWrapper(editor.getJSON(), currentText)
        }
      }, 15000)
    },
    [fileId, saveContent, debouncedUpdateWordCount, saveDiff]
  )

  const isCreatingSnapshot = useRef(false)

  const createSnapshotWrapper = async (content, textContent = '') => {
    // Prevent double-saves (race condition)
    if (isCreatingSnapshot.current) return

    // Skip empty docs
    const isEmpty =
      textContent.trim().length === 0 &&
      (!content?.content ||
        content.content.length === 0 ||
        (content.content.length === 1 && !content.content[0].content))
    if (isEmpty) {
      // console.log('[Editor] Skipped snapshot for empty doc')
      return
    }

    isCreatingSnapshot.current = true
    try {
      await window.api.snapshot.create(fileId, content, null, false) // Auto-save, isManual=false
      // Store MEANINGFUL char count (no whitespace) to match trigger logic and ignore JSON/Attribute changes
      lastSnapshotRef.current = {
        time: Date.now(),
        charCount: textContent.replace(/\s/g, '').length
      }
    } catch (e) {
      console.error('[Editor] Snapshot creation failed:', e)
      useStore.getState().addNotification('error', `Snapshot failed: ${e.message}`)
    } finally {
      isCreatingSnapshot.current = false
    }
  }

  // Listen for editor updates
  useEffect(() => {
    if (!editor) return

    const handleUpdate = ({ transaction }) => {
      handleContentChange(editor, transaction)
    }

    editor.on('update', handleUpdate)
    return () => {
      editor.off('update', handleUpdate)
      if (diffSaveTimeoutRef.current) clearTimeout(diffSaveTimeoutRef.current)
      if (idleTimeoutRef.current) clearTimeout(idleTimeoutRef.current)
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current)
    }
  }, [editor, handleContentChange])

  // Typewriter mode scroll effect
  // Typewriter mode scroll effect - Optimized with rAF
  useEffect(() => {
    if (!editor || !isTypewriterMode || !editorContainerRef.current) return

    let rafId

    const handleSelectionUpdate = () => {
      if (rafId) cancelAnimationFrame(rafId)

      rafId = requestAnimationFrame(() => {
        const { view } = editor
        const { from } = view.state.selection

        // Safety check if view is still valid
        if (!view || !view.dom) return

        const coords = view.coordsAtPos(from)
        const container = editorContainerRef.current

        if (container && coords) {
          const containerRect = container.getBoundingClientRect()
          const targetY = containerRect.height / 2
          const currentY = coords.top - containerRect.top
          const scrollDiff = currentY - targetY

          if (Math.abs(scrollDiff) > 5) {
            // Threshold to prevent micro-jitters
            container.scrollBy({ top: scrollDiff, behavior: 'smooth' })
          }
        }
      })
    }

    // editor.on('selectionUpdate', handleSelectionUpdate);
    // return () => {
    //     editor.off('selectionUpdate', handleSelectionUpdate);
    //     if (rafId) cancelAnimationFrame(rafId);
    // };
  }, [editor, isTypewriterMode])

  // ============================================
  // SPELL CHECK INTEGRATION
  // ============================================

  // Debounced text emission for spell check sidebar
  const spellCheckEmitRef = useRef(null)

  // Emit text updates for spell check sidebar
  useEffect(() => {
    if (!editor || !isActive) return

    const emitTextUpdate = () => {
      const text = editor.getText()
      window.dispatchEvent(new CustomEvent('spellcheck:textUpdate', {
        detail: { text }
      }))
    }

    // Emit on update with debounce
    const handleUpdate = () => {
      if (spellCheckEmitRef.current) clearTimeout(spellCheckEmitRef.current)
      spellCheckEmitRef.current = setTimeout(emitTextUpdate, 500)
    }

    // Listen for text requests from sidebar
    const handleTextRequest = () => {
      emitTextUpdate()
    }

    editor.on('update', handleUpdate)
    window.addEventListener('spellcheck:requestText', handleTextRequest)

    // Initial emit
    emitTextUpdate()

    return () => {
      editor.off('update', handleUpdate)
      window.removeEventListener('spellcheck:requestText', handleTextRequest)
      if (spellCheckEmitRef.current) clearTimeout(spellCheckEmitRef.current)
    }
  }, [editor, isActive])

  // Handle replacement events from spell check sidebar
  useEffect(() => {
    if (!editor || !isActive) return

    const handleReplace = (event) => {
      const { globalStart, globalEnd, replacement, word } = event.detail || {}
      if (globalStart === undefined || !replacement) return

      try {
        // Get the word to search for from the event or extract from positions
        const textContent = editor.getText()
        const targetWord = word || textContent.slice(globalStart, globalEnd)

        if (!targetWord) {
          console.warn('[SpellCheck] No target word to replace')
          return
        }

        // Search for the word in the document using TextSelection
        // We'll find all occurrences and pick the one closest to globalStart
        const doc = editor.state.doc
        let bestMatch = null
        let bestDistance = Infinity

        doc.descendants((node, pos) => {
          if (!node.isText) return true

          const text = node.text
          let searchPos = 0

          while (searchPos < text.length) {
            const idx = text.indexOf(targetWord, searchPos)
            if (idx === -1) break

            // Check if it's a whole word match (not part of another word)
            const beforeChar = idx > 0 ? text[idx - 1] : ' '
            const afterChar = idx + targetWord.length < text.length ? text[idx + targetWord.length] : ' '
            const isWholeWord = !/\w/.test(beforeChar) && !/\w/.test(afterChar)

            if (isWholeWord) {
              const matchStart = pos + idx
              const matchEnd = matchStart + targetWord.length

              // Calculate a rough distance from expected position
              // This is approximate since getText() positions differ from doc positions
              const distance = Math.abs(matchStart - globalStart)

              if (distance < bestDistance) {
                bestDistance = distance
                bestMatch = { from: matchStart, to: matchEnd }
              }
            }

            searchPos = idx + 1
          }
          return true
        })

        if (bestMatch) {
          // Use deleteRange + insertText for more reliable replacement
          editor
            .chain()
            .focus()
            .setTextSelection({ from: bestMatch.from, to: bestMatch.to })
            .deleteSelection()
            .insertContent(replacement)
            .run()
        } else {
          console.warn('[SpellCheck] Word not found in document:', targetWord)
        }
      } catch (err) {
        console.error('[SpellCheck] Replacement failed:', err)
      }
    }

    window.addEventListener('spellcheck:replace', handleReplace)
    return () => window.removeEventListener('spellcheck:replace', handleReplace)
  }, [editor, isActive])

  // Snapshot View Mode Logic
  // ... (ref checks removed)

  // State for Confirmation & Success
  const [confirmRestore, setConfirmRestore] = React.useState(false)
  const [showSuccess, setShowSuccess] = React.useState(false)

  // Context Menu State
  const [contextMenu, setContextMenu] = React.useState({ isOpen: false, x: 0, y: 0, spellCheckData: null })

  const handleContextMenu = async (e) => {
    e.preventDefault()
    if (!editor) return

    const { clientX, clientY } = e

    // Determine position
    const pos = editor.view.posAtCoords({ left: clientX, top: clientY })
    let spellCheckData = null

    if (pos) {
      try {
        const resolvedPos = editor.view.state.doc.resolve(pos.pos)
        const parent = resolvedPos.parent
        const parentOffset = resolvedPos.parentOffset
        const parentText = parent.textContent

        // Allow word characters AND apostrophes/dashes within word
        // But we must separate checking "is word part" from "is separator"
        const isWordChar = (char) => /[\w'-]/.test(char)

        // Search backwards
        let from = parentOffset
        // If we are at the end of a word, we should look back
        // If we are at the start or inside, we look back until separator

        // 1. If clicked AFTER word (space or end), move cursor back into word?
        //    Standard behavior: clicking on space usually doesn't select word.
        //    But clicking at end of word (pos == length) should probably count.
        if (from > 0 && from < parentText.length && !isWordChar(parentText[from]) && isWordChar(parentText[from - 1])) {
          from--
        }

        while (from > 0 && isWordChar(parentText[from - 1])) from--

        // Search forwards
        let to = parentOffset
        // Adjust to if we shifted back
        if (to < from) to = from

        while (to < parentText.length && isWordChar(parentText[to])) to++

        const word = parentText.slice(from, to)

        // Clean up trailing/leading punctuation if regex was too greedy with ' or -
        const cleanWord = word.replace(/^['-]+|['-]+$/g, '')
        // Update offsets based on trim
        const trimLeft = word.indexOf(cleanWord)
        const trueFrom = from + (trimLeft >= 0 ? trimLeft : 0)
        const trueTo = trueFrom + cleanWord.length

        if (cleanWord && cleanWord.length > 0) {
          const absFrom = resolvedPos.start() + trueFrom
          const absTo = resolvedPos.start() + trueFrom + cleanWord.length

          // Selection Logic: If valid word and NOT inside current selection, select it
          const { from: selFrom, to: selTo } = editor.state.selection
          const isClickInSelection = pos.pos >= selFrom && pos.pos <= selTo && (selTo > selFrom)

          if (!isClickInSelection) {
            // Auto-select the word
            editor.chain().setTextSelection({ from: absFrom, to: absTo }).run()
          }


        }
      } catch (err) {
        console.warn('Context menu word selection failed', err)
      }
    }

    setContextMenu({ isOpen: true, x: clientX, y: clientY, spellCheckData })
  }

  // Snapshot View Mode
  if (activeSnapshot && activeSnapshot.content && fileId) {
    // Logic for Restore Trigger
    const requestRestore = () => {
      setConfirmRestore(true)
    }

    const handleConfirmedRestore = async () => {
      setConfirmRestore(false)
      try {
        // 1. Write to disk
        await window.api.file.write(fileId, activeSnapshot.content, { isRestore: true })

        // 2. Update Local Store
        updateItemContent(fileId, activeSnapshot.content)

        // 3. Force Editor Update
        if (editor) {
          editor.commands.setContent(activeSnapshot.content)
        }

        closeSnapshotView()
        setShowSuccess(true)
      } catch (e) {
        console.error('Restore failed:', e)
        useStore.getState().addNotification('error', `Restore failed: ${e.message}`)
      }
    }

    return (
      <div className="flex-1 flex flex-col h-full bg-gray-50 dark:bg-neutral-900/50">
        <SnapshotDiffView
          snapshotContent={activeSnapshot.content}
          currentContent={itemContent}
          onClose={closeSnapshotView}
          onRestore={requestRestore}
        />
        {/* Confirmation Modal */}
        <ConfirmationModal
          isOpen={confirmRestore}
          title="Restore Version"
          message="Are you sure you want to restore this version? The current document state will be saved as a backup snapshot before restoring."
          confirmText="Restore"
          onConfirm={handleConfirmedRestore}
          onCancel={() => setConfirmRestore(false)}
        />
      </div>
    )
  }

  // Render Success Modal at top level if needed (outside if block logic issue?)
  // Wait, if activeSnapshot is cleared (closeSnapshotView called), this whole block unmounts?
  // Yes. closeSnapshotView() sets activeSnapshot to null.
  // So we need to render the Success Modal OUTSIDE this block.
  // We need to move the Success Modal rendering to the main return or use a Portal.
  // Or, simply, EditorPane renders it.

  // Refactor: Move logic up.
  // But wait, if activeSnapshot is null, we return earlier?
  // lines 267: if (!editor) return null;
  // lines 270: if (!fileId...) return ...

  // The structure of EditorPane forces early returns.
  // We can place the Success Modal in the main return, but we need to ensure state persists.
  // Since 'EditorPane' stays mounted, `showSuccess` state will persist even if `activeSnapshot` becomes null.

  // So we just need to add the modal to the main JSX return of EditorPane.

  // Let's Undo this Replace Block request and do it properly in two steps:
  // 1. Add state and logic here.
  // 2. Add Modal to main return.

  // Empty State logic...
  if (!editor) return null

  // Empty State
  if (!fileId || !itemExists) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-stone-300 dark:text-neutral-600 select-none">
        <FileText size={64} strokeWidth={1} className="mb-4 opacity-50" />
        <p className="text-lg font-serif italic">Open a file to start writing</p>
      </div>
    )
  }

  return (
    <div
      ref={editorContainerRef}
      className={`
        flex-1 overflow-y-auto px-6 py-12 md:px-10 relative
        ${isFocusMode ? 'focus-mode-active' : ''}
        ${!isActive ? 'opacity-80' : ''}
      `}
      onClick={() => editor.commands.focus()}
      onContextMenu={handleContextMenu}
    >
      <div className={`max-w-[90%] mx-auto ${isFocusMode ? 'focus-mode-editor' : ''}`}>

        {/* Notion-like Title */}
        {itemType !== 'note' && (
          <textarea
            ref={titleRef}
            value={title}
            onChange={handleTitleChange}
            placeholder="Untitled"
            rows={1}
            className="w-full text-4xl font-bold text-stone-800 dark:text-stone-100 bg-transparent outline-none border-none resize-none overflow-hidden mb-6 placeholder:text-stone-300 dark:placeholder:text-stone-700 font-serif leading-tight"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                editor?.commands.focus()
              }
            }}
          />
        )}

        <EditorContent editor={editor} />
      </div>

      {/* Focus Mode Styles */}
      <style>{`
        .focus-mode-editor .ProseMirror > *:not(.focus-visible) {
          opacity: 0.3;
          transition: opacity 0.3s ease;
        }

        .focus-mode-editor .ProseMirror > .focus-visible {
          opacity: 1;
          transition: opacity 0.3s ease;
        }

        /* Also target nested content in blockquotes and lists */
        .focus-mode-editor .ProseMirror > blockquote:not(.focus-visible),
        .focus-mode-editor .ProseMirror > ul:not(.focus-visible),
        .focus-mode-editor .ProseMirror > ol:not(.focus-visible) {
          opacity: 0.3;
        }

        .focus-mode-editor .ProseMirror > blockquote.focus-visible,
        .focus-mode-editor .ProseMirror > ul.focus-visible,
        .focus-mode-editor .ProseMirror > ol.focus-visible {
          opacity: 1;
        }

        .focus-mode-editor .ProseMirror {
          cursor: text;
        }

        .focus-mode-editor .ProseMirror .is-editor-empty,
        .focus-mode-editor .ProseMirror *:has(.ProseMirror-selectednode),
        .focus-mode-editor .ProseMirror *.has-focus {
          opacity: 1 !important;
        }
      `}</style>

      {/* Success Modal */}
      <ConfirmationModal
        isOpen={showSuccess}
        title="Snapshot Restored"
        message="The document has been successfully restored to the selected version."
        confirmText="OK"
        confirmStyle="primary" // Blue button
        showCancel={false}
        onConfirm={() => setShowSuccess(false)}
        onCancel={() => setShowSuccess(false)}
      />

      {contextMenu.isOpen && (
        <EditorContextMenu
          editor={editor}
          position={{ x: contextMenu.x, y: contextMenu.y }}
          spellCheckData={contextMenu.spellCheckData}
          onClose={() => setContextMenu({ ...contextMenu, isOpen: false })}
        />
      )}
    </div>
  )
}

export default EditorPane
