import { createRecoveryCheckpoint } from '../../utils/recoveryCheckpoint'
import PropTypes from 'prop-types'
import React, {
  useEffect,
  useRef,
  useCallback,
  useMemo,
  lazy,
  Suspense,
  useLayoutEffect,
  useState
} from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import { useStore } from '../../store/store'
import { isDocumentLocked, flushPendingSaves } from '../../utils/pendingSaves'
import { applySavedManuscript } from '../../utils/applySavedManuscript'
import {
  restoreRecoveryCopy,
  readRecoveryCopy,
  acknowledgeRecoveryCopy,
  clearSavedRecoveryCopy
} from '../../utils/crashRecovery'
import { useProjectStore } from '../../store/projectStore'
const EditorContextMenu = lazy(() => import('./EditorContextMenu'))
import { getEditorExtensions } from './editorConfig'
import spellCheckService from '../../services/SpellCheckService'
import useGrammarCheck from '../../hooks/useGrammarCheck'
import LoadingSkeleton from '../ui/LoadingSkeleton'
import { buildOffsetMap } from '../../utils/pmOffsetMap'
import { proofreadingEdit } from '../../utils/proofreading'
import { useSessionReentry } from '../../hooks/useSessionReentry'
import { useComments } from '../../hooks/useComments'
import { CommentTooltip } from '../layout/CommentsSidebar'
import ReentryCard from '../ReentryCard'
import { AlertTriangle } from 'lucide-react'
const CrashRecoveryCard = ({ backupInfo, onRestore, onDismiss }) => {
  if (!backupInfo) return null
  const formattedTime = new Date(backupInfo.timestamp || 0).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit'
  })
  return (
    <div className="mx-auto max-w-[90%] mb-6 p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-200 flex items-center justify-between shadow-sm animate-in fade-in slide-in-from-top-2 duration-300">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-lg bg-amber-500/20 text-amber-600 dark:text-amber-400 shrink-0">
          <AlertTriangle size={18} />
        </div>
        <div>
          <h4 className="text-sm font-semibold">Unsaved Edits Recovered</h4>
          <p className="text-xs opacity-80">
            {backupInfo.legacy
              ? 'This older recovery copy has no confirmed project identity. Check that it belongs here before restoring.'
              : `We found unsaved work from a previous session crash at ${formattedTime}.`}
          </p>
          {backupInfo.legacy && (
            <details className="mt-2 text-xs max-w-xl">
              <summary className="cursor-pointer">Preview recovered writing</summary>
              <p className="mt-2 whitespace-pre-wrap break-words">
                {(typeof backupInfo.content === 'string'
                  ? backupInfo.content
                  : extractTextFromContent(backupInfo.content)
                ).slice(0, 600) ||
                  'This copy contains formatting or other content without a text preview.'}
              </p>
            </details>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={onRestore}
          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-700 text-white shadow-sm transition-all cursor-pointer"
        >
          Restore Work
        </button>
        <button
          onClick={onDismiss}
          className="px-3 py-1.5 text-xs font-medium rounded-lg hover:bg-amber-500/20 opacity-70 hover:opacity-100 transition-all cursor-pointer"
        >
          Discard
        </button>
      </div>
    </div>
  )
}
CrashRecoveryCard.propTypes = {
  backupInfo: PropTypes.object,
  onDismiss: PropTypes.func,
  onRestore: PropTypes.func
}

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

// Fast calculation of meaningful character count without building massive strings
function getDocumentMetrics(doc) {
  let charCount = 0
  let isEmpty = true
  doc.descendants((node) => {
    if (node.isText) {
      const text = node.text
      if (isEmpty && text.trim().length > 0) isEmpty = false
      for (let i = 0; i < text.length; i++) {
        if (text.charCodeAt(i) > 32) charCount++
      }
    }
  })
  return {
    charCount,
    isEmpty
  }
}
const TiptapEditor = ({
  fileId,
  isActive = true,
  onEditorReady,
  scrollContainerRef,
  shouldAutoFocus = true // ← NEW: accept the prop
}) => {
  const projectPath = useProjectStore((state) => state.currentProject?.path)
  const updateItemContent = useStore((state) => state.updateItemContent)
  const setWordCount = useStore((state) => state.setWordCount)
  const setSessionWordCount = useStore((state) => state.setSessionWordCount)
  const setSessionDeletedWords = useStore((state) => state.setSessionDeletedWords)
  const fontFamily = useStore((state) => state.fontFamily)
  const fontSize = useStore((state) => state.fontSize)
  const isTypewriterMode = useStore((state) => state.isTypewriterMode)
  const isFocusMode = useStore((state) => state.isFocusMode)
  const setScrollPosition = useStore((state) => state.setScrollPosition)
  const lastSavedContent = useRef('')
  const isLoadedRef = useRef(false)
  const isDirtyRef = useRef(false)
  const recoveryCheckpoint = useRef(null)
  const [externalWord, setExternalWord] = useState(null)
  const [importingWord, setImportingWord] = useState(false)
  const loadedFileIdRef = useRef(fileId)
  useLayoutEffect(() => {
    loadedFileIdRef.current = fileId
  }, [fileId])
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
    if (!editor || !onEditorReady) return
    const ready = () => {
      if (!editor.isDestroyed) onEditorReady(editor)
    }
    editor.on('mount', ready)
    editor.on('create', ready)
    ready()
    return () => {
      editor.off('mount', ready)
      editor.off('create', ready)
    }
  }, [editor, onEditorReady])
  useEffect(() => {
    if (editor && !editor.isDestroyed) {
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
  const {
    sessionData,
    isDismissed,
    isLoading: isSessionLoading,
    dismissSession,
    clearSessionBackend
  } = useSessionReentry()
  const lastWordCountRef = useRef(null)
  const showReentry = Boolean(
    !isSessionLoading &&
    sessionData &&
    sessionData.docId === fileId &&
    sessionData.sessionWordCount > 0 &&
    !isDismissed
  )
  const handleResume = useCallback(() => {
    if (editor && !editor.isDestroyed && sessionData?.cursorPos) {
      editor.commands.focus()
      editor.commands.setTextSelection(sessionData.cursorPos)
    }
    void clearSessionBackend().catch((error) =>
      useStore.getState().addNotification('error', error.message)
    )
  }, [editor, sessionData, clearSessionBackend])

  // ── Comments: extract & sync, hover tooltip, actions ──
  const comments = useComments(editor)
  const [hoveredComment, setHoveredComment] = useState(null)
  const [tooltipAnchor, setTooltipAnchor] = useState(null)
  const tooltipLeaveTimer = useRef(null)
  const openCommentsSidebar = useStore((state) => state.openCommentsSidebar)
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('comments:results', {
        detail: comments
      })
    )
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
      const comment = comments.find((c) => c.id === id)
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
      if (editor.isDestroyed) return
      const { action, id, text, from, to } = e.detail
      if (action === 'delete') {
        editor.chain().focus().removeComment(id).run()
      } else if (action === 'update') {
        editor.commands.updateComment(id, {
          text,
          timestamp: Date.now()
        })
      } else if (action === 'scroll') {
        if (from !== undefined && to !== undefined) {
          // Move cursor to start of comment, but don't select the whole range (less aggressive)
          editor.chain().focus().setTextSelection(from).run()
          const elements = document.querySelectorAll(`[data-comment-id="${id}"]`)
          if (elements.length > 0) {
            elements[0].scrollIntoView({
              behavior: 'smooth',
              block: 'center'
            })
            // Clear old highlights first
            document
              .querySelectorAll('.active-comment-scroll')
              .forEach((el) => el.classList.remove('active-comment-scroll'))
            // Add new temporary visual highlight
            elements.forEach((el) => el.classList.add('active-comment-scroll'))
          }
        }
      } else if (action === 'add-to-range') {
        const { from, to } = e.detail
        const id = crypto.randomUUID()
        editor
          .chain()
          .focus()
          .setTextSelection({
            from,
            to
          })
          .setComment({
            id,
            text: '',
            timestamp: Date.now()
          })
          .run()
        openCommentsSidebar()
      }
    }
    window.addEventListener('comments:action', handleCommentAction)
    return () => window.removeEventListener('comments:action', handleCommentAction)
  }, [editor, openCommentsSidebar])

  useEffect(() => {
    if (!fileId || !editor) return
    const checkpoint = createRecoveryCheckpoint({
      fileId,
      projectPath,
      read: () => editor.getJSON(),
      storage: localStorage,
      onError: (message) => useStore.getState().addNotification('error', message)
    })
    recoveryCheckpoint.current = checkpoint
    const flush = () => checkpoint.flush()
    window.addEventListener('pagehide', flush)
    window.addEventListener('blur', flush)
    window.addEventListener('emergency-save', flush)
    return () => {
      checkpoint.dispose()
      if (recoveryCheckpoint.current === checkpoint) recoveryCheckpoint.current = null
      window.removeEventListener('pagehide', flush)
      window.removeEventListener('blur', flush)
      window.removeEventListener('emergency-save', flush)
    }
  }, [fileId, editor, projectPath])

  useEffect(() => {
    const off = window.electron?.ipcRenderer?.on('project:externalWord', (...args) => {
      const change = args.at(-1)
      if (change?.fileId === fileId) setExternalWord(change)
    })
    return () => off?.()
  }, [fileId])
  const resolveWordChange = async (importCopy) => {
    setImportingWord(true)
    try {
      await flushPendingSaves()
      const result = await window.api.file[importCopy ? 'importWord' : 'keepWord'](
        fileId,
        externalWord.hash
      )
      if (!result?.success) throw new Error(result?.error || 'The Word copy could not be processed')
      if (importCopy) {
        const current = await window.api.project.getManifest()
        useStore.getState().loadItemsFromManifest(current.manifest)
        useStore.getState().addOpenTab(result.id)
      }
      if (result.warning) useStore.getState().addNotification('warning', result.warning)
      else setExternalWord(null)
    } catch (error) {
      useStore.getState().addNotification('error', error.message)
    } finally {
      setImportingWord(false)
    }
  }

  // Handle external AI rewrite / content application
  useEffect(() => {
    if (!editor) return
    const handleExternalApply = (e) => {
      if (e.detail?.fileId === fileId && applySavedManuscript(editor, e.detail)) {
        recoveryCheckpoint.current?.saved()
        lastSavedContent.current = e.detail.content
        isDirtyRef.current = false
        try {
          clearSavedRecoveryCopy(localStorage, { projectPath, fileId }, editor.getJSON())
        } catch {
          // A leftover recovery entry is safe to retain.
        }
      }
    }
    window.addEventListener('editor:applyContent', handleExternalApply)
    return () => window.removeEventListener('editor:applyContent', handleExternalApply)
  }, [editor, fileId, projectPath])

  useEffect(() => {
    if (!editor) return
    let wasEditable = editor.isEditable
    const handleLock = (event) => {
      if (event.detail?.id !== fileId || editor.isDestroyed) return
      if (event.detail.locked) {
        if (isLoadedRef.current) event.detail.capture?.(editor, editor.getJSON())
        wasEditable = editor.isEditable
        editor.setEditable(false)
      } else {
        editor.setEditable(wasEditable)
      }
    }
    if (isDocumentLocked(fileId)) editor.setEditable(false)
    window.addEventListener('writing:lock', handleLock)
    return () => window.removeEventListener('writing:lock', handleLock)
  }, [editor, fileId])

  const flushSave = useCallback(
    async function saveEditor() {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current)
        saveTimeoutRef.current = null
      }
      if (!fileId || !editor || editor.isDestroyed) return
      if (useProjectStore.getState().currentProject?.path !== projectPath)
        return { success: false, error: 'Project changed before the save' }

      // CRITICAL DATA INTEGRITY GUARDS:
      // 1. Never save if document has not finished loading!
      if (!isLoadedRef.current) {
        return
      }

      // 2. Never save if user hasn't made any edits since last save/load!
      if (!isDirtyRef.current) {
        return
      }
      try {
        recoveryCheckpoint.current?.flush()
        const content = editor.getJSON()
        if (content) {
          // 3. Fallback protection against blanking:
          // If content is empty (0 characters) but last saved had substantial text,
          // do not auto-save unless explicitly marked dirty by user action.
          const metrics = getDocumentMetrics(editor.state.doc)
          if (
            metrics.isEmpty &&
            lastSavedContent.current &&
            typeof lastSavedContent.current === 'object'
          ) {
            const prevText = extractTextFromContent(lastSavedContent.current)
            if (prevText.trim().length > 100 && !isDirtyRef.current) {
              console.warn('[Editor] Prevented overwriting document with empty content')
              return
            }
          }

          // Preserve title from store
          const currentItem = useStore.getState().items[fileId]
          const currentTitle =
            useStore.getState().documentContents?.[fileId]?.title || currentItem?.content?.title
          const newContent = {
            ...content,
            title: currentTitle
          }
          const strNewContent = JSON.stringify(newContent)
          const strLastSaved =
            typeof lastSavedContent.current === 'string'
              ? lastSavedContent.current
              : JSON.stringify(lastSavedContent.current || '')
          if (strLastSaved !== strNewContent) {
            const result = await updateItemContent(fileId, newContent)
            if (!result?.success)
              return (
                result || {
                  success: false
                }
              )
            if (
              loadedFileIdRef.current !== fileId ||
              editor.isDestroyed ||
              useProjectStore.getState().currentProject?.path !== projectPath
            )
              return result
            lastSavedContent.current = newContent
            // Typing continues while IPC writes are in flight. Only acknowledge
            // the exact editor version that reached disk.
            if (
              editor.isDestroyed ||
              JSON.stringify({
                ...editor.getJSON(),
                title: currentTitle
              }) !== strNewContent
            ) {
              return saveEditor()
            }
            isDirtyRef.current = false
          }

          recoveryCheckpoint.current?.saved()
          // Clear crash backup once flushed to disk
          try {
            clearSavedRecoveryCopy(localStorage, { projectPath, fileId }, editor.getJSON())
          } catch {
            /* Optional operation; failure leaves the current state unchanged. */
          }

          // Save session state
          try {
            const blockNode = editor.state.selection.$from.parent
            await window.api.session.save(
              {
                docId: fileId,
                cursorPos: editor.state.selection.from,
                lastParagraphText: blockNode.isTextblock ? blockNode.textContent : '',
                timestamp: new Date().toISOString(),
                sessionWordCount: useStore.getState().sessionWordCount
              },
              projectPath
            )
          } catch (error) {
            console.warn('Reading position was not saved:', error.message)
          }
          return { success: true }
        }
      } catch (e) {
        console.error('[Editor] flushSave error:', e)
        return {
          success: false,
          error: e.message
        }
      }
    },
    [fileId, editor, updateItemContent, projectPath]
  )
  useEffect(() => {
    const flush = (event) => event.detail.waitUntil(flushSave())
    window.addEventListener('writing:flush', flush)
    return () => window.removeEventListener('writing:flush', flush)
  }, [flushSave])
  useEffect(() => {
    // Flush save on beforeunload, window blur & emergency-save event
    const handleBeforeUnload = () => {
      flushSave()
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    window.addEventListener('blur', handleBeforeUnload)
    window.addEventListener('emergency-save', handleBeforeUnload)
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
      window.removeEventListener('blur', handleBeforeUnload)
      window.removeEventListener('emergency-save', handleBeforeUnload)
    }
  }, [flushSave])
  useEffect(() => {
    // Flush save when tab becomes inactive
    if (!isActive) {
      flushSave()
    }
  }, [isActive, flushSave])
  const saveContent = useCallback(() => {
    if (!fileId || !editor) return
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current)
    }
    saveTimeoutRef.current = setTimeout(() => {
      flushSave()
    }, 1000)
  }, [fileId, editor, flushSave])
  const updateWordCount = useCallback(
    ({ skipStats = false } = {}) => {
      if (!editor || editor.isDestroyed || !fileId) return
      let words = 0
      editor.state.doc.descendants((node) => {
        if (node.isText) {
          const text = node.text
          let inWord = false
          for (let i = 0; i < text.length; i++) {
            const isSpace = text.charCodeAt(i) <= 32
            if (!isSpace && !inWord) {
              words++
              inWord = true
            } else if (isSpace) {
              inWord = false
            }
          }
        }
      })
      if (lastWordCountRef.current !== null && words !== lastWordCountRef.current) {
        const delta = words - lastWordCountRef.current

        // Only update session word count and record stats if not skipping (e.g., undo/redo/restore)
        if (!skipStats) {
          const currentSessionWords = useStore.getState().sessionWordCount
          setSessionWordCount(Math.max(0, currentSessionWords + delta))
          const currentFileSessionWords = useStore.getState().fileSessionWords?.[fileId] || 0
          useStore
            .getState()
            .setFileSessionWords(fileId, Math.max(0, currentFileSessionWords + delta))
          if (delta < 0) {
            const currentSessionDeleted = useStore.getState().sessionDeletedWords || 0
            setSessionDeletedWords(currentSessionDeleted + Math.abs(delta))
          }

          // Persist word deltas to daily writing stats
          if (delta !== 0 && window.api?.stats?.record) {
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
      useStore.getState().setFileWordCount(fileId, words)
    },
    [editor, fileId, setWordCount, setSessionWordCount, setSessionDeletedWords]
  )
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
  // Send one complete snapshot after typing pauses. A single changed paragraph
  // cannot describe edits across paragraphs, pastes, splits, joins, or undo.
  const debouncedSpellCheck = useCallback(() => {
    if (!editor || editor.isDestroyed || !fileId || !isActive) return
    const doc = editor.state.doc
    spellCheckService.updateDocument(fileId, () => buildOffsetMap(doc, '\n').text)
  }, [editor, fileId, isActive])
  const lastSnapshotRef = useRef({
    time: Date.now(),
    charCount: 0
  })
  const idleTimeoutRef = useRef(null)
  const [isSwitching, setIsSwitching] = React.useState(false)
  const [crashBackup, setCrashBackup] = useState(null)
  useEffect(() => {
    if (!fileId || !editor) return
    try {
      setCrashBackup(readRecoveryCopy(localStorage, { projectPath, fileId }))
    } catch {
      setCrashBackup(null)
    }
  }, [fileId, editor, projectPath])
  const handleRestoreCrashBackup = useCallback(async () => {
    if (crashBackup && crashBackup.content && editor && !editor.isDestroyed) {
      try {
        await restoreRecoveryCopy({
          apply: () => {
            if (editor.isDestroyed)
              throw new Error('The editor was closed before restoring this copy')
            if (!editor.commands?.setContentBypass)
              throw new Error('The editor is not ready to restore this copy')
            editor.commands.setContentBypass(crashBackup.content)
            isDirtyRef.current = true
          },
          save: flushSave,
          acknowledge: () => {
            acknowledgeRecoveryCopy(localStorage, crashBackup)
            setCrashBackup(null)
          }
        })
        useStore.getState().addNotification('success', 'Recovered writing saved successfully.')
      } catch (error) {
        useStore.getState().addNotification('error', error.message)
      }
    }
  }, [crashBackup, editor, flushSave])
  const handleDismissCrashBackup = useCallback(() => {
    try {
      if (crashBackup) acknowledgeRecoveryCopy(localStorage, crashBackup)
    } catch {
      /* Optional operation; failure leaves the current state unchanged. */
    }
    setCrashBackup(null)
  }, [crashBackup])
  useLayoutEffect(() => {
    isLoadedRef.current = false
    isDirtyRef.current = false
    setIsSwitching(true)
  }, [fileId])

  // ── Load content when fileId changes ──
  useEffect(() => {
    if (!editor || !fileId) return
    let cancelled = false
    const loadContent = async (retryCount = 0) => {
      if (cancelled || editor.isDestroyed) return
      // Show persisted store content immediately (avoids blank editor on startup)
      if (retryCount === 0) {
        const storeContent =
          useStore.getState().documentContents?.[fileId] ||
          useStore.getState().items[fileId]?.content
        if (storeContent && typeof storeContent === 'object' && storeContent.content) {
          lastWordCountRef.current = null // Reset for new file
          editor.commands.setContentBypass(storeContent)
          const unsaved = useStore.getState().unsavedDocuments?.[fileId] === true
          lastSavedContent.current = unsaved ? null : storeContent
          isLoadedRef.current = true
          isDirtyRef.current = unsaved

          // Trigger updates for store content
          updateWordCount({
            skipStats: true
          })
          debouncedSpellCheck()

          // Sync active file ID with access for SpellHighlight extension
          editor.commands.setSpellCheckFileId(fileId)
          requestAnimationFrame(() => {
            if (cancelled || editor.isDestroyed) return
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
        if (cancelled || editor.isDestroyed) return
        if (result?.success) {
          setExternalWord(result.externalWord || null)
          if (isDirtyRef.current || useStore.getState().unsavedDocuments?.[fileId]) return
          let content = result.content || ''

          // Preserve Title from Store if present
          const currentTitle =
            useStore.getState().documentContents?.[fileId]?.title ||
            useStore.getState().items[fileId]?.content?.title
          if (currentTitle && typeof content === 'object') {
            content = {
              ...content,
              title: currentTitle
            }
          }
          const strLastSaved =
            typeof lastSavedContent.current === 'string'
              ? lastSavedContent.current
              : JSON.stringify(lastSavedContent.current || '')
          const strDiskContent =
            typeof content === 'string' ? content : JSON.stringify(content || '')
          const isDifferent = strLastSaved !== strDiskContent
          if (isDifferent) {
            lastWordCountRef.current = null // Reset for new file
            editor.commands.setContentBypass(content)
            lastSavedContent.current = content
            if (useStore.getState().setItemContentInMemory) {
              useStore.getState().setItemContentInMemory(fileId, content)
            }
            isLoadedRef.current = true
            isDirtyRef.current = false

            // Trigger updates for fresh content
            updateWordCount({
              skipStats: true
            })
            debouncedSpellCheck()
            window.dispatchEvent(new CustomEvent('grammar:forceExtract'))
            lastSnapshotRef.current = {
              time: Date.now(),
              charCount: getDocumentMetrics(editor.state.doc).charCount
            }
            if (shouldAutoFocusRef.current) {
              editor.commands.focus()
            }
            requestAnimationFrame(() => {
              if (cancelled || editor.isDestroyed) return
              const savedPos = useStore.getState().tabScrollPositions[fileId] || 0
              if (effectiveScrollRef.current) {
                effectiveScrollRef.current.scrollTop = savedPos
              }
              requestAnimationFrame(() => {
                if (!cancelled && !editor.isDestroyed) setIsSwitching(false)
              })
            })
          } else {
            // Content is the same (e.g. re-opening same file)
            const fallback =
              useStore.getState().documentContents?.[fileId] ||
              useStore.getState().items[fileId]?.content ||
              ''
            if (lastSavedContent.current !== fallback && fallback) {
              editor.commands.setContentBypass(fallback)
              lastSavedContent.current = fallback
            }
            isLoadedRef.current = true
            isDirtyRef.current = false
            setIsSwitching(false)
          }
        } else {
          // file.read failed — retry on startup race condition
          if (retryCount < 3) {
            console.warn(`[Editor] file.read failed (attempt ${retryCount + 1}), retrying...`)
            setTimeout(
              () => {
                if (!cancelled && !editor.isDestroyed) loadContent(retryCount + 1)
              },
              500 * (retryCount + 1)
            )
            return
          }
          console.error('[Editor] Failed to load file content:', result?.error)
          setIsSwitching(false)
        }
      } catch (error) {
        if (cancelled || editor.isDestroyed) return
        console.error('[Editor] Failed to load file content:', error)
        useStore.getState().addNotification('error', `Failed to load: ${error.message}`)
        const fallback =
          useStore.getState().documentContents?.[fileId] ||
          useStore.getState().items[fileId]?.content ||
          ''
        if (lastSavedContent.current !== fallback && fallback) {
          editor.commands.setContentBypass(fallback)
          lastSavedContent.current = fallback
          isLoadedRef.current = true
          isDirtyRef.current = false
        }
        setIsSwitching(false)
      }
    }
    let started = false
    const startLoad = () => {
      if (started || cancelled || editor.isDestroyed) return
      started = true
      void loadContent()
    }
    editor.on('mount', startLoad)
    editor.on('create', startLoad)
    startLoad()
    return () => {
      cancelled = true
      editor.off('mount', startLoad)
      editor.off('create', startLoad)
      flushWordCount()
    }
  }, [editor, fileId, flushWordCount, debouncedSpellCheck, effectiveScrollRef, updateWordCount])
  useEffect(() => {
    const scrollContainer = effectiveScrollRef.current
    return () => {
      if (fileId && scrollContainer) {
        const pos = scrollContainer.scrollTop
        setScrollPosition(fileId, pos)
      }
    }
  }, [fileId, setScrollPosition, effectiveScrollRef])
  const isCreatingSnapshot = useRef(false)
  const createSnapshotWrapper = useCallback(
    async (
      contentOrNull,
      metrics = {
        charCount: 0,
        isEmpty: true
      }
    ) => {
      if (isCreatingSnapshot.current) return
      const content = contentOrNull || editor?.getJSON()
      if (!content) return
      const isContentEmpty =
        metrics.isEmpty &&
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
    },
    [editor, fileId]
  )
  const handleContentChange = useCallback(
    (editor, transaction) => {
      if (!fileId) return
      if (!transaction.docChanged) return
      if (isDocumentLocked(fileId)) return
      if (!isLoadedRef.current) return
      isDirtyRef.current = true
      saveContent()
      debouncedSpellCheck()

      recoveryCheckpoint.current?.schedule()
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
        updateWordCount({
          skipStats: true
        })
        return
      }
      debouncedUpdateWordCount()
      const now = Date.now()
      const timeSinceSnap = now - lastSnapshotRef.current.time
      const sizeDiff = Math.abs(currentSize - lastSnapshotRef.current.docSize)

      // Only trigger auto-snapshot on major document changes (>5000 tokens) or time elapsed (>5 mins)
      if (sizeDiff > 5000) {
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
        if (editor.isDestroyed) return
        const { charCount } = getDocumentMetrics(editor.state.doc)
        const charDiff =
          lastSnapshotRef.current.charCount > 0
            ? Math.abs(charCount - lastSnapshotRef.current.charCount)
            : 51
        if (charDiff > 50) {
          createSnapshotWrapper(null, {
            charCount,
            isEmpty: charCount === 0
          })
        }
      }, 15000)
    },
    [
      fileId,
      saveContent,
      debouncedUpdateWordCount,
      debouncedSpellCheck,
      createSnapshotWrapper,
      updateWordCount
    ]
  )
  useEffect(() => {
    if (!editor) return
    const handleUpdate = ({ transaction }) => {
      handleContentChange(editor, transaction)
    }
    editor.on('update', handleUpdate)
    return () => {
      editor.off('update', handleUpdate)
      flushSave()
      if (idleTimeoutRef.current) clearTimeout(idleTimeoutRef.current)
      if (wordCountTimeoutRef.current) clearTimeout(wordCountTimeoutRef.current)
    }
  }, [editor, handleContentChange, flushSave])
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
        if (editor.isDestroyed) return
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
            container.scrollBy({
              top: scrollDiff,
              behavior: 'smooth'
            })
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
  }, [editor, isTypewriterMode, effectiveScrollRef])
  useEffect(() => {
    if (!editor || !fileId) return
    const bindSpellCheck = () => {
      // TipTap clears its command manager on destroy. React may replay this
      // effect with that old instance before useEditor publishes its replacement.
      if (editor.isDestroyed) return
      editor.commands.setSpellCheckFileId(fileId)
      if (isActive) {
        spellCheckService.setActiveDocument(fileId)
        debouncedSpellCheck()
      }
    }
    editor.on('mount', bindSpellCheck)
    editor.on('create', bindSpellCheck)
    bindSpellCheck()
    return () => {
      editor.off('mount', bindSpellCheck)
      editor.off('create', bindSpellCheck)
    }
  }, [editor, fileId, isActive, debouncedSpellCheck])
  useEffect(() => {
    if (!editor || !isActive) return
    const handleReplace = (event) => {
      if (editor.isDestroyed) return
      const { globalStart, globalEnd, replacement, word, fileId: targetFileId } = event.detail || {}
      if (targetFileId && targetFileId !== fileId) return
      if (
        !Number.isInteger(globalStart) ||
        !Number.isInteger(globalEnd) ||
        typeof replacement !== 'string' ||
        typeof word !== 'string' ||
        globalEnd <= globalStart
      )
        return
      try {
        const doc = editor.state.doc
        const offsetMap = buildOffsetMap(doc, '\n')
        if (
          globalStart < 0 ||
          globalEnd > offsetMap.length ||
          offsetMap.text.slice(globalStart, globalEnd) !== word
        )
          return
        const from = offsetMap.map[globalStart]
        const to = offsetMap.map[globalEnd - 1] + 1
        if (from != null && to != null && from < to && to <= doc.content.size) {
          editor
            .chain()
            .focus()
            .insertContentAt(
              {
                from,
                to
              },
              replacement ? { type: 'text', text: replacement } : []
            )
            .run()
        }
      } catch (err) {
        console.error('[SpellCheck] Replacement failed:', err)
      }
    }
    window.addEventListener('spellcheck:replace', handleReplace)
    return () => window.removeEventListener('spellcheck:replace', handleReplace)
  }, [editor, isActive, effectiveScrollRef, fileId])

  // Spellcheck sidebar: scroll to position and highlight when an error card is clicked
  useEffect(() => {
    if (!editor || !isActive) return
    const handleSpellScroll = (event) => {
      if (editor.isDestroyed) return
      const { globalStart, globalEnd, word, fileId: targetFileId } = event.detail || {}
      if (targetFileId && targetFileId !== fileId) return
      if (
        !Number.isInteger(globalStart) ||
        !Number.isInteger(globalEnd) ||
        globalEnd <= globalStart
      )
        return
      try {
        const doc = editor.state.doc
        const offsetMap = buildOffsetMap(doc, '\n')
        if (
          globalStart < 0 ||
          globalEnd > offsetMap.length ||
          offsetMap.text.slice(globalStart, globalEnd) !== word
        )
          return
        const startPos = offsetMap.map[globalStart]
        const endPos = offsetMap.map[globalEnd - 1] + 1
        if (startPos != null && endPos != null && startPos < endPos) {
          editor
            .chain()
            .focus()
            .setTextSelection({
              from: startPos,
              to: endPos
            })
            .run()
          const coords = editor.view.coordsAtPos(startPos)
          if (coords && effectiveScrollRef.current) {
            const containerRect = effectiveScrollRef.current.getBoundingClientRect()
            const targetY = coords.top - containerRect.top - containerRect.height / 3
            effectiveScrollRef.current.scrollBy({
              top: targetY,
              behavior: 'smooth'
            })
          }
        }
      } catch (err) {
        console.warn('[SpellCheck] Scroll-to failed:', err)
      }
    }
    window.addEventListener('spellcheck:scrollTo', handleSpellScroll)
    return () => window.removeEventListener('spellcheck:scrollTo', handleSpellScroll)
  }, [editor, isActive, effectiveScrollRef, fileId])

  // ── Grammar check integration ──
  const isWritingAssistantOpen = useStore(useCallback((s) => s.isWritingAssistantOpen, []))
  const writingAssistantTab = useStore(useCallback((s) => s.writingAssistantTab, []))
  const {
    issues: grammarIssues,
    isLoading: grammarLoading,
    fullText: grammarFullText
  } = useGrammarCheck(fileId, editor, isActive)

  // Emit results only for the active document.
  useEffect(() => {
    if (!isActive) return
    window.dispatchEvent(
      new CustomEvent('grammar:results', {
        detail: {
          issues: grammarIssues || [],
          fileId,
          isLoading: grammarLoading,
          fullText: grammarFullText
        }
      })
    )
  }, [grammarIssues, grammarLoading, grammarFullText, fileId, isActive])

  // Re-emit grammar results when sidebar opens so newly mounted sidebar receives current data
  useEffect(() => {
    if (isActive && isWritingAssistantOpen && writingAssistantTab === 'grammar') {
      // Small delay ensures GrammarSidebar has mounted and registered its event listener
      const timer = setTimeout(() => {
        window.dispatchEvent(
          new CustomEvent('grammar:results', {
            detail: {
              issues: grammarIssues || [],
              fileId,
              isLoading: grammarLoading,
              fullText: grammarFullText
            }
          })
        )
      }, 100)
      return () => clearTimeout(timer)
    }
  }, [
    isWritingAssistantOpen,
    writingAssistantTab,
    grammarIssues,
    grammarLoading,
    grammarFullText,
    fileId,
    isActive
  ])

  // Grammar sidebar: scroll to position and highlight when an issue is clicked
  useEffect(() => {
    if (!editor || !isActive) return
    const handleGrammarScroll = (event) => {
      if (editor.isDestroyed) return
      const { start, end } = event.detail || {}
      if (start === undefined || end === undefined) return
      try {
        // Use buildOffsetMap for correct plain-text → PM position mapping
        const doc = editor.state.doc
        const offsetMap = buildOffsetMap(doc, '\n')
        const startPos = offsetMap.map[start]
        const endPos = offsetMap.map[end - 1] + 1
        if (startPos != null && endPos != null && startPos < endPos) {
          editor
            .chain()
            .focus()
            .setTextSelection({
              from: startPos,
              to: endPos
            })
            .run()
          const coords = editor.view.coordsAtPos(startPos)
          if (coords && effectiveScrollRef.current) {
            const containerRect = effectiveScrollRef.current.getBoundingClientRect()
            const targetY = coords.top - containerRect.top - containerRect.height / 3
            effectiveScrollRef.current.scrollBy({
              top: targetY,
              behavior: 'smooth'
            })
          }
        }
      } catch (err) {
        console.warn('[Grammar] Scroll-to failed:', err)
      }
    }
    window.addEventListener('grammar:scrollTo', handleGrammarScroll)
    return () => window.removeEventListener('grammar:scrollTo', handleGrammarScroll)
  }, [editor, isActive, effectiveScrollRef])
  useEffect(() => {
    if (!editor || !isActive) return
    const handleGrammarApply = (event) => {
      if (editor.isDestroyed) return
      const { start, end, replacement, actual, fileId: targetFileId } = event.detail || {}
      if (targetFileId && targetFileId !== fileId) return
      if (
        !Number.isInteger(start) ||
        !Number.isInteger(end) ||
        typeof replacement !== 'string' ||
        typeof actual !== 'string'
      )
        return
      try {
        const doc = editor.state.doc
        const offsetMap = buildOffsetMap(doc, '\n')
        if (start < 0 || end > offsetMap.length || offsetMap.text.slice(start, end) !== actual)
          return
        const startPos = offsetMap.map[start]
        const endPos = offsetMap.map[end - 1] + 1
        if (startPos != null && endPos != null && startPos < endPos) {
          const edit = proofreadingEdit(actual, replacement, startPos)
          editor
            .chain()
            .focus()
            .insertContentAt(
              {
                from: edit.from,
                to: edit.to
              },
              edit.text ? { type: 'text', text: edit.text } : []
            )
            .run()
        }
      } catch (err) {
        console.warn('[Grammar] Apply suggestion failed:', err)
      }
    }
    window.addEventListener('grammar:applySuggestion', handleGrammarApply)
    return () => window.removeEventListener('grammar:applySuggestion', handleGrammarApply)
  }, [editor, isActive, effectiveScrollRef, fileId])

  // NEW EFFECT HERE
  const searchTarget = useStore((state) => state.searchTarget)

  // Search Navigation with Retry Logic
  useEffect(() => {
    if (!editor || !searchTarget || searchTarget.fileId !== fileId) return
    const { query, index: targetIndex } = searchTarget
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
          if (
            ['doc', 'blockquote', 'bulletList', 'orderedList', 'listItem'].includes(node.type.name)
          ) {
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
          editor
            .chain()
            .focus()
            .setTextSelection({
              from: best.from,
              to: best.to
            })
            .run()
          const coords = editor.view.coordsAtPos(best.from)
          if (coords && effectiveScrollRef.current) {
            const containerRect = effectiveScrollRef.current.getBoundingClientRect()
            // Scroll to center-ish
            const targetY = coords.top - containerRect.top - containerRect.height / 3
            effectiveScrollRef.current.scrollBy({
              top: targetY,
              behavior: 'smooth'
            })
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
  }, [editor, searchTarget, fileId, effectiveScrollRef])
  const [contextMenu, setContextMenu] = React.useState({
    isOpen: false,
    x: 0,
    y: 0,
    spellCheckData: null,
    grammarCheckData: null
  })
  const ignoreGrammarIssueOnce = useStore((state) => state.ignoreGrammarIssueOnce)
  const ignoreGrammarIssueAll = useStore((state) => state.ignoreGrammarIssueAll)
  const ignoreSpellIssueOnce = useStore((state) => state.ignoreSpellIssueOnce)
  const ignoreSpellIssueAll = useStore((state) => state.ignoreSpellIssueAll)
  const handleContextMenu = useCallback(
    async (e) => {
      e.preventDefault()
      if (!editor || editor.isDestroyed) return
      const { clientX, clientY } = e
      const pos = editor.view.posAtCoords({
        left: clientX,
        top: clientY
      })
      let spellCheckData = null
      let grammarCheckData = null
      if (pos) {
        try {
          const doc = editor.state.doc
          const offsetMap = buildOffsetMap(doc, '\n')

          // Check for Grammar Issues first
          if (grammarIssues && grammarIssues.length > 0) {
            const issueAtPos = grammarIssues.find((issue) => {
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
              const isClickInSelection = pos.pos >= selFrom && pos.pos <= selTo && selTo > selFrom
              if (!isClickInSelection) {
                editor
                  .chain()
                  .setTextSelection({
                    from: startPos,
                    to: endPos
                  })
                  .run()
              }
            }
          }

          // Match the clicked occurrence using the same offsets as its underline.
          const checkedDoc = editor.state.doc
          const spellingMap = buildOffsetMap(checkedDoc, '\n')
          const errorAtPos = spellCheckService.getErrors(fileId).find((error) => {
            const from = spellingMap.map[error.globalStart]
            const to = spellingMap.map[error.globalEnd - 1] + 1
            return (
              pos.pos >= from &&
              pos.pos <= to &&
              spellingMap.text.slice(error.globalStart, error.globalEnd) === error.word
            )
          })
          if (errorAtPos) {
            const from = spellingMap.map[errorAtPos.globalStart]
            const to = spellingMap.map[errorAtPos.globalEnd - 1] + 1
            editor.chain().setTextSelection({ from, to }).run()
            const suggestions = await spellCheckService.getSuggestions(errorAtPos.word)
            if (!editor.isDestroyed && editor.state.doc === checkedDoc) {
              spellCheckData = {
                originalWord: errorAtPos.word,
                suggestions: suggestions || [],
                onApply: (replacement) =>
                  window.dispatchEvent(
                    new CustomEvent('spellcheck:replace', {
                      detail: { ...errorAtPos, replacement, fileId }
                    })
                  ),
                onAddToDictionary: () => spellCheckService.addWordToDictionary(errorAtPos.word),
                onIgnoreOnce: () => ignoreSpellIssueOnce(fileId, errorAtPos),
                onIgnoreAll: () => ignoreSpellIssueAll(fileId, errorAtPos.word)
              }
            }
          }
        } catch (err) {
          console.warn('Context menu word selection failed', err)
        }
      }
      setContextMenu({
        isOpen: true,
        x: clientX,
        y: clientY,
        spellCheckData,
        grammarCheckData
      })
    },
    [
      editor,
      fileId,
      grammarIssues,
      ignoreGrammarIssueAll,
      ignoreGrammarIssueOnce,
      ignoreSpellIssueAll,
      ignoreSpellIssueOnce
    ]
  )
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
          document
            .querySelectorAll('.active-comment-scroll')
            .forEach((el) => el.classList.remove('active-comment-scroll'))
          const span = e.target.closest('.comment-highlight')
          if (span) {
            openCommentsSidebar()
            const id = span.getAttribute('data-comment-id')
            if (id) {
              setTimeout(() => {
                window.dispatchEvent(
                  new CustomEvent('comments:scrollToId', {
                    detail: id
                  })
                )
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
            {externalWord && (
              <div role="status" className="mb-4 rounded border border-amber-500 p-3 text-sm">
                <p>{externalWord.message}</p>
                <button
                  disabled={importingWord}
                  className="mr-4 underline"
                  onClick={() => resolveWordChange(true)}
                >
                  Import Word as a new chapter
                </button>
                <button
                  disabled={importingWord}
                  className="underline"
                  onClick={() => resolveWordChange(false)}
                >
                  Keep editor version
                </button>
              </div>
            )}
            {crashBackup && (
              <CrashRecoveryCard
                backupInfo={crashBackup}
                onRestore={handleRestoreCrashBackup}
                onDismiss={handleDismissCrashBackup}
              />
            )}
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
              position={{
                x: contextMenu.x,
                y: contextMenu.y
              }}
              spellCheckData={contextMenu.spellCheckData}
              grammarCheckData={contextMenu.grammarCheckData} // Added
              onClose={() =>
                setContextMenu({
                  ...contextMenu,
                  isOpen: false
                })
              }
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
              window.dispatchEvent(
                new CustomEvent('comments:editId', {
                  detail: hoveredComment.id
                })
              )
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
          onMouseLeave={(_e) => {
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
TiptapEditor.propTypes = {
  fileId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  isActive: PropTypes.bool,
  onEditorReady: PropTypes.func,
  scrollContainerRef: PropTypes.shape({
    current: PropTypes.object
  }),
  shouldAutoFocus: PropTypes.bool
}
export default React.memo(TiptapEditor)
