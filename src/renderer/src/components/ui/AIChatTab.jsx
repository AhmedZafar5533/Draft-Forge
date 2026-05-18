import React, { useState, useRef, useEffect, useCallback } from 'react'
import {
  Plus,
  User,
  MessageSquare,
  Trash2,
  Sparkles,
  History,
  ChevronRight,
  Search,
  MessageCircle,
  Clock,
  Paperclip,
  File,
  X,
  PenLine,
  Mic,
  ArrowUp,
  Zap,
  ChevronDown,
} from 'lucide-react'
import { useStore } from '../../store/store'
import { useAIStore } from '../../store/aiStore'
import Tooltip from '../ui/Tooltip'
import { StreamingBubble } from './StreamingMessage'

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
        onClick={e => e.stopPropagation()}
      >
        <div className="p-6">
          <div className="w-9 h-9 rounded-lg bg-red-50 dark:bg-red-950/30 text-red-500 flex items-center justify-center mb-4">
            <Trash2 size={16} />
          </div>
          <h3 className="text-sm font-medium mb-1.5 text-[var(--text)]">Delete conversation?</h3>
          <p className="text-xs text-[var(--muted)] leading-relaxed mb-5">
            <span className="font-medium text-[var(--text)]">"{title}"</span> will be permanently removed.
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



/* ─── Main Component ─────────────────────────────────────────────── */
const AIChatTab = () => {
  const {
    chatSessions,
    activeChatId,
    setActiveChat,
    addChatMessage,
    createNewChat,
    deleteChatSession,
    items,
    initNewChatSession,
  } = useStore()
  const { sendMessage, isGenerating } = useAIStore()

  const [showFilePicker, setShowFilePicker] = useState(false)
  const [attachedFileId, setAttachedFileId] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [deleteConfirm, setDeleteConfirm] = useState(null)
  const [fileSearchQuery, setFileSearchQuery] = useState('')
  const [showScrollBtn, setShowScrollBtn] = useState(false)
  const [hasText, setHasText] = useState(false)

  // Uncontrolled textarea — avoids re-render on every keystroke
  const inputRef = useRef('')
  const messagesEndRef = useRef(null)
  const messagesContainerRef = useRef(null)
  const textareaRef = useRef(null)

  const activeSession = activeChatId === 'new'
    ? { id: 'new', title: 'New Conversation', messages: [] }
    : (chatSessions[activeChatId] || Object.values(chatSessions)[0] || { id: 'new', title: 'New Conversation', messages: [] })

  const isWelcome = activeSession?.messages.length === 0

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

  const handleSend = useCallback(async (customValue) => {
    const finalValue = typeof customValue === 'string' ? customValue : (inputRef.current || '')
    if (!finalValue.trim()) return
    if (isGenerating) return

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
    let sessionToUse = activeSession

    if (activeChatId === 'new' || !chatSessions[activeChatId]) {
      const realId = initNewChatSession()
      chatIdToUse = realId
      sessionToUse = { id: realId, title: 'New Conversation', messages: [] }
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

    // Scroll to bottom when user sends
    setTimeout(() => scrollToBottom(), 30)

    try {
      await sendMessage(chatIdToUse, [...sessionToUse.messages, userMessage])
    } catch { /* handled by store */ }
  }, [attachedFileId, isGenerating, items, addChatMessage, sendMessage, activeChatId, activeSession, scrollToBottom, chatSessions, initNewChatSession])

  const handleKeyDown = useCallback((e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }, [handleSend])

  // Uncontrolled: update ref only, no state update on each keystroke
  const handleTextareaChange = useCallback((e) => {
    inputRef.current = e.target.value
    const ta = e.target
    ta.style.height = 'auto'
    ta.style.height = Math.min(ta.scrollHeight, 180) + 'px'

    const nextHasText = ta.value.trim().length > 0
    if (nextHasText !== hasText) {
      setHasText(nextHasText)
    }
  }, [hasText])

  const sessions = Object.values(chatSessions).sort((a, b) => b.id === 'default' ? -1 : 1)
  const filteredSessions = sessions.filter(s =>
    s.title.toLowerCase().includes(searchQuery.toLowerCase())
  )
  const projectFiles = Object.values(items).filter(item => item.type === 'file' && item.id !== 'ai-chat')

  return (
    <>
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
                <Plus size={13} className="group-hover:rotate-90 transition-transform duration-200" />
                New conversation
              </button>
            </Tooltip>

            <div className="relative">
              <Search size={11} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
              <input
                type="text"
                placeholder="Search history…"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-7 pr-3 py-1.5 bg-[var(--surface-1)] border border-[var(--border)] rounded-md text-xs text-[var(--text)] placeholder:text-[var(--muted)] outline-none focus:border-[var(--border-strong)] transition-colors"
              />
            </div>
          </div>

          {/* Section label */}
          <div className="flex items-center gap-1.5 px-3 pt-3 pb-1">
            <History size={10} className="text-[var(--muted)]" />
            <span className="text-[9.5px] font-medium uppercase tracking-widest text-[var(--muted)]">History</span>
          </div>

          {/* Session list */}
          <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-0.5 chat-scrollbar">
            {filteredSessions.map(session => (
              <div
                key={session.id}
                onClick={() => setActiveChat(session.id)}
                className={`
                  group relative flex items-center gap-2 px-2.5 py-2 rounded-lg cursor-pointer transition-all duration-100
                  ${activeChatId === session.id
                    ? 'bg-[var(--surface-1)] border border-[var(--border)] text-[var(--text)] font-medium'
                    : 'hover:bg-[var(--surface-3)] text-[var(--muted)] hover:text-[var(--text)]'}
                `}
              >
                <MessageSquare size={11} className="shrink-0 opacity-50" />
                <span className="flex-1 text-[12px] truncate">{session.title}</span>
                <button
                  onClick={e => { e.stopPropagation(); setDeleteConfirm(session) }}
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
            <div
              ref={messagesContainerRef}
              className="h-full overflow-y-auto chat-scrollbar"
            >
              {!isWelcome && (
                <div className="max-w-3xl mx-auto px-6 py-8 flex flex-col gap-6">
                  {activeSession.messages.map((msg, idx) => (
                    <div key={msg.id || idx}>
                      <StreamingBubble
                        msg={msg}
                        isGenerating={isGenerating && idx === activeSession.messages.length - 1}
                        sessionId={activeChatId}
                      />
                    </div>
                  ))}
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
              <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface-2)] overflow-hidden focus-within:border-[var(--border-strong)] transition-colors shadow-sm">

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
                  onKeyDown={handleKeyDown}
                  placeholder="Ask your writing assistant anything…"
                  className="w-full px-4 py-3 bg-transparent text-[var(--text)] text-[13.5px] placeholder:text-[var(--muted)] outline-none resize-none leading-relaxed"
                  style={{ minHeight: '44px', maxHeight: '180px' }}
                />

                {/* Toolbar */}
                <div className="flex items-center justify-between px-3 py-2 border-t border-[var(--border)]">
                  <div className="flex items-center gap-0.5">
                    <Tooltip title="Attach file" position="top">
                      <button
                        onClick={() => setShowFilePicker(true)}
                        className={`p-1.5 rounded-md transition-colors text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-3)] ${attachedFileId ? 'text-[var(--accent)]' : ''}`}
                      >
                        <Plus size={15} />
                      </button>
                    </Tooltip>
                  </div>

                  <button
                    onClick={handleSend}
                    disabled={!hasText || isGenerating}
                    className={`
                      w-7 h-7 rounded-lg flex items-center justify-center transition-all duration-150
                      ${hasText && !isGenerating
                        ? 'bg-[var(--text)] text-[var(--surface-1)] hover:opacity-80 active:scale-95 border border-[var(--border)]'
                        : 'bg-[var(--surface-3)] text-[var(--muted)] cursor-not-allowed border border-[var(--border)]'}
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
            </div>
          </div>
        </div>

        {/* ── File picker modal ── */}
        {showFilePicker && (() => {
          const filteredProjectFiles = projectFiles.filter(file =>
            file.name.toLowerCase().includes(fileSearchQuery.toLowerCase())
          )
          return (
            <div
              className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/40 backdrop-blur-sm"
              onClick={() => { setShowFilePicker(false); setFileSearchQuery('') }}
            >
              <div
                className="w-full max-w-sm bg-[var(--surface-1)] rounded-2xl border border-[var(--border-strong)] shadow-2xl overflow-hidden flex flex-col max-h-[420px]"
                onClick={e => e.stopPropagation()}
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
                    onClick={() => { setShowFilePicker(false); setFileSearchQuery('') }}
                    className="text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-3)] p-1 rounded-md transition-colors"
                  >
                    <X size={14} />
                  </button>
                </div>

                {/* Search input */}
                {projectFiles.length > 0 && (
                  <div className="px-4 py-3 border-b border-[var(--border)] bg-[var(--surface-2)]">
                    <div className="relative">
                      <Search size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
                      <input
                        type="text"
                        placeholder="Search files by name..."
                        value={fileSearchQuery}
                        onChange={e => setFileSearchQuery(e.target.value)}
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
                      <p className="text-xs font-medium text-[var(--text)]">No project files available</p>
                      <p className="text-[11px] text-[var(--muted)] mt-1">Add documents to your binder first</p>
                    </div>
                  ) : filteredProjectFiles.length === 0 ? (
                    <div className="py-12 px-4 text-center">
                      <div className="w-10 h-10 rounded-full bg-[var(--surface-2)] flex items-center justify-center mx-auto mb-3 text-[var(--muted)]">
                        <Search size={16} />
                      </div>
                      <p className="text-xs font-medium text-[var(--text)]">No matches found</p>
                      <p className="text-[11px] text-[var(--muted)] mt-1">Try another search keyword</p>
                    </div>
                  ) : (
                    filteredProjectFiles.map(file => {
                      const isChapter = file.name.toLowerCase().includes('chapter') || file.name.toLowerCase().includes('ch ') || file.id.startsWith('file-ch')
                      const isOutline = file.name.toLowerCase().includes('outline') || file.name.toLowerCase().includes('plot')
                      const isCharacter = file.name.toLowerCase().includes('char') || file.name.toLowerCase().includes('profile')
                      
                      let label = 'DOC'
                      if (isOutline) label = 'PLAN'
                      else if (isCharacter) label = 'CHAR'
                      else if (isChapter) label = 'CHAP'

                      return (
                        <div
                          key={file.id}
                          onClick={() => { setAttachedFileId(file.id); setShowFilePicker(false); setFileSearchQuery('') }}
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
                            <ChevronRight size={12} className="text-[var(--muted)] opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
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
          onConfirm={() => { deleteChatSession(deleteConfirm.id); setDeleteConfirm(null) }}
        />
      </div>
    </>
  )
}

export default AIChatTab