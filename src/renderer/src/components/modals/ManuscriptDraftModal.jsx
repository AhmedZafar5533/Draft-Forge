import { useState, useEffect, useRef, useMemo } from 'react'
import { FileText, Plus, Pencil, X, Folder, Check, ShieldCheck } from 'lucide-react'
import { useAIStore } from '../../store/aiStore'
import { useStore } from '../../store/store'
import { extractPlainText } from '../../utils/textUtils'
import { useProjectStore } from '../../store/projectStore'
import { createDraftApplication } from '../../utils/manuscriptDraft'
import { flushPendingSaves, lockDocument } from '../../utils/pendingSaves'
import { useModalAccessibility } from '../../hooks/useModalAccessibility'

export default function ManuscriptDraftModal() {
  const { pendingManuscriptDraft, dismissManuscriptDraftModal } = useAIStore()
  const { items, addNotification, activeTabId, lastActiveDocumentId, selectedItemId } = useStore()

  // Find candidate target file for rewrite
  const defaultTargetId = useMemo(() => {
    if (items[pendingManuscriptDraft?.manuscriptSource?.fileId])
      return pendingManuscriptDraft.manuscriptSource.fileId
    if (pendingManuscriptDraft?.targetFileId && items[pendingManuscriptDraft.targetFileId]) {
      return pendingManuscriptDraft.targetFileId
    }
    if (activeTabId && activeTabId !== 'ai-chat' && items[activeTabId]?.type === 'file') {
      return activeTabId
    }
    if (lastActiveDocumentId && items[lastActiveDocumentId]?.type === 'file') {
      return lastActiveDocumentId
    }
    if (selectedItemId && selectedItemId !== 'ai-chat' && items[selectedItemId]?.type === 'file') {
      return selectedItemId
    }
    const firstFile = Object.values(items || {}).find(
      (item) => item.type === 'file' && item.id !== 'ai-chat'
    )
    return firstFile ? firstFile.id : null
  }, [items, pendingManuscriptDraft, activeTabId, lastActiveDocumentId, selectedItemId])

  // Extract available folders
  const folders = useMemo(() => {
    const list = [{ id: 'root', name: 'Manuscript (Root)' }]
    Object.values(items || {}).forEach((item) => {
      if (item.type === 'folder') {
        list.push({ id: item.id, name: item.name || 'Folder' })
      }
    })
    return list
  }, [items])

  // Available files for rewrite
  const files = useMemo(() => {
    return Object.values(items || {}).filter(
      (item) => item.type === 'file' && item.id !== 'ai-chat'
    )
  }, [items])

  const [mode, setMode] = useState('create') // 'create' | 'rewrite'
  const [title, setTitle] = useState('')
  const [selectedFolder, setSelectedFolder] = useState('root')
  const [targetFileId, setTargetFileId] = useState(defaultTargetId)
  const [isApplying, setIsApplying] = useState(false)
  const modal = useModalAccessibility(
    !!pendingManuscriptDraft,
    () => {
      if (!isApplying) dismissManuscriptDraftModal()
    },
    'Save draft to manuscript'
  )
  const titleInputRef = useRef(null)
  const applicationRef = useRef(null)
  const initializedDraft = useRef(null)
  const projectIdRef = useRef(null)
  const [source, setSource] = useState(null)
  const [reviewSource, setReviewSource] = useState(null)
  const [saveError, setSaveError] = useState('')
  const [isSourceLoading, setIsSourceLoading] = useState(false)

  useEffect(() => {
    if (!pendingManuscriptDraft) {
      initializedDraft.current = null
      return
    }
    if (initializedDraft.current !== pendingManuscriptDraft) {
      initializedDraft.current = pendingManuscriptDraft
      projectIdRef.current =
        pendingManuscriptDraft.manuscriptSource?.projectId ||
        useAIStore.getState().chatSessions[pendingManuscriptDraft.sessionId]?.project_uuid ||
        useProjectStore.getState().currentProject?.manifest?.id
      applicationRef.current = createDraftApplication({
        getProject: () => useProjectStore.getState().currentProject,
        getStore: () => useStore.getState(),
        api: window.api,
        flush: flushPendingSaves,
        lock: lockDocument,
        initialCreatedSource: pendingManuscriptDraft.createdSource,
        onCreated: (createdSource) => {
          if (pendingManuscriptDraft.messageId) {
            useAIStore
              .getState()
              .updateChatMessageCustom(
                pendingManuscriptDraft.messageId,
                { draftCreatedSource: createdSource },
                pendingManuscriptDraft.sessionId
              )
          }
        }
      })
      setSource(null)
      setReviewSource(null)
      setSaveError('')
      setMode(pendingManuscriptDraft.action === 'rewrite' ? 'rewrite' : 'create')
      setTitle(pendingManuscriptDraft.title || 'New Chapter')
      setTargetFileId(pendingManuscriptDraft.targetFileId || defaultTargetId)
      setSelectedFolder('root')
      setIsApplying(false)
      setTimeout(() => titleInputRef.current?.focus(), 120)
    }
  }, [pendingManuscriptDraft, defaultTargetId])

  useEffect(() => {
    if (!pendingManuscriptDraft || mode !== 'rewrite' || !targetFileId) return
    let cancelled = false
    setSource(null)
    setReviewSource(null)
    setIsSourceLoading(true)
    applicationRef.current
      .captureSource(targetFileId, projectIdRef.current)
      .then((current) => {
        if (cancelled) return
        setReviewSource(current)
        const original = pendingManuscriptDraft.manuscriptSource
        if (
          original?.fileId === targetFileId &&
          original.expectedRevision === current.expectedRevision
        ) {
          setSource(current)
          setSaveError('')
        } else {
          setSaveError(
            original?.fileId === targetFileId
              ? 'This chapter changed after generation. Review its current text before replacing it.'
              : 'Review the current chapter before using it as the source for this rewrite.'
          )
        }
      })
      .catch((error) => {
        if (!cancelled) setSaveError(error.message)
      })
      .finally(() => {
        if (!cancelled) setIsSourceLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [pendingManuscriptDraft, mode, targetFileId])

  const reviewCurrentVersion = async () => {
    setIsSourceLoading(true)
    try {
      const current = await applicationRef.current.captureSource(targetFileId, projectIdRef.current)
      setReviewSource(current)
      if (current.expectedRevision !== reviewSource?.expectedRevision) {
        setSource(null)
        setSaveError('The chapter changed again. Review the updated text below before continuing.')
        return
      }
      setSource(current)
      setSaveError('')
    } catch (error) {
      setSaveError(error.message)
    } finally {
      setIsSourceLoading(false)
    }
  }

  if (!pendingManuscriptDraft) return null

  const { content = '', wordCount = 0 } = pendingManuscriptDraft
  const targetDocName =
    targetFileId && items[targetFileId] ? items[targetFileId].name : 'Active Document'

  const finishSavedDraft = (fileId, notification) => {
    addNotification('success', notification)
    dismissManuscriptDraftModal()
    const ai = useAIStore.getState()
    // Optional follow-up work must not turn a confirmed save into a failure message.
    Promise.resolve()
      .then(() => ai.refreshAcceptedStyle(pendingManuscriptDraft.sessionId, fileId))
      .catch((error) => console.error('[ManuscriptDraftModal] Style refresh:', error))
    try {
      ai.scheduleStoryRefresh(ai.chatSessions[pendingManuscriptDraft.sessionId]?.project_id)
      const store = useStore.getState()
      if (store.activeTabId === 'ai-chat' || store.openTabs.includes('ai-chat')) {
        store.openAISidebar()
        store.closeTab('ai-chat')
      }
      store.setActiveTab(fileId)
    } catch (error) {
      console.error('[ManuscriptDraftModal] Saved, but follow-up failed:', error)
    }
  }

  const handleCreateNew = async () => {
    if (!title.trim()) {
      addNotification('error', 'Please enter a chapter title')
      return
    }
    if (isApplying) return
    setIsApplying(true)
    setSaveError('')
    try {
      const result = await applicationRef.current.create({
        projectId: projectIdRef.current,
        folderId: selectedFolder,
        title: title.trim(),
        content
      })
      finishSavedDraft(result.fileId, `Created chapter: "${title.trim()}" and opened in editor!`)
    } catch (error) {
      setSaveError(error.message)
      addNotification(
        'error',
        `Failed to create chapter: ${error.message}. Your draft is still available.`
      )
    } finally {
      setIsApplying(false)
    }
  }

  const handleApplyRewrite = async () => {
    if (!source || isApplying) return
    setIsApplying(true)
    setSaveError('')
    try {
      const currentItem = useStore.getState().items[targetFileId]
      const result = await applicationRef.current.rewrite(
        source,
        content,
        currentItem?.name || title
      )
      finishSavedDraft(result.fileId, `Rewrote "${targetDocName}"! Safety backup snapshot created.`)
    } catch (error) {
      setSaveError(error.message)
      if (error.code === 'CONFLICT') setSource(null)
      addNotification(
        'error',
        `Failed to apply rewrite: ${error.message}. Your draft is still available.`
      )
    } finally {
      setIsApplying(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center p-6 bg-black/40 backdrop-blur-[3px] animate-in fade-in duration-150"
      onClick={() => !isApplying && dismissManuscriptDraftModal()}
    >
      <div
        {...modal}
        className="w-full max-w-xl bg-[var(--surface-1)] rounded-2xl border border-[var(--border-strong)] shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200 flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center gap-3 px-5 py-4 border-b border-[var(--border)] bg-[var(--surface-2)]">
          <div className="w-8 h-8 rounded-lg bg-purple-50 dark:bg-purple-950/30 flex items-center justify-center text-purple-600 dark:text-purple-400 shrink-0">
            <FileText size={16} strokeWidth={2} />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-semibold text-[var(--text)]">Save Draft to Manuscript</h3>
            <p className="text-[11px] text-[var(--muted)]">
              {wordCount.toLocaleString()} words • Apply directly with one click
            </p>
          </div>
          <button
            aria-label="Close manuscript draft dialog"
            onClick={dismissManuscriptDraftModal}
            disabled={isApplying}
            className="text-[var(--muted)] hover:text-[var(--text)] p-1 rounded-md hover:bg-[var(--surface-3)] transition-colors shrink-0 disabled:opacity-40"
          >
            <X size={15} />
          </button>
        </div>

        {/* Action Toggle Tabs */}
        <div className="flex border-b border-[var(--border)] px-5 pt-3 gap-2 bg-[var(--surface-1)]">
          <button
            onClick={() => setMode('create')}
            disabled={isApplying}
            className={`flex items-center gap-1.5 pb-2.5 px-2 text-xs font-medium border-b-2 transition-colors ${
              mode === 'create'
                ? 'border-[var(--accent)] text-[var(--accent)]'
                : 'border-transparent text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            <Plus size={13} />
            Create New Chapter
          </button>
          {files.length > 0 && (
            <button
              onClick={() => setMode('rewrite')}
              disabled={isApplying}
              className={`flex items-center gap-1.5 pb-2.5 px-2 text-xs font-medium border-b-2 transition-colors ${
                mode === 'rewrite'
                  ? 'border-[var(--accent)] text-[var(--accent)]'
                  : 'border-transparent text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              <Pencil size={13} />
              Apply as In-Place Rewrite
            </button>
          )}
        </div>

        {/* Body content */}
        <div className="p-5 flex-1 overflow-y-auto space-y-4">
          {mode === 'create' ? (
            <>
              <div>
                <label className="block text-xs font-medium text-[var(--text)] mb-1.5">
                  Chapter File Name / Title
                </label>
                <input
                  ref={titleInputRef}
                  type="text"
                  value={title}
                  disabled={isApplying}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Chapter 3: The Frozen Gate"
                  className="w-full px-3.5 py-2 text-xs bg-[var(--surface-2)] border border-[var(--border)] rounded-xl text-[var(--text)] placeholder-[var(--muted)] focus:outline-none focus:border-[var(--accent)] transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text)] mb-1.5">
                  Destination Folder
                </label>
                <div className="relative">
                  <select
                    value={selectedFolder}
                    disabled={isApplying}
                    onChange={(e) => setSelectedFolder(e.target.value)}
                    className="w-full px-3.5 py-2 text-xs bg-[var(--surface-2)] border border-[var(--border)] rounded-xl text-[var(--text)] focus:outline-none focus:border-[var(--accent)] appearance-none cursor-pointer"
                  >
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                  <Folder
                    size={13}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--muted)] pointer-events-none"
                  />
                </div>
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block text-xs font-medium text-[var(--text)] mb-1.5">
                  Target Chapter to Overwrite
                </label>
                <select
                  value={targetFileId || ''}
                  disabled={isApplying}
                  onChange={(e) => setTargetFileId(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs bg-[var(--surface-2)] border border-[var(--border)] rounded-xl text-[var(--text)] focus:outline-none focus:border-[var(--accent)] cursor-pointer"
                >
                  {files.map((file) => (
                    <option key={file.id} value={file.id}>
                      {file.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl flex items-start gap-2.5 text-xs text-amber-700 dark:text-amber-300">
                <ShieldCheck size={16} className="shrink-0 mt-0.5 text-amber-500" />
                <span>
                  <strong>Safety snapshot enabled:</strong> A version backup of &quot;
                  {targetDocName}&quot; will be created before updating so you can revert anytime.
                </span>
              </div>
            </>
          )}

          {saveError && (
            <div role="alert" className="text-xs text-red-600 space-y-2">
              <p>{saveError}</p>
              {mode === 'rewrite' && !source && reviewSource && (
                <>
                  <p className="text-[var(--muted)]">Current chapter text:</p>
                  <div className="max-h-40 overflow-y-auto whitespace-pre-wrap text-[var(--text)]">
                    {extractPlainText(reviewSource.content)}
                  </div>
                  <button
                    onClick={reviewCurrentVersion}
                    disabled={isApplying || isSourceLoading}
                    className="underline font-medium"
                  >
                    I reviewed the current chapter — use this version
                  </button>
                </>
              )}
            </div>
          )}
          {isSourceLoading && mode === 'rewrite' && (
            <p className="text-xs text-[var(--muted)]">Checking the saved chapter…</p>
          )}

          {/* Draft Preview Box */}
          <div>
            <div className="flex items-center justify-between text-xs text-[var(--muted)] mb-1.5">
              <span>Draft Preview</span>
              <span>{wordCount.toLocaleString()} words</span>
            </div>
            <div className="max-h-48 overflow-y-auto p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text)]/90 leading-relaxed font-serif whitespace-pre-wrap select-text">
              {content.slice(0, 1500)}
              {content.length > 1500 && '...'}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-[var(--border)] bg-[var(--surface-2)]">
          <button
            onClick={dismissManuscriptDraftModal}
            disabled={isApplying}
            className="px-4 py-2 rounded-xl border border-[var(--border)] text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-3)] transition-colors disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            onClick={mode === 'create' ? handleCreateNew : handleApplyRewrite}
            disabled={isApplying || (mode === 'rewrite' && (!source || isSourceLoading))}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent)] text-white text-xs font-medium hover:opacity-90 active:scale-95 transition-all shadow-sm disabled:opacity-50"
          >
            {isApplying ? (
              <span>Saving...</span>
            ) : mode === 'create' ? (
              <>
                <Plus size={13} strokeWidth={2.5} />
                <span>Create Chapter &amp; Open</span>
              </>
            ) : (
              <>
                <Check size={13} strokeWidth={2.5} />
                <span>Apply Rewrite to Document</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
