import React, { useState, useRef, useEffect } from 'react'
import {
  Plus,
  Send,
  Bot,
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
  Copy,
  Check,
  PenLine
} from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
import { vscDarkPlus, tomorrow } from 'react-syntax-highlighter/dist/esm/styles/prism'
import { useStore } from '../../store/store'
import { useAIStore } from '../../store/aiStore'
import Tooltip from '../ui/Tooltip'

const CodeBlock = ({ language, value }) => {
  const [copied, setCopied] = useState(false)

  const handleCopy = () => {
    navigator.clipboard.writeText(value)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="relative group my-4 rounded-lg overflow-hidden border border-[var(--color-notion-border)] shadow-sm">
      <div className="flex items-center justify-between px-4 py-1.5 bg-[var(--color-notion-sidebar)] border-b border-[var(--color-notion-border)]">
        <span className="text-[10px] font-bold uppercase tracking-wider opacity-40">{language || 'code'}</span>
        <button
          onClick={handleCopy}
          className="p-1 hover:bg-[var(--color-notion-hover)] rounded-md transition-colors opacity-0 group-hover:opacity-100"
        >
          {copied ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} className="opacity-40" />}
        </button>
      </div>
      <SyntaxHighlighter
        language={language || 'text'}
        style={vscDarkPlus}
        customStyle={{
          margin: 0,
          padding: '1rem',
          fontSize: '13px',
          background: 'transparent',
        }}
      >
        {value}
      </SyntaxHighlighter>
    </div>
  )
}

const MarkdownContent = ({ content, role }) => {
  return (
    <div className={`markdown-body ${role === 'user' ? 'text-white' : 'text-[var(--color-notion-text)]'} font-serif`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          code({ node, inline, className, children, ...props }) {
            const match = /language-(\w+)/.exec(className || '')
            const language = match ? match[1] : ''
            const value = String(children).replace(/\n$/, '')

            return !inline ? (
              <CodeBlock language={language} value={value} />
            ) : (
              <code className="px-1.5 py-0.5 rounded bg-[var(--color-notion-hover)]/50 text-[var(--color-notion-active)] font-mono text-xs" {...props}>
                {children}
              </code>
            )
          },
          p: ({ children }) => <p className="mb-4 last:mb-0 leading-relaxed">{children}</p>,
          h1: ({ children }) => <h1 className="text-xl font-bold mb-4 mt-6 first:mt-0">{children}</h1>,
          h2: ({ children }) => <h2 className="text-lg font-bold mb-3 mt-5 first:mt-0">{children}</h2>,
          h3: ({ children }) => <h3 className="text-base font-bold mb-2 mt-4 first:mt-0">{children}</h3>,
          ul: ({ children }) => <ul className="list-disc pl-6 mb-4 space-y-1">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal pl-6 mb-4 space-y-1">{children}</ol>,
          li: ({ children }) => <li className="mb-1">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="border-l-4 border-[var(--color-notion-border)] pl-4 py-1 italic opacity-80 mb-4">
              {children}
            </blockquote>
          ),
          table: ({ children }) => (
            <div className="overflow-x-auto mb-4 border border-[var(--color-notion-border)] rounded-lg">
              <table className="w-full text-sm text-left border-collapse">{children}</table>
            </div>
          ),
          th: ({ children }) => <th className="px-4 py-2 border-b border-[var(--color-notion-border)] bg-[var(--color-notion-sidebar)] font-bold">{children}</th>,
          td: ({ children }) => <td className="px-4 py-2 border-b border-[var(--color-notion-border)]">{children}</td>,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  )
}

const DeleteConfirmationModal = ({ isOpen, onConfirm, onCancel, title }) => {
  if (!isOpen) return null
  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-6 bg-black/40 backdrop-blur-[4px] animate-in fade-in" onClick={onCancel}>
      <div
        className="w-full max-w-sm bg-[var(--color-notion-bg)] rounded-xl shadow-2xl border border-[var(--color-notion-border)] overflow-hidden animate-in zoom-in-95"
        onClick={e => e.stopPropagation()}
      >
        <div className="p-6 text-center">
          <div className="w-12 h-12 rounded-full bg-red-500/10 text-red-500 flex items-center justify-center mx-auto mb-4">
            <Trash2 size={24} />
          </div>
          <h3 className="text-base font-bold mb-2">Delete Conversation?</h3>
          <p className="text-xs text-[var(--color-notion-text-dim)] leading-relaxed mb-6">
            Are you sure you want to delete <span className="font-semibold text-[var(--color-notion-text)]">"{title}"</span>? This action cannot be undone.
          </p>
          <div className="flex items-center gap-3">
            <button
              onClick={onCancel}
              className="flex-1 px-4 py-2 rounded-lg border border-[var(--color-notion-border)] text-xs font-medium hover:bg-[var(--color-notion-hover)] transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={onConfirm}
              className="flex-1 px-4 py-2 rounded-lg bg-red-500 text-white text-xs font-medium hover:bg-red-600 transition-colors shadow-sm"
            >
              Delete
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

const WelcomeScreen = ({ onStart }) => {
  const suggestions = [
    { title: "Review my plot", desc: "Check for holes in my story arc", icon: <Sparkles size={16} /> },
    { title: "Expand this scene", desc: "Add more sensory details and depth", icon: <PenLine size={16} /> },
    { title: "Character development", desc: "Help me flesh out my protagonist", icon: <User size={16} /> },
    { title: "Fix pacing issues", desc: "Identify where the story drags", icon: <Clock size={16} /> }
  ]

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-8 text-center animate-in fade-in zoom-in-95 duration-500">
      <div className="w-20 h-20 rounded-2xl bg-[var(--color-notion-active)]/10 text-[var(--color-notion-active)] flex items-center justify-center mb-6 shadow-inner relative overflow-hidden group">
        <Sparkles size={40} className="relative z-10 group-hover:scale-110 transition-transform duration-500" />
        <div className="absolute inset-0 bg-gradient-to-br from-transparent to-[var(--color-notion-active)]/5" />
      </div>

      <h2 className="text-2xl font-bold mb-2 tracking-tight">Your AI Writing Partner</h2>
      <p className="text-sm text-[var(--color-notion-text-dim)] max-w-md mb-10 leading-relaxed font-serif">
        Ready to help you brainstorm, draft, and refine your masterpiece. Ask anything or try a suggestion below.
      </p>

      <div className="grid grid-cols-2 gap-4 max-w-2xl w-full">
        {suggestions.map((item, i) => (
          <button
            key={i}
            onClick={() => onStart(item.title)}
            className="flex flex-col items-start p-4 rounded-xl border border-[var(--color-notion-border)] bg-[var(--color-notion-sidebar)] hover:bg-[var(--color-notion-hover)] hover:border-[var(--color-notion-active)]/30 transition-all duration-200 text-left group"
          >
            <div className="w-8 h-8 rounded-lg bg-[var(--color-notion-bg)] text-[var(--color-notion-text-dim)] group-hover:text-[var(--color-notion-active)] flex items-center justify-center mb-3 transition-colors">
              {item.icon}
            </div>
            <h4 className="text-sm font-bold mb-1">{item.title}</h4>
            <p className="text-[11px] opacity-40 line-clamp-1">{item.desc}</p>
          </button>
        ))}
      </div>
    </div>
  )
}

const AIChatTab = () => {
  const {
    chatSessions,
    activeChatId,
    setActiveChat,
    addChatMessage,
    createNewChat,
    deleteChatSession,
    items
  } = useStore()

  const { sendMessage, isGenerating } = useAIStore()

  const [showFilePicker, setShowFilePicker] = useState(false)
  const [attachedFileId, setAttachedFileId] = useState(null)
  const [inputValue, setInputValue] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [deleteConfirm, setDeleteConfirm] = useState(null) // session object to delete
  const messagesEndRef = useRef(null)

  const activeSession = chatSessions[activeChatId] || Object.values(chatSessions)[0]

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  useEffect(() => {
    scrollToBottom()
  }, [activeSession?.messages, isGenerating])

  const handleSend = async (customValue) => {
    const finalValue = typeof customValue === 'string' ? customValue : inputValue
    if ((!finalValue.trim() && !attachedFileId) || isGenerating) return

    let content = finalValue
    if (attachedFileId) {
      const fileName = items[attachedFileId]?.name || 'Unknown File'
      content = `[Attached File: ${fileName}]\n\n${content}`
    }

    const userMessage = { id: Date.now(), role: 'user', content, timestamp: Date.now() }
    addChatMessage(userMessage)
    setInputValue('')
    setAttachedFileId(null)

    try {
      const currentMessages = [...activeSession.messages, userMessage]
      await sendMessage(activeChatId, currentMessages)
    } catch (err) {
      // Error handled by store
    }
  }

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const sessions = Object.values(chatSessions).sort((a, b) => b.id === 'default' ? -1 : 1)
  const filteredSessions = sessions.filter(s =>
    s.title.toLowerCase().includes(searchQuery.toLowerCase())
  )

  return (
    <div className="flex h-full bg-[var(--color-notion-bg)] dark:bg-[var(--color-notion-dark-bg)] overflow-hidden font-sans text-[var(--color-notion-text)]">
      {/* Sessions Sidebar */}
      <div className="w-72 border-r border-[var(--color-notion-border)] flex flex-col bg-[var(--color-notion-sidebar)]">
        <div className="p-4 shrink-0">
          <Tooltip title="Start New Chat" description="Alt+N" position="right">
            <button
              onClick={createNewChat}
              className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-md bg-[var(--color-notion-bg)] border border-[var(--color-notion-border)] hover:bg-[var(--color-notion-hover)] text-[var(--color-notion-text)] shadow-sm transition-all duration-200 font-medium text-xs group"
            >
              <Plus size={14} className="group-hover:rotate-90 transition-transform duration-300" />
              New Conversation
            </button>
          </Tooltip>

          <div className="mt-4 relative">
            <Search size={12} className="absolute left-3 top-1/2 -translate-y-1/2 opacity-30" />
            <input
              type="text"
              placeholder="Search history..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-4 py-1.5 bg-[var(--color-notion-bg)] border border-[var(--color-notion-border)] rounded-md text-xs outline-none focus:border-[var(--color-notion-active)] transition-all"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-2 pb-4 space-y-0.5 custom-scrollbar">
          <div className="px-3 py-2 flex items-center gap-2 opacity-40">
            <History size={10} />
            <span className="text-[9px] font-bold uppercase tracking-wider">History</span>
          </div>

          {filteredSessions.map((session) => (
            <div
              key={session.id}
              onClick={() => setActiveChat(session.id)}
              className={`
                group relative flex items-center gap-2.5 px-3 py-2 rounded-md cursor-pointer transition-all duration-150
                ${activeChatId === session.id
                  ? 'bg-[var(--color-notion-hover)] text-[var(--color-notion-text)] font-medium shadow-sm'
                  : 'hover:bg-[var(--color-notion-hover)]/60 text-[var(--color-notion-text-dim)] hover:text-[var(--color-notion-text)]'}
              `}
            >
              <MessageSquare size={13} className="shrink-0 opacity-40" />
              <div className="flex-1 min-w-0">
                <h4 className="text-[12px] truncate leading-tight">
                  {session.title}
                </h4>
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  setDeleteConfirm(session)
                }}
                className="opacity-0 group-hover:opacity-40 hover:!opacity-100 p-1 rounded-md hover:bg-red-500/10 hover:text-red-500 transition-all"
              >
                <Trash2 size={11} />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col min-w-0 bg-[var(--color-notion-bg)]">
        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-6 py-8 space-y-8 custom-scrollbar bg-[var(--color-notion-bg)] flex flex-col">
          {activeSession?.messages.length === 0 ? (
            <WelcomeScreen onStart={(val) => handleSend(val)} />
          ) : (
            activeSession?.messages.map((msg, idx) => (
              <div
                key={msg.id || idx}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div className={`flex gap-4 max-w-[90%] ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}>
                  <div className={`
                    shrink-0 w-8 h-8 rounded-lg flex items-center justify-center border
                    ${msg.role === 'user'
                      ? 'bg-[var(--color-notion-bg)] border-[var(--color-notion-border)] text-[var(--color-notion-text-dim)]'
                      : 'bg-[var(--color-notion-hover)] border-transparent text-[var(--color-notion-active)]'}
                  `}>
                    {msg.role === 'user' ? <User size={14} /> : <Bot size={14} />}
                  </div>
                  <div className={`
                    relative px-5 py-3.5 rounded-2xl text-[14px] leading-relaxed shadow-sm
                    ${msg.role === 'user'
                      ? 'bg-[var(--color-notion-active)] text-white rounded-tr-none'
                      : 'bg-[var(--color-notion-hover)]/30 border border-[var(--color-notion-border)] rounded-tl-none text-[var(--color-notion-text)]'}
                  `}>
                    {msg.role === 'assistant' && msg.content === '' && isGenerating ? (
                      <div className="flex gap-1 items-center h-5">
                        <div className="w-1.5 h-1.5 rounded-full bg-[var(--color-notion-active)] animate-bounce" style={{ animationDelay: '0ms' }} />
                        <div className="w-1.5 h-1.5 rounded-full bg-[var(--color-notion-active)] animate-bounce" style={{ animationDelay: '200ms' }} />
                        <div className="w-1.5 h-1.5 rounded-full bg-[var(--color-notion-active)] animate-bounce" style={{ animationDelay: '400ms' }} />
                      </div>
                    ) : (
                      <MarkdownContent content={msg.content} role={msg.role} />
                    )}
                    <div className={`absolute top-full mt-1.5 text-[9px] opacity-30 font-medium ${msg.role === 'user' ? 'right-1' : 'left-1'}`}>
                      {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Area */}
        <div className="p-6 border-t border-[var(--color-notion-border)] bg-[var(--color-notion-bg)] shrink-0">
          <div className="max-w-4xl mx-auto relative group">

            {/* Attached File Preview */}
            {attachedFileId && (
              <div className="absolute -top-10 left-0 flex items-center gap-2 px-2.5 py-1 bg-[var(--color-notion-hover)] border border-[var(--color-notion-border)] rounded-md text-[11px] font-medium text-[var(--color-notion-text)] animate-in fade-in slide-in-from-bottom-2">
                <File size={12} className="opacity-60" />
                <span className="truncate max-w-[200px]">{items[attachedFileId]?.name}</span>
                <button
                  onClick={() => setAttachedFileId(null)}
                  className="ml-1.5 p-0.5 hover:bg-stone-300 dark:hover:bg-stone-700 rounded-sm transition-colors"
                >
                  <X size={10} />
                </button>
              </div>
            )}

            <div className="relative">
              <textarea
                rows="1"
                value={inputValue}
                onChange={(e) => {
                  setInputValue(e.target.value)
                  e.target.style.height = 'auto'
                  e.target.style.height = Math.min(e.target.scrollHeight, 200) + 'px'
                }}
                onKeyDown={handleKeyPress}
                placeholder="Ask your assistant anything..."
                className="
                  w-full pl-4 pr-24 py-3 rounded-xl
                  bg-[var(--color-notion-bg)]
                  border border-[var(--color-notion-border)]
                  focus:border-[var(--color-notion-active)] focus:ring-2 focus:ring-[var(--color-notion-active)]/5
                  text-sm placeholder:opacity-40 outline-none
                  resize-none transition-all duration-200 shadow-sm
                "
                style={{ minHeight: '48px' }}
              />

              <div className="absolute right-2 bottom-2 flex items-center gap-1.5">
                <Tooltip title="Attach File" description="Images or Documents" position="top">
                  <button
                    onClick={() => setShowFilePicker(true)}
                    className={`
                      p-2 rounded-lg transition-all duration-200
                      ${attachedFileId
                        ? 'bg-[var(--color-notion-hover)] text-[var(--color-notion-active)]'
                        : 'hover:bg-[var(--color-notion-hover)] text-[var(--color-notion-text-dim)] opacity-60 hover:opacity-100'}
                    `}
                  >
                    <Paperclip size={16} />
                  </button>
                </Tooltip>

                <button
                  onClick={handleSend}
                  disabled={(!inputValue.trim() && !attachedFileId) || isGenerating}
                  className={`
                    p-2 rounded-lg
                    ${((inputValue.trim() || attachedFileId) && !isGenerating)
                      ? 'bg-[var(--color-notion-active)] text-white shadow-sm hover:brightness-110 active:scale-95'
                      : 'bg-stone-100 dark:bg-stone-800 text-stone-300 cursor-not-allowed'}
                    transition-all duration-200
                  `}
                >
                  <Send size={16} strokeWidth={2.5} />
                </button>
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-center gap-6 opacity-30 text-[10px] font-medium">
            <div className="flex items-center gap-1.5">
              <MessageCircle size={10} />
              <span>HISTORY ACTIVE</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Sparkles size={10} />
              <span>FULL CONTEXT</span>
            </div>
            <div className="italic uppercase">Shift + Enter for new line</div>
          </div>
        </div>
      </div>

      {/* File Picker Modal */}
      {showFilePicker && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/20 backdrop-blur-[2px] animate-in fade-in"
          onClick={() => setShowFilePicker(false)}
        >
          <div
            className="w-full max-w-sm bg-[var(--color-notion-bg)] rounded-xl shadow-2xl border border-[var(--color-notion-border)] overflow-hidden animate-in zoom-in-95"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[var(--color-notion-border)] flex items-center justify-between bg-[var(--color-notion-sidebar)]">
              <h3 className="text-xs font-bold uppercase tracking-wider opacity-60">Attach Project File</h3>
              <button onClick={() => setShowFilePicker(false)} className="opacity-40 hover:opacity-100 p-1 rounded-md hover:bg-[var(--color-notion-hover)]"><X size={14} /></button>
            </div>

            <div className="p-2 max-h-[300px] overflow-y-auto custom-scrollbar">
              {Object.values(items)
                .filter(item => item.type === 'file' && item.id !== 'ai-chat')
                .map(file => (
                  <div
                    key={file.id}
                    onClick={() => {
                      setAttachedFileId(file.id)
                      setShowFilePicker(false)
                    }}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-[var(--color-notion-hover)] cursor-pointer transition-colors group"
                  >
                    <div className="shrink-0 p-1.5 rounded-md bg-[var(--color-notion-hover)] text-[var(--color-notion-active)]">
                      <File size={13} />
                    </div>
                    <span className="text-[13px] font-medium flex-1 truncate">{file.name}</span>
                    <ChevronRight size={12} className="opacity-0 group-hover:opacity-40" />
                  </div>
                ))
              }
              {Object.values(items).filter(item => item.type === 'file' && item.id !== 'ai-chat').length === 0 && (
                <div className="py-8 text-center opacity-40 italic text-xs">No project files available</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <DeleteConfirmationModal
        isOpen={!!deleteConfirm}
        title={deleteConfirm?.title}
        onCancel={() => setDeleteConfirm(null)}
        onConfirm={() => {
          deleteChatSession(deleteConfirm.id)
          setDeleteConfirm(null)
        }}
      />

      <style>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 4px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: var(--color-notion-border);
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: var(--color-notion-active);
          opacity: 0.5;
        }
        .markdown-body pre {
          background: #1e1e1e !important;
          border-radius: 0.5rem;
        }
      `}</style>
    </div>
  )
}

export default AIChatTab
