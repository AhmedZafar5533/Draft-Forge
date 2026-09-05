import React, { useState, useRef, useEffect, useCallback } from 'react'
import {
  Plus,
  User,
  MessageSquare,
  Trash2,
  Sparkles,
  Wand2,
  History,
  ChevronRight,
  ChevronDown,
  Search,
  MessageCircle,
  Clock,
  Paperclip,
  File,
  X,
  PenLine,
  Pin,
  PanelLeft,
  PanelRight,
  ArrowUp
} from 'lucide-react'
import { useStore } from '../../store/store'
import { useAIStore } from '../../store/aiStore'
import Tooltip from '../ui/Tooltip'
import { StreamingBubble } from './StreamingMessage'
import BibleDiffModal from './BibleDiffModal'

const CHAT_MODE_MAP = {
  brainstormer: {
    label: 'Brainstormer',
    icon: Sparkles
  },
  editor: {
    label: 'Editor',
    icon: PenLine
  },
  critique: {
    label: 'Critique',
    icon: MessageSquare
  },
  'character-drafting': {
    label: 'Character Drafting',
    icon: User
  }
}

/* ─── Delete Modal ───────────────────────────────────────────────── */
const DeleteModal = ({ isOpen, onConfirm, onCancel, title }) => {
  if (!isOpen) return null
  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center p-6 bg-black/25 backdrop-blur-[4px] animate-in fade-in duration-150"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-[320px] bg-[var(--surface-1)] rounded-2xl border border-[var(--border)] shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6">
          <div className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-950/20 text-red-500 flex items-center justify-center mb-4 ring-4 ring-red-50/50 dark:ring-red-950/20">
            <Trash2 size={18} strokeWidth={1.8} />
          </div>
          <h3 className="text-sm font-semibold mb-1.5 text-[var(--text)] tracking-tight">
            Delete conversation?
          </h3>
          <p className="text-[13px] text-[var(--muted)] leading-relaxed mb-6">
            <span className="font-medium text-[var(--text)]">"{title}"</span> will be permanently
            removed. This action cannot be undone.
          </p>
          <div className="flex gap-2.5">
            <button
              onClick={onCancel}
              className="flex-1 px-4 py-2 rounded-xl border border-[var(--border)] text-[13px] font-medium text-[var(--text)] hover:bg-[var(--surface-2)] active:scale-[0.98] transition-all"
            >
              Cancel
            </button>
            <button
              onClick={onConfirm}
              className="flex-1 px-4 py-2 rounded-xl bg-red-500 text-white text-[13px] font-medium hover:bg-red-600 active:scale-[0.98] transition-all shadow-sm shadow-red-500/20"
            >
              Delete
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

/* ─── Text Extraction Helper ────────────────────────────────────── */
const extractPlainText = (content) => {
  if (!content) return ''

  if (typeof content === 'object') {
    const extract = (node) => {
      if (!node) return ''
      if (node.text) return node.text
      if (node.type === 'hardBreak') return '\n'
      if (node.content && Array.isArray(node.content)) {
        const textblocks = new Set(['paragraph', 'heading', 'codeBlock', 'title', 'subheading'])
        const children = node.content.map(extract).filter(Boolean)
        return textblocks.has(node.type) ? children.join('') : children.join('\n')
      }
      return ''
    }
    return extract(content).trim()
  }

  if (typeof content === 'string') {
    const trimmed = content.trim()

    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed)
        return extractPlainText(parsed)
      } catch {
        // Fall through
      }
    }

    if (/<[a-z][\s\S]*>/i.test(trimmed)) {
      const formattedHtml = trimmed
        .replace(/<\/p>/gi, '\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/h[1-6]>/gi, '\n')
        .replace(/<\/li>/gi, '\n')

      try {
        const doc = new DOMParser().parseFromString(formattedHtml, 'text/html')
        return (doc.body.textContent || doc.body.innerText || '').trim()
      } catch (err) {
        console.error('DOMParser HTML extraction failed:', err)
        return trimmed.replace(/<[^>]+>/g, '').trim()
      }
    }

    return content
  }

  return String(content)
}

/* ─── Consistency Check Progress Component ──────────────────────── */
const ConsistencyCheckProgress = ({ msg }) => {
  const [expandedChapterId, setExpandedChapterId] = useState(null)

  return (
    <div className="w-full bg-[var(--surface-2)]/60 border border-[var(--border)] rounded-2xl p-5 space-y-4 my-2 msg-enter backdrop-blur-sm">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center ring-2 ring-indigo-500/5">
          <Sparkles size={16} strokeWidth={1.8} />
        </div>
        <div>
          <h4 className="text-[13px] font-semibold text-[var(--text)] tracking-tight">
            Consistency Checker
          </h4>
          <p className="text-[11px] text-[var(--muted)] mt-0.5">Extracting data across chapters</p>
        </div>
      </div>

      <div className="relative border-l-2 border-[var(--border)]/60 ml-4 pl-5 space-y-5 py-1">
        {msg.chapters &&
          msg.chapters.map((ch, idx) => {
            const isPending = ch.status === 'pending'
            const isProcessing = ch.status === 'processing'
            const isDone = ch.status === 'done'
            const isError = ch.status === 'error'

            let statusColor = 'bg-[var(--muted)]/20'
            let ringColor = 'ring-[var(--surface-1)]'
            if (isProcessing) statusColor = 'bg-indigo-500 animate-pulse'
            if (isDone) statusColor = 'bg-emerald-500'
            if (isError) statusColor = 'bg-rose-500'

            return (
              <div key={ch.id} className="relative">
                <div
                  className={`absolute -left-[23px] top-[4px] w-2.5 h-2.5 rounded-full ${statusColor} ring-4 ${ringColor} transition-colors duration-500`}
                />

                <div className="flex flex-col">
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-[12.5px] font-medium ${isDone ? 'text-[var(--text)]' : isError ? 'text-rose-500' : isProcessing ? 'text-indigo-500 font-semibold' : 'text-[var(--muted)]'} transition-colors`}
                    >
                      Step {idx + 1}: {ch.name}
                    </span>
                    <span
                      className={`text-[11px] font-mono tracking-tight ${isError ? 'text-rose-500 font-semibold' : isProcessing ? 'text-indigo-500' : 'text-[var(--muted)]'}`}
                    >
                      {isDone
                        ? 'Done'
                        : isError
                          ? 'Error'
                          : isProcessing
                            ? 'In progress…'
                            : 'Queued'}
                    </span>
                  </div>

                  {isProcessing && (
                    <p className="text-[11px] text-[var(--muted)] mt-1.5 animate-pulse">
                      Analyzing characters, settings, and continuity details…
                    </p>
                  )}

                  {(isDone || isError) && ch.result && (
                    <div className="mt-2.5">
                      <button
                        onClick={() =>
                          setExpandedChapterId(expandedChapterId === ch.id ? null : ch.id)
                        }
                        className={`text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${isError ? 'text-rose-500 hover:text-rose-600' : 'text-indigo-500 hover:text-indigo-600'}`}
                      >
                        {expandedChapterId === ch.id
                          ? 'Hide extracted details'
                          : 'Show extracted details'}
                        <ChevronDown
                          size={12}
                          className={`transition-transform duration-200 ${expandedChapterId === ch.id ? 'rotate-180' : ''}`}
                        />
                      </button>

                      {expandedChapterId === ch.id && (
                        <div className="mt-2.5 p-4 bg-[var(--surface-1)] border border-[var(--border)] rounded-xl text-xs leading-relaxed max-h-[300px] overflow-y-auto chat-scrollbar shadow-sm">
                          <pre
                            className={`whitespace-pre-wrap font-sans text-[11.5px] leading-relaxed ${isError ? 'text-rose-500' : 'text-[var(--text)]'}`}
                          >
                            {ch.result}
                          </pre>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
      </div>
    </div>
  )
}

/* ─── Main Component ─────────────────────────────────────────────── */
const AIChatTab = ({ isSidebarMode = false, onExpandToFullTab }) => {
  const items = useStore((s) => s.items)
  const openAISidebar = useStore((s) => s.openAISidebar)
  const closeTab = useStore((s) => s.closeTab)
  const isBinderOpen = useStore((s) => s.isBinderOpen)
  const toggleBinder = useStore((s) => s.toggleBinder)
  const {
    chatSessions,
    activeChatId,
    setActiveChat,
    addChatMessage,
    createNewChat,
    deleteChatSession,
    initNewChatSession,
    sendMessage,
    isGenerating,
    pendingBibleDiff,
    contradictionWarnings,
    dismissContradictionWarning,
    setPinnedContext
  } = useAIStore()

  const [showFilePicker, setShowFilePicker] = useState(false)
  const [attachedFileId, setAttachedFileId] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [deleteConfirm, setDeleteConfirm] = useState(null)
  const [fileSearchQuery, setFileSearchQuery] = useState('')
  const [showScrollBtn, setShowScrollBtn] = useState(false)
  const [hasText, setHasText] = useState(false)
  const [showPinPopover, setShowPinPopover] = useState(false)
  const [pinnedText, setPinnedText] = useState('')
  const [showConsistencyPrompt, setShowConsistencyPrompt] = useState(false)
  const [showChapterSelector, setShowChapterSelector] = useState(false)
  const [selectedChapterIds, setSelectedChapterIds] = useState(new Set())

  const inputRef = useRef('')
  const messagesEndRef = useRef(null)
  const messagesContainerRef = useRef(null)
  const textareaRef = useRef(null)

  const activeSession =
    activeChatId === 'new'
      ? { id: 'new', title: 'New Conversation', messages: [] }
      : chatSessions[activeChatId] ||
        Object.values(chatSessions)[0] || { id: 'new', title: 'New Conversation', messages: [] }

  const isWelcome = activeSession?.messages.length === 0

  useEffect(() => {
    const session = chatSessions[activeChatId]
    setPinnedText(session?.pinnedContext || '')
  }, [activeChatId, chatSessions])

  useEffect(() => {
    const container = messagesContainerRef.current
    if (!container) return
    const onScroll = () => {
      const dist = container.scrollHeight - container.scrollTop - container.clientHeight
      setShowScrollBtn(dist > 180)
    }
    container.addEventListener('scroll', onScroll, { passive: true })
    return () => container.removeEventListener('scroll', onScroll)
  }, [])

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    setShowScrollBtn(false)
  }, [])

  useEffect(() => {
    const draftText = useAIStore.getState().draftChatInputs?.[activeChatId] || ''
    inputRef.current = draftText
    if (textareaRef.current) {
      textareaRef.current.value = draftText
      textareaRef.current.style.height = 'auto'
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 180) + 'px'
    }
    setHasText(draftText.trim().length > 0)

    return () => {
      const currentText = inputRef.current || ''
      useAIStore.getState().setDraftChatInput(activeChatId, currentText)
    }
  }, [activeChatId])

  const handleTextareaBlur = useCallback(
    (e) => {
      useAIStore.getState().setDraftChatInput(activeChatId, e.target.value)
    },
    [activeChatId]
  )

  const handleSend = useCallback(
    async (customValue) => {
      const finalValue = typeof customValue === 'string' ? customValue : inputRef.current || ''
      if (!finalValue.trim()) return
      if (isGenerating) return

      const { isAuth, addNotification, openAuthModal } = useStore.getState()
      if (!isAuth) {
        addNotification('error', 'Please connect your account to use the AI Assistant.')
        openAuthModal()
        return
      }

      let content = finalValue
      if (attachedFileId) {
        const fileName = items[attachedFileId]?.name || 'Unknown File'
        try {
          const fileData = await window.api.file.read(attachedFileId)
          if (fileData?.success) {
            const plainText = extractPlainText(fileData.content)
            content = `[Attached File: ${fileName}]\nFile Content:\n"""\n${plainText || '(Empty File)'}\n"""\n\n${content}`
          } else {
            content = `[Attached File: ${fileName} (Could not read content)]\n\n${content}`
          }
        } catch (err) {
          console.error('Error reading attached file:', err)
          content = `[Attached File: ${fileName} (Error reading content)]\n\n${content}`
        }
      }

      let chatIdToUse = activeChatId

      if (activeChatId === 'new' || !chatSessions[activeChatId]) {
        const realId = initNewChatSession()
        chatIdToUse = realId
      }

      const userMessage = { id: Date.now(), role: 'user', content, timestamp: Date.now() }
      addChatMessage(userMessage, chatIdToUse)

      inputRef.current = ''
      if (textareaRef.current) {
        textareaRef.current.value = ''
        textareaRef.current.style.height = 'auto'
      }
      setHasText(false)
      setAttachedFileId(null)

      useAIStore.getState().setDraftChatInput(chatIdToUse, '')
      useAIStore.getState().setDraftChatInput(activeChatId, '')

      setTimeout(() => scrollToBottom(), 30)

      try {
        await sendMessage(chatIdToUse, content, 'auto')
      } catch {
        /* handled by store */
      }
    },
    [
      attachedFileId,
      isGenerating,
      items,
      addChatMessage,
      sendMessage,
      activeChatId,
      scrollToBottom,
      chatSessions,
      initNewChatSession
    ]
  )

  const handleKeyDown = useCallback(
    (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        handleSend()
      }
    },
    [handleSend]
  )

  const handleTextareaChange = useCallback(
    (e) => {
      inputRef.current = e.target.value
      const ta = e.target
      ta.style.height = 'auto'
      ta.style.height = Math.min(ta.scrollHeight, 180) + 'px'

      const nextHasText = ta.value.trim().length > 0
      if (nextHasText !== hasText) {
        setHasText(nextHasText)
      }
    },
    [hasText]
  )

  const sessions = Object.values(chatSessions).sort((a, b) => {
    const getLatestTimestamp = (session) => {
      if (!session.messages || session.messages.length === 0) {
        if (session.id === activeChatId) return Infinity
        return 0
      }
      return Math.max(...session.messages.map((m) => m.timestamp || 0))
    }
    return getLatestTimestamp(b) - getLatestTimestamp(a)
  })
  const filteredSessions = sessions.filter((s) =>
    s.title.toLowerCase().includes(searchQuery.toLowerCase())
  )
  const projectFiles = Object.values(items).filter(
    (item) => item.type === 'file' && item.id !== 'ai-chat'
  )

  const handleConsistencyCheckerClick = useCallback(() => {
    if (activeSession && activeSession.messages.length > 0) {
      setShowConsistencyPrompt(true)
    } else {
      setShowChapterSelector(true)
    }
  }, [activeSession])

  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'

  const startConsistencyCheck = useCallback(async () => {
    let chatIdToUse = activeChatId
    if (activeChatId === 'new') {
      chatIdToUse = initNewChatSession()
    }

    const currentSession = useAIStore.getState().chatSessions[chatIdToUse]
    const projectId = currentSession?.project_id || ''

    const selectedFiles = projectFiles.filter((f) => selectedChapterIds.has(f.id))
    const messageId = Date.now()

    const initialCheckMessage = {
      id: messageId,
      role: 'assistant',
      type: 'consistency_check',
      chapters: selectedFiles.map((f) => ({
        id: f.id,
        name: f.name,
        status: 'pending',
        result: ''
      })),
      timestamp: Date.now()
    }

    addChatMessage(initialCheckMessage, chatIdToUse)
    setShowChapterSelector(false)
    setSelectedChapterIds(new Set())

    const runSequentialExtraction = async () => {
      let currentChapters = [...initialCheckMessage.chapters]
      let hasError = false
      let finalReport = null

      for (let i = 0; i < currentChapters.length; i++) {
        const ch = currentChapters[i]

        currentChapters = currentChapters.map((c, idx) =>
          idx === i ? { ...c, status: 'processing' } : c
        )
        useAIStore
          .getState()
          .updateChatMessageCustom(messageId, { chapters: currentChapters }, chatIdToUse)

        let resultText = ''
        let isSuccess = false
        try {
          if (!window.api?.consistency) {
            throw new Error(
              'Local consistency storage API is not loaded. Please restart the desktop application to load the updated native modules.'
            )
          }

          const fileData = await window.api.file.read(ch.id)
          const plainText = extractPlainText(fileData.content)

          if (i === 0) {
            await window.api.consistency.wipe(projectId)
          }

          const localState = await window.api.consistency.readState(projectId)

          const token = useStore.getState().token
          const headers = {
            'Content-Type': 'application/json',
            'X-Client-Secret': import.meta.env.VITE_APP_SECRET || ''
          }
          if (token) {
            headers['Authorization'] = `Bearer ${token}`
          }

          const response = await fetch(`${API_URL}/consistency/extract`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              chapterIndex: i,
              chapterName: ch.name,
              chapterContent: plainText,
              isFirst: i === 0,
              isLast: i === currentChapters.length - 1,
              masterFile: localState.masterFile,
              entityLedger: localState.entityLedger,
              contradictionsLog: localState.contradictionsLog
            })
          })

          if (response.ok) {
            const data = await response.json()
            resultText = data.result
            isSuccess = true

            await window.api.consistency.writeState(projectId, {
              masterFile: data.masterFile,
              entityLedger: data.entityLedger,
              contradictionsLog: data.contradictionsLog
            })

            const filename =
              i === 0
                ? `ch_${String(i + 1).padStart(2, '0')}_extraction.json`
                : `ch_${String(i + 1).padStart(2, '0')}_delta.json`
            await window.api.consistency.writeExtraction(projectId, filename, resultText)

            if (data.report) {
              finalReport = data.report
              await window.api.consistency.writeReport(projectId, finalReport)
            }
          } else if (response.status === 401) {
            if (window.api?.auth?.logout) {
              window.api.auth.logout()
            }
            resultText = 'Authentication failed. Please sign in to use the Consistency Checker.'
            hasError = true
          } else {
            resultText = 'Failed to extract consistency data: Server returned error status.'
            hasError = true
          }
        } catch (err) {
          console.error('[Consistency] Error extracting ' + ch.name, err)
          resultText = 'Failed to extract consistency data: ' + err.message
          hasError = true
        }

        currentChapters = currentChapters.map((c, idx) =>
          idx === i ? { ...c, status: isSuccess ? 'done' : 'error', result: resultText } : c
        )
        useAIStore
          .getState()
          .updateChatMessageCustom(messageId, { chapters: currentChapters }, chatIdToUse)
      }

      const finalSummary = hasError
        ? `Consistency Check finished with some errors for chapters: ${selectedFiles.map((f) => f.name).join(', ')}. Expand the red steps above to view the errors.`
        : `Consistency Check finished successfully for chapters: ${selectedFiles.map((f) => f.name).join(', ')}. You can expand each chapter step above to view the extracted continuity details.`
      addChatMessage(
        {
          id: Date.now(),
          role: 'system',
          content: finalSummary,
          timestamp: Date.now()
        },
        chatIdToUse
      )

      if (finalReport) {
        addChatMessage(
          {
            id: Date.now() + 10,
            role: 'assistant',
            content: finalReport,
            timestamp: Date.now() + 10
          },
          chatIdToUse
        )
      }
    }

    runSequentialExtraction()
  }, [activeChatId, projectFiles, selectedChapterIds, initNewChatSession, addChatMessage])

  return (
    <>
      <style>{`
        .chat-root {
          --surface-1: var(--color-notion-bg, #ffffff);
          --surface-2: var(--color-notion-sidebar, #f7f7f5);
          --surface-3: var(--color-notion-hover, #efefec);
          --border: var(--color-notion-border, rgba(0,0,0,0.08));
          --border-strong: rgba(0,0,0,0.14);
          --text: var(--color-notion-text, #1a1a1a);
          --muted: var(--color-notion-text-dim, #8f8f8f);
          --accent: var(--color-notion-active, #2f7ef5);
          --radius-sm: 8px;
          --radius-md: 12px;
          --radius-lg: 16px;
        }
        .dark .chat-root {
          --surface-1: #1a1a1a;
          --surface-2: #242424;
          --surface-3: #2e2e2e;
          --border: rgba(255,255,255,0.06);
          --border-strong: rgba(255,255,255,0.11);
          --text: #e8e8e6;
          --muted: #737373;
        }
        .chat-root .prose-sm { font-size: 13.5px; }
        .chat-scrollbar::-webkit-scrollbar { width: 4px; }
        .chat-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .chat-scrollbar::-webkit-scrollbar-thumb {
          background: var(--border-strong);
          border-radius: 100px;
        }
        .chat-scrollbar::-webkit-scrollbar-thumb:hover { background: var(--muted); }
        @keyframes fadeUp {
          from { opacity: 0; transform: translateY(8px) scale(0.98); }
          to   { opacity: 1; transform: translateY(0) scale(1); }
        }
        .msg-enter { animation: fadeUp 0.25s cubic-bezier(0.16, 1, 0.3, 1) both; }
        @keyframes subtlePulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.6; }
        }
        .animate-subtle-pulse { animation: subtlePulse 2s ease-in-out infinite; }
      `}</style>

      <div className="chat-root flex h-full bg-[var(--surface-1)] text-[var(--text)] overflow-hidden font-sans selection:bg-[var(--accent)]/20">
        {/* ── Sidebar ── */}
        {!isSidebarMode && (
          <div className="w-60 shrink-0 border-r border-[var(--border)] bg-[var(--surface-2)]/50 flex flex-col backdrop-blur-xl">
            <div className="p-3 space-y-2.5 border-b border-[var(--border)]">
              <Tooltip title="New chat" description="Alt+N" position="right">
                <button
                  onClick={createNewChat}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] hover:bg-[var(--surface-3)] hover:border-[var(--border-strong)] text-[var(--muted)] hover:text-[var(--text)] text-[13px] font-medium transition-all duration-200 group shadow-sm shadow-black/[0.02]"
                >
                  <Plus
                    size={14}
                    className="group-hover:rotate-90 transition-transform duration-300"
                    strokeWidth={2}
                  />
                  New conversation
                </button>
              </Tooltip>

              <button
                onClick={handleConsistencyCheckerClick}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl border border-indigo-500/15 bg-indigo-500/[0.04] hover:bg-indigo-500/10 hover:border-indigo-500/25 text-indigo-600 dark:text-indigo-400 text-[13px] font-medium transition-all duration-200 group cursor-pointer shadow-sm shadow-indigo-500/5"
              >
                <Sparkles
                  size={14}
                  className="text-indigo-500 group-hover:scale-110 transition-transform"
                  strokeWidth={2}
                />
                Consistency Checker
              </button>

              <div className="relative group">
                <Search
                  size={13}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)] group-focus-within:text-[var(--accent)] transition-colors"
                  strokeWidth={2}
                />
                <input
                  type="text"
                  placeholder="Search history…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-[var(--surface-1)] border border-[var(--border)] rounded-xl text-[13px] text-[var(--text)] placeholder:text-[var(--muted)]/70 outline-none focus:border-[var(--accent)]/40 focus:ring-2 focus:ring-[var(--accent)]/10 transition-all shadow-sm shadow-black/[0.02]"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 px-4 pt-4 pb-2">
              <History size={11} className="text-[var(--muted)]" strokeWidth={2} />
              <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                History
              </span>
            </div>

            <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-0.5 chat-scrollbar">
              {filteredSessions.map((session) => (
                <div
                  key={session.id}
                  onClick={() => setActiveChat(session.id)}
                  className={`
                    group relative flex items-center gap-2.5 px-3 py-2.5 rounded-xl cursor-pointer transition-all duration-150
                    ${
                      activeChatId === session.id
                        ? 'bg-[var(--surface-1)] border border-[var(--border)] text-[var(--text)] font-medium shadow-sm shadow-black/[0.02]'
                        : 'hover:bg-[var(--surface-3)]/60 text-[var(--muted)] hover:text-[var(--text)] border border-transparent'
                    }
                  `}
                >
                  <MessageSquare size={12} className="shrink-0 opacity-40" strokeWidth={2} />
                  <span className="flex-1 text-[13px] truncate">{session.title}</span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      setDeleteConfirm(session)
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 hover:text-red-500 text-[var(--muted)] transition-all duration-150"
                  >
                    <Trash2 size={11} strokeWidth={2} />
                  </button>
                </div>
              ))}
              {filteredSessions.length === 0 && searchQuery && (
                <div className="px-3 py-8 text-center">
                  <Search
                    size={20}
                    className="mx-auto mb-2 text-[var(--muted)]/30"
                    strokeWidth={1.5}
                  />
                  <p className="text-[12px] text-[var(--muted)]">No conversations found</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── Main area ── */}
        <div className="flex-1 flex flex-col min-w-0 bg-[var(--surface-1)] relative">
          {!isSidebarMode && (
            <div className="px-5 py-3 border-b border-[var(--border)] flex items-center justify-between bg-[var(--surface-1)]/80 backdrop-blur-md shrink-0 z-10 sticky top-0">
              <div className="flex items-center gap-2.5 text-[13px] font-semibold text-[var(--text)] truncate">
                <Tooltip title="Dock to Right Sidebar" position="bottom">
                  <button
                    onClick={() => {
                      closeTab('ai-chat')
                      openAISidebar()
                    }}
                    className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)] transition-all cursor-pointer"
                  >
                    <PanelRight size={15} strokeWidth={2} />
                  </button>
                </Tooltip>

                <div className="w-6 h-6 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center">
                  <Wand2 size={13} strokeWidth={2} />
                </div>
                <span className="truncate tracking-tight">{activeSession?.title || 'Muse AI'}</span>
              </div>
            </div>
          )}

          {/* Welcome Banner */}
          <div
            className={`transition-all duration-500 ease-out overflow-hidden flex flex-col items-center justify-center shrink-0 ${
              isWelcome
                ? 'min-h-[40vh] opacity-100 py-8 px-4'
                : 'h-0 opacity-0 pointer-events-none p-0'
            }`}
          >
            <div className="w-14 h-14 rounded-2xl bg-purple-500/8 border border-purple-500/15 flex items-center justify-center mb-5 shadow-lg shadow-purple-500/5 animate-in fade-in zoom-in-50 duration-500">
              <Wand2 size={24} className="text-purple-600 dark:text-purple-400" strokeWidth={1.5} />
            </div>
            <h2 className="text-base font-semibold mb-2 text-[var(--text)] tracking-tight text-center animate-in fade-in slide-in-from-bottom-2 duration-500 delay-100">
              Meet Muse, your writing companion
            </h2>
            <p className="text-[13px] text-[var(--muted)] max-w-md text-center leading-relaxed animate-in fade-in slide-in-from-bottom-3 duration-500 delay-150">
              Brainstorm plot twists, polish prose, develop characters, or analyze story pacing.
            </p>
          </div>

          {/* Messages */}
          <div
            className={`flex-1 relative overflow-hidden transition-all duration-500 ease-out ${
              isWelcome ? 'max-h-0 opacity-0 pointer-events-none' : 'max-h-full opacity-100'
            }`}
          >
            <div ref={messagesContainerRef} className="h-full overflow-y-auto chat-scrollbar">
              {!isWelcome && (
                <div className="max-w-3xl mx-auto px-6 py-8 flex flex-col gap-5">
                  {activeSession.messages.map((msg, idx) => {
                    if (msg.type === 'consistency_check') {
                      return (
                        <div key={msg.id || idx} className="msg-enter">
                          <ConsistencyCheckProgress msg={msg} />
                        </div>
                      )
                    }
                    return (
                      <div key={msg.id || idx} className="msg-enter">
                        <StreamingBubble
                          msg={msg}
                          isGenerating={isGenerating && idx === activeSession.messages.length - 1}
                          sessionId={activeChatId}
                        />
                      </div>
                    )
                  })}
                  <div ref={messagesEndRef} className="h-4" />
                </div>
              )}
            </div>

            {showScrollBtn && (
              <button
                onClick={scrollToBottom}
                className="absolute bottom-5 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--surface-1)] border border-[var(--border-strong)] text-[var(--muted)] hover:text-[var(--text)] text-[11px] font-medium shadow-lg shadow-black/5 hover:shadow-xl transition-all z-10 animate-in fade-in slide-in-from-bottom-3 duration-200 hover:-translate-y-0.5"
              >
                <ChevronDown size={13} strokeWidth={2.5} />
                Latest
              </button>
            )}
          </div>

          {/* Input area */}
          <div
            className={`p-4 shrink-0 transition-all duration-500 ease-out ${
              isWelcome ? 'pb-[18vh]' : 'pb-4'
            }`}
          >
            <div className="max-w-3xl mx-auto">
              <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-2)] focus-within:border-[var(--accent)]/30 focus-within:ring-4 focus-within:ring-[var(--accent)]/[0.04] focus-within:shadow-lg transition-all duration-200 shadow-sm shadow-black/[0.02] relative overflow-hidden">
                {attachedFileId && (
                  <div className="flex items-center gap-2 px-4 pt-3 pb-1">
                    <div className="flex items-center gap-2 px-3 py-1.5 bg-[var(--surface-1)] border border-[var(--border)] rounded-full text-[12px] text-[var(--text)] shadow-sm">
                      <File size={11} className="text-[var(--accent)]" strokeWidth={2} />
                      <span className="max-w-[180px] truncate font-medium">
                        {items[attachedFileId]?.name}
                      </span>
                      <button
                        onClick={() => setAttachedFileId(null)}
                        className="ml-1 p-0.5 rounded-full hover:bg-red-50 hover:text-red-500 transition-colors"
                      >
                        <X size={10} strokeWidth={2.5} />
                      </button>
                    </div>
                  </div>
                )}

                <textarea
                  ref={textareaRef}
                  rows={1}
                  defaultValue=""
                  onChange={handleTextareaChange}
                  onBlur={handleTextareaBlur}
                  onKeyDown={handleKeyDown}
                  placeholder="Ask your writing assistant anything…"
                  className="w-full px-4 py-3.5 bg-transparent text-[var(--text)] text-[14px] placeholder:text-[var(--muted)]/60 outline-none resize-none leading-relaxed"
                  style={{ minHeight: '48px', maxHeight: '180px' }}
                />

                <div className="flex items-center justify-between px-3 py-2.5 border-t border-[var(--border)]/60 bg-[var(--surface-2)]/50">
                  <div className="flex items-center gap-1">
                    <Tooltip title="Attach file" position="top">
                      <button
                        onClick={() => setShowFilePicker(true)}
                        className={`p-2 rounded-xl transition-all duration-150 text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-3)] cursor-pointer ${attachedFileId ? 'text-[var(--accent)] bg-[var(--accent)]/5' : ''}`}
                      >
                        <Plus size={16} strokeWidth={2} />
                      </button>
                    </Tooltip>

                    <div className="w-px h-4 bg-[var(--border)] mx-1" />

                    <Tooltip
                      title="Pin instructions"
                      description="Always sent with every message"
                      position="top"
                    >
                      <button
                        onClick={() => setShowPinPopover((v) => !v)}
                        className={`p-2 rounded-xl transition-all duration-150 cursor-pointer ${
                          pinnedText
                            ? 'text-[var(--accent)] bg-[var(--accent)]/8'
                            : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-3)]'
                        }`}
                      >
                        <Pin
                          size={15}
                          className={`transition-transform duration-200 ${pinnedText ? 'rotate-45' : ''}`}
                          strokeWidth={2}
                        />
                      </button>
                    </Tooltip>

                    <div className="w-px h-4 bg-[var(--border)] mx-1" />

                    {(() => {
                      const resolvedId = activeSession?.resolvedMode
                      const modeInfo = resolvedId ? CHAT_MODE_MAP[resolvedId] : null
                      const Icon = modeInfo?.icon
                      return resolvedId ? (
                        <div
                          title={`AI is in ${modeInfo?.label ?? resolvedId} mode`}
                          className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-[var(--muted)] select-none cursor-default bg-[var(--surface-1)] border border-[var(--border)]"
                        >
                          {Icon && (
                            <Icon size={11} className="text-[var(--accent)]" strokeWidth={2} />
                          )}
                          <span>{modeInfo?.label ?? resolvedId}</span>
                        </div>
                      ) : null
                    })()}
                  </div>

                  <Tooltip title="Send Message" description="Press Enter" position="top">
                    <button
                      onClick={handleSend}
                      disabled={!hasText || isGenerating}
                      className={`
                        w-8 h-8 rounded-xl flex items-center justify-center transition-all duration-150
                        ${
                          hasText && !isGenerating
                            ? 'bg-[var(--text)] text-[var(--surface-1)] hover:opacity-90 active:scale-95 cursor-pointer shadow-lg shadow-black/10'
                            : 'bg-[var(--surface-3)] text-[var(--muted)] cursor-not-allowed'
                        }
                      `}
                    >
                      <ArrowUp size={14} strokeWidth={2.5} />
                    </button>
                  </Tooltip>
                </div>
              </div>

              <div className="flex items-center justify-center gap-6 mt-3 text-[11px] text-[var(--muted)]/70">
                <span className="flex items-center gap-1.5">
                  <MessageCircle size={10} strokeWidth={2} /> History on
                </span>
                <span className="flex items-center gap-1.5">
                  <Sparkles size={10} strokeWidth={2} /> Full context
                </span>
                <span className="flex items-center gap-1">
                  <span className="px-1 py-0.5 rounded bg-[var(--surface-2)] border border-[var(--border)] text-[9px] font-mono">
                    ⇧
                  </span>{' '}
                  Enter for new line
                </span>
              </div>

              {showPinPopover && (
                <div className="mt-3 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-2)] p-4 space-y-3 animate-in fade-in slide-in-from-bottom-2 duration-200 shadow-lg shadow-black/5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                      Pinned Instructions
                    </span>
                    <button
                      onClick={() => {
                        setPinnedContext(activeChatId, pinnedText)
                        setShowPinPopover(false)
                      }}
                      className="text-[11px] font-semibold text-[var(--accent)] hover:opacity-80 transition-opacity px-2 py-1 rounded-lg hover:bg-[var(--accent)]/5"
                    >
                      Save
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={pinnedText}
                    onChange={(e) => setPinnedText(e.target.value)}
                    placeholder="Instructions always sent with every message (e.g. 'Always respond in British English')…"
                    className="w-full bg-[var(--surface-1)] border border-[var(--border)] rounded-xl px-3.5 py-2.5 text-[13px] text-[var(--text)] placeholder:text-[var(--muted)]/50 outline-none resize-none focus:border-[var(--accent)]/40 focus:ring-2 focus:ring-[var(--accent)]/10 transition-all leading-relaxed"
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ── File picker modal ── */}
        {showFilePicker &&
          (() => {
            const filteredProjectFiles = projectFiles.filter((file) =>
              file.name.toLowerCase().includes(fileSearchQuery.toLowerCase())
            )
            return (
              <div
                className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/30 backdrop-blur-[6px] animate-in fade-in duration-150"
                onClick={() => {
                  setShowFilePicker(false)
                  setFileSearchQuery('')
                }}
              >
                <div
                  className="w-full max-w-sm bg-[var(--surface-1)] rounded-2xl border border-[var(--border-strong)] shadow-2xl overflow-hidden flex flex-col max-h-[460px] animate-in zoom-in-95 duration-200"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)] bg-[var(--surface-2)]/50">
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-lg bg-[var(--accent)]/10 flex items-center justify-center text-[var(--accent)]">
                        <Paperclip size={13} strokeWidth={2.5} />
                      </div>
                      <span className="text-[13px] font-semibold text-[var(--text)]">
                        Attach Project File
                      </span>
                    </div>
                    <button
                      onClick={() => {
                        setShowFilePicker(false)
                        setFileSearchQuery('')
                      }}
                      className="text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-3)] p-1.5 rounded-lg transition-all"
                    >
                      <X size={15} strokeWidth={2} />
                    </button>
                  </div>

                  {projectFiles.length > 0 && (
                    <div className="px-4 py-3 border-b border-[var(--border)] bg-[var(--surface-2)]/30">
                      <div className="relative">
                        <Search
                          size={13}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
                          strokeWidth={2}
                        />
                        <input
                          type="text"
                          placeholder="Search files by name..."
                          value={fileSearchQuery}
                          onChange={(e) => setFileSearchQuery(e.target.value)}
                          className="w-full pl-9 pr-8 py-2 bg-[var(--surface-1)] border border-[var(--border)] rounded-xl text-[13px] text-[var(--text)] placeholder:text-[var(--muted)]/60 outline-none focus:border-[var(--accent)]/40 focus:ring-2 focus:ring-[var(--accent)]/10 transition-all"
                        />
                        {fileSearchQuery && (
                          <button
                            onClick={() => setFileSearchQuery('')}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--text)] p-1 rounded transition-colors"
                          >
                            <X size={12} strokeWidth={2} />
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="p-2 overflow-y-auto chat-scrollbar flex-1 space-y-0.5">
                    {projectFiles.length === 0 ? (
                      <div className="py-12 px-4 text-center">
                        <div className="w-12 h-12 rounded-2xl bg-[var(--surface-2)] flex items-center justify-center mx-auto mb-3 text-[var(--muted)]">
                          <File size={20} strokeWidth={1.5} />
                        </div>
                        <p className="text-[13px] font-medium text-[var(--text)]">
                          No project files available
                        </p>
                        <p className="text-[12px] text-[var(--muted)] mt-1">
                          Add documents to your binder first
                        </p>
                      </div>
                    ) : filteredProjectFiles.length === 0 ? (
                      <div className="py-12 px-4 text-center">
                        <div className="w-12 h-12 rounded-2xl bg-[var(--surface-2)] flex items-center justify-center mx-auto mb-3 text-[var(--muted)]">
                          <Search size={20} strokeWidth={1.5} />
                        </div>
                        <p className="text-[13px] font-medium text-[var(--text)]">
                          No matches found
                        </p>
                        <p className="text-[12px] text-[var(--muted)] mt-1">
                          Try another search keyword
                        </p>
                      </div>
                    ) : (
                      filteredProjectFiles.map((file) => {
                        const isChapter =
                          file.name.toLowerCase().includes('chapter') ||
                          file.name.toLowerCase().includes('ch ') ||
                          file.id.startsWith('file-ch')
                        const isOutline =
                          file.name.toLowerCase().includes('outline') ||
                          file.name.toLowerCase().includes('plot')
                        const isCharacter =
                          file.name.toLowerCase().includes('char') ||
                          file.name.toLowerCase().includes('profile')

                        let label = 'DOC'
                        let labelColor = 'text-[var(--muted)]'
                        if (isOutline) {
                          label = 'PLAN'
                          labelColor =
                            'text-amber-600 bg-amber-50 border-amber-200 dark:bg-amber-950/30 dark:border-amber-800/50 dark:text-amber-400'
                        } else if (isCharacter) {
                          label = 'CHAR'
                          labelColor =
                            'text-emerald-600 bg-emerald-50 border-emerald-200 dark:bg-emerald-950/30 dark:border-emerald-800/50 dark:text-emerald-400'
                        } else if (isChapter) {
                          label = 'CHAP'
                          labelColor =
                            'text-indigo-600 bg-indigo-50 border-indigo-200 dark:bg-indigo-950/30 dark:border-indigo-800/50 dark:text-indigo-400'
                        }

                        return (
                          <div
                            key={file.id}
                            onClick={() => {
                              setAttachedFileId(file.id)
                              setShowFilePicker(false)
                              setFileSearchQuery('')
                            }}
                            className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-[var(--surface-3)] cursor-pointer transition-all active:scale-[0.99] group border border-transparent hover:border-[var(--border)]"
                          >
                            <div className="p-2.5 rounded-xl bg-[var(--surface-2)] text-[var(--muted)] group-hover:text-[var(--accent)] group-hover:bg-[var(--accent)]/10 border border-[var(--border)] transition-all shadow-sm">
                              <File size={14} strokeWidth={2} />
                            </div>
                            <div className="flex-1 min-w-0 flex flex-col">
                              <span className="text-[13px] font-medium truncate text-[var(--text)] group-hover:text-[var(--accent)] transition-colors">
                                {file.name}
                              </span>
                              <span className="text-[11px] text-[var(--muted)] truncate mt-0.5">
                                {isChapter ? 'Story Narrative' : 'Reference Document'}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span
                                className={`text-[9px] font-bold px-2 py-0.5 rounded-md border ${labelColor} uppercase tracking-wider transition-colors`}
                              >
                                {label}
                              </span>
                              <ChevronRight
                                size={14}
                                className="text-[var(--muted)] opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all"
                                strokeWidth={2.5}
                              />
                            </div>
                          </div>
                        )
                      })
                    )}
                  </div>
                </div>
              </div>
            )
          })()}

        {/* ── Delete modal ── */}
        <DeleteModal
          isOpen={!!deleteConfirm}
          title={deleteConfirm?.title}
          onCancel={() => setDeleteConfirm(null)}
          onConfirm={() => {
            deleteChatSession(deleteConfirm.id)
            setDeleteConfirm(null)
          }}
        />

        {/* ── Bible Diff Modal ── */}
        {pendingBibleDiff && <BibleDiffModal sessionId={activeChatId} />}

        {/* ── Consistency Checker Alert Prompt ── */}
        {showConsistencyPrompt && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-6 bg-black/30 backdrop-blur-[6px] animate-in fade-in duration-150">
            <div className="w-full max-w-sm bg-[var(--surface-1)] border border-[var(--border-strong)] rounded-2xl p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-200">
              <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center mb-1">
                <Sparkles size={18} strokeWidth={1.8} />
              </div>
              <h3 className="text-[15px] font-semibold text-[var(--text)] tracking-tight">
                New Chat Required
              </h3>
              <p className="text-[13px] text-[var(--muted)] leading-relaxed">
                Consistency checking runs sequentially across selected chapters and logs results
                into a clean, dedicated conversation.
              </p>
              <div className="flex gap-2.5 pt-2">
                <button
                  onClick={() => setShowConsistencyPrompt(false)}
                  className="flex-1 py-2.5 rounded-xl border border-[var(--border)] text-[13px] text-[var(--text)] hover:bg-[var(--surface-3)] active:scale-[0.98] transition-all"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    setShowConsistencyPrompt(false)
                    createNewChat()
                    setShowChapterSelector(true)
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-[13px] font-semibold active:scale-[0.98] transition-all shadow-lg shadow-indigo-500/20"
                >
                  Start New Chat
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── Consistency Checker Chapter Selection Modal ── */}
        {showChapterSelector && (
          <div
            className="fixed inset-0 z-[200] flex items-center justify-center p-6 bg-black/30 backdrop-blur-[6px] animate-in fade-in duration-150"
            onClick={() => setShowChapterSelector(false)}
          >
            <div
              className="w-full max-w-md bg-[var(--surface-1)] border border-[var(--border-strong)] rounded-2xl shadow-2xl flex flex-col max-h-[520px] animate-in zoom-in-95 duration-200"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)] bg-[var(--surface-2)]/50">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-indigo-500/10 flex items-center justify-center text-indigo-500">
                    <Sparkles size={13} strokeWidth={2.5} />
                  </div>
                  <span className="text-[13px] font-semibold text-[var(--text)]">
                    Select Chapters to Check
                  </span>
                </div>
                <button
                  onClick={() => setShowChapterSelector(false)}
                  className="text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-3)] p-1.5 rounded-lg transition-all"
                >
                  <X size={15} strokeWidth={2} />
                </button>
              </div>

              <div className="p-3 overflow-y-auto chat-scrollbar flex-1 space-y-1">
                {projectFiles.length === 0 ? (
                  <div className="text-center py-12 text-[var(--muted)]">
                    <File size={28} className="mx-auto mb-3 opacity-20" strokeWidth={1.5} />
                    <p className="text-[13px] font-medium">No chapters available</p>
                    <p className="text-[11px] mt-1 opacity-60">
                      Add narrative documents to your binder first
                    </p>
                  </div>
                ) : (
                  projectFiles.map((file) => {
                    const checked = selectedChapterIds.has(file.id)
                    return (
                      <label
                        key={file.id}
                        className={`
                        flex items-center gap-3 px-4 py-3 rounded-xl cursor-pointer transition-all border
                        ${
                          checked
                            ? 'bg-indigo-500/[0.04] border-indigo-500/20'
                            : 'bg-[var(--surface-2)]/30 border-[var(--border)] hover:bg-[var(--surface-3)]/50 hover:border-[var(--border-strong)]'
                        }
                        active:scale-[0.99]
                      `}
                      >
                        <div className="relative flex items-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              const next = new Set(selectedChapterIds)
                              if (next.has(file.id)) next.delete(file.id)
                              else next.add(file.id)
                              setSelectedChapterIds(next)
                            }}
                            className="peer sr-only"
                          />
                          <div
                            className={`
                            w-5 h-5 rounded-md border-2 transition-all duration-150 flex items-center justify-center
                            ${
                              checked
                                ? 'bg-indigo-500 border-indigo-500'
                                : 'border-[var(--border-strong)] peer-hover:border-indigo-400/50'
                            }
                          `}
                          >
                            {checked && (
                              <svg
                                width="10"
                                height="8"
                                viewBox="0 0 10 8"
                                fill="none"
                                className="text-white"
                              >
                                <path
                                  d="M1 4L3.5 6.5L9 1"
                                  stroke="currentColor"
                                  strokeWidth="1.5"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              </svg>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-col min-w-0 flex-1">
                          <span className="text-[13px] font-medium text-[var(--text)] truncate">
                            {file.name}
                          </span>
                          <span className="text-[11px] text-[var(--muted)] truncate mt-0.5">
                            Narrative Chapter
                          </span>
                        </div>
                      </label>
                    )
                  })
                )}
              </div>

              <div className="px-5 py-4 border-t border-[var(--border)] flex justify-between items-center bg-[var(--surface-2)]/50">
                <span className="text-[11px] text-[var(--muted)]">
                  {selectedChapterIds.size} selected
                </span>
                <div className="flex gap-2.5">
                  <button
                    onClick={() => setShowChapterSelector(false)}
                    className="px-4 py-2 rounded-xl border border-[var(--border)] text-[13px] text-[var(--text)] hover:bg-[var(--surface-3)] active:scale-[0.98] transition-all"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={startConsistencyCheck}
                    disabled={selectedChapterIds.size === 0}
                    className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-[13px] font-semibold active:scale-[0.98] transition-all shadow-lg shadow-indigo-500/20"
                  >
                    Run Check
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── Contradiction warning banner ── */}
        {contradictionWarnings.length > 0 && (
          <div className="absolute bottom-[var(--input-height,160px)] left-0 right-0 px-4 z-50 pointer-events-none">
            <div className="max-w-3xl mx-auto space-y-2 pointer-events-auto">
              {contradictionWarnings.map((w) => (
                <div
                  key={w.id}
                  className="flex items-start gap-3 px-4 py-3 rounded-xl border border-amber-200/60 dark:border-amber-800/40 bg-amber-50/90 dark:bg-amber-950/40 shadow-lg shadow-amber-500/5 animate-in fade-in slide-in-from-bottom-3 duration-300 backdrop-blur-sm"
                >
                  <span className="text-amber-500 shrink-0 mt-0.5 text-base">⚠</span>
                  <span className="flex-1 text-[12.5px] text-amber-800 dark:text-amber-200 leading-relaxed">
                    {w.text}
                  </span>
                  <button
                    onClick={() => dismissContradictionWarning(w.id)}
                    className="shrink-0 text-amber-500 hover:text-amber-700 dark:hover:text-amber-300 transition-colors p-1 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/30"
                  >
                    <X size={13} strokeWidth={2} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </>
  )
}

export default AIChatTab
