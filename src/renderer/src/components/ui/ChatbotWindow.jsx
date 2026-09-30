import PropTypes from 'prop-types'
import { useState, useRef, useEffect } from 'react'
import { X, Send, Bot, User, MessageSquare, Trash2, Sparkles } from 'lucide-react'

import { useAIStore } from '../../store/aiStore'

const StreamingText = ({ text, onComplete }) => {
  const [displayedText, setDisplayedText] = useState('')
  const [currentIndex, setCurrentIndex] = useState(0)

  useEffect(() => {
    if (currentIndex < text.length) {
      const timeout = setTimeout(() => {
        setDisplayedText((prev) => prev + text[currentIndex])
        setCurrentIndex((prev) => prev + 1)
      }, 15) // Adjust speed here
      return () => clearTimeout(timeout)
    } else if (onComplete) {
      onComplete()
    }
  }, [currentIndex, text, onComplete])

  return (
    <span className="inline-block">
      {displayedText}
      {currentIndex < text.length && (
        <span className="inline-block w-1 h-4 ml-0.5 bg-indigo-500 animate-pulse align-middle" />
      )}
    </span>
  )
}
StreamingText.propTypes = {
  onComplete: PropTypes.func,
  text: PropTypes.string
}

const ChatbotWindow = () => {
  const { isChatOpen, closeChat, chatSessions, activeChatId, addChatMessage, deleteChatSession } =
    useAIStore()

  const currentSession = chatSessions[activeChatId] || { messages: [] }
  const chatMessages = currentSession.messages

  const clearChat = () => {
    if (activeChatId && activeChatId !== 'new') {
      deleteChatSession(activeChatId)
    }
  }

  const [inputValue, setInputValue] = useState('')
  const [isTyping, setIsTyping] = useState(false)
  const messagesEndRef = useRef(null)

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  useEffect(() => {
    scrollToBottom()
  }, [chatMessages, isTyping])

  if (!isChatOpen) return null

  const handleSend = () => {
    if (!inputValue.trim()) return

    const userMessage = { role: 'user', content: inputValue }
    addChatMessage(userMessage)
    setInputValue('')

    // Simulate bot typing
    setIsTyping(true)
    setTimeout(() => {
      setIsTyping(false)
      addChatMessage({
        role: 'assistant',
        content:
          "I'm currently in frontend-only mode, but I can definitely see your vision! This expanded view gives us so much more room to brainstorm. Once the backend is integrated, I'll be able to help you build complex plots, develop deep characters, and even analyze your writing style with precision.",
        isStreaming: true // Mark as streaming for the animation
      })
    }, 1000)
  }

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 md:p-12 lg:p-20">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-sm transition-opacity duration-500"
        onClick={closeChat}
        style={{ animation: 'fadeIn 0.5s ease-out' }}
      />

      {/* Main Window */}
      <div
        className="relative flex flex-col w-full h-full max-w-6xl overflow-hidden rounded-3xl shadow-2xl border border-[var(--color-notion-border)] dark:border-[var(--color-notion-dark-border)] backdrop-blur-2xl bg-[var(--color-notion-bg)]/95 dark:bg-[var(--color-notion-dark-bg)]/95"
        style={{
          animation: 'chatWindowLargeIn 0.6s cubic-bezier(0.16, 1, 0.3, 1)'
        }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-8 py-5 border-b border-[var(--color-notion-border)] dark:border-[var(--color-notion-dark-border)] bg-[var(--color-notion-bg)]/50 dark:bg-[var(--color-notion-dark-bg)]/50">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-500 flex items-center justify-center shadow-xl shadow-indigo-500/20">
              <Sparkles size={24} className="text-white" />
            </div>
            <div>
              <h3
                className="text-lg font-bold tracking-tight"
                style={{ color: 'var(--color-notion-text)' }}
              >
                Writing Intelligence Assistant
              </h3>
              <div className="flex items-center gap-2 mt-1">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <p
                  className="text-xs opacity-60 font-medium"
                  style={{ color: 'var(--color-notion-text)' }}
                >
                  System Ready • Advanced Mode
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={clearChat}
              className="flex items-center gap-2 px-4 py-2 rounded-xl hover:bg-red-500/10 text-red-500/60 hover:text-red-500 transition-all duration-200 text-sm font-medium"
            >
              <Trash2 size={16} />
              Clear Session
            </button>
            <div className="w-px h-6 bg-[var(--color-notion-border)] mx-2" />
            <button
              onClick={closeChat}
              className="p-2.5 rounded-xl hover:bg-[var(--color-notion-hover)] dark:hover:bg-[var(--color-notion-dark-hover)] transition-all duration-200 group"
            >
              <X size={20} className="opacity-50 group-hover:opacity-100" />
            </button>
          </div>
        </div>

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto px-8 py-10 space-y-8 scroll-smooth custom-scrollbar">
          {chatMessages.map((msg, idx) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              style={{ animation: `messageIn 0.5s ease-out ${idx * 0.05}s both` }}
            >
              <div
                className={`flex gap-5 max-w-[80%] ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}
              >
                <div
                  className={`
                  shrink-0 w-11 h-11 rounded-2xl flex items-center justify-center shadow-lg
                  ${
                    msg.role === 'user'
                      ? 'bg-[var(--color-notion-bg)] dark:bg-[var(--color-notion-dark-bg)] border border-[var(--color-notion-border)]'
                      : 'bg-indigo-600 text-white shadow-indigo-500/20'
                  }
                `}
                >
                  {msg.role === 'user' ? <User size={20} /> : <Bot size={20} />}
                </div>
                <div
                  className={`
                  relative px-6 py-4 rounded-[2rem] text-[15px] leading-relaxed shadow-sm
                  ${
                    msg.role === 'user'
                      ? 'bg-indigo-600 text-white rounded-tr-none'
                      : 'bg-[var(--color-notion-hover)]/30 dark:bg-[var(--color-notion-dark-hover)]/30 rounded-tl-none border border-[var(--color-notion-border)]/50'
                  }
                `}
                >
                  {msg.role === 'assistant' && msg.isStreaming ? (
                    <StreamingText text={msg.content} />
                  ) : (
                    msg.content
                  )}

                  <div
                    className={`absolute top-full mt-2 text-[10px] opacity-30 font-mono ${msg.role === 'user' ? 'right-2' : 'left-2'}`}
                  >
                    {new Date(msg.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit'
                    })}
                  </div>
                </div>
              </div>
            </div>
          ))}
          {isTyping && (
            <div className="flex justify-start" style={{ animation: 'messageIn 0.3s ease-out' }}>
              <div className="flex gap-5">
                <div className="shrink-0 w-11 h-11 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-lg shadow-indigo-500/20">
                  <Bot size={20} />
                </div>
                <div className="bg-[var(--color-notion-hover)]/30 dark:bg-[var(--color-notion-dark-hover)]/30 px-6 py-4 rounded-[2rem] rounded-tl-none border border-[var(--color-notion-border)]/50">
                  <div className="flex gap-1.5 items-center h-5">
                    <div
                      className="w-2 h-2 rounded-full bg-indigo-500 animate-bounce"
                      style={{ animationDelay: '0ms' }}
                    />
                    <div
                      className="w-2 h-2 rounded-full bg-indigo-500 animate-bounce"
                      style={{ animationDelay: '200ms' }}
                    />
                    <div
                      className="w-2 h-2 rounded-full bg-indigo-500 animate-bounce"
                      style={{ animationDelay: '400ms' }}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Area */}
        <div className="p-8 bg-gradient-to-t from-[var(--color-notion-bg)] via-[var(--color-notion-bg)] to-transparent">
          <div className="max-w-4xl mx-auto relative group">
            <textarea
              rows="2"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={handleKeyPress}
              placeholder="Message your Writing AI..."
              className="
                w-full pl-6 pr-20 py-5 rounded-[1.5rem]
                bg-[var(--color-notion-hover)]/50 dark:bg-[var(--color-notion-dark-hover)]/50
                border-2 border-[var(--color-notion-border)] dark:border-[var(--color-notion-dark-border)]
                focus:border-indigo-500 dark:focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10
                text-base placeholder:opacity-40 outline-none
                resize-none transition-all duration-300 shadow-inner
              "
            />
            <button
              onClick={handleSend}
              disabled={!inputValue.trim()}
              className={`
                absolute right-4 bottom-4 p-3.5 rounded-2xl
                ${
                  inputValue.trim()
                    ? 'bg-indigo-600 text-white shadow-xl shadow-indigo-500/30 hover:scale-105 active:scale-95'
                    : 'bg-stone-200 dark:bg-stone-800 text-stone-400 opacity-50 cursor-not-allowed'
                }
                transition-all duration-300
              `}
            >
              <Send size={22} strokeWidth={2.5} />
            </button>
          </div>
          <div className="flex items-center justify-center mt-4 gap-6 opacity-40">
            <div className="flex items-center gap-2 text-[11px] font-medium tracking-wide uppercase">
              <MessageSquare size={12} />
              <span>Context Aware</span>
            </div>
            <div className="w-1 h-1 rounded-full bg-stone-500" />
            <div className="flex items-center gap-2 text-[11px] font-medium tracking-wide uppercase">
              <Sparkles size={12} />
              <span>Creative Suite</span>
            </div>
            <div className="w-1 h-1 rounded-full bg-stone-500" />
            <div className="text-[11px] font-bold">CTRL + ENTER TO SEND</div>
          </div>
        </div>
      </div>

      <style>{`
        @keyframes chatWindowLargeIn {
          from { opacity: 0; transform: scale(0.9) translateY(30px); filter: blur(10px); }
          to { opacity: 1; transform: scale(1) translateY(0); filter: blur(0); }
        }
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes messageIn {
          from { opacity: 0; transform: translateY(20px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .custom-scrollbar::-webkit-scrollbar {
          width: 6px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(129, 140, 248, 0.2);
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: rgba(129, 140, 248, 0.4);
        }
      `}</style>
    </div>
  )
}

export default ChatbotWindow
