import PropTypes from 'prop-types'
/**
 * StreamingMessage.jsx — refined inline edition
 *
 * - Process ladder is now inline (no card) — reads like part of the response
 * - Status snapshot is a subtle inline disclosure instead of a big card
 * - Markdown has cleaner typography, rhythm, and hierarchy
 * - Code blocks and inline code are lighter weight
 * - Overall visual clutter reduced: subtler avatar, quieter footer
 * - Icons swapped: Feather (assistant) / Brain (thinking) — no AI clichés
 * - User messages: attached file rendered as a separate chip above the text bubble
 */

import { useState, useEffect, useRef, memo, useCallback, useMemo } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import SyntaxHighlighter from 'react-syntax-highlighter/dist/esm/prism-light'
import javascript from 'react-syntax-highlighter/dist/esm/languages/prism/javascript'
import json from 'react-syntax-highlighter/dist/esm/languages/prism/json'
import python from 'react-syntax-highlighter/dist/esm/languages/prism/python'
import bash from 'react-syntax-highlighter/dist/esm/languages/prism/bash'
import markup from 'react-syntax-highlighter/dist/esm/languages/prism/markup'
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism'
import {
  Copy,
  Check,
  User,
  Feather,
  Brain,
  BookOpen,
  ChevronDown,
  Lock,
  Compass,
  Archive,
  FileText,
  RotateCcw,
  Pencil,
  Plus,
  FilePlus
} from 'lucide-react'
import { useStore } from '../../store/store'
import { useAIStore } from '../../store/aiStore'
import { extractDraftDetails, parseMessageArtifacts } from '../../utils/textUtils'
import BibleUpdateSummary from './BibleUpdateSummary'

for (const [name, grammar] of Object.entries({ javascript, json, python, bash, markup }))
  SyntaxHighlighter.registerLanguage(name, grammar)

/* ─── Parsing Helpers ─────────────────────────────────────────────────────── */

function stripRoboticHeaders(text) {
  if (!text) return ''

  let cleaned = text
  const patterns = [
    /^(?:\s*|#+\s*)*(?:\d+\.?\s*)?ACKNOWLEDGMENT(?:\s*[:-]*\s*)*\n+/gi,
    /^(?:\s*|#+\s*)*(?:\d+\.?\s*)?YOUR\s+RESPONSE(?:\s*[:-]*\s*)*\n+/gi,
    /\n+(?:\s*|#+\s*)*(?:\d+\.?\s*)?YOUR\s+RESPONSE(?:\s*[:-]*\s*)*\n+/gi,
    /\n+(?:\s*|#+\s*)*(?:\d+\.?\s*)?CONSEQUENCE(?:\s*FLAGS)?(?:\s*[:-]*\s*)*\n+/gi,
    /\n+(?:\s*|#+\s*)*(?:\d+\.?\s*)?STATUS\s+SNAPSHOT(?:\s*[:-]*\s*)*\n*/gi,
    /\s*\(\s*LOCKED\s*\)/gi,
    /\[\s*Suggested\s*\]\s*/gi,
    /\[\s*Yours\s*\]\s*/gi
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
  const sections = { locked: [], exploring: [], setAside: [] }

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

/* ─── User Message Parsing ────────────────────────────────────────────────── */
/**
 * Splits a user message into { fileName, prompt }.
 * The stored content looks like:
 *   [Attached File: name]\nFile Content:\n"""\n...\n"""\n\n<user prompt>
 * If there's no attachment, fileName is null and prompt is the raw content.
 */
function parseUserMessage(rawContent) {
  if (typeof rawContent !== 'string') {
    return { fileName: null, prompt: rawContent || '', attachmentHeader: '' }
  }

  const fileRegex = /^(\[Attached File: ([^\]]+)\]\nFile Content:\n"""[\s\S]*?"""\n\n)([\s\S]*)$/

  const match = rawContent.match(fileRegex)
  if (match) {
    return { attachmentHeader: match[1], fileName: match[2], prompt: match[3] }
  }

  // Attachment with no trailing prompt (edge case)
  const fileOnlyRegex = /^(\[Attached File: ([^\]]+)\]\nFile Content:\n"""[\s\S]*?"""\s*)$/
  const fileOnlyMatch = rawContent.match(fileOnlyRegex)
  if (fileOnlyMatch) {
    return { attachmentHeader: fileOnlyMatch[1] + '\n\n', fileName: fileOnlyMatch[2], prompt: '' }
  }

  return { attachmentHeader: '', fileName: null, prompt: rawContent }
}

/* ─── Status Snapshot — inline disclosure, no card ────────────────────────── */

const SnapshotSection = ({ icon: Icon, label, items, tone }) => {
  if (!items.length) return null
  const toneMap = {
    locked: 'text-emerald-600 dark:text-emerald-400',
    exploring: 'text-blue-600 dark:text-blue-400',
    setAside: 'text-neutral-500 dark:text-neutral-400'
  }
  const dotMap = {
    locked: 'bg-emerald-500',
    exploring: 'bg-blue-500',
    setAside: 'bg-neutral-400'
  }
  return (
    <div className="space-y-1">
      <div className={`flex items-center gap-1.5 ${toneMap[tone]}`}>
        <Icon size={10.5} className="stroke-[2.25]" />
        <span className="text-[9.5px] font-semibold uppercase tracking-[0.14em]">{label}</span>
      </div>
      <ul className="space-y-1 pl-0.5">
        {items.map((item, i) => (
          <li
            key={i}
            className="flex items-start gap-2 text-[12px] leading-relaxed text-[var(--muted)]"
          >
            <span className={`mt-[7px] shrink-0 h-1 w-1 rounded-full ${dotMap[tone]}`} />
            <span className={tone === 'setAside' ? 'italic' : ''}>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
SnapshotSection.propTypes = {
  icon: PropTypes.elementType,
  items: PropTypes.array,
  label: PropTypes.node,
  tone: PropTypes.string
}

const StatusSnapshotCard = memo(({ snapshot }) => {
  const [isOpen, setIsOpen] = useState(false)

  if (!snapshot) return null

  const totalItems = snapshot.locked.length + snapshot.exploring.length + snapshot.setAside.length
  if (totalItems === 0) return null

  return (
    <div className="mt-3 select-none">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--muted)] hover:text-[var(--text)] transition-colors group py-0.5"
      >
        <Archive size={11} className="opacity-60" />
        <span className="font-medium">Story sandbox</span>
        <span className="text-[var(--muted)]/70">·</span>
        <span className="text-[var(--muted)]/90">
          {totalItems} {totalItems === 1 ? 'item' : 'items'}
        </span>
        <ChevronDown
          size={11}
          className={`opacity-50 group-hover:opacity-100 transition-transform duration-200 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div className="mt-2.5 ml-[5px] pl-4 border-l border-[var(--border)]/60 space-y-3.5 py-1 animate-in fade-in duration-200">
          <SnapshotSection icon={Lock} label="Locked canon" items={snapshot.locked} tone="locked" />
          <SnapshotSection
            icon={Compass}
            label="Active explorations"
            items={snapshot.exploring}
            tone="exploring"
          />
          <SnapshotSection
            icon={Archive}
            label="Set aside"
            items={snapshot.setAside}
            tone="setAside"
          />
        </div>
      )}
    </div>
  )
})
StatusSnapshotCard.propTypes = {
  snapshot: PropTypes.object
}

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
  .msg-enter { animation: msgIn 0.2s ease-out both; }
  @keyframes bounce {
    0%, 100% { transform: translateY(0); }
    50%       { transform: translateY(-4px); }
  }
  .streaming-markdown p:last-child::after,
  .streaming-markdown li:last-child::after {
    content: '▍';
    display: inline-block;
    font-size: 0.9em;
    line-height: 1;
    margin-left: 3px;
    vertical-align: -1px;
    animation: cursorPulse 0.75s step-end infinite;
    color: var(--muted, #9b9b9b);
    opacity: 0.8;
  }
  @keyframes shimmerSlide {
    0%   { background-position: -200% 0; }
    100% { background-position:  200% 0; }
  }
  .shiny-shimmer-text {
    background: linear-gradient(
      90deg,
      rgba(150, 150, 165, 0.35) 0%,
      rgba(150, 150, 165, 0.45) 25%,
      var(--text) 50%,
      rgba(150, 150, 165, 0.45) 75%,
      rgba(150, 150, 165, 0.35) 100%
    );
    background-size: 200% 100%;
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    animation: shimmerSlide 2.4s cubic-bezier(0.4, 0, 0.2, 1) infinite;
    display: inline-block;
    font-weight: 500;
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
    <div className="relative group my-3.5 rounded-lg overflow-hidden border border-[var(--border)]/60 bg-[var(--surface-2)]/60">
      <div className="flex items-center justify-between px-3.5 py-1.5 border-b border-[var(--border)]/40">
        <span className="text-[10px] font-medium uppercase tracking-[0.16em] text-[var(--muted)]/75 font-mono">
          {language || 'code'}
        </span>
        <button
          onClick={() => {
            navigator.clipboard.writeText(value)
            setCopied(true)
            setTimeout(() => setCopied(false), 2000)
          }}
          className="p-1 hover:bg-[var(--surface-3)] rounded transition-colors opacity-0 group-hover:opacity-100"
          title="Copy code"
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
          padding: '0.9rem 1.1rem',
          fontSize: '12.5px',
          lineHeight: 1.65,
          background: 'transparent'
        }}
      >
        {value}
      </SyntaxHighlighter>
    </div>
  )
})
CodeBlock.propTypes = {
  language: PropTypes.string,
  value: PropTypes.oneOfType([PropTypes.string, PropTypes.number, PropTypes.object])
}

CodeBlock.displayName = 'CodeBlock'

/* ─── Settled Markdown — refined typography ───────────────────────────────── */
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
          <code className="px-1.5 py-[1px] rounded-[5px] bg-[var(--surface-2)] text-[var(--text)] font-mono text-[0.86em] border border-[var(--border)]/40">
            {children}
          </code>
        )
      },
      p: ({ children }) => (
        <p className="my-3 first:mt-0 last:mb-0 leading-[1.75] text-[13.5px]">{children}</p>
      ),
      h1: ({ children }) => (
        <h1 className="text-[17px] font-semibold mt-6 mb-3 first:mt-0 tracking-tight leading-snug">
          {children}
        </h1>
      ),
      h2: ({ children }) => (
        <h2 className="text-[15px] font-semibold mt-5 mb-2.5 first:mt-0 tracking-tight leading-snug">
          {children}
        </h2>
      ),
      h3: ({ children }) => (
        <h3 className="text-[13.5px] font-semibold mt-4 mb-2 first:mt-0 leading-snug">
          {children}
        </h3>
      ),
      h4: ({ children }) => (
        <h4 className="text-[13px] font-semibold mt-3.5 mb-1.5 first:mt-0 leading-snug">
          {children}
        </h4>
      ),
      ul: ({ children }) => (
        <ul className="my-3 pl-5 space-y-1.5 list-disc marker:text-[var(--muted)]/60">
          {children}
        </ul>
      ),
      ol: ({ children }) => (
        <ol className="my-3 pl-5 space-y-1.5 list-decimal marker:text-[var(--muted)]/60">
          {children}
        </ol>
      ),
      li: ({ children }) => <li className="leading-[1.7] pl-0.5">{children}</li>,
      blockquote: ({ children }) => (
        <blockquote className="my-3.5 border-l-2 border-[var(--border-strong)] pl-4 py-0.5 italic text-[var(--muted)]">
          {children}
        </blockquote>
      ),
      hr: () => <hr className="my-6 border-0 border-t border-[var(--border)]/60" />,
      a: ({ children, href }) => (
        <a
          href={href}
          target="_blank"
          rel="noreferrer"
          className="text-purple-600 dark:text-purple-400 hover:underline underline-offset-2 decoration-purple-500/40"
        >
          {children}
        </a>
      ),
      strong: ({ children }) => (
        <strong className="font-semibold text-[var(--text)]">{children}</strong>
      ),
      em: ({ children }) => <em className="italic">{children}</em>,
      table: ({ children }) => (
        <div className="my-3.5 overflow-x-auto border border-[var(--border)]/60 rounded-lg">
          <table className="w-full text-[12.5px] border-collapse">{children}</table>
        </div>
      ),
      thead: ({ children }) => <thead className="bg-[var(--surface-2)]/50">{children}</thead>,
      th: ({ children }) => (
        <th className="px-3 py-2 border-b border-[var(--border)]/50 font-medium text-left text-[10.5px] text-[var(--muted)] uppercase tracking-wider">
          {children}
        </th>
      ),
      td: ({ children }) => (
        <td className="px-3 py-2 border-b border-[var(--border)]/35 text-[var(--text)]">
          {children}
        </td>
      )
    }}
  >
    {content}
  </ReactMarkdown>
))
SettledMarkdown.propTypes = {
  content: PropTypes.oneOfType([PropTypes.string, PropTypes.number, PropTypes.object])
}

SettledMarkdown.displayName = 'SettledMarkdown'

/* ─── Helper to extract attached file name from history ───────────────────── */
function getAttachedFileName(msg, allMessages = []) {
  if (msg.attachedFileName) return msg.attachedFileName
  if (!allMessages || !allMessages.length) return null

  const idx = allMessages.findIndex((m) => m.id === msg.id)
  if (idx > 0) {
    const prevMsg = allMessages[idx - 1]
    if (prevMsg && prevMsg.role === 'user' && typeof prevMsg.content === 'string') {
      const match = prevMsg.content.match(/^\[Attached File:\s*([^\]]+)\]/i)
      if (match) return match[1]
    }
  }
  return null
}

/* ─── Inline Process Ladder (no card) ─────────────────────────────────────── */
const ClaudeProgressLadder = ({
  msg,
  isGenerating,
  hasContent,
  attachedFileName,
  activeStatus
}) => {
  const [isExpanded, setIsExpanded] = useState(!hasContent)
  const [prevHasContent, setPrevHasContent] = useState(hasContent)
  const startTimeRef = useRef(null)
  const [thoughtDuration, setThoughtDuration] = useState(msg.thoughtDuration || null)

  useEffect(() => {
    if (isGenerating && !hasContent) {
      if (!startTimeRef.current) startTimeRef.current = Date.now()
    } else if (hasContent && startTimeRef.current && !thoughtDuration) {
      const elapsed = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000))
      const frame = requestAnimationFrame(() => setThoughtDuration(elapsed))
      return () => cancelAnimationFrame(frame)
    }
  }, [isGenerating, hasContent, thoughtDuration, msg])

  if (hasContent !== prevHasContent) {
    setPrevHasContent(hasContent)
    if (hasContent && isExpanded) setIsExpanded(false)
  }

  const isReading =
    isGenerating &&
    !hasContent &&
    (activeStatus === 'building_context' ||
      activeStatus === 'connecting' ||
      activeStatus === 'routing')
  const isThinking = isGenerating && !hasContent && !isReading
  const durationText = thoughtDuration ? `${thoughtDuration}s` : null

  const isLive = isGenerating && !hasContent
  const label = isLive
    ? isReading && attachedFileName
      ? `Reading ${attachedFileName}…`
      : 'Thinking…'
    : durationText
      ? `Thought for ${durationText}`
      : 'Thought process'

  return (
    <div className="select-none">
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="inline-flex items-center gap-1.5 text-[12px] text-[var(--muted)] hover:text-[var(--text)] transition-colors group py-0.5 -ml-0.5"
        title={isExpanded ? 'Hide process' : 'View process'}
      >
        <Brain
          size={12}
          className={
            isLive
              ? 'text-purple-500 animate-pulse'
              : 'text-purple-500/70 group-hover:text-purple-500 transition-colors'
          }
        />
        <span className={isThinking ? 'shiny-shimmer-text' : 'font-medium'}>{label}</span>
        <ChevronDown
          size={11}
          className={`opacity-50 group-hover:opacity-100 transition-transform duration-200 ${
            isExpanded ? 'rotate-180' : ''
          }`}
        />
      </button>

      {isExpanded && (
        <div className="mt-2 ml-[5px] pl-4 border-l border-[var(--border)]/60 space-y-2 text-[12px] animate-in fade-in duration-200">
          {attachedFileName && (
            <div className="flex items-center gap-2 text-[var(--muted)]">
              <FileText size={11} className="shrink-0 opacity-60" />
              <span className="truncate">
                {isReading ? `Reading ${attachedFileName}…` : `Read ${attachedFileName}`}
              </span>
              {!isReading && (
                <Check size={11} strokeWidth={3} className="text-emerald-500/80 shrink-0 ml-auto" />
              )}
            </div>
          )}
          <div className="flex items-center gap-2">
            <span className={isThinking ? 'shiny-shimmer-text' : 'text-[var(--muted)]'}>
              {isThinking
                ? 'Thinking…'
                : hasContent
                  ? `Finished thinking${durationText ? ` (${durationText})` : ''}`
                  : 'Queued'}
            </span>
            {hasContent && !isThinking && (
              <Check size={11} strokeWidth={3} className="text-emerald-500/80 shrink-0 ml-auto" />
            )}
          </div>
        </div>
      )}
    </div>
  )
}
ClaudeProgressLadder.propTypes = {
  activeStatus: PropTypes.string,
  attachedFileName: PropTypes.string,
  hasContent: PropTypes.bool,
  isGenerating: PropTypes.bool,
  msg: PropTypes.object
}

/* ─── Chapter Artifact Card (Claude-style) ────────────────────────────────── */
const ChapterArtifactCard = memo(
  ({ artifact, isGenerating, onOpenInEditor, onCreateChapter, onApplyRewrite }) => {
    const [isExpanded, setIsExpanded] = useState(false)
    const [copied, setCopied] = useState(false)

    if (!artifact) return null

    const isStreaming = isGenerating && !artifact.isComplete

    const handleCopy = (e) => {
      e.stopPropagation()
      navigator.clipboard.writeText(artifact.prose)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }

    return (
      <div className="my-2.5 rounded-xl border border-purple-500/25 bg-purple-500/[0.04] dark:bg-purple-950/20 overflow-hidden shadow-sm transition-all hover:border-purple-500/40">
        <div className="flex items-center justify-between px-3.5 py-2.5 bg-purple-500/[0.08] dark:bg-purple-900/20 border-b border-purple-500/20">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-purple-500/20 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
              <BookOpen size={14} strokeWidth={2} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-xs text-[var(--text)] truncate block">
                  {artifact.title || 'Chapter Draft'}
                </span>
                {isStreaming ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-purple-600 dark:text-purple-400 bg-purple-500/10 px-1.5 py-0.5 rounded-md">
                    <span className="w-1.5 h-1.5 rounded-full bg-purple-500 animate-pulse" />
                    Streaming into document…
                  </span>
                ) : (
                  <span className="inline-flex items-center text-[10px] font-medium text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded-md">
                    Manuscript Chapter
                  </span>
                )}
              </div>
              <span className="text-[11px] text-[var(--muted)]">
                {artifact.wordCount.toLocaleString()} words • Separate Artifact
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenInEditor && (
              <button
                type="button"
                onClick={onOpenInEditor}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--accent)] text-white text-[11px] font-medium hover:opacity-90 active:scale-95 transition-all shadow-sm cursor-pointer"
                title="View document in editor"
              >
                <FileText size={11} strokeWidth={2} />
                <span>Open in Editor</span>
              </button>
            )}

            {!onOpenInEditor && onCreateChapter && (
              <button
                type="button"
                onClick={onCreateChapter}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--accent)] text-white text-[11px] font-medium hover:opacity-90 active:scale-95 transition-all shadow-sm cursor-pointer"
              >
                <Plus size={11} strokeWidth={2.5} />
                <span>Create Chapter</span>
              </button>
            )}

            {onApplyRewrite && (
              <button
                type="button"
                onClick={onApplyRewrite}
                className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] text-[11px] font-medium hover:bg-[var(--surface-3)] active:scale-95 transition-all cursor-pointer"
                title="Apply rewrite to existing chapter"
              >
                <Pencil size={11} />
                <span>Rewrite</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleCopy}
              className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-3)] transition-colors cursor-pointer"
              title="Copy pure chapter prose"
            >
              {copied ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
            </button>

            <button
              type="button"
              onClick={() => setIsExpanded(!isExpanded)}
              className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-3)] transition-colors cursor-pointer"
              title={isExpanded ? 'Collapse preview' : 'Expand preview'}
            >
              <ChevronDown
                size={12}
                className={`transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
              />
            </button>
          </div>
        </div>

        {isExpanded && (
          <div className="p-3.5 max-h-64 overflow-y-auto bg-[var(--surface-1)] text-xs text-[var(--text)] leading-relaxed border-t border-purple-500/15 animate-in fade-in duration-150 font-serif">
            <SettledMarkdown content={artifact.prose} />
          </div>
        )}
      </div>
    )
  }
)
ChapterArtifactCard.propTypes = {
  artifact: PropTypes.object,
  isGenerating: PropTypes.bool,
  onOpenInEditor: PropTypes.func,
  onCreateChapter: PropTypes.func,
  onApplyRewrite: PropTypes.func
}
ChapterArtifactCard.displayName = 'ChapterArtifactCard'

/* ─── AssistantBubbleContent ──────────────────────────────────────────────── */
const AssistantBubbleContent = memo(
  ({
    msg,
    isGenerating,
    allMessages = [],
    onOpenInEditor,
    onCreateChapter,
    onApplyRewrite
  }) => {
    const activeStatus = useAIStore((state) => state.activeStatus)
    const { text, snapshot } = cleanMessageContent(msg.content)
    const attachedFileName = getAttachedFileName(msg, allMessages)
    const hasReasoning = Boolean(msg.reasoning || activeStatus === 'reasoning')
    const hasContent = Boolean(text && text.trim().length > 0)

    const showLadder = isGenerating || hasReasoning || attachedFileName || msg.thoughtDuration

    // Separate model comments (preamble/postscript) from pure chapter prose
    const { preamble, postscript, hasArtifact, artifact } = useMemo(
      () => parseMessageArtifacts(text),
      [text]
    )

    return (
      <div className="flex flex-col gap-2">
        {showLadder && (
          <ClaudeProgressLadder
            msg={msg}
            isGenerating={isGenerating}
            hasContent={hasContent}
            attachedFileName={attachedFileName}
            activeStatus={activeStatus}
          />
        )}
        {hasContent && (
          <>
            {hasArtifact && artifact ? (
              <div className={isGenerating ? 'streaming-markdown' : 'settled-markdown'}>
                {preamble && <SettledMarkdown content={preamble} />}
                <ChapterArtifactCard
                  artifact={artifact}
                  isGenerating={isGenerating}
                  onOpenInEditor={onOpenInEditor}
                  onCreateChapter={onCreateChapter}
                  onApplyRewrite={onApplyRewrite}
                />
                {postscript && <SettledMarkdown content={postscript} />}
              </div>
            ) : (
              <div className={isGenerating ? 'streaming-markdown' : 'settled-markdown'}>
                <SettledMarkdown content={text} />
              </div>
            )}
          </>
        )}
        {snapshot && <StatusSnapshotCard snapshot={snapshot} />}
      </div>
    )
  }
)
AssistantBubbleContent.propTypes = {
  allMessages: PropTypes.array,
  isGenerating: PropTypes.bool,
  msg: PropTypes.object,
  onOpenInEditor: PropTypes.func,
  onCreateChapter: PropTypes.func,
  onApplyRewrite: PropTypes.func
}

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
CopyButton.propTypes = {
  text: PropTypes.string
}

CopyButton.displayName = 'CopyButton'

/* ─── Attached File Chip (user message) ───────────────────────────────────── */
const AttachedFileChip = memo(({ fileName }) => (
  <div className="inline-flex items-center gap-2.5 max-w-full pl-2 pr-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/70 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
    <div className="w-6 h-6 rounded-md bg-[var(--accent)]/10 text-[var(--accent)] flex items-center justify-center shrink-0">
      <FileText size={12} strokeWidth={2} />
    </div>
    <div className="flex flex-col min-w-0">
      <span className="text-[12px] font-medium text-[var(--text)] truncate leading-tight">
        {fileName}
      </span>
      <span className="text-[9.5px] text-[var(--muted)] leading-tight mt-[1px]">Attached file</span>
    </div>
  </div>
))
AttachedFileChip.propTypes = {
  fileName: PropTypes.string
}

AttachedFileChip.displayName = 'AttachedFileChip'

/* ─── User Message Bubble ─────────────────────────────────────────────────── */
const UserMessageBubble = memo(({ msg, isGenerating, onSend }) => {
  const [isEditing, setIsEditing] = useState(false)
  const { fileName, prompt, attachmentHeader } = useMemo(
    () => parseUserMessage(msg.content),
    [msg.content]
  )

  const [editText, setEditText] = useState(prompt)
  const textareaRef = useRef(null)

  useEffect(() => {
    setEditText(prompt)
  }, [prompt])

  useEffect(() => {
    if (isEditing && textareaRef.current) {
      textareaRef.current.focus()
      const len = textareaRef.current.value.length
      textareaRef.current.setSelectionRange(len, len)
      textareaRef.current.style.height = 'auto'
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 260)}px`
    }
  }, [isEditing])

  const handleEditChange = (e) => {
    setEditText(e.target.value)
    e.target.style.height = 'auto'
    e.target.style.height = `${Math.min(e.target.scrollHeight, 260)}px`
  }

  const handleCancel = () => {
    setEditText(prompt)
    setIsEditing(false)
  }

  const handleSaveAndSend = () => {
    const trimmed = editText.trim()
    if (!trimmed && !fileName) return
    const finalContent = attachmentHeader ? `${attachmentHeader}${trimmed}` : trimmed
    setIsEditing(false)
    if (onSend) {
      onSend(finalContent)
    }
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSaveAndSend()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      handleCancel()
    }
  }

  const hasPrompt = Boolean(prompt && prompt.trim().length > 0)
  const copyText = hasPrompt ? prompt : fileName ? `📎 ${fileName}` : ''

  return (
    <div className="flex gap-2.5 msg-enter flex-row-reverse w-full">
      <div className="shrink-0 w-6 h-6 rounded-md border border-[var(--border)] bg-[var(--surface-2)] flex items-center justify-center mt-0.5">
        <User size={11} className="text-[var(--muted)]" />
      </div>
      <div
        className={`flex flex-col gap-1.5 ${
          isEditing ? 'w-[85%]' : 'max-w-[76%]'
        } items-end min-w-0`}
      >
        {/* Attachment chip — sits above the text bubble, right-aligned */}
        {fileName && <AttachedFileChip fileName={fileName} />}

        {isEditing ? (
          <div className="w-full flex flex-col gap-2 p-3 rounded-2xl rounded-tr-md border bg-[var(--surface-1)] border-[var(--border-strong)] shadow-[0_2px_8px_rgba(0,0,0,0.06)]">
            <textarea
              ref={textareaRef}
              value={editText}
              onChange={handleEditChange}
              onKeyDown={handleKeyDown}
              rows={2}
              className="w-full text-[13.5px] leading-relaxed bg-transparent resize-none border-none outline-none text-[var(--text)] placeholder-[var(--muted)]"
              placeholder="Edit your message... (Enter to send, Shift+Enter for newline, Esc to cancel)"
            />
            <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-[var(--border)]">
              <button
                type="button"
                onClick={handleCancel}
                className="px-2.5 py-1 text-xs text-[var(--muted)] hover:text-[var(--text)] rounded hover:bg-[var(--surface-2)] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveAndSend}
                disabled={!editText.trim() && !fileName}
                className="px-3 py-1 text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 disabled:opacity-40 disabled:pointer-events-none rounded-lg shadow-sm transition-all cursor-pointer"
              >
                Send
              </button>
            </div>
          </div>
        ) : (
          <>
            {hasPrompt && (
              <div className="px-3.5 py-2.5 rounded-2xl rounded-tr-md border bg-[var(--surface-1)] border-[var(--border-strong)] shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
                <p className="text-[13.5px] leading-relaxed text-[var(--text)] whitespace-pre-wrap break-words m-0">
                  {prompt}
                </p>
              </div>
            )}

            {/* Footer: edit + copy + timestamp */}
            <div className="flex items-center gap-1.5 px-1">
              {onSend && (
                <button
                  type="button"
                  onClick={() => setIsEditing(true)}
                  disabled={isGenerating}
                  className="p-1 rounded hover:bg-[var(--surface-3)] text-[var(--muted)] hover:text-[var(--text)] transition-all active:scale-90 flex items-center justify-center disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                  title="Edit message"
                >
                  <Pencil size={11} />
                </button>
              )}
              <CopyButton text={copyText} />
              <span className="text-[10px] text-[var(--muted)]/80">
                {new Date(msg.timestamp).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit'
                })}
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  )
})
UserMessageBubble.propTypes = {
  isGenerating: PropTypes.bool,
  msg: PropTypes.object,
  onSend: PropTypes.func
}

UserMessageBubble.displayName = 'UserMessageBubble'

/* ─── StreamingBubble ─────────────────────────────────────────────────────── */
export const StreamingBubble = memo(({ msg, isGenerating, allMessages = [], msgIndex, onSend }) => {
  ensureCSS()

  const isUser = msg.role === 'user'
  const isBibleUpdate = msg.role === 'system' && msg.type === 'bible_update'

  const openManuscriptDraftModal = useAIStore((state) => state.openManuscriptDraftModal)

  const handleRetry = useCallback(() => {
    if (isGenerating || !onSend) return
    const myIdx =
      typeof msgIndex === 'number'
        ? msgIndex
        : allMessages.findIndex((m) => m === msg || (m.id && m.id === msg.id))
    const searchFrom = myIdx >= 0 ? myIdx - 1 : allMessages.length - 1
    for (let i = searchFrom; i >= 0; i--) {
      if (allMessages[i]?.role === 'user' && allMessages[i]?.content) {
        onSend(allMessages[i].content)
        break
      }
    }
  }, [isGenerating, onSend, msgIndex, allMessages, msg])

  const previousUserMessage = useMemo(() => {
    if (isUser || isBibleUpdate) return ''
    const myIdx =
      typeof msgIndex === 'number'
        ? msgIndex
        : allMessages.findIndex((m) => m === msg || (m.id && m.id === msg.id))
    const searchFrom = myIdx >= 0 ? myIdx - 1 : allMessages.length - 1
    for (let i = searchFrom; i >= 0; i--) {
      if (allMessages[i]?.role === 'user' && allMessages[i]?.content) {
        return allMessages[i].content
      }
    }
    return ''
  }, [isUser, isBibleUpdate, msgIndex, allMessages, msg])

  const draftDetails = useMemo(() => {
    if (isUser || isBibleUpdate || !msg.content) return null
    return extractDraftDetails(msg.content, previousUserMessage)
  }, [isUser, isBibleUpdate, msg.content, previousUserMessage])

  const handleOpenDraftModal = useCallback(
    (action = 'create') => {
      if (!openManuscriptDraftModal || !msg.content) return
      openManuscriptDraftModal({
        action,
        title: draftDetails?.suggestedTitle || 'New Chapter Draft',
        content: draftDetails?.cleanProse || cleanMessageContent(msg.content).text,
        wordCount: draftDetails?.wordCount || 0
      })
    },
    [openManuscriptDraftModal, msg.content, draftDetails]
  )

  const handleOpenInEditor = useCallback(() => {
    const items = useStore.getState().items
    const titleToFind = (draftDetails?.suggestedTitle || '').toLowerCase()
    const foundFile = Object.values(items || {}).find(
      (item) => item.type === 'file' && item.name?.toLowerCase() === titleToFind
    )
    if (foundFile) {
      useStore.getState().openTab(foundFile.id)
      useStore.getState().setActiveTab(foundFile.id)
    } else {
      handleOpenDraftModal('create')
    }
  }, [draftDetails, handleOpenDraftModal])

  // ── Bible update card ───────────────────────────────────────────────────
  if (isBibleUpdate) {
    return (
      <div className="flex gap-3 msg-enter">
        <div className="shrink-0 w-6 h-6 rounded-md border border-amber-200/50 dark:border-amber-800/30 bg-amber-50/70 dark:bg-amber-950/20 flex items-center justify-center mt-0.5">
          <BookOpen size={11} className="text-amber-500" />
        </div>
        <div className="flex-1 min-w-0">
          <BibleUpdateSummary patch={msg.patch} extractedIdea={msg.extractedIdea} />
        </div>
      </div>
    )
  }

  if (isUser) {
    return <UserMessageBubble msg={msg} isGenerating={isGenerating} onSend={onSend} />
  }

  return (
    <div className="flex gap-3 msg-enter flex-row">
      <div className="shrink-0 w-6 h-6 rounded-md bg-purple-50/80 dark:bg-purple-950/30 border border-purple-200/40 dark:border-purple-800/40 flex items-center justify-center mt-0.5">
        <Feather size={11} className="text-purple-600 dark:text-purple-400" />
      </div>

      <div className="flex-1 min-w-0 flex flex-col gap-2">
        <AssistantBubbleContent
          msg={msg}
          isGenerating={isGenerating}
          allMessages={allMessages}
          onOpenInEditor={handleOpenInEditor}
          onCreateChapter={() => handleOpenDraftModal('create')}
          onApplyRewrite={() => handleOpenDraftModal('rewrite')}
        />

        {/* ── Manuscript Draft Action Card (only if not already displayed as inline artifact) ── */}
        {!isGenerating && draftDetails?.isDraft && !draftDetails?.hasArtifact && (
          <div className="flex items-center justify-between p-3 rounded-xl bg-purple-500/[0.07] border border-purple-500/20 text-xs">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-6 h-6 rounded-lg bg-purple-500/15 flex items-center justify-center text-purple-600 dark:text-purple-400 shrink-0">
                <FileText size={13} strokeWidth={2} />
              </div>
              <div className="min-w-0">
                <span className="font-semibold text-[var(--text)] truncate block">
                  {draftDetails.suggestedTitle}
                </span>
                <span className="text-[10.5px] text-[var(--muted)]">
                  {draftDetails.wordCount.toLocaleString()} words • Manuscript Draft
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleOpenDraftModal('create')}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--accent)] text-white text-[11px] font-medium hover:opacity-90 active:scale-95 transition-all shadow-sm cursor-pointer"
              >
                <Plus size={11} strokeWidth={2.5} />
                <span>Create Chapter</span>
              </button>
              <button
                type="button"
                onClick={() => handleOpenDraftModal('rewrite')}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] text-[11px] font-medium hover:bg-[var(--surface-3)] active:scale-95 transition-all cursor-pointer"
                title="Apply rewrite to existing chapter"
              >
                <Pencil size={11} />
                <span>Apply Rewrite</span>
              </button>
            </div>
          </div>
        )}

        {!isGenerating && msg.content && (
          <div className="flex items-center gap-1.5 -ml-0.5">
            <CopyButton text={cleanMessageContent(msg.content).text} />
            <button
              type="button"
              onClick={() => handleOpenDraftModal('create')}
              className="p-1 rounded hover:bg-[var(--surface-3)] text-[var(--muted)] hover:text-[var(--text)] transition-all active:scale-90 flex items-center justify-center cursor-pointer"
              title="Save to Manuscript (Create file or rewrite)"
            >
              <FilePlus size={11} />
            </button>
            {onSend && (
              <button
                type="button"
                onClick={handleRetry}
                disabled={isGenerating}
                className="p-1 rounded hover:bg-[var(--surface-3)] text-[var(--muted)] hover:text-[var(--text)] transition-all active:scale-90 flex items-center justify-center disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                title="Retry response"
              >
                <RotateCcw size={11} />
              </button>
            )}
            <span className="text-[10px] text-[var(--muted)]/70">
              {new Date(msg.timestamp).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit'
              })}
            </span>
          </div>
        )}
      </div>
    </div>
  )
})
StreamingBubble.propTypes = {
  allMessages: PropTypes.array,
  isGenerating: PropTypes.bool,
  msg: PropTypes.object,
  msgIndex: PropTypes.number,
  onSend: PropTypes.func
}

StreamingBubble.displayName = 'StreamingBubble'
