import React, { useEffect, useRef, useCallback, useMemo, lazy, useLayoutEffect } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import { useStore } from '../../store/store'
const EditorContextMenu = lazy(() => import('./EditorContextMenu'))
import { getEditorExtensions } from './editorConfig'
import spellCheckService from '../../services/SpellCheckService'

// Fast text extraction from ProseMirror JSON (same pattern as Grammar sidebar)
// Uses Array.map+join which is well-optimized in V8
const SPELL_TEXTBLOCKS = new Set(['paragraph', 'heading', 'codeBlock', 'title', 'subheading'])
function extractTextFromContent(node) {
    if (!node) return ''
    if (node.text) return node.text
    if (node.type === 'hardBreak') return '\n'
    if (!node.content || !Array.isArray(node.content) || node.content.length === 0) return ''
    const children = node.content.map(extractTextFromContent).filter(Boolean)
    return SPELL_TEXTBLOCKS.has(node.type) ? children.join('') : children.join('\n')
}

const TiptapEditor = ({
    fileId,
    isActive = true,
    onEditorReady,
    scrollContainerRef,
    shouldAutoFocus = true          // ← NEW: accept the prop
}) => {
    const updateItemContent = useStore((state) => state.updateItemContent)
    const setWordCount = useStore((state) => state.setWordCount)

    const fontFamily = useStore((state) => state.fontFamily)
    const fontSize = useStore((state) => state.fontSize)
    const isTypewriterMode = useStore((state) => state.isTypewriterMode)
    const isFocusMode = useStore((state) => state.isFocusMode)

    const itemContent = useStore(useCallback((state) => state.items[fileId]?.content, [fileId]))
    const itemExists = useStore(useCallback((state) => !!state.items[fileId], [fileId]))

    const setScrollPosition = useStore((state) => state.setScrollPosition)

    const lastSavedContent = useRef('')
    const saveTimeoutRef = useRef(null)

    const lastEnterPressRef = useRef(0)
    const enterRafRef = useRef(null)

    const internalRef = useRef(null)
    const effectiveScrollRef = scrollContainerRef || internalRef

    // ── NEW: Keep a ref so the async loadContent always reads
    //    the latest value, even though the effect deps don't include it ──
    const shouldAutoFocusRef = useRef(shouldAutoFocus)
    useEffect(() => {
        shouldAutoFocusRef.current = shouldAutoFocus
    }, [shouldAutoFocus])

    const extensions = useMemo(() => getEditorExtensions(), [])

    const editor = useEditor(
        {
            extensions,
            content: '',
            editorProps: {
                attributes: {
                    class:
                        'prose prose-lg prose-slate dark:prose-invert focus:outline-none max-w-none min-h-[50vh] prose-img:rounded-xl prose-headings:font-medium prose-p:leading-relaxed prose-a:no-underline hover:prose-a:underline',
                    style: `font-family: "${fontFamily}", sans-serif; font-size: ${fontSize}pt;`,
                    spellcheck: 'false'
                },
                handleKeyDown: (view, event) => {
                    if (event.key === 'Enter' && event.repeat) {
                        const now = Date.now()
                        if (now - lastEnterPressRef.current < 10) {
                            return true
                        }
                        if (enterRafRef.current) {
                            return true
                        }
                        lastEnterPressRef.current = now
                        enterRafRef.current = requestAnimationFrame(() => {
                            enterRafRef.current = null
                        })
                        return false
                    } else if (event.key === 'Enter') {
                        lastEnterPressRef.current = Date.now()
                        if (enterRafRef.current) cancelAnimationFrame(enterRafRef.current)
                        enterRafRef.current = null
                    }
                    return false
                }
            }
        },
        [extensions]
    )

    useEffect(() => {
        if (editor && onEditorReady) {
            onEditorReady(editor)
        }
    }, [editor, onEditorReady])

    useEffect(() => {
        if (editor) {
            editor.setOptions({
                editorProps: {
                    attributes: {
                        class:
                            'prose prose-lg prose-stone dark:prose-invert focus:outline-none max-w-none min-h-[70vh] prose-img:rounded-xl prose-headings:font-serif',
                        style: `font-family: "${fontFamily}", serif; font-size: ${fontSize}pt; line-height: 1.8;`,
                        spellcheck: 'false'
                    }
                }
            })
        }
    }, [editor, fontFamily, fontSize])

    // Helper to compare content ignoring title field
    const contentEquals = (a, b) => {
        if (a === b) return true
        if (!a || !b) return false
        // Fast path: check type and content array length first
        if (a.type !== b.type) return false
        const ac = a.content, bc = b.content
        if (!ac && !bc) return true
        if (!ac || !bc) return false
        if (ac.length !== bc.length) return false
        // Only use JSON.stringify as last resort, ignoring title
        const aClone = { ...a }
        const bClone = { ...b }
        delete aClone.title
        delete bClone.title
        return JSON.stringify(aClone) === JSON.stringify(bClone)
    }

    const saveContent = useCallback(() => {
        if (!fileId || !editor) return
        if (saveTimeoutRef.current) {
            clearTimeout(saveTimeoutRef.current)
        }
        saveTimeoutRef.current = setTimeout(() => {
            const content = editor.getJSON()
            if (content) {
                // Preserve title from store
                const currentItem = useStore.getState().items[fileId]
                const currentTitle = currentItem?.content?.title
                const newContent = { ...content, title: currentTitle }

                updateItemContent(fileId, newContent)
                lastSavedContent.current = newContent
            }
        }, 1000)
    }, [fileId, editor, updateItemContent])

    const updateWordCount = useCallback(() => {
        if (!editor) return
        const text = editor.getText()
        const words = text
            .trim()
            .split(/\s+/)
            .filter((w) => w.length > 0).length
        setWordCount(words)
    }, [editor, setWordCount])

    const wordCountTimeoutRef = useRef(null)

    const debouncedUpdateWordCount = useCallback(() => {
        if (wordCountTimeoutRef.current) clearTimeout(wordCountTimeoutRef.current)
        wordCountTimeoutRef.current = setTimeout(updateWordCount, 1000)
    }, [updateWordCount])

    const spellCheckTimeoutRef = useRef(null)

    // Full document spell check — used ONLY on initial load / file switch
    const debouncedSpellCheck = useCallback(() => {
        if (!editor || !fileId || !isActive) return
        if (spellCheckTimeoutRef.current) clearTimeout(spellCheckTimeoutRef.current)
        spellCheckTimeoutRef.current = setTimeout(() => {
            const text = editor.getText()
            spellCheckService.updateDocument(fileId, text)
        }, 1500)
    }, [editor, fileId, isActive])

    // ── Spell check on edit ──
    // ZERO getJSON()/getText() calls. Reads content from Zustand store
    // (already saved by saveContent at 1000ms). Extracts text using the same
    // fast Array.map+join pattern as Grammar sidebar. Sends TEXT (not JSON)
    // to worker — avoids expensive structured clone of object trees.
    const incrementalSpellCheckRef = useRef(null)
    const lastSpellCheckHashRef = useRef('')

    const incrementalSpellCheck = useCallback(() => {
        if (!fileId || !isActive) return
        if (incrementalSpellCheckRef.current) clearTimeout(incrementalSpellCheckRef.current)

        incrementalSpellCheckRef.current = setTimeout(() => {
            // Read from store — already saved by saveContent (0ms, just a property access)
            const content = useStore.getState().items[fileId]?.content
            if (!content) return

            // Fast text extraction from JSON (Array.map+join, same as Grammar sidebar)
            const text = extractTextFromContent(content)
            if (!text) return

            // Skip if content hasn't changed since last check
            const hash = text.length + '-' + text.slice(0, 100) + text.slice(-100)
            if (hash === lastSpellCheckHashRef.current) return
            lastSpellCheckHashRef.current = hash

            // Send TEXT string to worker (cheap to clone) via existing path
            spellCheckService.updateDocument(fileId, text)
        }, 2000) // Fire AFTER saveContent (1000ms) has saved to store
    }, [fileId, isActive])

    const saveDiff = useCallback(
        (content) => {
            window.api.snapshot.saveDiff(fileId, content).catch((e) => {
                console.error(e)
            })
        },
        [fileId]
    )

    const lastSnapshotRef = useRef({ time: Date.now(), charCount: 0 })
    const idleTimeoutRef = useRef(null)
    const diffSaveTimeoutRef = useRef(null)

    useEffect(() => {
        if (!editor || !fileId || !itemExists) return
        if (contentEquals(itemContent, lastSavedContent.current)) return

        // Only update editor if actual content changed (ignoring title)
        if (itemContent && !contentEquals(itemContent, lastSavedContent.current)) {
            // Defer update to avoid "flushSync was called from inside a lifecycle method" warning
            // This can happen if setContent triggers React Node View updates synchronously
            setTimeout(() => {
                if (editor.isDestroyed) return
                editor.commands.setContent(itemContent)
                lastSavedContent.current = itemContent

                // Manually trigger updates ensuring UI (word count/spellcheck) is fresh
                debouncedUpdateWordCount()
                debouncedSpellCheck()
            }, 0)
        }
    }, [itemContent, fileId, editor, itemExists, debouncedUpdateWordCount, debouncedSpellCheck])

    const [isSwitching, setIsSwitching] = React.useState(false)

    useLayoutEffect(() => {
        setIsSwitching(true)
    }, [fileId])

    // ── Load content when fileId changes ──
    useEffect(() => {
        if (!editor || !fileId) return
        let cancelled = false

        const loadContent = async (retryCount = 0) => {
            // Show persisted store content immediately (avoids blank editor on startup)
            if (retryCount === 0) {
                const storeContent = useStore.getState().items[fileId]?.content
                if (storeContent && typeof storeContent === 'object' && storeContent.content) {
                    editor.commands.setContent(storeContent)
                    lastSavedContent.current = storeContent

                    // Trigger updates for store content
                    debouncedUpdateWordCount()
                    debouncedSpellCheck()

                    // Sync active file ID with access for SpellHighlight extension
                    editor.commands.setSpellCheckFileId(fileId)

                    requestAnimationFrame(() => {
                        if (cancelled) return
                        const savedPos = useStore.getState().tabScrollPositions[fileId] || 0
                        if (effectiveScrollRef.current) {
                            effectiveScrollRef.current.scrollTop = savedPos
                        }
                        setIsSwitching(false)
                    })
                }
            }

            try {
                const result = await window.api.file.read(fileId)
                if (cancelled) return

                if (result?.success) {
                    let content = result.content || ''

                    // Preserve Title from Store if present
                    const currentTitle = useStore.getState().items[fileId]?.content?.title
                    if (currentTitle && typeof content === 'object') {
                        content = { ...content, title: currentTitle }
                    }

                    const isDifferent = !contentEquals(lastSavedContent.current, content)

                    if (isDifferent) {
                        editor.commands.setContent(content)
                        lastSavedContent.current = content
                        updateItemContent(fileId, content)

                        // Trigger updates for fresh content
                        debouncedUpdateWordCount()
                        debouncedSpellCheck()

                        lastSnapshotRef.current = {
                            time: Date.now(),
                            charCount: editor.getText().replace(/\s/g, '').length
                        }

                        if (shouldAutoFocusRef.current) {
                            editor.commands.focus()
                        }

                        requestAnimationFrame(() => {
                            if (cancelled) return
                            const savedPos = useStore.getState().tabScrollPositions[fileId] || 0
                            if (effectiveScrollRef.current) {
                                effectiveScrollRef.current.scrollTop = savedPos
                            }
                            requestAnimationFrame(() => {
                                if (!cancelled) setIsSwitching(false)
                            })
                        })
                    } else {
                        // Content is the same (e.g. re-opening same file)
                        const fallback = itemContent || ''
                        if (!contentEquals(lastSavedContent.current, fallback)) {
                            editor.commands.setContent(fallback)
                            lastSavedContent.current = fallback
                        }
                        setIsSwitching(false)
                    }
                } else {
                    // file.read failed — retry on startup race condition
                    if (retryCount < 3) {
                        console.warn(`[Editor] file.read failed (attempt ${retryCount + 1}), retrying...`)
                        setTimeout(() => {
                            if (!cancelled) loadContent(retryCount + 1)
                        }, 500 * (retryCount + 1))
                        return
                    }
                    console.error('[Editor] Failed to load file content:', result?.error)
                    setIsSwitching(false)
                }
            } catch (error) {
                if (cancelled) return
                console.error('[Editor] Failed to load file content:', error)
                useStore.getState().addNotification('error', `Failed to load: ${error.message}`)
                const fallback = itemContent || ''
                if (!contentEquals(lastSavedContent.current, fallback)) {
                    editor.commands.setContent(fallback)
                    lastSavedContent.current = fallback
                }
                setIsSwitching(false)
            }
        }

        loadContent()

        return () => { cancelled = true }
    }, [editor, fileId])

    useEffect(() => {
        return () => {
            if (fileId && effectiveScrollRef.current) {
                const pos = effectiveScrollRef.current.scrollTop
                setScrollPosition(fileId, pos)
            }
        }
    }, [fileId, setScrollPosition])



    const handleContentChange = useCallback(
        (editor, transaction) => {
            if (!fileId) return
            if (!transaction.docChanged) return

            saveContent()
            debouncedUpdateWordCount()
            incrementalSpellCheck()

            if (diffSaveTimeoutRef.current) clearTimeout(diffSaveTimeoutRef.current)
            diffSaveTimeoutRef.current = setTimeout(() => {
                const content = editor.getJSON()
                saveDiff(content)
            }, 3000)

            const currentSize = transaction.doc.content.size

            if (!lastSnapshotRef.current.docSize) {
                lastSnapshotRef.current.docSize = currentSize
            }

            const historyPlugin = editor.state.plugins.find((p) =>
                p.spec.key?.key?.startsWith('history$')
            )
            const isUndoRedo = historyPlugin && transaction?.getMeta(historyPlugin)

            if (isUndoRedo) {
                const text = editor.getText()
                const meaningfulText = text.replace(/\s/g, '')
                lastSnapshotRef.current = {
                    time: Date.now(),
                    charCount: meaningfulText.length,
                    docSize: currentSize
                }
                return
            }

            const now = Date.now()
            const timeSinceSnap = now - lastSnapshotRef.current.time
            const sizeDiff = Math.abs(currentSize - lastSnapshotRef.current.docSize)

            if (sizeDiff > 500) {
                const text = editor.getText()
                createSnapshotWrapper(null, text)
                return
            }

            if (timeSinceSnap > 300000) {
                const text = editor.getText()
                createSnapshotWrapper(null, text)
                return
            }

            if (idleTimeoutRef.current) clearTimeout(idleTimeoutRef.current)
            idleTimeoutRef.current = setTimeout(() => {
                const currentText = editor.getText()
                const meaningfulCurrent = currentText.replace(/\s/g, '').length
                const charDiff = lastSnapshotRef.current.charCount > 0
                    ? Math.abs(meaningfulCurrent - lastSnapshotRef.current.charCount)
                    : 51
                if (charDiff > 50) {
                    createSnapshotWrapper(null, currentText)
                }
            }, 15000)
        },
        [fileId, saveContent, debouncedUpdateWordCount, saveDiff, incrementalSpellCheck]
    )

    const isCreatingSnapshot = useRef(false)

    const createSnapshotWrapper = async (contentOrNull, textContent = '') => {
        if (isCreatingSnapshot.current) return
        const content = contentOrNull || editor?.getJSON()
        if (!content) return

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
                charCount: textContent.replace(/\s/g, '').length,
                docSize: editor.state.doc.content.size
            }
        } catch (e) {
            console.error('[Editor] Snapshot creation failed:', e)
            useStore.getState().addNotification('error', `Snapshot failed: ${e.message}`)
        } finally {
            isCreatingSnapshot.current = false
        }
    }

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
            if (spellCheckTimeoutRef.current) clearTimeout(spellCheckTimeoutRef.current)
            if (incrementalSpellCheckRef.current) clearTimeout(incrementalSpellCheckRef.current)
        }
    }, [editor, handleContentChange])

    useEffect(() => {
        if (!editor || !isTypewriterMode || !effectiveScrollRef.current) return
        let rafId
        let lastScrollTime = 0
        const SCROLL_THROTTLE = 50

        const handleSelectionUpdate = () => {
            if (rafId) cancelAnimationFrame(rafId)
            const now = Date.now()
            if (now - lastScrollTime < SCROLL_THROTTLE) return

            rafId = requestAnimationFrame(() => {
                lastScrollTime = Date.now()
                const { view } = editor
                if (!view || !view.dom) return
                const { from } = view.state.selection
                const coords = view.coordsAtPos(from)
                const container = effectiveScrollRef.current

                if (container && coords) {
                    const containerRect = container.getBoundingClientRect()
                    const targetY = containerRect.height / 2
                    const currentY = coords.top - containerRect.top
                    const scrollDiff = currentY - targetY
                    if (Math.abs(scrollDiff) > 10) {
                        container.scrollBy({ top: scrollDiff, behavior: 'smooth' })
                    }
                }
            })
        }

        editor.on('selectionUpdate', handleSelectionUpdate)
        return () => {
            editor.off('selectionUpdate', handleSelectionUpdate)
            if (rafId) cancelAnimationFrame(rafId)
        }
    }, [editor, isTypewriterMode])

    useEffect(() => {
        if (fileId && isActive) {
            spellCheckService.setActiveDocument(fileId)
        }
    }, [fileId, isActive])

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

    // Grammar sidebar: scroll to position and highlight when an issue is clicked
    useEffect(() => {
        if (!editor || !isActive) return

        const handleGrammarScroll = (event) => {
            const { start, end } = event.detail || {}
            if (start === undefined || end === undefined) return

            try {
                // Map plain-text offsets to ProseMirror doc positions.
                // STRICT MATCHING with GrammarSidebar's extractText() logic:
                // 1. We traverse the doc structure.
                // 2. We track a linear `textOffset` that corresponds to the plain text string.
                // 3. When entering a TEXTBLOCK (p, h1, etc.), we add 1 to offset for the newline (unless/except start).
                // 4. We skip non-textblock leaves (HR, image, etc.) entriely in the offset count.

                const doc = editor.state.doc
                let textOffset = 0
                let startPos = null
                let endPos = null
                let isFirstBlock = true

                // Set of known textblock types matching Sidebar logic
                const TEXTBLOCKS = new Set(['paragraph', 'heading', 'codeBlock', 'title', 'subheading'])

                const traverse = (node, pos) => {
                    if (startPos !== null && endPos !== null) return false

                    const isTextblock = TEXTBLOCKS.has(node.type.name)
                    const isContainer = !isTextblock && !node.isText && node.type.name !== 'hardBreak' && node.content.size > 0

                    // Block separator logic:
                    // If we enter a textblock, it starts a new line in the plain text (except the very first one)
                    if (isTextblock) {
                        if (!isFirstBlock) {
                            textOffset += 1 // '\n' separator
                        }
                        isFirstBlock = false
                    }

                    // Content traversal
                    if (node.isText) {
                        const nodeEnd = textOffset + node.text.length
                        if (startPos === null && start >= textOffset && start < nodeEnd) {
                            startPos = pos + (start - textOffset)
                        }
                        if (endPos === null && end >= textOffset && end <= nodeEnd) {
                            endPos = pos + (end - textOffset)
                        }
                        textOffset = nodeEnd
                        return false
                    }

                    if (node.type.name === 'hardBreak') {
                        textOffset += 1
                        return false
                    }

                    // For containers (doc, list, item, quote), just recurse
                    // For textblocks, we recurse to find text/hardBreaks
                    // For others (hr, image) with no content, we do nothing (skip)
                    if (isContainer || isTextblock) {
                        node.content.forEach((child, offset) => {
                            traverse(child, pos + 1 + offset) // approx pos, but descendants ignores it?
                            // Actually doc.descendants handles pos for us.
                            // But here we are writing custom traversal? 
                            // doc.descendants is easier but we need control over when to increment textOffset.
                            // doc.descendants works perfectly if we filter logic correctly.
                        })
                        return true
                    }

                    return false
                }

                // Re-implement using doc.descendants which handles POS correctly
                // We just need to decide when to increment textOffset
                doc.descendants((node, pos) => {
                    if (startPos !== null && endPos !== null) return false

                    // If it's a known textblock, handle separator
                    if (TEXTBLOCKS.has(node.type.name)) {
                        if (!isFirstBlock) {
                            textOffset += 1
                        }
                        isFirstBlock = false
                        return true // recurse to read text
                    }

                    // If it's a known container (list, item), just recurse
                    if (['doc', 'blockquote', 'bulletList', 'orderedList', 'listItem'].includes(node.type.name)) {
                        return true
                    }

                    // If it's text, map it
                    if (node.isText) {
                        const nodeEnd = textOffset + node.text.length
                        if (startPos === null && start >= textOffset && start < nodeEnd) {
                            startPos = pos + (start - textOffset)
                        }
                        if (endPos === null && end >= textOffset && end <= nodeEnd) {
                            endPos = pos + (end - textOffset)
                        }
                        textOffset = nodeEnd
                        return false
                    }

                    // If hardBreak, map it
                    if (node.type.name === 'hardBreak') {
                        textOffset += 1
                        return false
                    }

                    // Ignore everything else (HR, Image, etc.) - they don't exist in the plain text
                    return false
                })

                if (startPos !== null && endPos !== null) {
                    editor.chain().focus().setTextSelection({ from: startPos, to: endPos }).run()

                    const coords = editor.view.coordsAtPos(startPos)
                    if (coords && effectiveScrollRef.current) {
                        const containerRect = effectiveScrollRef.current.getBoundingClientRect()
                        const targetY = coords.top - containerRect.top - containerRect.height / 3
                        effectiveScrollRef.current.scrollBy({ top: targetY, behavior: 'smooth' })
                    }
                }
            } catch (err) {
                console.warn('[Grammar] Scroll-to failed:', err)
            }
        }

        window.addEventListener('grammar:scrollTo', handleGrammarScroll)
        return () => window.removeEventListener('grammar:scrollTo', handleGrammarScroll)
    }, [editor, isActive])

    // NEW EFFECT HERE
    const searchTarget = useStore((state) => state.searchTarget)

    // Search Navigation with Retry Logic
    useEffect(() => {
        if (!editor || !searchTarget || searchTarget.fileId !== fileId) return

        const { query, index: targetIndex, timestamp } = searchTarget
        if (!query) return

        let attempts = 0
        const maxAttempts = 10 // 2 seconds approx

        const attemptNavigation = () => {
            if (editor.isDestroyed) return

            try {
                const doc = editor.state.doc
                const matches = []
                let textOffset = 0
                let isFirstBlock = true
                const TEXTBLOCKS = new Set(['paragraph', 'heading', 'codeBlock', 'title', 'subheading'])

                // Fast traversal to find matches
                doc.descendants((node, pos) => {
                    if (TEXTBLOCKS.has(node.type.name)) {
                        if (!isFirstBlock) textOffset += 1
                        isFirstBlock = false
                        return true
                    }
                    if (['doc', 'blockquote', 'bulletList', 'orderedList', 'listItem'].includes(node.type.name)) {
                        return true
                    }

                    if (node.isText) {
                        const text = node.text
                        let searchPos = 0
                        while (searchPos < text.length) {
                            const idx = text.toLowerCase().indexOf(query.toLowerCase(), searchPos)
                            if (idx === -1) break

                            const matchAbsoluteOffset = textOffset + idx
                            const dist = Math.abs(matchAbsoluteOffset - targetIndex)
                            matches.push({
                                from: pos + idx,
                                to: pos + idx + query.length,
                                dist
                            })
                            searchPos = idx + 1
                        }
                        textOffset += text.length
                        return false
                    }

                    if (node.type.name === 'hardBreak') {
                        textOffset += 1
                        return false
                    }
                    return false
                })

                if (matches.length > 0) {
                    // Sort by distance to intended target index (handles duplicate words)
                    matches.sort((a, b) => a.dist - b.dist)

                    // Filter matches that are "close enough" to the target index if possible
                    // (e.g. within 50 chars) to avoid jumping to wrong instance of "the"
                    // But if exact index shifts due to edits, just taking closest is best heuristic.
                    const best = matches[0]

                    // Scroll & Highlight
                    editor.chain().focus().setTextSelection({ from: best.from, to: best.to }).run()

                    const coords = editor.view.coordsAtPos(best.from)
                    if (coords && effectiveScrollRef.current) {
                        const containerRect = effectiveScrollRef.current.getBoundingClientRect()
                        // Scroll to center-ish
                        const targetY = coords.top - containerRect.top - containerRect.height / 3
                        effectiveScrollRef.current.scrollBy({ top: targetY, behavior: 'smooth' })
                    }
                    return true // Success
                }
            } catch (err) {
                console.warn('[Search] Navigation attempt failed:', err)
            }
            return false // Failed
        }

        // Try immediately
        if (attemptNavigation()) return

        // Retry loop for loading content
        const intervalId = setInterval(() => {
            attempts++
            if (attemptNavigation() || attempts >= maxAttempts) {
                clearInterval(intervalId)
            }
        }, 200)

        return () => clearInterval(intervalId)

    }, [editor, searchTarget, fileId])

    const [contextMenu, setContextMenu] = React.useState({ isOpen: false, x: 0, y: 0, spellCheckData: null })

    const handleContextMenu = async (e) => {
        e.preventDefault()
        if (!editor) return

        const { clientX, clientY } = e
        const pos = editor.view.posAtCoords({ left: clientX, top: clientY })
        let spellCheckData = null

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

                    const suggestions = await spellCheckService.getSuggestions(cleanWord)
                    spellCheckData = {
                        originalWord: cleanWord,
                        suggestions: suggestions || [],
                        onAddToDictionary: () => spellCheckService.addWordToDictionary(cleanWord)
                    }
                }
            } catch (err) {
                console.warn('Context menu word selection failed', err)
            }
        }

        setContextMenu({ isOpen: true, x: clientX, y: clientY, spellCheckData })
    }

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
                className={`
          relative px-6 pb-12 md:px-10
          ${isFocusMode ? 'focus-mode-active' : ''}
          ${!isActive ? 'opacity-80' : ''}
        `}
                style={{
                    minHeight: '100%',
                    opacity: isSwitching ? 0 : 1,
                    transition: 'opacity 0.15s ease-out'
                }}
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

export default React.memo(TiptapEditor)