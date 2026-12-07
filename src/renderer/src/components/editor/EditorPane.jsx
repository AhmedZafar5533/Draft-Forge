import { flushPendingSaves, persistDocument, isDocumentLocked } from '../../utils/pendingSaves'
import PropTypes from 'prop-types'
import React, { useRef, Suspense, lazy, useCallback } from 'react'
import { FileText } from 'lucide-react'
import { useStore } from '../../store/store'
import ConfirmationModal from '../ui/ConfirmationModal'
import LoadingSkeleton from '../ui/LoadingSkeleton'

const TiptapEditor = lazy(() => import('./TiptapEditor'))
const SnapshotDiffView = lazy(() => import('./SnapshotDiffView'))
const AIChatTab = lazy(() => import('../ui/AIChatTab'))
const AIStoryBibleTab = lazy(() => import('../ui/AIStoryBibleTab'))

const EditorPane = ({ fileId, isActive = true, onEditorReady }) => {
  const activeSnapshot = useStore((state) => state.activeSnapshot)
  const closeSnapshotView = useStore((state) => state.closeSnapshotView)
  const updateItemContent = useStore((state) => state.updateItemContent)

  const itemExists = useStore((state) => !!state.items[fileId])

  const [showSuccess, setShowSuccess] = React.useState(false)
  const [confirmRestore, setConfirmRestore] = React.useState(false)

  const scrollContainerRef = useRef(null)

  // ── Title Logic ──
  const [title, setTitle] = React.useState('')
  const titleRef = useRef(null)
  const isDirty = useRef(false)
  const titleTimeoutRef = useRef(null)
  const titleDraftRef = useRef('')
  const titleVersionRef = useRef(0)
  const [draftLocked, setDraftLocked] = React.useState(false)
  React.useEffect(() => {
    setDraftLocked(isDocumentLocked(fileId))
    const onLock = (event) => {
      if (event.detail?.id === fileId) setDraftLocked(event.detail.locked)
    }
    window.addEventListener('writing:lock', onLock)
    return () => window.removeEventListener('writing:lock', onLock)
  }, [fileId])

  const contentTitle = useStore((state) => state.items[fileId]?.content?.title)
  const itemName = useStore((state) => state.items[fileId]?.name)

  // Reset dirty state on file switch
  React.useLayoutEffect(() => {
    isDirty.current = false
    titleDraftRef.current = ''
    setTitle('')
  }, [fileId])

  // Sync title from store (if not typing)
  React.useEffect(() => {
    if (!isDirty.current) {
      setTitle(contentTitle || '')
      titleDraftRef.current = contentTitle || ''
    }
  }, [contentTitle, fileId])

  const saveTitle = useCallback(
    async function persistTitle() {
      clearTimeout(titleTimeoutRef.current)
      if (!isDirty.current) return { success: true }
      const version = titleVersionRef.current
      const finalTitle = titleDraftRef.current.trim() || itemName || 'Untitled'
      const currentContent =
        useStore.getState().documentContents?.[fileId] || useStore.getState().items[fileId]?.content
      if (!currentContent || typeof currentContent !== 'object')
        throw new Error('The document must finish loading before its title can be saved')
      const result = await updateItemContent(fileId, { ...currentContent, title: finalTitle })
      if (!result?.success) throw new Error(result?.error || 'The title could not be saved')
      if (version !== titleVersionRef.current) return persistTitle()
      titleDraftRef.current = finalTitle
      setTitle(finalTitle)
      isDirty.current = false
      return result
    },
    [fileId, itemName, updateItemContent]
  )

  React.useEffect(() => {
    const flush = (event) => event.detail.waitUntil(saveTitle())
    window.addEventListener('writing:flush', flush)
    return () => {
      window.removeEventListener('writing:flush', flush)
      clearTimeout(titleTimeoutRef.current)
      saveTitle().catch((error) => useStore.getState().addNotification('error', error.message))
    }
  }, [saveTitle])

  const handleTitleChange = (e) => {
    if (isDocumentLocked(fileId)) return
    const val = e.target.value
    e.target.style.height = 'auto'
    e.target.style.height = e.target.scrollHeight + 'px'

    setTitle(val)
    titleDraftRef.current = val
    titleVersionRef.current++
    isDirty.current = true
    const currentContent =
      useStore.getState().documentContents?.[fileId] || useStore.getState().items[fileId]?.content
    if (currentContent && typeof currentContent === 'object')
      useStore.getState().setItemContentInMemory(fileId, { ...currentContent, title: val })

    if (titleTimeoutRef.current) clearTimeout(titleTimeoutRef.current)
    titleTimeoutRef.current = setTimeout(() => {
      saveTitle().catch((error) => useStore.getState().addNotification('error', error.message))
    }, 500)
  }

  const handleTitleBlur = () =>
    saveTitle().catch((error) => useStore.getState().addNotification('error', error.message))

  const handleTitleKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      const editorEl = document.querySelector('.ProseMirror')
      if (editorEl) editorEl.focus()
    }
  }

  // ── Snapshot View ──
  if (activeSnapshot && activeSnapshot.content && fileId) {
    const requestRestore = () => setConfirmRestore(true)

    const handleConfirmedRestore = async () => {
      setConfirmRestore(false)
      try {
        await flushPendingSaves()
        const currentTitle = useStore.getState().items[fileId]?.content?.title || title
        const restoredContent = { ...activeSnapshot.content, title: currentTitle }
        const projectId = useStore.getState().fileSystemProjectId
        const saved = await persistDocument(
          fileId,
          () =>
            window.api.file.write(fileId, restoredContent, {
              isRestore: true,
              allowEmpty: true,
              projectId
            }),
          { retryOnFlush: false }
        )
        if (!saved.success) throw new Error(saved.error || 'Unable to save restored snapshot')
        if (useStore.getState().fileSystemProjectId !== projectId)
          throw new Error('The project changed after restoring the manuscript')
        if (saved.wordCopy?.success === false)
          useStore
            .getState()
            .addNotification(
              'error',
              `Manuscript restored, but the Word copy could not update: ${saved.wordCopy.error}`
            )
        useStore.getState().setItemContentInMemory(fileId, restoredContent)
        closeSnapshotView()
        setShowSuccess(true)
      } catch (e) {
        console.error('Restore failed:', e)
        useStore.getState().addNotification('error', `Restore failed: ${e.message}`)
      }
    }

    return (
      <div className="flex-1 flex flex-col h-full bg-gray-50 dark:bg-neutral-900/50">
        <Suspense fallback={<LoadingSkeleton />}>
          <SnapshotDiffView
            snapshotContent={activeSnapshot.content}
            currentContent={useStore.getState().items[fileId]?.content}
            onClose={closeSnapshotView}
            onRestore={requestRestore}
          />
        </Suspense>

        <ConfirmationModal
          isOpen={confirmRestore}
          title="Restore Version"
          message="Are you sure you want to restore this version?"
          confirmText="Restore"
          onConfirm={handleConfirmedRestore}
          onCancel={() => setConfirmRestore(false)}
        />
      </div>
    )
  }

  // ── AI Chat Tab ──
  if (fileId === 'ai-chat') {
    return (
      <div className="flex-1 flex flex-col h-full overflow-hidden">
        <Suspense fallback={<LoadingSkeleton />}>
          <AIChatTab />
        </Suspense>
      </div>
    )
  }

  // ── AI Story Bible Tab ──
  if (fileId === 'ai-story-bible') {
    return (
      <div className="flex-1 flex flex-col h-full overflow-hidden">
        <Suspense fallback={<LoadingSkeleton />}>
          <AIStoryBibleTab />
        </Suspense>
      </div>
    )
  }

  // ── Empty State ──
  if (!fileId || !itemExists) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-stone-300 dark:text-neutral-600 select-none">
        <FileText size={64} strokeWidth={1} className="mb-4 opacity-50" />
        <p className="text-lg font-serif italic">Open a file to begin</p>
        <ConfirmationModal
          isOpen={showSuccess}
          title="Snapshot Restored"
          message="The document has been successfully restored."
          confirmText="OK"
          confirmStyle="primary"
          showCancel={false}
          onConfirm={() => setShowSuccess(false)}
          onCancel={() => setShowSuccess(false)}
        />
      </div>
    )
  }

  // ── Main Editor ──
  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden relative">
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto h-full"
        id={`editor-scroll-container-${fileId}`}
      >
        <div className="pt-12 shrink-0 max-w-[90%] mx-auto px-6 md:px-10">
          <textarea
            ref={titleRef}
            value={title}
            disabled={draftLocked}
            onChange={handleTitleChange}
            onBlur={handleTitleBlur}
            onKeyDown={handleTitleKeyDown}
            placeholder="Untitled"
            rows={1}
            className="w-full resize-none bg-transparent text-3xl font-bold font-serif mb-4 focus:outline-none placeholder:text-stone-300 dark:placeholder:text-stone-700 overflow-hidden"
            style={{ minHeight: '1.2em' }}
            onClick={(e) => e.stopPropagation()}
          />
        </div>

        <Suspense fallback={null}>
          <TiptapEditor
            key={fileId}
            fileId={fileId}
            isActive={isActive}
            onEditorReady={onEditorReady}
            scrollContainerRef={scrollContainerRef}
            shouldAutoFocus={false}
          />
        </Suspense>
      </div>

      <ConfirmationModal
        isOpen={showSuccess}
        title="Snapshot Restored"
        message="The document has been successfully restored."
        confirmText="OK"
        confirmStyle="primary"
        showCancel={false}
        onConfirm={() => setShowSuccess(false)}
        onCancel={() => setShowSuccess(false)}
      />
    </div>
  )
}
EditorPane.propTypes = {
  fileId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  isActive: PropTypes.bool,
  onEditorReady: PropTypes.func
}

export default React.memo(EditorPane)
