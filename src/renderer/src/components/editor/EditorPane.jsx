import React, { useRef, useEffect, Suspense, lazy } from 'react'
import { FileText } from 'lucide-react'
import { useStore } from '../../store/store'
import ConfirmationModal from '../ui/ConfirmationModal'

// Lazy load heavy components
const TiptapEditor = lazy(() => import('./TiptapEditor'))
// SnapshotDiffView also pulls in Tiptap stuff, so lazy load it too
const SnapshotDiffView = lazy(() => import('./SnapshotDiffView'))

const EditorPane = ({ fileId, isActive = true, onEditorReady }) => {
  const activeSnapshot = useStore((state) => state.activeSnapshot)
  const closeSnapshotView = useStore((state) => state.closeSnapshotView)
  const updateItemContent = useStore((state) => state.updateItemContent)

  // Select item info for Title and Empty State
  const itemName = useStore((state) => state.items[fileId]?.name)
  const itemType = useStore((state) => state.items[fileId]?.type)
  const itemExists = useStore((state) => !!state.items[fileId])

  // State for Restoration Success Modal
  const [showSuccess, setShowSuccess] = React.useState(false)
  const [confirmRestore, setConfirmRestore] = React.useState(false)

  // Title Logic (Kept in wrapper for fast UI feedback)
  const [title, setTitle] = React.useState(itemName || '')

  useEffect(() => {
    setTitle(itemName || '')
  }, [itemName])

  const titleTimeoutRef = useRef(null)
  const handleTitleChange = (e) => {
    const newName = e.target.value
    setTitle(newName)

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

  // Snapshot View Logic
  if (activeSnapshot && activeSnapshot.content && fileId) {
    const requestRestore = () => setConfirmRestore(true)

    const handleConfirmedRestore = async () => {
      setConfirmRestore(false)
      try {
        await window.api.file.write(fileId, activeSnapshot.content, { isRestore: true })
        updateItemContent(fileId, activeSnapshot.content)
        closeSnapshotView()
        setShowSuccess(true)
      } catch (e) {
        console.error('Restore failed:', e)
        useStore.getState().addNotification('error', `Restore failed: ${e.message}`)
      }
    }

    return (
      <div className="flex-1 flex flex-col h-full bg-gray-50 dark:bg-neutral-900/50">
        <Suspense fallback={
          <div className="flex-1 flex items-center justify-center">
            <div className="w-8 h-8 border-4 border-stone-200 dark:border-neutral-700 border-t-blue-500 rounded-full animate-spin"></div>
          </div>
        }>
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

  // Empty State
  if (!fileId || !itemExists) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-stone-300 dark:text-neutral-600 select-none">
        <FileText size={64} strokeWidth={1} className="mb-4 opacity-50" />
        <p className="text-lg font-serif italic">Open a file to start writing</p>
        {/* Success Modal could be triggered even if file closed slightly after */}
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

  // Main Scroll Container Ref
  const scrollContainerRef = useRef(null)

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden relative">
      {/* Scrollable Container for Title + Editor */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto h-full"
        id="editor-scroll-container"
      >
        {/* Notion-like Title Area - Now part of scroll flow */}
        <div className="px-6 md:px-10 pt-12 pb-2 shrink-0 max-w-[90%] mx-auto w-full">
          {itemType !== 'note' && (
            <textarea
              ref={titleRef}
              value={title}
              onChange={handleTitleChange}
              placeholder="Untitled"
              rows={1}
              className="w-full text-4xl font-bold text-stone-800 dark:text-stone-100 bg-transparent outline-none border-none resize-none overflow-hidden placeholder:text-stone-300 dark:placeholder:text-stone-700 font-serif leading-tight"
              onClick={(e) => e.stopPropagation()}
            />
          )}
        </div>


        <Suspense fallback={null}>
          <TiptapEditor
            fileId={fileId}
            isActive={isActive}
            onEditorReady={onEditorReady}
            scrollContainerRef={scrollContainerRef}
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

export default EditorPane
