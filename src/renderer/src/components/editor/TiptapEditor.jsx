import React, { useEffect, useRef, useCallback, useMemo, lazy, Suspense, useLayoutEffect, useState } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import { useStore } from '../../store/store'
const EditorContextMenu = lazy(() => import('./EditorContextMenu'))
import { getEditorExtensions } from './editorConfig'
import spellCheckService from '../../services/SpellCheckService'
import useGrammarCheck from '../../hooks/useGrammarCheck'
import LoadingSkeleton from '../ui/LoadingSkeleton'
import { grammarPluginKey } from '../../extensions/GrammarHighlight'
import { buildOffsetMap } from '../../utils/pmOffsetMap'
import { useSessionReentry } from '../../hooks/useSessionReentry'
import { useComments } from '../../hooks/useComments'
import { CommentTooltip } from '../layout/CommentsSidebar'
import ReentryCard from '../ReentryCard'

// Fast text extraction from ProseMirror JSON (same pattern as Grammar sidebar)
// Uses Array.map+join which is well-optimized in V8
const SPELL_TEXTBLOCKS = new Set(['paragraph', 'heading', 'codeBlock', 'title', 'subheading'])
const EMPTY_ARRAY = []
function extractTextFromContent(node) {
    if (!node) return ''
    if (node.text) return node.text
    if (node.type === 'hardBreak') return '\n'
    if (!node.content || !Array.isArray(node.content) || node.content.length === 0) return ''
    const children = node.content.map(extractTextFromContent).filter(Boolean)
    return SPELL_TEXTBLOCKS.has(node.type) ? children.join('') : children.join('\n')
}

// Fast calculation of plain text length without building massive strings
function getPlainTextLength(doc, blockSeparatorLength = 1) {
    let length = 0;
    let isFirstBlock = true;
    doc.descendants((node) => {
        if (node.isBlock && node.isTextblock) {
            if (!isFirstBlock) length += blockSeparatorLength;
            isFirstBlock = false;
        } else if (node.isText) {
            length += node.text.length;
        } else if (node.type.name === 'hardBreak') {
            length += 1;
        }
        return node.isBlock && !node.isTextblock;
    });
    return length;
}

// Fast calculation of meaningful character count without building massive strings
function getDocumentMetrics(doc) {
    let charCount = 0;
    let isEmpty = true;
    doc.descendants((node) => {
        if (node.isText) {
            const text = node.text;
            if (isEmpty && text.trim().length > 0) isEmpty = false;
            charCount += text.replace(/\s/g, '').length;
        }
    });
    return { charCount, isEmpty };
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
    const setSessionWordCount = useStore((state) => state.setSessionWordCount)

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

    // Session Re-entry hook used to be here, moved below `editor`

    const extensions = useMemo(() => getEditorExtensions(), [])

    const editor = useEditor(
        {
            extensions,
            content: '',
            editorProps: {
                attributes: {
                    class:
                        'prose prose-lg prose-slate dark:prose-invert focus:outline-none max-w-none min-h-[50vh] prose-img:rounded-xl prose-headings:font-medium prose-p:leading-normal prose-a:no-underline hover:prose-a:underline',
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

    // Session Re-entry
    const { sessionData, isDismissed, isLoading: isSessionLoading, dismissSession, clearSessionBackend } = useSessionReentry()
    const lastWordCountRef = useRef(null)
    const [showReentry, setShowReentry] = useState(false)

    useEffect(() => {
        // Show ReentryCard only if data exists, applies to this file, added words > 0, and hasn't been dismissed
        if (
            !isSessionLoading &&
            sessionData &&
            sessionData.docId === fileId &&
            sessionData.sessionWordCount > 0 &&
            !isDismissed
        ) {
            setShowReentry(true)
        } else {
            setShowReentry(false)
        }
    }, [isSessionLoading, sessionData, fileId, isDismissed])

    const handleResume = useCallback(() => {
        if (editor && sessionData?.cursorPos) {
            editor.commands.focus()
            editor.commands.setTextSelection(sessionData.cursorPos)
        }
        clearSessionBackend()
    }, [editor, sessionData, clearSessionBackend])

    const ignoredGrammarIssues = useStore(useCallback(s => s.ignoredGrammarIssues[fileId] || EMPTY_ARRAY, [fileId]))

    // ── Comments: extract & sync, hover tooltip, actions ──
    const comments = useComments(editor)
    const [hoveredComment, setHoveredComment] = useState(null)
    const [tooltipAnchor, setTooltipAnchor] = useState(null)
    const tooltipLeaveTimer = useRef(null)
    const openCommentsSidebar = useStore((state) => state.openCommentsSidebar)

    useEffect(() => {
        window.dispatchEvent(new CustomEvent('comments:results', { detail: comments }))
    }, [comments])

    // Hover tooltip — attach to the editor container via event delegation
    const editorContainerRef = useRef(null)
    useEffect(() => {
        const container = editorContainerRef.current
        if (!container) return

        const onEnter = (e) => {
            const span = e.target.closest('.comment-highlight')
            if (!span) return
            clearTimeout(tooltipLeaveTimer.current)
            const id = span.getAttribute('data-comment-id')
            const comment = comments.find(c => c.id === id)
            if (comment) {
                setHoveredComment(comment)
                setTooltipAnchor(span.getBoundingClientRect())
            }
        }
        const onLeave = (e) => {
            const span = e.target.closest('.comment-highlight')
            if (!span) return
            tooltipLeaveTimer.current = setTimeout(() => {
                setHoveredComment(null)
                setTooltipAnchor(null)
            }, 500)
        }

        container.addEventListener('mouseover', onEnter)
        container.addEventListener('mouseout', onLeave)
        return () => {
            container.removeEventListener('mouseover', onEnter)
            container.removeEventListener('mouseout', onLeave)
            clearTimeout(tooltipLeaveTimer.current)
        }
    }, [comments])

    // Handle incoming comment actions from sidebar
    useEffect(() => {
        if (!editor) return
        const handleCommentAction = (e) => {
            const { action, id, text, from, to } = e.detail
            if (action === 'delete') {
                editor.chain().focus().removeComment(id).run()
            } else if (action === 'update') {
                editor.commands.updateComment(id, { text, timestamp: Date.now() })
            } else if (action === 'scroll') {
                if (from !== undefined && to !== undefined) {
                    // Move cursor to start of comment, but don't select the whole range (less aggressive)
                    editor.chain().focus().setTextSelection(from).run()
                    const elements = document.querySelectorAll(`[data-comment-id="${id}"]`)
                    if (elements.length > 0) {
                        elements[0].scrollIntoView({ behavior: 'smooth', block: 'center' })
                        // Clear old highlights first
                        document.querySelectorAll('.active-comment-scroll').forEach(el => el.classList.remove('active-comment-scroll'))
                        // Add new temporary visual highlight
                        elements.forEach(el => el.classList.add('active-comment-scroll'))
                    }
                }
            } else if (action === 'add-to-range') {
                const { from, to } = e.detail
                const id = crypto.randomUUID()
                editor.chain().focus().setTextSelection({ from, to }).setComment({ id, text: '', timestamp: Date.now() }).run()
                openCommentsSidebar()
            }
        }
        window.addEventListener('comments:action', handleCommentAction)
        return () => window.removeEventListener('comments:action', handleCommentAction)
    }, [editor])

    useEffect(() => {
        // Save on beforeunload
        const handleBeforeUnload = () => {
            if (editor && fileId) {
                try {
                    const blockNode = editor.state.selection.$from.parent
                    window.api.session.save({
                            docId: fileId,
                            cursorPos: editor.state.selection.from,
                            lastParagraphText: blockNode.isTextblock ? blockNode.textContent : '',
                            timestamp: new Date().toISOString(),
                            sessionWordCount: useStore.getState().sessionWordCount
                    })
                } catch (e) {
                    // Ignore unload error
                }
            }
        }
        window.addEventListener('beforeunload', handleBeforeUnload)
        return () => window.removeEventListener('beforeunload', handleBeforeUnload)
    }, [editor, fileId])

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

                // Save session state
                try {
                    const blockNode = editor.state.selection.$from.parent
                    window.api.session.save({
                            docId: fileId,
                            cursorPos: editor.state.selection.from,
                            lastParagraphText: blockNode.isTextblock ? blockNode.textContent : '',
                            timestamp: new Date().toISOString(),
                            sessionWordCount: useStore.getState().sessionWordCount
                    })
                } catch (err) {
                    // console.error('Session save failed:', err)
                }
            }
        }, 2500)
    }, [fileId, editor, updateItemContent])

    const updateWordCount = useCallback(({ skipStats = false } = {}) => {
        if (!editor || !fileId) return
        
        let words = 0;
        editor.state.doc.descendants((node) => {
            if (node.isText) {
                const text = node.text.trim();
                if (text) {
                    const match = text.match(/\S+/g);
                    if (match) words += match.length;
                }
            }
        });
            
        if (lastWordCountRef.current !== null && words !== lastWordCountRef.current) {
            const delta = words - lastWordCountRef.current
            
            // Only update session word count and record stats if not skipping (e.g., undo/redo/restore)
            if (!skipStats) {
                const currentSessionWords = useStore.getState().sessionWordCount
                setSessionWordCount(Math.max(0, currentSessionWords + delta))

                // Persist positive word deltas to daily writing stats
                if (delta > 0 && window.api?.stats?.record) {
                    const currentItem = useStore.getState().items[fileId]
                    window.api.stats.record({ 
                        wordsDelta: delta, 
                        minutesDelta: 0,
                        fileId: fileId,
                        fileName: currentItem ? currentItem.name : 'Unknown Document'
                    })
                }
            }
        }
        lastWordCountRef.current = words
        setWordCount(words)
    }, [editor, fileId, setWordCount, setSessionWordCount])

    const wordCountTimeoutRef = useRef(null)

    const flushWordCount = useCallback(() => {
        if (wordCountTimeoutRef.current) {
            clearTimeout(wordCountTimeoutRef.current)
            wordCountTimeoutRef.current = null
        }
        updateWordCount()
    }, [updateWordCount])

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
            // Use buildOffsetMap to extract text — the SAME traversal used when placing
            // decorations, so offsets are guaranteed to match byte-for-byte.
            const doc = editor.state.doc
            const { text } = buildOffsetMap(doc, '\n')
            spellCheckService.updateDocument(fileId, text)
        }, 1500)
    }, [editor, fileId, isActive])

    // ── Spell check on edit — paragraph-level incremental ──────────────
    // Instead of re-scanning the whole document each time, we detect which
    // textblock the cursor is in, extract just that paragraph, and send only
    // it to the worker via updateParagraph().
    //
    // Position math mirrors buildOffsetMap — textblocks are joined with '\n',
    // so paragraphOffset = number of characters before this node (counting
    // one '\n' per preceding textblock boundary).
    const incrementalSpellCheckRef = useRef(null)

    const incrementalSpellCheck = useCallback((transaction) => {
        if (!fileId || !isActive || !editor) return
        if (incrementalSpellCheckRef.current) clearTimeout(incrementalSpellCheckRef.current)

        let changedPos = null
        if (transaction && transaction.steps) {
            transaction.steps.forEach(step => {
                const map = step.getMap()
                if (map && typeof map.forEach === 'function') {
                    map.forEach((oldStart, oldEnd, newStart, newEnd) => {
                        if (changedPos === null) changedPos = newStart
                    })
                }
            })
        }

        incrementalSpellCheckRef.current = setTimeout(() => {
            if (editor.isDestroyed) return

            const state = editor.state
            const doc = state.doc

            // If the service has no prior state for this doc, fall back to a
            // full-document scan (this path only runs once per file load).
            if (!spellCheckService.documents.has(fileId)) {
                const { text } = buildOffsetMap(doc, '\n')
                if (text) spellCheckService.updateDocument(fileId, text)
                return
            }

            let changedNode = null
            if (changedPos !== null && changedPos <= doc.content.size) {
                try {
                    const resolved = doc.resolve(changedPos)
                    for (let d = resolved.depth; d >= 0; d--) {
                        const parentNode = resolved.node(d)
                        if (parentNode.isTextblock) {
                            changedNode = parentNode
                            break
                        }
                    }
                } catch (e) {
                    console.warn('[SpellCheck] Failed to resolve changed pos:', e)
                }
            }

            // Fallback to current selection anchor
            if (!changedNode) {
                const $anchor = state.selection.$anchor
                changedNode = $anchor.parent
            }

            if (!changedNode || !changedNode.isTextblock) return

            // Walk the document to compute the plain-text offset of this node.
            // Matches buildOffsetMap's traversal logic exactly character-for-character
            // to ensure paragraphOffset aligns perfectly with the worker's document state.
            let paragraphOffset = 0
            let found = false
            let isFirstBlock = true
            
            doc.descendants((node, pmPos) => {
                if (found) return false
                if (node.isBlock && node.isTextblock) {
                    if (node === changedNode) {
                        found = true
                        return false
                    }
                    if (!isFirstBlock) {
                        paragraphOffset += 1 // for '\n'
                    }
                    isFirstBlock = false
                    return true
                }
                if (node.isText) {
                    paragraphOffset += node.text.length
                    return false
                }
                if (node.type.name === 'hardBreak') {
                    paragraphOffset += 1
                    return false
                }
                if (node.isBlock && !node.isTextblock) {
                    return true
                }
                return false
            })

            const paragraphTextParts = []
            changedNode.descendants((child) => {
                if (child.isText) {
                    paragraphTextParts.push(child.text)
                } else if (child.type.name === 'hardBreak') {
                    paragraphTextParts.push('\n')
                }
            })
            const paragraphText = paragraphTextParts.join('')

            spellCheckService.updateParagraph(
                fileId,
                paragraphText,
                paragraphOffset,
                getPlainTextLength(doc, 1)
            )
        }, 600) // shorter than full-doc debounce — only one paragraph to process
    }, [fileId, isActive, editor])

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
                updateWordCount({ skipStats: true })
                debouncedSpellCheck()
            }, 0)
        }
    }, [itemContent, fileId, editor, itemExists, updateWordCount, debouncedSpellCheck])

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
                    lastWordCountRef.current = null // Reset for new file
                    editor.commands.setContent(storeContent)
                    lastSavedContent.current = storeContent

                    // Trigger updates for store content
                    updateWordCount({ skipStats: true })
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
                        lastWordCountRef.current = null // Reset for new file
                        editor.commands.setContent(content)
                        lastSavedContent.current = content
                        updateItemContent(fileId, content)

                        // Trigger updates for fresh content
                        updateWordCount({ skipStats: true })
                        debouncedSpellCheck()
                        window.dispatchEvent(new CustomEvent('grammar:forceExtract'))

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

        return () => { 
            cancelled = true 
            flushWordCount() 
        }
    }, [editor, fileId, flushWordCount])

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
            // debouncedUpdateWordCount() - Moved after undo/redo detection
            incrementalSpellCheck(transaction)

            if (diffSaveTimeoutRef.current) clearTimeout(diffSaveTimeoutRef.current)
            diffSaveTimeoutRef.current = setTimeout(() => {
                const content = editor.getJSON()
                saveDiff(content)
            }, 10000)

            const currentSize = transaction.doc.content.size

            if (!lastSnapshotRef.current.docSize) {
                lastSnapshotRef.current.docSize = currentSize
            }

            const historyPlugin = editor.state.plugins.find((p) =>
                p.spec.key?.key?.startsWith('history$')
            )
            const isUndoRedo = historyPlugin && transaction?.getMeta(historyPlugin)

            if (isUndoRedo) {
                const { charCount } = getDocumentMetrics(editor.state.doc)
                lastSnapshotRef.current = {
                    time: Date.now(),
                    charCount: charCount,
                    docSize: currentSize
                }
                updateWordCount({ skipStats: true })
                return
            }

            debouncedUpdateWordCount()

            const now = Date.now()
            const timeSinceSnap = now - lastSnapshotRef.current.time
            const sizeDiff = Math.abs(currentSize - lastSnapshotRef.current.docSize)

            if (sizeDiff > 500) {
                const metrics = getDocumentMetrics(editor.state.doc)
                createSnapshotWrapper(null, metrics)
                return
            }

            if (timeSinceSnap > 300000) {
                const metrics = getDocumentMetrics(editor.state.doc)
                createSnapshotWrapper(null, metrics)
                return
            }

            if (idleTimeoutRef.current) clearTimeout(idleTimeoutRef.current)
            idleTimeoutRef.current = setTimeout(() => {
                const { charCount } = getDocumentMetrics(editor.state.doc)
                const charDiff = lastSnapshotRef.current.charCount > 0
                    ? Math.abs(charCount - lastSnapshotRef.current.charCount)
                    : 51
                if (charDiff > 50) {
                    createSnapshotWrapper(null, { charCount, isEmpty: charCount === 0 })
                }
            }, 15000)
        },
        [fileId, saveContent, debouncedUpdateWordCount, saveDiff, incrementalSpellCheck]
    )

    const isCreatingSnapshot = useRef(false)

    const createSnapshotWrapper = async (contentOrNull, metrics = { charCount: 0, isEmpty: true }) => {
        if (isCreatingSnapshot.current) return
        const content = contentOrNull || editor?.getJSON()
        if (!content) return

        const isContentEmpty = metrics.isEmpty &&
            (!content?.content ||
                content.content.length === 0 ||
                (content.content.length === 1 && !content.content[0].content))
        if (isContentEmpty) return

        isCreatingSnapshot.current = true
        try {
            await window.api.snapshot.create(fileId, content, null, false)
            lastSnapshotRef.current = {
                time: Date.now(),
                charCount: metrics.charCount,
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
            if (wordCountTimeoutRef.current) clearTimeout(wordCountTimeoutRef.current)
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

        // Immediately center the cursor when typewriter mode is enabled
        handleSelectionUpdate()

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
            const { globalStart, globalEnd, replacement } = event.detail || {}
            if (globalStart === undefined || globalEnd === undefined || !replacement) return

            try {
                const doc = editor.state.doc
                const offsetMap = buildOffsetMap(doc, '\n')

                const from = offsetMap.map[globalStart]
                const to = offsetMap.map[globalEnd]

                if (from != null && to != null && from < to && to <= doc.content.size) {
                    editor.chain()
                        .focus()
                        .insertContentAt({ from, to }, replacement)
                        .run()
                }
            } catch (err) {
                console.error('[SpellCheck] Replacement failed:', err)
            }
        }

        window.addEventListener('spellcheck:replace', handleReplace)
        return () => window.removeEventListener('spellcheck:replace', handleReplace)
    }, [editor, isActive])

    // Spellcheck sidebar: scroll to position and highlight when an error card is clicked
    useEffect(() => {
        if (!editor || !isActive) return

        const handleSpellScroll = (event) => {
            const { globalStart, globalEnd, word } = event.detail || {}
            if (globalStart === undefined || globalEnd === undefined) return

            try {
                const doc = editor.state.doc
                const offsetMap = buildOffsetMap(doc, '\n')

                const startPos = offsetMap.map[globalStart]
                const endPos = offsetMap.map[globalEnd]

                if (startPos != null && endPos != null && startPos < endPos) {
                    editor.chain().focus().setTextSelection({ from: startPos, to: endPos }).run()

                    const coords = editor.view.coordsAtPos(startPos)
                    if (coords && effectiveScrollRef.current) {
                        const containerRect = effectiveScrollRef.current.getBoundingClientRect()
                        const targetY = coords.top - containerRect.top - containerRect.height / 3
                        effectiveScrollRef.current.scrollBy({ top: targetY, behavior: 'smooth' })
                    }
                }
            } catch (err) {
                console.warn('[SpellCheck] Scroll-to failed:', err)
            }
        }

        window.addEventListener('spellcheck:scrollTo', handleSpellScroll)
        return () => window.removeEventListener('spellcheck:scrollTo', handleSpellScroll)
    }, [editor, isActive])

    // ── Grammar check integration ──
    const isWritingAssistantOpen = useStore(useCallback(s => s.isWritingAssistantOpen, []))
    const writingAssistantTab    = useStore(useCallback(s => s.writingAssistantTab, []))
    const [grammarFullText, setGrammarFullText] = useState('')
    const [isGrammarExtracting, setIsGrammarExtracting] = useState(false)
    const grammarExtractRef = useRef(null)

    useEffect(() => {
        if (!editor || !isActive || !fileId) return
        // Extract text whenever doc changes or grammar sidebar opens
        const extractGrammarText = () => {
            setIsGrammarExtracting(true) // Signal "loading" immediately on doc change
            if (grammarExtractRef.current) clearTimeout(grammarExtractRef.current)
            grammarExtractRef.current = setTimeout(() => {
                if (editor.isDestroyed) {
                    setIsGrammarExtracting(false)
                    return
                }
                // Use buildOffsetMap's text — same traversal as the decoration pass,
                // so the grammar checker's offsets align perfectly with squiggle positions.
                const doc = editor.state.doc
                const { text } = buildOffsetMap(doc, '\n')
                setGrammarFullText(text)
                setIsGrammarExtracting(false)
            }, 500)
        }

        const handleGrammarUpdate = ({ transaction }) => {
            if (transaction.docChanged) extractGrammarText()
        }

        extractGrammarText()
        editor.on('update', handleGrammarUpdate)
        window.addEventListener('grammar:forceExtract', extractGrammarText)

        return () => {
            editor.off('update', handleGrammarUpdate)
            window.removeEventListener('grammar:forceExtract', extractGrammarText)
            if (grammarExtractRef.current) clearTimeout(grammarExtractRef.current)
        }
    }, [editor, isActive, isWritingAssistantOpen, writingAssistantTab, fileId])

    const { issues: grammarIssues, isLoading: grammarLoading } = useGrammarCheck(grammarFullText, fileId, editor)

    // Dispatch grammar issues to the ProseMirror decoration plugin
    useEffect(() => {
        if (!editor || editor.isDestroyed || !grammarIssues) return
        try {
            editor.view.dispatch(
                editor.state.tr.setMeta(grammarPluginKey, { 
                    ignoredIssues: ignoredGrammarIssues 
                })
            )
        } catch (e) {
            // Editor may be destroyed between check
        }
    }, [grammarIssues, editor, ignoredGrammarIssues])

    // Refresh decorations when the "Ignore" list changes
    useEffect(() => {
        if (!editor || editor.isDestroyed) return
        try {
            editor.view.dispatch(
                editor.state.tr.setMeta(grammarPluginKey, { 
                    forceRefresh: true, 
                    ignoredIssues: ignoredGrammarIssues 
                })
            )
        } catch (e) {
            // ignore
        }
    }, [ignoredGrammarIssues, editor])

    // Emit grammar results for GrammarSidebar to consume
    useEffect(() => {
        window.dispatchEvent(new CustomEvent('grammar:results', {
            detail: {
                issues: grammarIssues || [],
                // Include isGrammarExtracting so sidebar knows we are waiting for fresh text
                isLoading: grammarLoading || isGrammarExtracting,
                fullText: grammarFullText
            }
        }))
    }, [grammarIssues, grammarLoading, grammarFullText, isGrammarExtracting])

    // Re-emit grammar results when sidebar opens so newly mounted sidebar receives current data
    useEffect(() => {
        if (isWritingAssistantOpen && writingAssistantTab === 'grammar') {
            // Small delay ensures GrammarSidebar has mounted and registered its event listener
            const timer = setTimeout(() => {
                window.dispatchEvent(new CustomEvent('grammar:results', {
                    detail: {
                        issues: grammarIssues || [],
                        isLoading: grammarLoading,
                        fullText: grammarFullText
                    }
                }))
            }, 100)
            return () => clearTimeout(timer)
        }
    }, [isWritingAssistantOpen, writingAssistantTab, grammarIssues, grammarLoading, grammarFullText])

    // Grammar sidebar: scroll to position and highlight when an issue is clicked
    useEffect(() => {
        if (!editor || !isActive) return

        const handleGrammarScroll = (event) => {
            const { start, end } = event.detail || {}
            if (start === undefined || end === undefined) return

            try {
                // Use buildOffsetMap for correct plain-text → PM position mapping
                const doc = editor.state.doc
                const offsetMap = buildOffsetMap(doc, '\n')

                const startPos = offsetMap.map[start]
                const endPos = offsetMap.map[end]

                if (startPos != null && endPos != null && startPos < endPos) {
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

    useEffect(() => {
        if (!editor || !isActive) return

        const handleGrammarApply = (event) => {
            const { start, end, replacement } = event.detail || {}
            if (start === undefined || end === undefined || !replacement) return

            try {
                const doc = editor.state.doc
                const offsetMap = buildOffsetMap(doc, '\n')

                const startPos = offsetMap.map[start]
                const endPos = offsetMap.map[end]

                if (startPos != null && endPos != null && startPos < endPos) {
                    // Replace the range and focus
                    editor.chain()
                        .focus()
                        .insertContentAt({ from: startPos, to: endPos }, replacement)
                        .run()
                }
            } catch (err) {
                console.warn('[Grammar] Apply suggestion failed:', err)
            }
        }

        window.addEventListener('grammar:applySuggestion', handleGrammarApply)
        return () => window.removeEventListener('grammar:applySuggestion', handleGrammarApply)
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

    const [contextMenu, setContextMenu] = React.useState({ isOpen: false, x: 0, y: 0, spellCheckData: null, grammarCheckData: null })

    const ignoreGrammarIssueOnce = useStore(state => state.ignoreGrammarIssueOnce)
    const ignoreGrammarIssueAll = useStore(state => state.ignoreGrammarIssueAll)
    const ignoreSpellIssueOnce = useStore(state => state.ignoreSpellIssueOnce)
    const ignoreSpellIssueAll = useStore(state => state.ignoreSpellIssueAll)

    const handleContextMenu = useCallback(async (e) => {
        e.preventDefault()
        if (!editor) return

        const { clientX, clientY } = e
        const pos = editor.view.posAtCoords({ left: clientX, top: clientY })
        let spellCheckData = null
        let grammarCheckData = null

        if (pos) {
            try {
                const doc = editor.state.doc
                const offsetMap = buildOffsetMap(doc, '\n')

                // Check for Grammar Issues first
                if (grammarIssues && grammarIssues.length > 0) {
                    const issueAtPos = grammarIssues.find(issue => {
                        const startPos = offsetMap.map[issue.start]
                        const endPos = offsetMap.map[issue.end]
                        // Use a small buffer or check if it's strictly within
                        return pos.pos >= startPos && pos.pos <= endPos
                    })

                    if (issueAtPos) {
                        const startPos = offsetMap.map[issueAtPos.start]
                        const endPos = offsetMap.map[issueAtPos.end]
                        grammarCheckData = {
                            originalText: doc.textBetween(startPos, endPos),
                            suggestions: issueAtPos.expected || [],
                            message: issueAtPos.message,
                            ruleId: issueAtPos.ruleId,
                            onIgnoreOnce: () => ignoreGrammarIssueOnce(fileId, issueAtPos),
                            onIgnoreAll: () => ignoreGrammarIssueAll(fileId, issueAtPos)
                        }
                        
                        const { from: selFrom, to: selTo } = editor.state.selection
                        const isClickInSelection = pos.pos >= selFrom && pos.pos <= selTo && (selTo > selFrom)
                        if (!isClickInSelection) {
                            editor.chain().setTextSelection({ from: startPos, to: endPos }).run()
                        }
                    }
                }

                // Check for Spell Check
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
                    
                    // Only update selection if not already in a (possibly larger grammar) selection
                    if (!isClickInSelection) {
                        editor.chain().setTextSelection({ from: absFrom, to: absTo }).run()
                    }

                    // Only show suggestions for misspelled words
                    const errors = spellCheckService.getErrors(fileId)
                    const isMisspelled = errors.some(err => err.word.toLowerCase() === cleanWord.toLowerCase())

                    if (isMisspelled) {
                        const suggestions = await spellCheckService.getSuggestions(cleanWord)
                        const errorAtPos = errors.find(err => {
                            return pos.pos >= err.globalStart && pos.pos <= err.globalEnd
                        }) || errors.find(err => err.word.toLowerCase() === cleanWord.toLowerCase())
                        
                        spellCheckData = {
                            originalWord: cleanWord,
                            suggestions: suggestions || [],
                            onAddToDictionary: () => spellCheckService.addWordToDictionary(cleanWord),
                            onIgnoreOnce: () => { if (errorAtPos) ignoreSpellIssueOnce(fileId, errorAtPos) },
                            onIgnoreAll: () => ignoreSpellIssueAll(fileId, cleanWord)
                        }
                    }
                }
            } catch (err) {
                console.warn('Context menu word selection failed', err)
            }
        }

        setContextMenu({ isOpen: true, x: clientX, y: clientY, spellCheckData, grammarCheckData })
    }, [editor, fileId, grammarIssues])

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
    ${isTypewriterMode ? '.main-doc-editor .ProseMirror { padding-bottom: 55vh !important; }' : ''}
  `

    return (
        <>
            <div
                className={`
          relative px-6 pb-12 md:px-10 main-doc-editor
          ${isFocusMode ? 'focus-mode-active' : ''}
          ${!isActive ? 'opacity-80' : ''}
        `}
                style={{
                    minHeight: '100%',
                    opacity: isSwitching ? 0 : 1,
                    transition: 'opacity 0.15s ease-out'
                }}
                ref={editorContainerRef}
                onClick={(e) => {
                    // Clear visual focus highlights on any editor interaction
                    document.querySelectorAll('.active-comment-scroll').forEach(el => el.classList.remove('active-comment-scroll'))

                    const span = e.target.closest('.comment-highlight')
                    if (span) {
                        openCommentsSidebar()
                        const id = span.getAttribute('data-comment-id')
                        if (id) {
                            setTimeout(() => {
                                window.dispatchEvent(new CustomEvent('comments:scrollToId', { detail: id }))
                            }, 100)
                        }
                    } else {
                        editor?.commands.focus()
                    }
                }}
                onContextMenu={handleContextMenu}
            >
                {isSwitching ? (
                    <LoadingSkeleton />
                ) : (
                    <>
                        {showReentry && sessionData && (
                            <ReentryCard 
                                sessionData={sessionData} 
                                onResume={handleResume} 
                                onDismiss={dismissSession} 
                            />
                        )}
                        <div className={`max-w-[90%] mx-auto ${isFocusMode ? 'focus-mode-editor' : ''}`}>
                            <EditorContent editor={editor} />
                        </div>
                    </>
                )}
                <style>{MainEditorStyles}</style>

                {contextMenu.isOpen && (
                    <Suspense fallback={null}>
                        <EditorContextMenu
                            editor={editor}
                            position={{ x: contextMenu.x, y: contextMenu.y }}
                            spellCheckData={contextMenu.spellCheckData}
                            grammarCheckData={contextMenu.grammarCheckData} // Added
                            onClose={() => setContextMenu({ ...contextMenu, isOpen: false })}
                        />
                    </Suspense>
                )}
            </div>
            {/* React hover tooltip for comment highlights */}
            {hoveredComment && tooltipAnchor && (
                <CommentTooltip
                    comment={hoveredComment}
                    anchorRect={tooltipAnchor}
                    onEdit={() => {
                        openCommentsSidebar()
                        setHoveredComment(null)
                        setTooltipAnchor(null)
                        // tell sidebar to open edit for this id
                        setTimeout(() => {
                            window.dispatchEvent(new CustomEvent('comments:editId', { detail: hoveredComment.id }))
                        }, 50)
                    }}
                    onDelete={() => {
                        editor?.chain().focus().removeComment(hoveredComment.id).run()
                        setHoveredComment(null)
                        setTooltipAnchor(null)
                    }}
                    onClose={() => {
                        setHoveredComment(null)
                        setTooltipAnchor(null)
                    }}
                    onMouseEnter={() => {
                        clearTimeout(tooltipLeaveTimer.current)
                    }}
                    onMouseLeave={(e) => {
                        tooltipLeaveTimer.current = setTimeout(() => {
                            setHoveredComment(null)
                            setTooltipAnchor(null)
                        }, 500)
                    }}
                />
            )}
        </>
    )
}

export default React.memo(TiptapEditor)