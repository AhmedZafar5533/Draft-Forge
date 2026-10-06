import PropTypes from 'prop-types'
import { useState, useEffect, useRef, useMemo } from 'react'
import { FileText, Plus, Pencil, X, Folder, Check, ShieldCheck } from 'lucide-react'
import { useAIStore } from '../../store/aiStore'
import { useStore } from '../../store/store'
import { textToProseMirrorDoc } from '../../utils/textUtils'

export default function ManuscriptDraftModal() {
  const { pendingManuscriptDraft, dismissManuscriptDraftModal } = useAIStore()
  const {
    items,
    addItem,
    updateItemContent,
    addNotification,
    activeTabId,
    lastActiveDocumentId,
    selectedItemId
  } = useStore()

  // Find candidate target file for rewrite
  const defaultTargetId = useMemo(() => {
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
  const titleInputRef = useRef(null)

  useEffect(() => {
    if (pendingManuscriptDraft) {
      setMode(pendingManuscriptDraft.action === 'rewrite' ? 'rewrite' : 'create')
      setTitle(pendingManuscriptDraft.title || 'New Chapter')
      setTargetFileId(pendingManuscriptDraft.targetFileId || defaultTargetId)
      setSelectedFolder('root')
      setIsApplying(false)
      setTimeout(() => titleInputRef.current?.focus(), 120)
    }
  }, [pendingManuscriptDraft, defaultTargetId])

  // Escape key handler
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && !isApplying) dismissManuscriptDraftModal()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [dismissManuscriptDraftModal, isApplying])

  if (!pendingManuscriptDraft) return null

  const { content = '', wordCount = 0 } = pendingManuscriptDraft
  const targetDocName =
    targetFileId && items[targetFileId] ? items[targetFileId].name : 'Active Document'

  const handleCreateNew = async () => {
    if (!title.trim()) {
      addNotification('error', 'Please enter a chapter title')
      return
    }
    setIsApplying(true)
    try {
      const res = await addItem(selectedFolder, 'file', title.trim())
      if (!res?.success || !res.id) {
        throw new Error(res?.error || 'Failed to create file in workspace')
      }
      const newFileId = res.id
      const doc = textToProseMirrorDoc(content, title.trim())
      await updateItemContent(newFileId, doc)
      useAIStore.getState().refreshAcceptedStyle(pendingManuscriptDraft.sessionId, newFileId)
      useAIStore
        .getState()
        .scheduleStoryRefresh(
          useAIStore.getState().chatSessions[pendingManuscriptDraft.sessionId]?.project_id
        )

      // Smoothly minimize AI chat if on full tab
      const store = useStore.getState()
      if (store.activeTabId === 'ai-chat' || store.openTabs.includes('ai-chat')) {
        store.openAISidebar()
        store.closeTab('ai-chat')
      }
      store.setActiveTab(newFileId)

      addNotification('success', `Created chapter: "${title.trim()}" and opened in editor!`)
      dismissManuscriptDraftModal()
    } catch (err) {
      console.error('[ManuscriptDraftModal] Create failed:', err)
      addNotification('error', `Failed to create chapter: ${err.message}`)
    } finally {
      setIsApplying(false)
    }
  }

  const handleApplyRewrite = async () => {
    if (!targetFileId) {
      addNotification('error', 'No target chapter selected to rewrite')
      return
    }
    setIsApplying(true)
    try {
      // 1. Take safety snapshot
      const currentItem = items[targetFileId]
      const currentContent = currentItem?.content || ''
      if (window.api?.snapshot?.create) {
        await window.api.snapshot.create(
          targetFileId,
          currentContent,
          `Before AI Rewrite (${new Date().toLocaleTimeString()})`,
          true
        )
      }

      // 2. Convert and write new content
      const doc = textToProseMirrorDoc(content, currentItem?.name || title)
      await updateItemContent(targetFileId, doc)
      useAIStore.getState().refreshAcceptedStyle(pendingManuscriptDraft.sessionId, targetFileId)
      useAIStore
        .getState()
        .scheduleStoryRefresh(
          useAIStore.getState().chatSessions[pendingManuscriptDraft.sessionId]?.project_id
        )

      // 3. Dispatch live update event for open editor
      window.dispatchEvent(
        new CustomEvent('editor:applyContent', {
          detail: { fileId: targetFileId, content: doc }
        })
      )

      // Smoothly minimize AI chat if on full tab
      const store = useStore.getState()
      if (store.activeTabId === 'ai-chat' || store.openTabs.includes('ai-chat')) {
        store.openAISidebar()
        store.closeTab('ai-chat')
      }
      store.setActiveTab(targetFileId)

      addNotification('success', `Rewrote "${targetDocName}"! Safety backup snapshot created.`)
      dismissManuscriptDraftModal()
    } catch (err) {
      console.error('[ManuscriptDraftModal] Rewrite failed:', err)
      addNotification('error', `Failed to apply rewrite: ${err.message}`)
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
            disabled={isApplying}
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
