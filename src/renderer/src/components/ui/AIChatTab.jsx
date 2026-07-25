import React, { useState, useRef, useEffect, useCallback } from 'react'
import {
  Plus,
  User,
  MessageSquare,
  Trash2,
  Sparkles,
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
  Mic,
  ArrowUp
} from 'lucide-react'
import { useStore } from '../../store/store'
import { useAIStore } from '../../store/aiStore'
import Tooltip from '../ui/Tooltip'
import { StreamingBubble } from './StreamingMessage'
import BibleDiffModal from './BibleDiffModal'

/* ─── Delete Modal ───────────────────────────────────────────────── */
const DeleteModal = ({ isOpen, onConfirm, onCancel, title }) => {
  if (!isOpen) return null
  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center p-6 bg-black/30 backdrop-blur-[2px]"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-xs bg-[var(--surface-1)] rounded-xl border border-[var(--border)] shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6">
          <div className="w-9 h-9 rounded-lg bg-red-50 dark:bg-red-950/30 text-red-500 flex items-center justify-center mb-4">
            <Trash2 size={16} />
          </div>
          <h3 className="text-sm font-medium mb-1.5 text-[var(--text)]">Delete conversation?</h3>
          <p className="text-xs text-[var(--muted)] leading-relaxed mb-5">
            <span className="font-medium text-[var(--text)]">"{title}"</span> will be permanently
            removed.
          </p>
          <div className="flex gap-2">
            <button
              onClick={onCancel}
              className="flex-1 px-3 py-1.5 rounded-md border border-[var(--border)] text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-2)] transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={onConfirm}
              className="flex-1 px-3 py-1.5 rounded-md bg-red-500 text-white text-xs font-medium hover:bg-red-600 transition-colors"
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

  // Case 1: ProseMirror JSON object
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

  // Case 2: String representation
  if (typeof content === 'string') {
    const trimmed = content.trim()

    // Sub-case A: Stringified JSON
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed)
        return extractPlainText(parsed)
      } catch {
        // Fall through if not valid JSON
      }
    }

    // Sub-case B: HTML formatted text
    if (/<[a-z][\s\S]*>/i.test(trimmed)) {
      // Replace common block and break tags with newlines to preserve formatting structure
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
        // Fallback: simple regex tag stripper
        return trimmed.replace(/<[^>]+>/g, '').trim()
      }
    }

    return content
  }

  return String(content)
}

const CHAT_MODE_MAP = {
  brainstormer: { id: 'brainstormer', label: 'Brainstormer', icon: Sparkles },
  'character-drafting': { id: 'character-drafting', label: 'Character', icon: User },
  editor: { id: 'editor', label: 'Editor', icon: PenLine },
  critique: { id: 'critique', label: 'Critique', icon: MessageSquare }
}

/* ─── Consistency Check Progress Component ──────────────────────── */
const ConsistencyCheckProgress = ({ msg }) => {
  const [expandedChapterId, setExpandedChapterId] = useState(null)

  return (
    <div className="w-full bg-[var(--surface-2)] border border-[var(--border)] rounded-xl p-5 space-y-4 my-2 msg-enter">
      <div className="flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
          <Sparkles size={16} />
        </div>
        <div>
          <h4 className="text-xs font-semibold text-[var(--text)]">Consistency Checker</h4>
          <p className="text-[10px] text-[var(--muted)]">Extracting data across chapters</p>
        </div>
      </div>

      <div className="relative border-l-2 border-[var(--border)] ml-4 pl-4 space-y-4 py-1">
        {msg.chapters && msg.chapters.map((ch, idx) => {
          const isPending = ch.status === 'pending'
          const isProcessing = ch.status === 'processing'
          const isDone = ch.status === 'done'
          const isError = ch.status === 'error'

          let statusColor = 'bg-stone-200 dark:bg-stone-800'
          if (isProcessing) statusColor = 'bg-indigo-500 animate-pulse animate-duration-1000'
          if (isDone) statusColor = 'bg-emerald-500'
          if (isError) statusColor = 'bg-rose-500'

          return (
            <div key={ch.id} className="relative">
              {/* Step indicator dot */}
              <div className={`absolute -left-[21px] top-[3px] w-2 h-2 rounded-full ${statusColor} ring-4 ring-[var(--surface-1)]`} />

              <div className="flex flex-col">
                <div className="flex items-center justify-between">
                  <span className={`text-[12px] font-medium ${isDone ? 'text-[var(--text)]' : isError ? 'text-rose-500' : isProcessing ? 'text-indigo-500 font-semibold' : 'text-[var(--muted)]'}`}>
                    Step {idx + 1}: {ch.name}
                  </span>
                  <span className={`text-[10.5px] font-mono ${isError ? 'text-rose-500 font-semibold' : 'text-[var(--muted)]'}`}>
                    {isDone ? 'Done' : isError ? 'Error' : isProcessing ? 'In progress…' : 'Queued'}
                  </span>
                </div>

                {isProcessing && (
                  <p className="text-[11px] text-[var(--muted)] mt-1 animate-pulse">
                    Analyzing characters, settings, and continuity details…
                  </p>
                )}

                {(isDone || isError) && ch.result && (
                  <div className="mt-2">
                    <button
                      onClick={() => setExpandedChapterId(expandedChapterId === ch.id ? null : ch.id)}
                      className={`text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer ${isError ? 'text-rose-500 hover:text-rose-600' : 'text-indigo-500 hover:text-indigo-600'}`}
                    >
                      {expandedChapterId === ch.id ? 'Hide extracted details' : 'Show extracted details'}
                      <ChevronDown size={11} className={`transition-transform ${expandedChapterId === ch.id ? 'rotate-180' : ''}`} />
                    </button>

                    {expandedChapterId === ch.id && (
                      <div className="mt-2 p-3.5 bg-[var(--surface-1)] border border-[var(--border)] rounded-lg text-xs leading-relaxed max-h-[300px] overflow-y-auto chat-scrollbar prose dark:prose-invert">
                        <pre className={`whitespace-pre-wrap font-sans text-[11px] leading-relaxed ${isError ? 'text-rose-500' : 'text-[var(--text)]'}`}>{ch.result}</pre>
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
const AIChatTab = () => {
  const { items } = useStore()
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

  // Uncontrolled textarea — avoids re-render on every keystroke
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

  // Sync pinned context text with session
  useEffect(() => {
    const session = chatSessions[activeChatId]
    setPinnedText(session?.pinnedContext || '')
  }, [activeChatId, chatSessions])

  // Show/hide scroll-to-bottom button based on scroll position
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

  // Persist draft on switch or unmount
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

      // Verify authentication before sending messages to the LLM backend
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

      // Clear uncontrolled textarea
      inputRef.current = ''
      if (textareaRef.current) {
        textareaRef.current.value = ''
        textareaRef.current.style.height = 'auto'
      }
      setHasText(false)
      setAttachedFileId(null)

      // Clear the store draft immediately
      useAIStore.getState().setDraftChatInput(chatIdToUse, '')
      useAIStore.getState().setDraftChatInput(activeChatId, '')

      // Scroll to bottom when user sends
      setTimeout(() => scrollToBottom(), 30)

      try {
        // Delta-context approach: the store reads resolvedContext + lastResponse
        // from the session and sends only userMessage content to the server.
        // No history array needed — Pass 1 merges the delta every turn.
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

  // Uncontrolled: update ref only, no state update on each keystroke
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

        // 1. Set status to processing
        currentChapters = currentChapters.map((c, idx) =>
          idx === i ? { ...c, status: 'processing' } : c
        )
        useAIStore.getState().updateChatMessageCustom(
          messageId,
          { chapters: currentChapters },
          chatIdToUse
        )

        // 2. Read chapter contents, retrieve local consistency files, and hit backend
        let resultText = ''
        let isSuccess = false
        try {
          if (!window.api?.consistency) {
            throw new Error('Local consistency storage API is not loaded. Please restart the desktop application to load the updated native modules.')
          }

          const fileData = await window.api.file.read(ch.id)
          const plainText = extractPlainText(fileData.content)

          // a. Wipe the directory if we are starting a fresh check
          if (i === 0) {
            await window.api.consistency.wipe(projectId)
          }

          // b. Read the current consistency state from local files
          const localState = await window.api.consistency.readState(projectId)

          const token = useStore.getState().token
          const headers = { 
            'Content-Type': 'application/json',
            'X-Client-Secret': import.meta.env.VITE_APP_SECRET || ''
          }
          if (token) {
            headers['Authorization'] = `Bearer ${token}`
          }

          // c. Send local consistency state in the payload to the stateless backend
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

            // d. Save updated state back to local files
            await window.api.consistency.writeState(projectId, {
              masterFile: data.masterFile,
              entityLedger: data.entityLedger,
              contradictionsLog: data.contradictionsLog
            })

            // e. Save individual chapter extraction/delta file locally
            const filename = (i === 0)
              ? `ch_${String(i + 1).padStart(2, '0')}_extraction.json`
              : `ch_${String(i + 1).padStart(2, '0')}_delta.json`
            await window.api.consistency.writeExtraction(projectId, filename, resultText)

            // f. Write final report locally if returned
            if (data.report) {
              finalReport = data.report
              await window.api.consistency.writeReport(projectId, finalReport)
            }
          } else {
            resultText = 'Failed to extract consistency data: Server returned error status.'
            hasError = true
          }
        } catch (err) {
          console.error('[Consistency] Error extracting ' + ch.name, err)
          resultText = 'Failed to extract consistency data: ' + err.message
          hasError = true
        }

        // 3. Set status and store result
        currentChapters = currentChapters.map((c, idx) =>
          idx === i ? { ...c, status: isSuccess ? 'done' : 'error', result: resultText } : c
        )
        useAIStore.getState().updateChatMessageCustom(
          messageId,
          { chapters: currentChapters },
          chatIdToUse
        )
      }

      // 4. Log a final completion system message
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
      {/* ── CSS Variables ── */}
      {/* ── CSS Variables ── */}
      <style>{`
        .chat-root {
          --surface-1: var(--color-notion-bg, #ffffff);
          --surface-2: var(--color-notion-sidebar, #f7f7f5);
          --surface-3: var(--color-notion-hover, #efefec);
          --border: var(--color-notion-border, rgba(0,0,0,0.09));
          --border-strong: rgba(0,0,0,0.16);
          --text: var(--color-notion-text, #1a1a1a);
          --muted: var(--color-notion-text-dim, #9b9b9b);
          --accent: var(--color-notion-active, #2f7ef5);
          --radius-sm: 6px;
          --radius-md: 10px;
          --radius-lg: 14px;
        }
        .dark .chat-root {
          --surface-1: #191919;
          --surface-2: #222222;
          --surface-3: #2a2a2a;
          --border: rgba(255,255,255,0.07);
          --border-strong: rgba(255,255,255,0.14);
          --text: #e8e8e6;
          --muted: #666;
        }
        .chat-root .prose-sm { font-size: 13.5px; }
        .chat-scrollbar::-webkit-scrollbar { width: 3px; }
        .chat-scrollbar::-webkit-scrollbar-thumb {
          background: var(--border-strong);
          border-radius: 10px;
        }
        .chat-scrollbar::-webkit-scrollbar-thumb:hover { background: var(--muted); }
        @keyframes fadeUp {
          from { opacity: 0; transform: translateY(6px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        .msg-enter { animation: fadeUp 0.18s ease-out both; }
      `}</style>

      <div className="chat-root flex h-full bg-[var(--surface-1)] text-[var(--text)] overflow-hidden font-sans">
        {/* ── Sidebar ── */}
        <div className="w-56 shrink-0 border-r border-[var(--border)] bg-[var(--surface-2)] flex flex-col">
          {/* Top controls */}
          <div className="p-3 space-y-2 border-b border-[var(--border)]">
            <Tooltip title="New chat" description="Alt+N" position="right">
              <button
                onClick={createNewChat}
                className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] hover:bg-[var(--surface-3)] text-[var(--muted)] hover:text-[var(--text)] text-xs font-medium transition-all group"
              >
                <Plus
                  size={13}
                  className="group-hover:rotate-90 transition-transform duration-200"
                />
                New conversation
              </button>
            </Tooltip>

            <button
              onClick={handleConsistencyCheckerClick}
              className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg border border-indigo-500/20 bg-indigo-500/5 hover:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 text-xs font-medium transition-all group cursor-pointer"
            >
              <Sparkles
                size={13}
                className="text-indigo-500 group-hover:animate-pulse"
              />
              Consistency Checker
            </button>

            <div className="relative">
              <Search
                size={11}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)]"
              />
              <input
                type="text"
                placeholder="Search history…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-7 pr-3 py-1.5 bg-[var(--surface-1)] border border-[var(--border)] rounded-md text-xs text-[var(--text)] placeholder:text-[var(--muted)] outline-none focus:border-[var(--border-strong)] transition-colors"
              />
            </div>
          </div>

          {/* Section label */}
          <div className="flex items-center gap-1.5 px-3 pt-3 pb-1">
            <History size={10} className="text-[var(--muted)]" />
            <span className="text-[9.5px] font-medium uppercase tracking-widest text-[var(--muted)]">
              History
            </span>
          </div>

          {/* Session list */}
          <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-0.5 chat-scrollbar">
            {filteredSessions.map((session) => (
              <div
                key={session.id}
                onClick={() => setActiveChat(session.id)}
                className={`
                  group relative flex items-center gap-2 px-2.5 py-2 rounded-lg cursor-pointer transition-all duration-100
                  ${
                    activeChatId === session.id
                      ? 'bg-[var(--surface-1)] border border-[var(--border)] text-[var(--text)] font-medium'
                      : 'hover:bg-[var(--surface-3)] text-[var(--muted)] hover:text-[var(--text)]'
                  }
                `}
              >
                <MessageSquare size={11} className="shrink-0 opacity-50" />
                <span className="flex-1 text-[12px] truncate">{session.title}</span>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    setDeleteConfirm(session)
                  }}
                  className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-red-100 dark:hover:bg-red-950/40 hover:text-red-500 text-[var(--muted)] transition-all"
                >
                  <Trash2 size={10} />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* ── Main area ── */}
        <div className="flex-1 flex flex-col min-w-0 bg-[var(--surface-1)]">
          {/* Centered Welcome Banner — collapsable and smooth height/opacity transition */}
          <div
            className={`transition-all duration-500 ease-in-out overflow-hidden flex flex-col items-center justify-end shrink-0 ${
              isWelcome ? 'h-[35vh] opacity-100 pb-8' : 'h-0 opacity-0 pointer-events-none pb-0'
            }`}
          >
            <div className="w-10 h-10 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center justify-center mb-4 shadow-sm animate-in fade-in duration-300">
              <Sparkles size={18} className="text-[var(--muted)]" />
            </div>
            <h2 className="text-base font-medium mb-1 text-[var(--text)] animate-in fade-in duration-300">
              Your AI writing partner
            </h2>
            <p className="text-xs text-[var(--muted)] max-w-xs text-center leading-relaxed animate-in fade-in duration-300">
              Ask anything to get started.
            </p>
          </div>

          {/* Messages — user scrolls freely; scroll-to-bottom button appears when needed */}
          <div
            className={`flex-1 relative overflow-hidden transition-all duration-500 ease-in-out ${
              isWelcome ? 'max-h-0 opacity-0 pointer-events-none' : 'max-h-full opacity-100'
            }`}
          >
            <div ref={messagesContainerRef} className="h-full overflow-y-auto chat-scrollbar">
              {!isWelcome && (
                <div className="max-w-3xl mx-auto px-6 py-8 flex flex-col gap-6">
                  {activeSession.messages.map((msg, idx) => {
                    if (msg.type === 'consistency_check') {
                      return (
                        <div key={msg.id || idx} className="msg-enter">
                          <ConsistencyCheckProgress msg={msg} />
                        </div>
                      )
                    }
                    return (
                      <div key={msg.id || idx}>
                        <StreamingBubble
                          msg={msg}
                          isGenerating={isGenerating && idx === activeSession.messages.length - 1}
                          sessionId={activeChatId}
                        />
                      </div>
                    )
                  })}
                  <div ref={messagesEndRef} />
                </div>
              )}
            </div>

            {/* Scroll-to-bottom button */}
            {showScrollBtn && (
              <button
                onClick={scrollToBottom}
                className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--surface-1)] border border-[var(--border-strong)] text-[var(--muted)] hover:text-[var(--text)] text-[11px] font-medium shadow-md transition-all hover:shadow-lg z-10 animate-in fade-in slide-in-from-bottom-2 duration-150"
              >
                <ChevronDown size={13} />
                Scroll to latest
              </button>
            )}
          </div>

          {/* Input area */}
          <div
            className={`p-4 shrink-0 transition-all duration-500 ease-in-out ${
              isWelcome ? 'pb-[22vh]' : 'pb-4'
            }`}
          >
            <div className="max-w-3xl mx-auto">
              <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface-2)] focus-within:border-[var(--border-strong)] transition-colors shadow-sm relative">
                {/* Attached file chip */}
                {attachedFileId && (
                  <div className="flex items-center gap-2 px-3 pt-2.5">
                    <div className="flex items-center gap-1.5 px-2.5 py-1 bg-[var(--surface-1)] border border-[var(--border)] rounded-full text-[11px] text-[var(--muted)]">
                      <File size={10} />
                      <span className="max-w-[160px] truncate">{items[attachedFileId]?.name}</span>
                      <button
                        onClick={() => setAttachedFileId(null)}
                        className="ml-0.5 hover:text-red-500 transition-colors"
                      >
                        <X size={9} />
                      </button>
                    </div>
                  </div>
                )}

                {/* Textarea — uncontrolled to eliminate keystroke lag */}
                <textarea
                  ref={textareaRef}
                  rows={1}
                  defaultValue=""
                  onChange={handleTextareaChange}
                  onBlur={handleTextareaBlur}
                  onKeyDown={handleKeyDown}
                  placeholder="Ask your writing assistant anything…"
                  className="w-full px-4 py-3 bg-transparent text-[var(--text)] text-[13.5px] placeholder:text-[var(--muted)] outline-none resize-none leading-relaxed"
                  style={{ minHeight: '44px', maxHeight: '180px' }}
                />

                {/* Toolbar */}
                <div className="flex items-center justify-between px-3 py-2 border-t border-[var(--border)] rounded-b-xl">
                  <div className="flex items-center gap-1 relative">
                    <Tooltip title="Attach file" position="top">
                      <button
                        onClick={() => setShowFilePicker(true)}
                        className={`p-1.5 rounded-md transition-colors text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-3)] cursor-pointer ${attachedFileId ? 'text-[var(--accent)]' : ''}`}
                      >
                        <Plus size={15} />
                      </button>
                    </Tooltip>

                    <div className="w-px h-4 bg-gray-200 dark:bg-neutral-800 self-center mx-1" />

                    {/* Pin Instructions button */}
                    <Tooltip
                      title="Pin instructions"
                      description="Always sent with every message"
                      position="top"
                    >
                      <button
                        onClick={() => setShowPinPopover((v) => !v)}
                        className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                          pinnedText
                            ? 'text-[var(--accent)] bg-[var(--accent)]/8'
                            : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-3)]'
                        }`}
                      >
                        <Mic size={15} />
                      </button>
                    </Tooltip>

                    <div className="w-px h-4 bg-gray-200 dark:bg-neutral-800 self-center mx-1" />

                    {/* AI Mode Badge — read-only, reflects server-resolved mode */}
                    {(() => {
                      const resolvedId = activeSession?.resolvedMode
                      const modeInfo = resolvedId
                        ? CHAT_MODE_MAP[resolvedId]
                        : null
                      const Icon = modeInfo?.icon
                      return resolvedId ? (
                        <div
                          title={`AI is in ${modeInfo?.label ?? resolvedId} mode`}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-[var(--muted)] select-none cursor-default"
                        >
                          {Icon && <Icon size={11} className="text-[var(--accent)]" />}
                          <span>{modeInfo?.label ?? resolvedId}</span>
                        </div>
                      ) : null
                    })()}
                  </div>

                  <button
                    onClick={handleSend}
                    disabled={!hasText || isGenerating}
                    className={`
                      w-7 h-7 rounded-lg flex items-center justify-center transition-all duration-150
                      ${
                        hasText && !isGenerating
                          ? 'bg-[var(--text)] text-[var(--surface-1)] hover:opacity-80 active:scale-95 border border-[var(--border)]'
                          : 'bg-[var(--surface-3)] text-[var(--muted)] cursor-not-allowed border border-[var(--border)]'
                      }
                    `}
                  >
                    <ArrowUp size={13} strokeWidth={2.5} />
                  </button>
                </div>
              </div>

              {/* Footer hints */}
              <div className="flex items-center justify-center gap-5 mt-3 text-[10px] text-[var(--muted)]">
                <span className="flex items-center gap-1.5">
                  <MessageCircle size={9} /> History on
                </span>
                <span className="flex items-center gap-1.5">
                  <Sparkles size={9} /> Full context
                </span>
                <span>⇧ Enter for new line</span>
              </div>

              {/* Pinned context popover */}
              {showPinPopover && (
                <div className="mt-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-2)] p-3 space-y-2 animate-in fade-in slide-in-from-bottom-1 duration-150">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-widest text-[var(--muted)]">
                      Pinned Instructions
                    </span>
                    <button
                      onClick={() => {
                        setPinnedContext(activeChatId, pinnedText)
                        setShowPinPopover(false)
                      }}
                      className="text-[10px] font-medium text-[var(--accent)] hover:opacity-80 transition-opacity"
                    >
                      Save
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={pinnedText}
                    onChange={(e) => setPinnedText(e.target.value)}
                    placeholder="Instructions always sent with every message (e.g. 'Always respond in British English')…"
                    className="w-full bg-[var(--surface-1)] border border-[var(--border)] rounded-lg px-3 py-2 text-[12px] text-[var(--text)] placeholder:text-[var(--muted)] outline-none resize-none focus:border-[var(--border-strong)] transition-colors leading-relaxed"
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
                className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/40 backdrop-blur-sm"
                onClick={() => {
                  setShowFilePicker(false)
                  setFileSearchQuery('')
                }}
              >
                <div
                  className="w-full max-w-sm bg-[var(--surface-1)] rounded-2xl border border-[var(--border-strong)] shadow-2xl overflow-hidden flex flex-col max-h-[420px]"
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* Header */}
                  <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)] bg-[var(--surface-2)]">
                    <div className="flex items-center gap-2">
                      <div className="w-5 h-5 rounded-md bg-[var(--accent)]/10 flex items-center justify-center text-[var(--accent)]">
                        <Paperclip size={11} className="stroke-[2.5]" />
                      </div>
                      <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text)]">
                        Attach Project File
                      </span>
                    </div>
                    <button
                      onClick={() => {
                        setShowFilePicker(false)
                        setFileSearchQuery('')
                      }}
                      className="text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-3)] p-1 rounded-md transition-colors"
                    >
                      <X size={14} />
                    </button>
                  </div>

                  {/* Search input */}
                  {projectFiles.length > 0 && (
                    <div className="px-4 py-3 border-b border-[var(--border)] bg-[var(--surface-2)]">
                      <div className="relative">
                        <Search
                          size={12}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
                        />
                        <input
                          type="text"
                          placeholder="Search files by name..."
                          value={fileSearchQuery}
                          onChange={(e) => setFileSearchQuery(e.target.value)}
                          className="w-full pl-8 pr-8 py-2 bg-[var(--surface-1)] border border-[var(--border)] rounded-lg text-xs text-[var(--text)] placeholder:text-[var(--muted)] outline-none focus:border-[var(--accent)] transition-colors"
                        />
                        {fileSearchQuery && (
                          <button
                            onClick={() => setFileSearchQuery('')}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--text)] p-0.5 rounded"
                          >
                            <X size={11} />
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* File list */}
                  <div className="p-2 overflow-y-auto chat-scrollbar flex-1 space-y-0.5">
                    {projectFiles.length === 0 ? (
                      <div className="py-12 px-4 text-center">
                        <div className="w-10 h-10 rounded-full bg-[var(--surface-2)] flex items-center justify-center mx-auto mb-3 text-[var(--muted)]">
                          <File size={16} />
                        </div>
                        <p className="text-xs font-medium text-[var(--text)]">
                          No project files available
                        </p>
                        <p className="text-[11px] text-[var(--muted)] mt-1">
                          Add documents to your binder first
                        </p>
                      </div>
                    ) : filteredProjectFiles.length === 0 ? (
                      <div className="py-12 px-4 text-center">
                        <div className="w-10 h-10 rounded-full bg-[var(--surface-2)] flex items-center justify-center mx-auto mb-3 text-[var(--muted)]">
                          <Search size={16} />
                        </div>
                        <p className="text-xs font-medium text-[var(--text)]">No matches found</p>
                        <p className="text-[11px] text-[var(--muted)] mt-1">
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
                        if (isOutline) label = 'PLAN'
                        else if (isCharacter) label = 'CHAR'
                        else if (isChapter) label = 'CHAP'

                        return (
                          <div
                            key={file.id}
                            onClick={() => {
                              setAttachedFileId(file.id)
                              setShowFilePicker(false)
                              setFileSearchQuery('')
                            }}
                            className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[var(--surface-3)] cursor-pointer transition-all active:scale-[0.99] group border border-transparent hover:border-[var(--border)]"
                          >
                            <div className="p-2 rounded-lg bg-[var(--surface-2)] text-[var(--muted)] group-hover:text-[var(--accent)] group-hover:bg-[var(--accent)]/10 border border-[var(--border)] transition-all shadow-sm">
                              <File size={13} className="stroke-[2.5]" />
                            </div>
                            <div className="flex-1 min-w-0 flex flex-col">
                              <span className="text-[12.5px] font-medium truncate text-[var(--text)] group-hover:text-[var(--accent)] transition-colors">
                                {file.name}
                              </span>
                              <span className="text-[9.5px] text-[var(--muted)] truncate mt-0.5">
                                {isChapter ? 'Story Narrative' : 'Reference Document'}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-[8.5px] font-semibold px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)] uppercase tracking-wider group-hover:border-[var(--accent)]/30 group-hover:text-[var(--accent)] group-hover:bg-[var(--accent)]/5 transition-colors">
                                {label}
                              </span>
                              <ChevronRight
                                size={12}
                                className="text-[var(--muted)] opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all"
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

        {/* ── Bible Diff Modal (commit confirmation) ── */}
        {pendingBibleDiff && <BibleDiffModal sessionId={activeChatId} />}

        {/* ── Consistency Checker Alert Prompt (requires new chat) ── */}
        {showConsistencyPrompt && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-6 bg-black/40 backdrop-blur-sm">
            <div className="w-full max-w-sm bg-[var(--surface-1)] border border-[var(--border-strong)] rounded-2xl p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-150">
              <h3 className="text-sm font-semibold text-[var(--text)]">New Chat Required</h3>
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                Consistency checking runs sequentially across selected chapters and logs results into a clean, dedicated conversation.
              </p>
              <div className="flex gap-2.5 pt-2">
                <button
                  onClick={() => setShowConsistencyPrompt(false)}
                  className="flex-1 py-2 rounded-lg border border-[var(--border)] text-xs text-[var(--text)] hover:bg-[var(--surface-3)] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    setShowConsistencyPrompt(false)
                    createNewChat()
                    setShowChapterSelector(true)
                  }}
                  className="flex-1 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  Start New Chat
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── Consistency Checker Chapter Selection Modal ── */}
        {showChapterSelector && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-6 bg-black/40 backdrop-blur-sm" onClick={() => setShowChapterSelector(false)}>
            <div className="w-full max-w-md bg-[var(--surface-1)] border border-[var(--border-strong)] rounded-2xl shadow-2xl flex flex-col max-h-[500px] animate-in fade-in zoom-in-95 duration-150" onClick={e => e.stopPropagation()}>
              {/* Header */}
              <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)] bg-[var(--surface-2)]">
                <div className="flex items-center gap-2">
                  <div className="w-5 h-5 rounded-md bg-indigo-500/10 flex items-center justify-center text-indigo-500">
                    <Sparkles size={11} className="stroke-[2.5]" />
                  </div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text)]">
                    Select Chapters to Check
                  </span>
                </div>
                <button
                  onClick={() => setShowChapterSelector(false)}
                  className="text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-3)] p-1 rounded-md transition-colors cursor-pointer"
                >
                  <X size={14} />
                </button>
              </div>
              
              {/* Chapters list */}
              <div className="p-4 overflow-y-auto chat-scrollbar flex-1 space-y-2">
                {projectFiles.length === 0 ? (
                  <div className="text-center py-12 text-[var(--muted)]">
                    <File size={28} className="mx-auto mb-2 opacity-30" />
                    <p className="text-xs font-medium">No chapters available</p>
                    <p className="text-[10px] mt-0.5">Add narrative documents to your binder first</p>
                  </div>
                ) : (
                  projectFiles.map((file) => {
                    const checked = selectedChapterIds.has(file.id)
                    return (
                      <label key={file.id} className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[var(--surface-3)] cursor-pointer transition-all border border-[var(--border)] bg-[var(--surface-2)]/30 active:scale-[0.99]">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const next = new Set(selectedChapterIds)
                            if (next.has(file.id)) next.delete(file.id)
                            else next.add(file.id)
                            setSelectedChapterIds(next)
                          }}
                          className="rounded border-[var(--border)] text-indigo-600 focus:ring-indigo-500 cursor-pointer w-4 h-4"
                        />
                        <div className="flex flex-col min-w-0 flex-1">
                          <span className="text-[12.5px] font-medium text-[var(--text)] truncate">{file.name}</span>
                          <span className="text-[9.5px] text-[var(--muted)] truncate mt-0.5">Narrative Chapter</span>
                        </div>
                      </label>
                    )
                  })
                )}
              </div>
              
              {/* Footer */}
              <div className="px-5 py-3 border-t border-[var(--border)] flex justify-end gap-2 bg-[var(--surface-2)]">
                <button
                  onClick={() => setShowChapterSelector(false)}
                  className="px-4 py-2 rounded-lg border border-[var(--border)] text-xs text-[var(--text)] hover:bg-[var(--surface-3)] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={startConsistencyCheck}
                  disabled={selectedChapterIds.size === 0}
                  className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold transition-all cursor-pointer"
                >
                  Run Consistency Check
                </button>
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
                  className="flex items-start gap-2.5 px-4 py-2.5 rounded-xl border border-amber-200 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-950/30 shadow-sm animate-in fade-in slide-in-from-bottom-2 duration-200"
                >
                  <span className="text-amber-500 shrink-0 mt-0.5">⚠</span>
                  <span className="flex-1 text-[12px] text-amber-800 dark:text-amber-200 leading-relaxed">
                    {w.text}
                  </span>
                  <button
                    onClick={() => dismissContradictionWarning(w.id)}
                    className="shrink-0 text-amber-500 hover:text-amber-700 dark:hover:text-amber-300 transition-colors p-0.5"
                  >
                    <X size={12} />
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
