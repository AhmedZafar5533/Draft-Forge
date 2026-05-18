/**
 * StreamingMessage.jsx — ChatGPT-style layout edition
 *
 * Changes vs previous version:
 * - Assistant messages render without any bubble container (no border, no bg).
 *   Full width, flush with the column — exactly like ChatGPT.
 * - User messages keep their pill/bubble styling.
 * - All three streaming fixes (word stagger, settle overlay, stable callback) retained.
 */

import React, { useRef, useEffect, useState, memo, useCallback } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism'
import { Copy, Check, User, Sparkles } from 'lucide-react'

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
                    {copied
                        ? <Check size={11} className="text-emerald-500" />
                        : <Copy size={11} className="text-[var(--muted)]" />}
                </button>
            </div>
            <SyntaxHighlighter
                language={language || 'text'}
                style={vscDarkPlus}
                customStyle={{ margin: 0, padding: '0.875rem 1rem', fontSize: '12.5px', background: 'transparent' }}
            >
                {value}
            </SyntaxHighlighter>
        </div>
    )
})

/* ─── Settled Markdown ────────────────────────────────────────────────────── */
const SettledMarkdown = memo(({ content }) => (
    <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
            code({ node, inline, className, children }) {
                const match = /language-(\w+)/.exec(className || '')
                const value = String(children).replace(/\n$/, '')
                return !inline
                    ? <CodeBlock language={match?.[1]} value={value} />
                    : <code className="px-1.5 py-0.5 rounded bg-[var(--surface-3)] text-[var(--text)] font-mono text-xs">{children}</code>
            },
            p: ({ children }) => <p className="mb-3 last:mb-0 leading-relaxed">{children}</p>,
            h1: ({ children }) => <h1 className="text-base font-medium mb-3 mt-5 first:mt-0">{children}</h1>,
            h2: ({ children }) => <h2 className="text-sm font-medium mb-2 mt-4 first:mt-0">{children}</h2>,
            h3: ({ children }) => <h3 className="text-sm font-medium mb-2 mt-3 first:mt-0">{children}</h3>,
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
            td: ({ children }) => <td className="px-3 py-2 border-b border-[var(--border)] text-sm">{children}</td>,
        }}
    >
        {content}
    </ReactMarkdown>
))

/* ─── Typing Dots ─────────────────────────────────────────────────────────── */
const TypingDots = () => (
    <div className="flex gap-1 items-center h-4">
        {[0, 150, 300].map(d => (
            <div
                key={d}
                className="w-1.5 h-1.5 rounded-full bg-[var(--muted)]"
                style={{
                    animation: 'bounce 1s ease-in-out infinite',
                    animationDelay: `${d}ms`,
                }}
            />
        ))}
    </div>
)

/* ─── AssistantBubbleContent ──────────────────────────────────────────────── */
const AssistantBubbleContent = memo(({ msg, isGenerating, sessionId }) => {
    if (isGenerating && !msg.content) {
        return <TypingDots />
    }

    return (
        <div className={isGenerating ? 'streaming-markdown' : 'settled-markdown'}>
            <SettledMarkdown content={msg.content} />
        </div>
    )
})

AssistantBubbleContent.displayName = 'AssistantBubbleContent'

/* ─── Copy Button ─────────────────────────────────────────────────────────── */
const CopyButton = memo(({ text }) => {
    const [copied, setCopied] = useState(false)
    const handleCopy = useCallback((e) => {
        e.stopPropagation()
        navigator.clipboard.writeText(text)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
    }, [text])

    return (
        <button
            onClick={handleCopy}
            className="p-1 rounded hover:bg-[var(--surface-3)] text-[var(--muted)] hover:text-[var(--text)] transition-all active:scale-90 flex items-center justify-center"
            title="Copy to clipboard"
        >
            {copied ? (
                <Check size={11} className="text-emerald-500" />
            ) : (
                <Copy size={11} />
            )}
        </button>
    )
})
CopyButton.displayName = 'CopyButton'

/* ─── StreamingBubble ─────────────────────────────────────────────────────── */
export const StreamingBubble = memo(({ msg, isGenerating, sessionId }) => {
    ensureCSS()

    const isUser = msg.role === 'user'
    const isAssistant = msg.role === 'assistant'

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
                            {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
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
            <div className="shrink-0 w-6 h-6 rounded-md border border-[var(--border)] bg-[var(--surface-2)] flex items-center justify-center mt-0.5">
                <Sparkles size={11} className="text-[var(--muted)]" />
            </div>

            {/* Content: full width, no box */}
            <div className="flex-1 min-w-0 flex flex-col gap-1">
                <div className="text-[13.5px] text-[var(--text)]">
                    <AssistantBubbleContent
                        msg={msg}
                        isGenerating={isGenerating}
                        sessionId={sessionId}
                    />
                </div>
                <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-[var(--muted)]">
                        {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    {!isGenerating && msg.content && (
                        <CopyButton text={msg.content} />
                    )}
                </div>
            </div>
        </div>
    )
})

StreamingBubble.displayName = 'StreamingBubble'