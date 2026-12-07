import { flushPendingSaves, persistDocument } from '../../utils/pendingSaves'
import React, { useEffect, useState } from 'react'
import { useStore } from '../../store/store'
import { Clock, RotateCcw, X, Trash2, Calendar } from 'lucide-react'
import ConfirmationModal from '../ui/ConfirmationModal'
const VersionHistorySidebar = () => {
  const {
    isSnapshotSidebarOpen,
    toggleSnapshotSidebar,
    snapshots,
    loadSnapshots,
    activeTabId,
    viewSnapshot,
    activeSnapshot,
    closeSnapshotView,
    pruneSnapshots,
    rightSidebarWidth,
    setRightSidebarWidth,
    windowWidth
  } = useStore()
  const fileId = activeTabId
  useEffect(() => {
    if (isSnapshotSidebarOpen && fileId) {
      loadSnapshots(fileId)
    }
  }, [isSnapshotSidebarOpen, fileId, loadSnapshots])
  const [confirmRestore, setConfirmRestore] = useState({
    isOpen: false,
    snapshotId: null
  })
  const [confirmPrune, setConfirmPrune] = useState(false)
  const [showSuccess, setShowSuccess] = useState({
    isOpen: false,
    message: ''
  })
  const [isResizing, setIsResizing] = useState(false)
  const sidebarRef = React.useRef(null)
  const isOverlayMode = windowWidth < 900

  // --- Resizing ---
  const startResizing = React.useCallback((e) => {
    e.preventDefault()
    setIsResizing(true)
  }, [])
  const stopResizing = React.useCallback(() => {
    setIsResizing(false)
  }, [])
  const resize = React.useCallback(
    (e) => {
      if (isResizing && sidebarRef.current) {
        // Right sidebar: width = windowWidth - mouseX
        const newWidth = window.innerWidth - e.clientX
        if (newWidth >= 280 && newWidth <= 600) setRightSidebarWidth(newWidth)
      }
    },
    [isResizing, setRightSidebarWidth]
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
  if (!isSnapshotSidebarOpen) return null

  // Handlers
  const handleRestoreClick = (e, id) => {
    e.stopPropagation()
    setConfirmRestore({
      isOpen: true,
      snapshotId: id
    })
  }
  const executeRestore = async () => {
    const { snapshotId } = confirmRestore
    setConfirmRestore({
      ...confirmRestore,
      isOpen: false
    })
    if (!snapshotId) return
    try {
      await flushPendingSaves()
      const result = await window.api.snapshot.get(fileId, snapshotId)
      if (!result.success) throw new Error(result.error || 'Unable to read snapshot')
      if (result.success) {
        const currentTitle = useStore.getState().items[fileId]?.content?.title || ''
        const restoredContent = {
          ...result.content,
          title: currentTitle
        }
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
        setShowSuccess({
          isOpen: true,
          message: 'Version restored successfully.'
        })
      }
    } catch (e) {
      console.error('Restore failed', e)
      useStore.getState().addNotification('error', `Restore failed: ${e.message}`)
    }
  }
  const handlePruneClick = () => {
    setConfirmPrune(true)
  }
  const executePrune = async () => {
    setConfirmPrune(false)
    if (!fileId) return
    const result = await pruneSnapshots(fileId)
    if (result) {
      setShowSuccess({
        isOpen: true,
        message: 'History cleaned. Duplicate versions removed.'
      })
    }
  }

  // Helper for nice dates
  const formatTime = (ts) => {
    const date = new Date(ts)
    const now = new Date()
    const diffMins = Math.floor((now - date) / 60000)
    if (diffMins < 1) return 'Just now'
    if (diffMins < 60) return `${diffMins}m ago`
    if (diffMins < 1440)
      return date.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit'
      })
    return date.toLocaleDateString()
  }
  return (
    <div
      ref={sidebarRef}
      style={{
        width: isOverlayMode ? 320 : rightSidebarWidth,
        ...(isOverlayMode
          ? {
              position: 'fixed',
              right: 0,
              top: '32px',
              height: 'calc(100vh - 32px)',
              zIndex: 50
            }
          : {}),
        background: 'var(--color-notion-sidebar)',
        borderLeftColor: 'var(--color-notion-border)'
      }}
      className="flex flex-col border-l shadow-xl z-20 font-sans relative h-full"
    >
      {/* Resize Handle */}
      {!isOverlayMode && (
        <div
          onMouseDown={startResizing}
          className={`
            absolute top-0 left-0 w-[5px] h-full cursor-col-resize z-10
            flex items-center justify-center
            group/resize transition-colors duration-150
            ${isResizing ? 'bg-blue-500/40' : 'hover:bg-blue-500/20'}
          `}
        >
          <div
            className={`
              w-[3px] h-8 rounded-full transition-all duration-200
              ${isResizing ? 'bg-blue-500/60 scale-y-100' : 'bg-transparent group-hover/resize:bg-blue-400/40 scale-y-75 group-hover/resize:scale-y-100'}
            `}
          />
        </div>
      )}
      {/* Header */}
      <div
        className="flex items-center justify-between p-4 border-b"
        style={{
          background: 'var(--color-notion-sidebar)',
          borderBottomColor: 'var(--color-notion-border)'
        }}
      >
        <div className="flex flex-col">
          <h2
            className="font-bold flex items-center gap-2"
            style={{
              color: 'var(--color-notion-text)'
            }}
          >
            <Clock size={18} className="text-blue-600 dark:text-blue-400" />
            Version History
          </h2>
          <span className="text-xs text-gray-500 font-medium ml-6.5">
            {snapshots.length} versions
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={handlePruneClick}
            className="p-1.5 hover:bg-red-50 dark:hover:bg-red-900/20 text-gray-400 hover:text-red-500 rounded transition-colors"
            title="Prune Duplicates"
          >
            <Trash2 size={16} />
          </button>
          <button
            onClick={toggleSnapshotSidebar}
            className="p-1.5 hover:bg-gray-100 dark:hover:bg-neutral-800 text-gray-500 rounded transition-colors"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto p-4 relative">
        {snapshots.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 text-gray-400 text-sm gap-2">
            <Calendar size={32} className="opacity-20" />
            <p>No history yet.</p>
          </div>
        ) : (
          <div className="relative pl-4 space-y-6">
            {/* Timeline Line */}
            <div
              className="absolute left-[1.35rem] top-2 bottom-2 w-px"
              style={{
                background: 'var(--color-notion-border)'
              }}
            />

            {(Array.isArray(snapshots) ? snapshots : [])
              .slice()
              .reverse()
              .map((snap, _idx) => {
                const isActive = activeSnapshot?.id === snap.id
                const isManual = snap.type === 'manual'
                return (
                  <div key={snap.id} className="relative pl-6 group">
                    {/* Dot */}
                    <div
                      className={`absolute left-0 top-1.5 w-3 h-3 rounded-full border-2 z-10 
                        ${isActive ? 'border-blue-500 scale-110' : isManual ? 'border-purple-400' : ''}
                    `}
                      style={{
                        background: 'var(--color-notion-bg)',
                        borderColor:
                          !isActive && !isManual ? 'var(--color-notion-border)' : undefined
                      }}
                    >
                      {isActive && (
                        <div className="absolute inset-0 bg-blue-500 rounded-full scale-50" />
                      )}
                    </div>

                    {/* Card */}
                    <div
                      onClick={() => viewSnapshot(fileId, snap.id)}
                      className={`
                           p-3 rounded-lg border cursor-pointer transition-all duration-200
                           ${isActive ? 'bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800 shadow-sm' : 'hover:shadow-sm'}
                        `}
                      style={
                        !isActive
                          ? {
                              background: 'var(--color-notion-bg)',
                              borderColor: 'var(--color-notion-border)',
                              color: 'var(--color-notion-text)'
                            }
                          : {}
                      }
                      onMouseEnter={(e) => {
                        if (!isActive) {
                          e.currentTarget.style.borderColor = 'var(--color-notion-term-blue)'
                        }
                      }}
                      onMouseLeave={(e) => {
                        if (!isActive) {
                          e.currentTarget.style.borderColor = 'var(--color-notion-border)'
                        }
                      }}
                    >
                      <div className="flex items-start justify-between mb-1">
                        <span
                          className="font-semibold text-sm truncate"
                          style={{
                            color: isActive ? undefined : 'var(--color-notion-text)'
                          }}
                        >
                          {snap.label || (isManual ? 'Manual Version' : 'Auto-Snapshot')}
                        </span>
                        <span className="text-[10px] text-gray-400 font-mono">
                          {formatTime(snap.timestamp)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between mt-2">
                        <span
                          className={`text-[9px] px-1.5 py-0.5 rounded font-bold uppercase tracking-wider
                                ${isManual ? 'bg-purple-100 text-purple-600 dark:bg-purple-900/30' : 'bg-gray-100 text-gray-500 dark:bg-gray-800'}
                             `}
                        >
                          {isManual ? 'MANUAL' : 'AUTO'}
                        </span>

                        <button
                          onClick={(e) => handleRestoreClick(e, snap.id)}
                          className={`
                                   flex items-center gap-1 text-[10px] px-2 py-1 rounded border font-medium transition-all
                                   ${isActive ? 'bg-blue-600 text-white border-blue-600 shadow-sm hover:bg-blue-700' : 'bg-white dark:bg-neutral-700 border-gray-200 dark:border-neutral-600 text-gray-600 dark:text-gray-300 opacity-0 group-hover:opacity-100 hover:text-blue-600 hover:border-blue-300'}
                                `}
                        >
                          <RotateCcw size={10} />
                          Restore
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
          </div>
        )}
      </div>

      {/* CONFIRM RESTORE */}
      <ConfirmationModal
        isOpen={confirmRestore.isOpen}
        title="Restore Version"
        message="Are you sure? This will overwrite your current document with this version."
        confirmText="Restore"
        onConfirm={executeRestore}
        onCancel={() =>
          setConfirmRestore({
            ...confirmRestore,
            isOpen: false
          })
        }
      />

      {/* CONFIRM PRUNE */}
      <ConfirmationModal
        isOpen={confirmPrune}
        title="Clean History"
        message="This will remove duplicate auto-snapshots to save space. Your content history will be preserved."
        confirmText="Clean History"
        confirmStyle="danger"
        onConfirm={executePrune}
        onCancel={() => setConfirmPrune(false)}
      />

      {/* SUCCESS */}
      <ConfirmationModal
        isOpen={showSuccess.isOpen}
        title="Success"
        message={showSuccess.message}
        confirmText="OK"
        confirmStyle="primary"
        showCancel={false}
        onConfirm={() =>
          setShowSuccess({
            isOpen: false,
            message: ''
          })
        }
        onCancel={() =>
          setShowSuccess({
            isOpen: false,
            message: ''
          })
        }
      />
    </div>
  )
}
export default VersionHistorySidebar
