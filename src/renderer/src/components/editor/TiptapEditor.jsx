import React, { useEffect, useRef, useCallback, useMemo, lazy } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import { useStore } from '../../store/store'
const EditorContextMenu = lazy(() => import('./EditorContextMenu'))
import { getEditorExtensions } from './editorConfig'
import spellCheckService from '../../services/SpellCheckService'

const TiptapEditor = ({ fileId, isActive = true, onEditorReady, scrollContainerRef }) => {
    // Atomic Selectors to prevent re-renders
    const updateItemContent = useStore((state) => state.updateItemContent)
    const setWordCount = useStore((state) => state.setWordCount)

    const fontFamily = useStore((state) => state.fontFamily)
    const fontSize = useStore((state) => state.fontSize)
    const isTypewriterMode = useStore((state) => state.isTypewriterMode)
    const isFocusMode = useStore((state) => state.isFocusMode)

    // Select specific item content safely
    const itemContent = useStore(useCallback((state) => state.items[fileId]?.content, [fileId]))
    const itemExists = useStore(useCallback((state) => !!state.items[fileId], [fileId]))

    const setScrollPosition = useStore((state) => state.setScrollPosition)

    const lastSavedContent = useRef('')
    const saveTimeoutRef = useRef(null)

    // Use passed ref or fallback (though parent should provide it)
    const internalRef = useRef(null)
    const effectiveScrollRef = scrollContainerRef || internalRef

    // Memoize extensions
    const extensions = useMemo(() => getEditorExtensions(), [])

    // Create editor instance
    const editor = useEditor(
        {
            extensions,
            content: '', // Will be loaded via IPC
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
    )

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
            // Preserve cursor position logic omitted for brevity as per original component logic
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
                        // Sync store immediately 
                        updateItemContent(fileId, content)

                        lastSnapshotRef.current = {
                            time: Date.now(),
                            charCount: editor.getText().replace(/\s/g, '').length
                        }

                        editor.commands.focus()

                        // Restore Scroll Position
                        requestAnimationFrame(() => {
                            const savedPos = useStore.getState().tabScrollPositions[fileId] || 0
                            if (effectiveScrollRef.current) {
                                effectiveScrollRef.current.scrollTop = savedPos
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
        return () => {
            // Save scroll position for the CURRENT fileId before it changes
            if (fileId && effectiveScrollRef.current) {
                const pos = effectiveScrollRef.current.scrollTop
                setScrollPosition(fileId, pos)
            }
        }
    }, [fileId, setScrollPosition])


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

            // 3. Snapshot Triggers Logic (kept consistent)
            const historyPlugin = editor.state.plugins.find((p) =>
                p.spec.key?.key?.startsWith('history$')
            )
            const isUndoRedo = historyPlugin && transaction?.getMeta(historyPlugin)

            if (isUndoRedo) {
                const meaningfulText = text.replace(/\s/g, '')
                lastSnapshotRef.current = { time: Date.now(), charCount: meaningfulText.length }
                return
            }

            const now = Date.now()
            const timeSinceSnap = now - lastSnapshotRef.current.time
            const meaningfulText = text.replace(/\s/g, '')
            const meaningfulCount = meaningfulText.length
            const charDiff = Math.abs(meaningfulCount - lastSnapshotRef.current.charCount)

            if (charDiff > 500) {
                createSnapshotWrapper(content, text)
                return
            }

            if (timeSinceSnap > 300000) {
                createSnapshotWrapper(content, text)
                return
            }

            if (idleTimeoutRef.current) clearTimeout(idleTimeoutRef.current)
            idleTimeoutRef.current = setTimeout(() => {
                const currentText = editor.getText()
                const meaningfulCurrent = currentText.replace(/\s/g, '').length
                const currentCharDiff = Math.abs(meaningfulCurrent - lastSnapshotRef.current.charCount)

                if (currentCharDiff > 50) {
                    createSnapshotWrapper(editor.getJSON(), currentText)
                }
            }, 15000)
        },
        [fileId, saveContent, debouncedUpdateWordCount, saveDiff]
    )

    const isCreatingSnapshot = useRef(false)

    const createSnapshotWrapper = async (content, textContent = '') => {
        if (isCreatingSnapshot.current) return

        const isEmpty =
            textContent.trim().length === 0 &&
            (!content?.content ||
                content.content.length === 0 ||
                (content.content.length === 1 && !content.content[0].content))
        if (isEmpty) return

        isCreatingSnapshot.current = true
        try {
            await window.api.snapshot.create(fileId, content, null, false)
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
    useEffect(() => {
        // Requires effectiveScrollRef to be set
        if (!editor || !isTypewriterMode || !effectiveScrollRef.current) return

        let rafId

        const handleSelectionUpdate = () => {
            if (rafId) cancelAnimationFrame(rafId)

            rafId = requestAnimationFrame(() => {
                const { view } = editor
                const { from } = view.state.selection

                if (!view || !view.dom) return

                const coords = view.coordsAtPos(from)
                const container = effectiveScrollRef.current

                if (container && coords) {
                    const containerRect = container.getBoundingClientRect()
                    const targetY = containerRect.height / 2
                    const currentY = coords.top - containerRect.top
                    const scrollDiff = currentY - targetY

                    if (Math.abs(scrollDiff) > 5) {
                        container.scrollBy({ top: scrollDiff, behavior: 'smooth' })
                    }
                }
            })
        }
        // Uncomment if Typewriter Mode is fully active
        // editor.on('selectionUpdate', handleSelectionUpdate);
        // return () => {
        //     editor.off('selectionUpdate', handleSelectionUpdate);
        //     if (rafId) cancelAnimationFrame(rafId);
        // };
    }, [editor, isTypewriterMode])

    // SPELL CHECK INTEGRATION
    useEffect(() => {
        if (fileId && isActive) {
            spellCheckService.setActiveDocument(fileId)
        }
    }, [fileId, isActive])

    useEffect(() => {
        if (!editor || !isActive || !fileId) return
        const handleUpdate = () => {
            const text = editor.getText()
            spellCheckService.updateDocument(fileId, text)
        }
        editor.on('update', handleUpdate)
        const text = editor.getText()
        if (text) {
            spellCheckService.updateDocument(fileId, text)
        }
        return () => editor.off('update', handleUpdate)
    }, [editor, isActive, fileId])

    useEffect(() => {
        if (!editor || !isActive) return

        const handleReplace = (event) => {
            const { globalStart, globalEnd, replacement, word } = event.detail || {}
            if (globalStart === undefined || !replacement) return

            try {
                const textContent = editor.getText()
                const targetWord = word || textContent.slice(globalStart, globalEnd)

                if (!targetWord) return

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

                        const beforeChar = idx > 0 ? text[idx - 1] : ' '
                        const afterChar = idx + targetWord.length < text.length ? text[idx + targetWord.length] : ' '
                        const isWholeWord = !/\w/.test(beforeChar) && !/\w/.test(afterChar)

                        if (isWholeWord) {
                            const matchStart = pos + idx
                            const matchEnd = matchStart + targetWord.length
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
                    editor.chain().focus().setTextSelection({ from: bestMatch.from, to: bestMatch.to }).deleteSelection().insertContent(replacement).run()
                }
            } catch (err) {
                console.error('[SpellCheck] Replacement failed:', err)
            }
        }

        window.addEventListener('spellcheck:replace', handleReplace)
        return () => window.removeEventListener('spellcheck:replace', handleReplace)
    }, [editor, isActive])

    // Context Menu State
    const [contextMenu, setContextMenu] = React.useState({ isOpen: false, x: 0, y: 0, spellCheckData: null })

    const handleContextMenu = async (e) => {
        e.preventDefault()
        if (!editor) return

        const { clientX, clientY } = e
        const pos = editor.view.posAtCoords({ left: clientX, top: clientY })

        if (pos) {
            try {
                const resolvedPos = editor.view.state.doc.resolve(pos.pos)
                const parent = resolvedPos.parent
                const parentOffset = resolvedPos.parentOffset
                const parentText = parent.textContent
                const isWordChar = (char) => /[\w'-]/.test(char)

                let from = parentOffset
                if (from > 0 && from < parentText.length && !isWordChar(parentText[from]) && isWordChar(parentText[from - 1])) {
                    from--
                }
                while (from > 0 && isWordChar(parentText[from - 1])) from--

                let to = parentOffset
                if (to < from) to = from
                while (to < parentText.length && isWordChar(parentText[to])) to++

                const word = parentText.slice(from, to)
                const cleanWord = word.replace(/^['-]+|['-]+$/g, '')
                const trimLeft = word.indexOf(cleanWord)
                const trueFrom = from + (trimLeft >= 0 ? trimLeft : 0)

                if (cleanWord && cleanWord.length > 0) {
                    const absFrom = resolvedPos.start() + trueFrom
                    const absTo = resolvedPos.start() + trueFrom + cleanWord.length
                    const { from: selFrom, to: selTo } = editor.state.selection
                    const isClickInSelection = pos.pos >= selFrom && pos.pos <= selTo && (selTo > selFrom)
                    if (!isClickInSelection) {
                        editor.chain().setTextSelection({ from: absFrom, to: absTo }).run()
                    }
                }
            } catch (err) {
                console.warn('Context menu word selection failed', err)
            }
        }

        setContextMenu({ isOpen: true, x: clientX, y: clientY, spellCheckData: null })
    }

    // Styles reused from EditorPane
    const MainEditorStyles = `
    .focus-mode-editor .ProseMirror > *:not(.focus-visible) {
      opacity: 0.3;
      transition: opacity 0.3s ease;
    }

    .focus-mode-editor .ProseMirror > .focus-visible {
      opacity: 1;
      transition: opacity 0.3s ease;
    }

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
  `

    return (
        <>
            <div
                // No ref here needed if parent handles scroll
                className={`
          relative px-6 pb-12 md:px-10
          ${isFocusMode ? 'focus-mode-active' : ''}
          ${!isActive ? 'opacity-80' : ''}
        `}
                style={{ minHeight: '100%' }} // Ensure height fills container
                onClick={() => editor?.commands.focus()}
                onContextMenu={handleContextMenu}
            >
                <div className={`max-w-[90%] mx-auto ${isFocusMode ? 'focus-mode-editor' : ''}`}>
                    <EditorContent editor={editor} />
                </div>
                <style>{MainEditorStyles}</style>

                {contextMenu.isOpen && (
                    <EditorContextMenu
                        editor={editor}
                        position={{ x: contextMenu.x, y: contextMenu.y }}
                        spellCheckData={contextMenu.spellCheckData}
                        onClose={() => setContextMenu({ ...contextMenu, isOpen: false })}
                    />
                )}
            </div>
        </>
    )
}

export default TiptapEditor
