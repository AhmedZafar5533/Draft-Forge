/**
 * StreamingMessage.jsx — ChatGPT-style layout edition
 *
 * Changes vs previous version:
 * - Assistant messages render without any bubble container (no border, no bg).
 *   Full width, flush with the column — exactly like ChatGPT.
 * - User messages keep their pill/bubble styling.
 * - All three streaming fixes (word stagger, settle overlay, stable callback) retained.
 */

import { useState, memo, useCallback } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism'
import {
  Copy,
  Check,
  User,
  Sparkles,
  Wand2,
  BookOpen,
  ChevronDown,
  Lock,
  Compass,
  Archive
} from 'lucide-react'
import { useAIStore } from '../../store/aiStore'
import BibleUpdateSummary from './BibleUpdateSummary'

/* ─── Parsing Helpers ──────────────────────────────────────────────────────── */

function stripRoboticHeaders(text) {
  if (!text) return ''

  let cleaned = text
  const patterns = [
    /^(?:\s*|#+\s*)*(?:\d+\.?\s*)?ACKNOWLEDGMENT(?:\s*[:\-]*\s*)*\n+/gi,
    /^(?:\s*|#+\s*)*(?:\d+\.?\s*)?YOUR\s+RESPONSE(?:\s*[:\-]*\s*)*\n+/gi,
    /\n+(?:\s*|#+\s*)*(?:\d+\.?\s*)?YOUR\s+RESPONSE(?:\s*[:\-]*\s*)*\n+/gi,
    /\n+(?:\s*|#+\s*)*(?:\d+\.?\s*)?CONSEQUENCE(?:\s*FLAGS)?(?:\s*[:\-]*\s*)*\n+/gi,
    /\n+(?:\s*|#+\s*)*(?:\d+\.?\s*)?STATUS\s+SNAPSHOT(?:\s*[:\-]*\s*)*\n*/gi
  ]

  for (const pattern of patterns) {
    cleaned = cleaned.replace(pattern, (match) => {
      return match.startsWith('\n') ? '\n\n' : ''
    })
  }

  cleaned = cleaned.replace(/\n{3,}/g, '\n\n')
  return cleaned.trim()
}

function cleanMessageContent(content) {
  if (!content) return { text: '', snapshot: null }

  const startIdx = content.indexOf('┌')
  if (startIdx === -1) {
    return { text: stripRoboticHeaders(content), snapshot: null }
  }

  const textBefore = content.substring(0, startIdx).trim()
  const boxText = content.substring(startIdx)

  const endIdx = boxText.indexOf('┘')
  if (endIdx === -1) {
    // Box is currently streaming/incomplete, just return the text before it
    return { text: stripRoboticHeaders(textBefore), snapshot: null }
  }

  const completeBox = boxText.substring(0, endIdx + 1)
  const textAfter = boxText.substring(endIdx + 1).trim()
  const cleanText = (textBefore + '\n' + textAfter).trim()

  const lines = completeBox
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('│'))
    .map((l) => l.replace(/^│|│$/g, '').trim())

  let currentSection = null
  const sections = {
    locked: [],
    exploring: [],
    setAside: []
  }

  for (const line of lines) {
    if (line.includes('🔒 LOCKED')) {
      currentSection = 'locked'
      continue
    } else if (line.includes('🧪 EXPLORING')) {
      currentSection = 'exploring'
      continue
    } else if (line.includes('💭 SET ASIDE')) {
      currentSection = 'setAside'
      continue
    }

    if (currentSection && line) {
      const lower = line.toLowerCase()
      if (
        lower === 'nothing locked yet' ||
        lower === 'nothing active yet' ||
        lower === 'nothing set aside yet'
      ) {
        continue
      }
      sections[currentSection].push(line)
    }
  }

  const hasData =
    sections.locked.length > 0 || sections.exploring.length > 0 || sections.setAside.length > 0

  return {
    text: stripRoboticHeaders(cleanText),
    snapshot: hasData ? sections : null
  }
}

/* ─── Status Snapshot Card ─────────────────────────────────────────────────── */

const StatusSnapshotCard = memo(({ snapshot }) => {
  const [isOpen, setIsOpen] = useState(false)

  if (!snapshot) return null

  const totalItems = snapshot.locked.length + snapshot.exploring.length + snapshot.setAside.length
  if (totalItems === 0) return null

  return (
    <div className="mt-3 border border-[var(--border)] rounded-xl bg-[var(--surface-2)]/60 dark:bg-neutral-900/10 overflow-hidden max-w-md transition-all duration-200 shadow-sm hover:shadow-md">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-3)]/40 dark:hover:bg-neutral-800/20 transition-all select-none cursor-pointer outline-none"
      >
        <span className="flex items-center gap-2 font-sans tracking-wide">
          <span className="flex h-1.5 w-1.5 relative">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-blue-500"></span>
          </span>
          <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
            Story Sandbox Snapshot
          </span>
          <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-[var(--surface-3)] dark:bg-neutral-800 text-[var(--muted)]">
            {totalItems} {totalItems === 1 ? 'item' : 'items'}
          </span>
        </span>
        <ChevronDown
          size={13}
          className={`text-[var(--muted)] transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {isOpen && (
        <div className="px-3.5 pb-4 pt-1.5 border-t border-[var(--border)]/40 dark:border-neutral-800/40 bg-[var(--surface-1)]/40 dark:bg-neutral-950/5 space-y-3.5 animate-in fade-in duration-200">
          {/* Locked */}
          {snapshot.locked.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                <Lock size={11} className="stroke-[2.5]" />
                <span className="text-[9.5px] font-bold uppercase tracking-widest">
                  Locked Canon (Story Bible)
                </span>
              </div>
              <div className="grid gap-1 pl-4.5">
                {snapshot.locked.map((item, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-1.5 text-[11.5px] text-[var(--text)] leading-relaxed"
                  >
                    <span className="text-emerald-500/80 mt-1.5 shrink-0 h-1 w-1 rounded-full bg-emerald-500"></span>
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Exploring */}
          {snapshot.exploring.length > 0 && (
            <div className="space-y-1.5 pt-1 border-t border-[var(--border)]/20 dark:border-neutral-800/10">
              <div className="flex items-center gap-1.5 text-blue-600 dark:text-blue-400">
                <Compass size={11} className="stroke-[2.5]" />
                <span className="text-[9.5px] font-bold uppercase tracking-widest">
                  Active Explorations (Draft)
                </span>
              </div>
              <div className="grid gap-1 pl-4.5">
                {snapshot.exploring.map((item, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-1.5 text-[11.5px] text-[var(--text)] leading-relaxed"
                  >
                    <span className="text-blue-500/80 mt-1.5 shrink-0 h-1 w-1 rounded-full bg-blue-500"></span>
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Set Aside */}
          {snapshot.setAside.length > 0 && (
            <div className="space-y-1.5 pt-1.5 border-t border-[var(--border)]/20 dark:border-neutral-800/10">
              <div className="flex items-center gap-1.5 text-neutral-500 dark:text-neutral-400">
                <Archive size={11} className="stroke-[2]" />
                <span className="text-[9.5px] font-bold uppercase tracking-widest">
                  Set Aside (Archive)
                </span>
              </div>
              <div className="grid gap-1 pl-4.5">
                {snapshot.setAside.map((item, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-1.5 text-[11.5px] text-[var(--muted)] leading-relaxed"
                  >
                    <span className="text-neutral-400/80 mt-1.5 shrink-0 h-1 w-1 rounded-full bg-neutral-400"></span>
                    <span className="italic">{item}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
})

StatusSnapshotCard.displayName = 'StatusSnapshotCard'

/* ─── Styles ──────────────────────────────────────────────────────────────── */

const CSS = `
  @keyframes cursorPulse {
    0%, 100% { opacity: 1; }
    50%       { opacity: 0; }
  }
  @keyframes msgIn {
    from { opacity: 0; transform: translateY(5px); }
    to   { opacity: 1; transform: translateY(0); }
  }
  .msg-enter { animation: msgIn 0.18s ease-out both; }
  @keyframes bounce {
    0%, 100% { transform: translateY(0); }
    50%       { transform: translateY(-4px); }
  }
  .streaming-markdown p:last-child::after,
  .streaming-markdown li:last-child::after {
    content: '▋';
    display: inline-block;
    font-size: 0.85em;
    margin-left: 2px;
    vertical-align: baseline;
    animation: cursorPulse 0.7s step-end infinite;
    color: var(--muted, #9b9b9b);
  }
`
let cssInjected = false
function ensureCSS() {
  if (cssInjected || typeof document === 'undefined') return
  const el = document.createElement('style')
  el.textContent = CSS
  document.head.appendChild(el)
  cssInjected = true
}

/* ─── Code Block ──────────────────────────────────────────────────────────── */
const CodeBlock = memo(({ language, value }) => {
  const [copied, setCopied] = useState(false)
  return (
    <div className="relative group my-3 rounded-lg overflow-hidden border border-[var(--border)] bg-[var(--surface-2)]">
      <div className="flex items-center justify-between px-4 py-1.5 border-b border-[var(--border)]">
        <span className="text-[10px] font-medium uppercase tracking-widest text-[var(--muted)]">
          {language || 'code'}
        </span>
        <button
          onClick={() => {
            navigator.clipboard.writeText(value)
            setCopied(true)
            setTimeout(() => setCopied(false), 2000)
          }}
          className="p-1 hover:bg-[var(--surface-3)] rounded transition-colors opacity-0 group-hover:opacity-100"
        >
          {copied ? (
            <Check size={11} className="text-emerald-500" />
          ) : (
            <Copy size={11} className="text-[var(--muted)]" />
          )}
        </button>
      </div>
      <SyntaxHighlighter
        language={language || 'text'}
        style={vscDarkPlus}
        customStyle={{
          margin: 0,
          padding: '0.875rem 1rem',
          fontSize: '12.5px',
          background: 'transparent'
        }}
      >
        {value}
      </SyntaxHighlighter>
    </div>
  )
})
CodeBlock.displayName = 'CodeBlock'

/* ─── Settled Markdown ────────────────────────────────────────────────────── */
const SettledMarkdown = memo(({ content }) => (
  <ReactMarkdown
    remarkPlugins={[remarkGfm]}
    components={{
      code({ inline, className, children }) {
        const match = /language-(\w+)/.exec(className || '')
        const value = String(children).replace(/\n$/, '')
        return !inline ? (
          <CodeBlock language={match?.[1]} value={value} />
        ) : (
          <code className="px-1.5 py-0.5 rounded bg-[var(--surface-3)] text-[var(--text)] font-mono text-xs">
            {children}
          </code>
        )
      },
      p: ({ children }) => <p className="mb-3 last:mb-0 leading-relaxed">{children}</p>,
      h1: ({ children }) => (
        <h1 className="text-base font-medium mb-3 mt-5 first:mt-0">{children}</h1>
      ),
      h2: ({ children }) => (
        <h2 className="text-sm font-medium mb-2 mt-4 first:mt-0">{children}</h2>
      ),
      h3: ({ children }) => (
        <h3 className="text-sm font-medium mb-2 mt-3 first:mt-0">{children}</h3>
      ),
      ul: ({ children }) => <ul className="list-disc pl-5 mb-3 space-y-1">{children}</ul>,
      ol: ({ children }) => <ol className="list-decimal pl-5 mb-3 space-y-1">{children}</ol>,
      li: ({ children }) => <li className="mb-0.5">{children}</li>,
      blockquote: ({ children }) => (
        <blockquote className="border-l-2 border-[var(--border-strong)] pl-4 italic text-[var(--muted)] mb-3">
          {children}
        </blockquote>
      ),
      table: ({ children }) => (
        <div className="overflow-x-auto mb-3 border border-[var(--border)] rounded-lg">
          <table className="w-full text-sm border-collapse">{children}</table>
        </div>
      ),
      th: ({ children }) => (
        <th className="px-3 py-2 border-b border-[var(--border)] bg-[var(--surface-2)] font-medium text-left text-xs text-[var(--muted)] uppercase tracking-wide">
          {children}
        </th>
      ),
      td: ({ children }) => (
        <td className="px-3 py-2 border-b border-[var(--border)] text-sm">{children}</td>
      )
    }}
  >
    {content}
  </ReactMarkdown>
))
SettledMarkdown.displayName = 'SettledMarkdown'

/* ─── Typing Dots ─────────────────────────────────────────────────────────── */
const STATUS_LABELS = {
  connecting: 'Connecting to assistant...',
  routing: 'Routing your message...',
  building_context: 'Building context...',
  reasoning: 'Analyzing memory & creative context...',
  streaming: 'Drafting response...'
}

const TypingDots = ({ status }) => {
  const statusText = STATUS_LABELS[status] || 'Connecting to assistant...'

  return (
    <div className="flex flex-col gap-2 py-1 select-none animate-in fade-in duration-200">
      <div className="flex gap-1 items-center h-3">
        {[0, 150, 300].map((d) => (
          <div
            key={d}
            className="w-1.5 h-1.5 rounded-full bg-[var(--muted)] opacity-60"
            style={{
              animation: 'bounce 1s ease-in-out infinite',
              animationDelay: `${d}ms`
            }}
          />
        ))}
      </div>
      <span className="text-[11px] font-medium text-[var(--muted)] tracking-wide animate-pulse">
        {statusText}
      </span>
    </div>
  )
}

/* ─── Thinking Block ──────────────────────────────────────────────────────── */
const ThinkingBlock = ({ reasoning, isGenerating, hasContent }) => {
  const [isExpanded, setIsExpanded] = useState(!hasContent)
  const [hasInteracted, setHasInteracted] = useState(false)
  const [prevHasContent, setPrevHasContent] = useState(hasContent)

  if (hasContent !== prevHasContent) {
    setPrevHasContent(hasContent)
    if (hasContent && !hasInteracted && isExpanded) {
      setIsExpanded(false)
    }
  }

  if (!reasoning) return null

  return (
    <div className="mb-3 border-l-2 border-[var(--border-strong)] pl-3 text-xs text-[var(--muted)]">
      <button
        onClick={() => {
          setIsExpanded(!isExpanded)
          setHasInteracted(true)
        }}
        className="flex items-center gap-1.5 font-medium hover:text-[var(--text)] transition-colors select-none cursor-pointer outline-none mb-1.5"
      >
        <Sparkles
          size={11}
          className={isGenerating && !hasContent ? 'animate-pulse text-amber-500' : ''}
        />
        <span>{isGenerating && !hasContent ? 'Thinking...' : 'Thought Process'}</span>
        <ChevronDown
          size={12}
          className={`transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
        />
      </button>
      {isExpanded && (
        <div className="whitespace-pre-wrap font-mono leading-relaxed bg-[var(--surface-2)]/40 dark:bg-neutral-900/10 p-2.5 rounded-lg border border-[var(--border)]/40 mt-1 max-h-60 overflow-y-auto">
          {reasoning}
        </div>
      )}
    </div>
  )
}

/* ─── AssistantBubbleContent ──────────────────────────────────────────────── */
const AssistantBubbleContent = memo(({ msg, isGenerating }) => {
  const activeStatus = useAIStore((state) => state.activeStatus)

  if (isGenerating && !msg.content && !msg.reasoning) {
    return <TypingDots status={activeStatus} />
  }

  const { text, snapshot } = cleanMessageContent(msg.content)

  return (
    <div className="flex flex-col gap-1.5">
      {msg.reasoning && (
        <ThinkingBlock reasoning={msg.reasoning} isGenerating={isGenerating} hasContent={!!text} />
      )}
      <div className={isGenerating ? 'streaming-markdown' : 'settled-markdown'}>
        <SettledMarkdown content={text} />
      </div>
      {snapshot && <StatusSnapshotCard snapshot={snapshot} />}
    </div>
  )
})

AssistantBubbleContent.displayName = 'AssistantBubbleContent'

/* ─── Copy Button ─────────────────────────────────────────────────────────── */
const CopyButton = memo(({ text }) => {
  const [copied, setCopied] = useState(false)
  const handleCopy = useCallback(
    (e) => {
      e.stopPropagation()
      navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    },
    [text]
  )

  return (
    <button
      onClick={handleCopy}
      className="p-1 rounded hover:bg-[var(--surface-3)] text-[var(--muted)] hover:text-[var(--text)] transition-all active:scale-90 flex items-center justify-center"
      title="Copy to clipboard"
    >
      {copied ? <Check size={11} className="text-emerald-500" /> : <Copy size={11} />}
    </button>
  )
})
CopyButton.displayName = 'CopyButton'

/* ─── StreamingBubble ─────────────────────────────────────────────────────── */
export const StreamingBubble = memo(({ msg, isGenerating }) => {
  ensureCSS()

  const isUser = msg.role === 'user'
  const isBibleUpdate = msg.role === 'system' && msg.type === 'bible_update'

  // ── Bible update card ───────────────────────────────────────────────────
  if (isBibleUpdate) {
    return (
      <div className="flex gap-3 msg-enter">
        <div className="shrink-0 w-6 h-6 rounded-md border border-amber-200/60 dark:border-amber-800/30 bg-amber-50 dark:bg-amber-950/20 flex items-center justify-center mt-0.5">
          <BookOpen size={11} className="text-amber-500" />
        </div>
        <div className="flex-1 min-w-0">
          <BibleUpdateSummary patch={msg.patch} extractedIdea={msg.extractedIdea} />
        </div>
      </div>
    )
  }

  if (isUser) {
    // Parse and clean up attached file content from user display if present
    let displayContent = msg.content
    const fileRegex = /^\[Attached File: ([^\]]+)\]\nFile Content:\n"""[\s\S]*?"""\n\n([\s\S]*)$/
    const match = displayContent.match(fileRegex)
    if (match) {
      const fileName = match[1]
      const userPrompt = match[2]
      displayContent = `📎 ${fileName}\n\n${userPrompt}`
    }

    // User: right-aligned pill bubble
    return (
      <div className="flex gap-2.5 msg-enter flex-row-reverse">
        <div className="shrink-0 w-6 h-6 rounded-md border border-[var(--border)] bg-[var(--surface-2)] flex items-center justify-center mt-0.5">
          <User size={11} className="text-[var(--muted)]" />
        </div>
        <div className="flex flex-col gap-1 max-w-[76%] items-end">
          <div className="px-3.5 py-2.5 rounded-xl rounded-tr-sm border bg-[var(--surface-1)] border-[var(--border-strong)]">
            <p className="text-[13.5px] leading-relaxed text-[var(--text)] whitespace-pre-wrap break-words m-0">
              {displayContent}
            </p>
          </div>
          <div className="flex items-center gap-1.5 px-1">
            <span className="text-[10px] text-[var(--muted)]">
              {new Date(msg.timestamp).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit'
              })}
            </span>
            <CopyButton text={displayContent} />
          </div>
        </div>
      </div>
    )
  }

  // Assistant: full-width, no container — ChatGPT style
  return (
    <div className="flex gap-3 msg-enter flex-row">
      {/* Avatar */}
      <div className="shrink-0 w-6 h-6 rounded-md bg-purple-50 dark:bg-purple-950/40 border border-purple-200/50 dark:border-purple-800/50 flex items-center justify-center mt-0.5">
        <Wand2 size={11} className="text-purple-600 dark:text-purple-400" />
      </div>

      {/* Content: full width, no box */}
      <div className="flex-1 min-w-0 flex flex-col gap-1">
        <div className="text-[13.5px] text-[var(--text)]">
          <AssistantBubbleContent msg={msg} isGenerating={isGenerating} />
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] text-[var(--muted)]">
            {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
          {!isGenerating && msg.content && (
            <CopyButton text={cleanMessageContent(msg.content).text} />
          )}
        </div>
      </div>
    </div>
  )
})

StreamingBubble.displayName = 'StreamingBubble'
