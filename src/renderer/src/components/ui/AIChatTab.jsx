import { needsOpeningRuleDiscovery, ruleDiscoverySummary } from '../../utils/ruleDiscovery'
import ChatSettings from './ChatSettings'
import { runReviewedStoryAnalysis, runStoryAnalysis } from '../../utils/storyAnalysis'
import StoryRulesChatMessage from './StoryRulesChatMessage'
import { useProjectStore } from '../../store/projectStore'
import { memoryPreferences } from '../../utils/storyContext'
import ProjectMemoryPanel from './ProjectMemoryPanel'
import ChapterOutlineCard from './ChapterOutlineCard'
import PropTypes from 'prop-types'
import { aiRequest } from '../../utils/aiRequest'
import { flushPendingSaves } from '../../utils/pendingSaves'
import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import {
  Plus,
  User,
  MessageSquare,
  Trash2,
  Feather,
  History,
  ChevronRight,
  ChevronDown,
  Search,
  Paperclip,
  File,
  X,
  PanelRight,
  ArrowUp,
  ScanSearch
} from 'lucide-react'
import { useStore } from '../../store/store'
import { useAIStore } from '../../store/aiStore'
import Tooltip from '../ui/Tooltip'
import { StreamingBubble } from './StreamingMessage'
import BibleDiffModal from './BibleDiffModal'
import ManuscriptDraftModal from '../modals/ManuscriptDraftModal'
import { getOrderedManuscriptFiles, extractPlainText } from '../../utils/textUtils'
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
            <span className="font-medium text-[var(--text)]">&quot;{title}&quot;</span> will be
            permanently removed. This action cannot be undone.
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
DeleteModal.propTypes = {
  isOpen: PropTypes.bool,
  onCancel: PropTypes.func,
  onConfirm: PropTypes.func,
  title: PropTypes.string
}

/* ─── Group messages into conversation turns ─────────────────────── */
/**
 * A "turn" is: one user message + any subsequent assistant/system messages
 * until the next user message. This is what a single tick on the rail
 * represents, and what the hover side card previews.
 */
function groupIntoTurns(messages = []) {
  const turns = []
  let current = null
  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i]
    if (msg.role === 'user') {
      if (current) turns.push(current)
      current = {
        user: {
          msg,
          index: i
        },
        responses: []
      }
    } else if (current) {
      current.responses.push({
        msg,
        index: i
      })
    } else {
      // Orphan assistant message with no preceding user (e.g. first system message)
      current = {
        user: null,
        responses: [
          {
            msg,
            index: i
          }
        ]
      }
    }
  }
  if (current) turns.push(current)
  return turns
}

/* ─── Chapter Result Summary View ──────────────────────────────── */
const ChapterResultView = ({ result, isError }) => {
  const [showRaw, setShowRaw] = useState(false)
  if (isError) {
    return (
      <div className="mt-2 p-2.5 rounded bg-rose-500/10 border border-rose-500/20 text-rose-500 text-[11.5px]">
        {result}
      </div>
    )
  }
  let parsed = null
  try {
    parsed = typeof result === 'string' ? JSON.parse(result) : result
  } catch {
    parsed = null
  }
  if (!parsed || typeof parsed !== 'object') {
    return (
      <pre className="mt-2 text-[11px] text-[var(--muted)] whitespace-pre-wrap font-sans">
        {result}
      </pre>
    )
  }
  const contradictions = parsed.contradictions || []
  const newChars = Object.keys(parsed.new_entities?.characters || {})
  const updatedChars = Object.keys(parsed.entity_updates?.characters || {})
  const events = parsed.timeline_events || []
  return (
    <div className="mt-2 space-y-2 text-[11.5px] leading-relaxed">
      {/* Contradictions summary badge bar */}
      <div className="flex flex-wrap items-center gap-1.5">
        {contradictions.length === 0 ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-medium text-[10.5px]">
            ✓ No Contradictions
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 font-medium text-[10.5px]">
            ⚠️ {contradictions.length}{' '}
            {contradictions.length === 1 ? 'Contradiction' : 'Contradictions'}
          </span>
        )}
        {newChars.length > 0 && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-medium text-[10.5px]">
            +{newChars.length} New {newChars.length === 1 ? 'Character' : 'Characters'}
          </span>
        )}
        {events.length > 0 && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--surface-3)] text-[var(--muted)] text-[10.5px]">
            {events.length} {events.length === 1 ? 'Event' : 'Events'}
          </span>
        )}
      </div>

      {/* Contradiction details if any */}
      {contradictions.length > 0 && (
        <div className="space-y-1.5 pt-1">
          {contradictions.map((c, idx) => (
            <div
              key={idx}
              className="p-2 rounded bg-[var(--surface-2)] border border-[var(--border)] text-[11px] space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--text)]">
                  {c.entity || 'Continuity Issue'}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono uppercase ${c.severity === 'critical' ? 'bg-rose-500/20 text-rose-500' : c.severity === 'warning' ? 'bg-amber-500/20 text-amber-500' : 'bg-blue-500/20 text-blue-500'}`}
                >
                  {c.severity || 'note'}
                </span>
              </div>
              {c.established_fact && (
                <div className="text-[var(--muted)]">
                  <strong className="text-[var(--text)]/80">Established:</strong>{' '}
                  {c.established_fact}
                </div>
              )}
              {c.chapter_evidence && (
                <div className="text-[var(--muted)]">
                  <strong className="text-[var(--text)]/80">In Chapter:</strong>{' '}
                  {c.chapter_evidence}
                </div>
              )}
              {c.suggested_fix && (
                <div className="text-emerald-600 dark:text-emerald-400">
                  <strong>Fix:</strong> {c.suggested_fix}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Entities & Events summary */}
      {(newChars.length > 0 || updatedChars.length > 0) && (
        <div className="text-[11px] text-[var(--muted)] pt-0.5 space-y-0.5">
          {newChars.length > 0 && (
            <div>
              <span className="text-[var(--text)] font-medium">Introduced:</span>{' '}
              {newChars.join(', ')}
            </div>
          )}
          {updatedChars.length > 0 && (
            <div>
              <span className="text-[var(--text)] font-medium">Updated:</span>{' '}
              {updatedChars.join(', ')}
            </div>
          )}
        </div>
      )}

      {/* Toggle raw JSON */}
      <div className="pt-1">
        <button
          onClick={() => setShowRaw(!showRaw)}
          className="text-[10px] text-[var(--muted)] hover:text-[var(--text)] underline cursor-pointer"
        >
          {showRaw ? 'Hide Raw JSON' : 'View Raw JSON'}
        </button>
        {showRaw && (
          <pre className="mt-1.5 p-2 rounded bg-[var(--surface-3)] text-[10px] overflow-x-auto font-mono text-[var(--muted)]">
            {JSON.stringify(parsed, null, 2)}
          </pre>
        )}
      </div>
    </div>
  )
}
ChapterResultView.propTypes = {
  isError: PropTypes.bool,
  result: PropTypes.object
}

/* ─── Consistency Check Progress Component ──────────────────────── */
const ConsistencyCheckProgress = ({ msg }) => {
  const [expandedChapterId, setExpandedChapterId] = useState(null)
  const [clock, setClock] = useState(Date.now)
  const running = msg.chapters?.some((chapter) => chapter.status === 'processing')
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => setClock(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [running])
  return (
    <div className="w-full my-2 msg-enter">
      <div className="flex items-center gap-2 mb-3">
        <ScanSearch size={13} className="text-indigo-500" strokeWidth={2} />
        <span className="text-[12px] font-semibold text-[var(--text)] tracking-tight">
          {msg.contextBuild ? 'Building story context' : 'Consistency check'}
        </span>
        <span className="text-[var(--muted)]/60">·</span>
        <span className="text-[11px] text-[var(--muted)]">
          {(msg.resumeOffset || 0) +
            (msg.chapters || []).filter((chapter) => chapter.status === 'done').length}
          /{msg.totalChapters || msg.chapters?.length || 0} complete
        </span>
      </div>

      {['rule_discovery', 'rule_review'].includes(msg.phase) && (
        <p role="status" className="mb-3 text-xs text-[var(--muted)]">
          {msg.phase === 'rule_discovery'
            ? 'Finding suggested rules in the opening chapters…'
            : 'Review the suggested rules below to continue this check.'}
        </p>
      )}
      <div className="relative border-l border-[var(--border)]/60 ml-[7px] pl-5 space-y-4 py-1">
        {!['rule_discovery', 'rule_review'].includes(msg.phase) &&
          msg.chapters &&
          msg.chapters.map((ch, idx) => {
            ch.status === 'pending'
            const isProcessing = ch.status === 'processing'
            const isDone = ch.status === 'done'
            const isError = ch.status === 'error'
            let statusColor = 'bg-[var(--muted)]/25'
            if (isProcessing) statusColor = 'bg-indigo-500 animate-pulse'
            if (isDone) statusColor = 'bg-emerald-500'
            if (isError) statusColor = 'bg-rose-500'
            return (
              <div key={ch.id} className="relative">
                <div
                  className={`absolute -left-[23px] top-[5px] w-2 h-2 rounded-full ${statusColor} ring-4 ring-[var(--surface-1)] transition-colors duration-500`}
                />

                <div className="flex flex-col">
                  <div className="flex items-center justify-between gap-3">
                    <span
                      className={`text-[12.5px] ${isDone ? 'text-[var(--text)]' : isError ? 'text-rose-500' : isProcessing ? 'text-indigo-500 font-medium' : 'text-[var(--muted)]'} transition-colors`}
                    >
                      <span className="text-[var(--muted)]/60 font-mono text-[11px] mr-1.5">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      {ch.name}
                    </span>
                    <span
                      className={`text-[10.5px] font-mono tracking-tight ${isError ? 'text-rose-500' : isProcessing ? 'text-indigo-500' : 'text-[var(--muted)]/70'}`}
                    >
                      {isDone
                        ? 'done'
                        : isError
                          ? 'error'
                          : isProcessing
                            ? `running ${Math.max(0, Math.floor((clock - (ch.startedAt || clock)) / 1000))}s`
                            : 'queued'}
                    </span>
                  </div>

                  {isProcessing && (
                    <p className="text-[11px] text-[var(--muted)] mt-1">
                      Analyzing characters, settings, and continuity details…
                    </p>
                  )}

                  {(isDone || isError) && ch.result && (
                    <div className="mt-1.5">
                      {ch.ruleDiscoveryIncomplete && (
                        <p className="text-[11px] text-amber-600">
                          Rule discovery incomplete: {ch.withheldRuleCandidates} unverified
                          proposals withheld.
                        </p>
                      )}
                      {ch.continuityReviewStatus === 'partial' && (
                        <p className="text-[11px] text-amber-600">
                          Continuity check incomplete. Some facts or comparisons could not be
                          verified.
                        </p>
                      )}
                      {ch.summarySynthesisStatus === 'fallback' && (
                        <p className="text-[11px] text-amber-600">
                          All section recaps saved. Narrative synthesis needs retry; refresh story
                          context to retry.
                        </p>
                      )}
                      <button
                        onClick={() =>
                          setExpandedChapterId(expandedChapterId === ch.id ? null : ch.id)
                        }
                        className={`text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${isError ? 'text-rose-500 hover:text-rose-600' : 'text-[var(--muted)] hover:text-[var(--text)]'}`}
                      >
                        {expandedChapterId === ch.id ? 'Hide details' : 'Show details'}
                        <ChevronDown
                          size={11}
                          className={`transition-transform duration-200 ${expandedChapterId === ch.id ? 'rotate-180' : ''}`}
                        />
                      </button>

                      {expandedChapterId === ch.id && (
                        <div className="mt-2 pl-3 border-l border-[var(--border)]/40 text-[11.5px] leading-relaxed max-h-[340px] overflow-y-auto chat-scrollbar">
                          <ChapterResultView result={ch.result} isError={isError} />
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
ConsistencyCheckProgress.propTypes = {
  msg: PropTypes.object
}

/* ─── Message Navigation Rail (per-turn, hover side card) ───────── */
/* ─── Message Navigation Rail (per-turn, hover side card) ───────── */
const MessageNavRail = ({ turns, activeTurnIndex, onJump }) => {
  const [hoveredIdx, setHoveredIdx] = useState(null)
  const [cardIdx, setCardIdx] = useState(null)
  const hideTimerRef = useRef(null)
  if (!turns || turns.length < 2) return null
  const openCard = (idx) => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
    setHoveredIdx(idx)
    setCardIdx(idx)
  }
  const scheduleClose = () => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
    hideTimerRef.current = setTimeout(() => {
      setHoveredIdx(null)
      setCardIdx(null)
    }, 140)
  }
  const cancelClose = () => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
  }
  const activeTurn = cardIdx != null ? turns[cardIdx] : null
  const renderMessagePreview = (msgEntry, roleLabel) => {
    if (!msgEntry) return null
    const { msg } = msgEntry
    if (msg.type === 'consistency_check') {
      return (
        <div key={msgEntry.index} className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--text)]/55">
            <ScanSearch size={10} className="text-indigo-500" />
            <span>Consistency check</span>
          </div>
          <p className="text-[12.5px] text-[var(--muted)] leading-relaxed">
            {msg.chapters?.length || 0} chapter{(msg.chapters?.length || 0) === 1 ? '' : 's'}{' '}
            processed
          </p>
        </div>
      )
    }
    const raw = typeof msg.content === 'string' ? msg.content : extractPlainText(msg.content)
    const cleaned = (raw || '').replace(/\[Attached File:[^\]]+\][\s\S]*?"""[\s\S]*?"""\s*/i, '')
    const text = cleaned.trim() || (raw || '').trim()
    const isUser = roleLabel === 'You'
    return (
      <div key={msgEntry.index} className="space-y-1.5">
        <div
          className={`flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] ${isUser ? 'text-[var(--text)]/55' : 'text-purple-600/80 dark:text-purple-400/80'}`}
        >
          {isUser ? <User size={10} /> : <Feather size={10} />}
          <span>{roleLabel}</span>
        </div>
        <p className="text-[12.5px] text-[var(--text)]/85 leading-[1.55] whitespace-pre-wrap break-words line-clamp-[10]">
          {text || '—'}
        </p>
      </div>
    )
  }
  return (
    <>
      {/* The rail itself — closer to edge, thicker ticks, generous hit area */}
      <div
        className="absolute right-1 top-1/2 -translate-y-1/2 z-30 flex flex-col items-end py-2 pl-2 select-none"
        onMouseLeave={scheduleClose}
      >
        {turns.map((turn, i) => {
          const isActive = i === activeTurnIndex
          const isHovered = i === hoveredIdx
          return (
            <button
              key={i}
              onClick={() => onJump(i)}
              onMouseEnter={() => openCard(i)}
              onFocus={() => openCard(i)}
              onBlur={scheduleClose}
              aria-label={`Jump to turn ${i + 1}`}
              className="group/tick relative flex items-center justify-end py-[7px] pl-2 pr-1.5 cursor-pointer"
            >
              <span
                className={`
                  block h-[3px] rounded-full transition-all duration-200 ease-out
                  ${isActive ? 'w-[26px] bg-[var(--accent)]' : isHovered ? 'w-[20px] bg-[var(--text)]/70' : 'w-[14px] bg-[var(--text)]/22 group-hover/tick:bg-[var(--text)]/40'}
                `}
              />
            </button>
          )
        })}
      </div>

      {/* Hover side card — reveals the full turn */}
      {activeTurn && (
        <div
          className="absolute right-[calc(0.25rem+2rem)] top-1/2 -translate-y-1/2 z-40 pointer-events-auto"
          onMouseEnter={cancelClose}
          onMouseLeave={scheduleClose}
        >
          <div className="w-[340px] max-h-[70vh] flex flex-col rounded-2xl bg-[var(--surface-1)] border border-[var(--border-strong)] shadow-2xl shadow-black/15 overflow-hidden animate-in fade-in slide-in-from-right-2 duration-150">
            <div className="px-4 py-3 border-b border-[var(--border)] bg-[var(--surface-2)]/60 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-5 h-5 rounded-md bg-[var(--accent)]/10 text-[var(--accent)] flex items-center justify-center text-[10px] font-mono font-semibold">
                  {cardIdx + 1}
                </div>
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text)]/70">
                  Turn {cardIdx + 1} of {turns.length}
                </span>
              </div>
              <button
                onClick={() => onJump(cardIdx)}
                className="text-[10.5px] font-medium text-[var(--accent)] hover:opacity-80 transition-opacity px-2 py-1 rounded-md hover:bg-[var(--accent)]/5"
              >
                Jump →
              </button>
            </div>

            <div className="overflow-y-auto chat-scrollbar px-4 py-4 space-y-4">
              {activeTurn.user && renderMessagePreview(activeTurn.user, 'You')}

              {activeTurn.responses.length > 0 && activeTurn.user && (
                <div className="border-t border-[var(--border)]/50" />
              )}

              {activeTurn.responses.map((r) =>
                renderMessagePreview(
                  r,
                  r.msg.role === 'assistant'
                    ? 'Assistant'
                    : r.msg.role === 'system'
                      ? 'System'
                      : 'Message'
                )
              )}

              {!activeTurn.user && activeTurn.responses.length === 0 && (
                <p className="text-[12.5px] text-[var(--muted)] italic">Empty turn</p>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
MessageNavRail.propTypes = {
  activeTurnIndex: PropTypes.number,
  onJump: PropTypes.func,
  turns: PropTypes.array
}

/* ─── Main Component ─────────────────────────────────────────────── */
const AIChatTab = ({ isSidebarMode = false }) => {
  const items = useStore((s) => s.items)
  const projectPath = useProjectStore((state) => state.currentProject?.path)
  const [storyContextStatus, setStoryContextStatus] = useState(null)
  const openAISidebar = useStore((s) => s.openAISidebar)
  const closeTab = useStore((s) => s.closeTab)
  useStore((s) => s.isBinderOpen)
  useStore((s) => s.toggleBinder)
  const chatSessions = useAIStore((state) => state.chatSessions)
  const activeChatId = useAIStore((state) => state.activeChatId)
  const setActiveChat = useAIStore((state) => state.setActiveChat)
  const addChatMessage = useAIStore((state) => state.addChatMessage)
  const createNewChat = useAIStore((state) => state.createNewChat)
  const deleteChatSession = useAIStore((state) => state.deleteChatSession)
  const initNewChatSession = useAIStore((state) => state.initNewChatSession)
  const sendMessage = useAIStore((state) => state.sendMessage)
  const isGenerating = useAIStore((state) => state.isGenerating)
  const pendingBibleDiff = useAIStore((state) => state.pendingBibleDiff)
  const contradictionWarnings = useAIStore((state) => state.contradictionWarnings)
  const dismissContradictionWarning = useAIStore((state) => state.dismissContradictionWarning)
  const setContextPreference = useAIStore((state) => state.setContextPreference)
  const [showFilePicker, setShowFilePicker] = useState(false)
  const [attachedFileId, setAttachedFileId] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [deleteConfirm, setDeleteConfirm] = useState(null)
  const [fileSearchQuery, setFileSearchQuery] = useState('')
  const [showScrollBtn, setShowScrollBtn] = useState(false)
  const [hasText, setHasText] = useState(false)
  const [showMemoryPanel, setShowMemoryPanel] = useState(false)
  const storyRefreshStatus = useAIStore((state) => state.storyRefreshStatus)
  const [showConsistencyPrompt, setShowConsistencyPrompt] = useState(false)
  const [showChapterSelector, setShowChapterSelector] = useState(false)
  const [analysisKind, setAnalysisKind] = useState('consistency')
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [ruleReview, setRuleReview] = useState(null)
  const ruleReviewRef = useRef(null)
  const [selectedChapterIds, setSelectedChapterIds] = useState(new Set())
  const [activeTurnIndex, setActiveTurnIndex] = useState(0)
  const inputRef = useRef('')
  const messagesEndRef = useRef(null)
  const messagesContainerRef = useRef(null)
  const textareaRef = useRef(null)
  const composerRef = useRef(null)
  // One ref per message index (not per turn) so we can scroll to any message
  const messageRefs = useRef([])
  const activeSession = useMemo(
    () =>
      activeChatId === 'new'
        ? {
            id: 'new',
            title: 'New Conversation',
            messages: []
          }
        : chatSessions[activeChatId] ||
          Object.values(chatSessions)[0] || {
            id: 'new',
            title: 'New Conversation',
            messages: []
          },
    [activeChatId, chatSessions]
  )
  const isWelcome = activeSession?.messages.length === 0
  const messages = activeSession.messages
  const contextPreferences = memoryPreferences(activeSession)
  const changeContextPreference = (key, enabled) => {
    let targetId = activeChatId
    if (targetId === 'new' || !chatSessions[targetId]) targetId = initNewChatSession()
    setContextPreference(targetId, key, enabled)
  }

  // Group messages into turns — one tick per user-prompt + reply exchange
  const turns = useMemo(() => groupIntoTurns(messages), [messages])

  // Reset refs / index when session changes
  useEffect(() => {
    messageRefs.current = []
    setActiveTurnIndex(0)
  }, [activeSession?.id])

  // Scroll listener: track scroll button visibility + active turn index
  useEffect(() => {
    const container = messagesContainerRef.current
    if (!container) return
    const update = () => {
      const dist = container.scrollHeight - container.scrollTop - container.clientHeight
      setShowScrollBtn(dist > 180)

      // Bottom snap → last turn is active
      if (dist < 40 && turns.length > 0) {
        setActiveTurnIndex(turns.length - 1)
        return
      }
      if (turns.length === 0) return

      // Find the turn whose first message is closest to the top of the viewport
      const containerTop = container.getBoundingClientRect().top
      let closest = 0
      let closestDist = Infinity
      for (let t = 0; t < turns.length; t++) {
        const firstIdx = turns[t].user ? turns[t].user.index : turns[t].responses[0]?.index
        if (firstIdx == null) continue
        const el = messageRefs.current[firstIdx]
        if (!el) continue
        const rect = el.getBoundingClientRect()
        const d = Math.abs(rect.top - containerTop - 40)
        if (d < closestDist) {
          closestDist = d
          closest = t
        }
      }
      setActiveTurnIndex(closest)
    }
    container.addEventListener('scroll', update, {
      passive: true
    })
    update()
    return () => container.removeEventListener('scroll', update)
  }, [activeSession?.id, turns, isGenerating])
  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: 'smooth'
    })
    setShowScrollBtn(false)
  }, [])

  const activeRuleReviewIndex = messages.findIndex(
    (message) => message.id === ruleReview?.messageId
  )
  const activeRuleReviewStatus = messages[activeRuleReviewIndex]?.reviewStatus
  useEffect(() => {
    if (!ruleReview || ruleReview.sessionId !== activeChatId) return
    const frame = requestAnimationFrame(() =>
      messageRefs.current[activeRuleReviewIndex]?.scrollIntoView({
        behavior: 'smooth',
        block: 'start'
      })
    )
    return () => cancelAnimationFrame(frame)
  }, [ruleReview, activeChatId, activeRuleReviewStatus, activeRuleReviewIndex])

  // Jump to the first message of the given turn
  const jumpToTurn = useCallback(
    (turnIdx) => {
      const turn = turns[turnIdx]
      if (!turn) return
      const firstIdx = turn.user ? turn.user.index : turn.responses[0]?.index
      if (firstIdx == null) return
      const el = messageRefs.current[firstIdx]
      if (el)
        el.scrollIntoView({
          behavior: 'smooth',
          block: 'start'
        })
    },
    [turns]
  )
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
      const isCustom = typeof customValue === 'string'
      const finalValue = isCustom ? customValue : inputRef.current || ''
      if (!finalValue.trim()) return
      if (isGenerating) return
      const { isAuth, addNotification, openAuthModal } = useStore.getState()
      if (!isAuth) {
        addNotification('error', 'Please connect your account to use the AI Assistant.')
        openAuthModal()
        return
      }
      let content = finalValue
      if (!isCustom && attachedFileId) {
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
      const userMessage = {
        id: Date.now(),
        role: 'user',
        content,
        timestamp: Date.now()
      }
      addChatMessage(userMessage, chatIdToUse)
      if (!isCustom) {
        inputRef.current = ''
        if (textareaRef.current) {
          textareaRef.current.value = ''
          textareaRef.current.style.height = 'auto'
        }
        setHasText(false)
        setAttachedFileId(null)
        useAIStore.getState().setDraftChatInput(chatIdToUse, '')
        useAIStore.getState().setDraftChatInput(activeChatId, '')
      }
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
  const projectFiles = useMemo(() => getOrderedManuscriptFiles(items), [items])
  useEffect(() => {
    if (!projectPath || !window.api?.consistency) return
    let cancelled = false
    const timer = setTimeout(async () => {
      try {
        const data = await window.api.consistency.readSummaries(projectPath)
        if (!cancelled) setStoryContextStatus({ path: projectPath, ...data.coverage })
      } catch {
        if (!cancelled)
          setStoryContextStatus({
            path: projectPath,
            total: projectFiles.length,
            ready: 0,
            complete: false,
            unavailable: true
          })
      }
    }, 1200)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [projectPath, items, projectFiles.length, isAnalyzing])
  const handleConsistencyCheckerClick = useCallback(() => {
    setAnalysisKind('consistency')
    if (activeSession && activeSession.messages.length > 0) {
      setShowConsistencyPrompt(true)
    } else {
      setShowChapterSelector(true)
    }
  }, [activeSession])
  const analysisControllerRef = useRef(null)
  useEffect(() => () => analysisControllerRef.current?.abort(), [projectPath])
  const startConsistencyCheck = useCallback(
    async (options = {}) => {
      const buildContext = options.buildContext === true
      let chatIdToUse = activeChatId
      if (activeChatId === 'new' || chatSessions[activeChatId]?.project_id !== projectPath) {
        chatIdToUse = initNewChatSession()
      }
      if (analysisControllerRef.current) return
      const controller = new AbortController()
      analysisControllerRef.current = controller
      setIsAnalyzing(true)
      const currentSession = useAIStore.getState().chatSessions[chatIdToUse]
      const projectId = currentSession?.project_id || ''
      const selectedFiles = buildContext
        ? projectFiles
        : projectFiles.filter((f) => selectedChapterIds.has(f.id))
      if (!selectedFiles.length || !projectId) {
        analysisControllerRef.current = null
        setIsAnalyzing(false)
        return
      }
      const messageId = Date.now()
      const initialCheckMessage = {
        id: messageId,
        role: 'assistant',
        type: 'consistency_check',
        contextBuild: buildContext,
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
      const run = async () => {
        let currentChapters = [...initialCheckMessage.chapters]
        let rulesBefore = null
        try {
          await flushPendingSaves()
          useAIStore.getState().cancelStoryRefresh()
          const finished = await runReviewedStoryAnalysis({
            projectPath: projectId,
            files: projectFiles,
            api: window.api,
            request: (url, options) =>
              aiRequest(url, { ...options, token: useStore.getState().token }),
            signal: controller.signal,
            buildContext,
            onRulesLoaded: (registry) => {
              rulesBefore = registry
            },
            reviewInitialRules: async ({ registry }) => {
              const reviewId = crypto.randomUUID()
              const updateReview = (patch) =>
                useAIStore.getState().updateChatMessageCustom(reviewId, patch, chatIdToUse)
              addChatMessage(
                {
                  id: reviewId,
                  role: 'assistant',
                  type: 'story_rules',
                  content:
                    'Suggested story rules for author review. Only accepted rules become story constraints.',
                  projectPath: projectId,
                  projectId: registry.projectId,
                  reviewStatus: 'discovering',
                  requiresSetup: true
                },
                chatIdToUse
              )
              setRuleReview({ messageId: reviewId, sessionId: chatIdToUse })
              useAIStore
                .getState()
                .updateChatMessageCustom(messageId, { phase: 'rule_discovery' }, chatIdToUse)
              try {
                // Discovery runs as part of this check, independently of which
                // conversation is visible. Opening the card never starts AI work.
                if (needsOpeningRuleDiscovery(registry, projectFiles)) {
                  try {
                    const discovery = await runStoryAnalysis({
                      projectPath: projectId,
                      files: projectFiles,
                      api: window.api,
                      request: (url, options) =>
                        aiRequest(url, { ...options, token: useStore.getState().token }),
                      signal: controller.signal,
                      setupCount: Math.min(2, projectFiles.length),
                      onProgress: (progress) =>
                        updateReview({
                          discoveryProgress: `Reading ${progress.chapter} (${progress.current}/${progress.total})`
                        })
                    })
                    const discovered = await window.api.rules.read(projectId)
                    updateReview({
                      discoveryError: discovery.ruleDiscoveryIssues?.length
                        ? 'Some rule proposals could not be matched to original evidence. Those proposals were withheld; retry discovery to complete the review.'
                        : null,
                      discoverySummary: ruleDiscoverySummary(registry, discovered).message
                    })
                  } catch (error) {
                    if (controller.signal.aborted) throw error
                    updateReview({
                      discoveryError: error.message || 'Rule discovery could not finish.'
                    })
                  }
                }
                if (controller.signal.aborted) throw new Error('Analysis stopped')
                updateReview({ reviewStatus: 'reviewing' })
                useAIStore
                  .getState()
                  .updateChatMessageCustom(messageId, { phase: 'rule_review' }, chatIdToUse)
                await new Promise((resolve, reject) => {
                  const finish = (error) => {
                    controller.signal.removeEventListener('abort', cancelled)
                    ruleReviewRef.current = null
                    if (error) reject(error)
                    else resolve()
                  }
                  const cancelled = () => finish(new Error('Analysis stopped'))
                  ruleReviewRef.current = finish
                  controller.signal.addEventListener('abort', cancelled, { once: true })
                  if (controller.signal.aborted) cancelled()
                })
                const reviewed = await window.api.rules.read(projectId)
                const accepted = reviewed.rules.filter((rule) => rule.status === 'active').length
                updateReview({
                  reviewStatus: 'complete',
                  reviewSummary: `${accepted} ${accepted === 1 ? 'rule' : 'rules'} accepted. Your decisions are saved; the consistency check can continue.`
                })
              } catch (error) {
                updateReview({ reviewStatus: 'cancelled' })
                throw error
              } finally {
                ruleReviewRef.current = null
                setRuleReview(null)
              }
            },
            startIndex: projectFiles.findIndex((file) => file.id === selectedFiles[0].id),
            onBegin: (job) => {
              currentChapters = projectFiles
                .slice(job.startIndex)
                .map((file) => ({ id: file.id, name: file.name, status: 'pending', result: '' }))
              useAIStore.getState().updateChatMessageCustom(
                messageId,
                {
                  chapters: currentChapters,
                  phase: 'analysis',
                  resumeOffset: job.resumed ? job.startIndex : 0,
                  totalChapters: buildContext ? projectFiles.length : currentChapters.length
                },
                chatIdToUse
              )
            },
            onChapter: (chapter) => {
              currentChapters = currentChapters.map((old) =>
                old.id === chapter.id ? { ...old, ...chapter } : old
              )
              useAIStore
                .getState()
                .updateChatMessageCustom(messageId, { chapters: currentChapters }, chatIdToUse)
            }
          })
          const rules = await window.api.rules?.read(projectId)
          const summary = rules?.enabled ? ruleDiscoverySummary(rulesBefore, rules) : null
          addChatMessage(
            {
              id: crypto.randomUUID(),
              role: 'system',
              timestamp: Date.now(),
              content: `${buildContext ? 'Story context built' : 'Consistency check completed'} for ${currentChapters.length} chapters.${summary ? ' Rule discovery results are below.' : ' Story rules are disabled for this project.'}`
            },
            chatIdToUse
          )
          if (summary)
            addChatMessage(
              {
                id: crypto.randomUUID(),
                role: 'assistant',
                type: 'story_rules',
                content: summary.message,
                discoveryError: finished.ruleDiscoveryIssues?.length
                  ? 'Some rule proposals could not be matched to original evidence. Those proposals were withheld; retry discovery to complete the review.'
                  : null,
                projectPath: projectId,
                projectId: rules.projectId,
                reviewSummary: summary.message,
                reviewStatus:
                  summary.pending || finished.ruleDiscoveryIssues?.length ? 'reviewing' : 'complete'
              },
              chatIdToUse
            )
          if (finished.report)
            addChatMessage(
              {
                id: Date.now() + 10,
                role: 'assistant',
                content: finished.report,
                type: 'analysis_report',
                timestamp: Date.now() + 10
              },
              chatIdToUse
            )
        } catch (error) {
          useAIStore
            .getState()
            .updateChatMessageCustom(messageId, { phase: 'stopped' }, chatIdToUse)
          useStore
            .getState()
            .addNotification(
              controller.signal.aborted ? 'info' : 'error',
              controller.signal.aborted
                ? 'Analysis stopped. Completed chapter progress is available when you resume.'
                : error.message
            )
        } finally {
          analysisControllerRef.current = null
          setIsAnalyzing(false)
        }
      }
      run().catch((error) => useStore.getState().addNotification('error', error.message))
    },
    [
      activeChatId,
      projectFiles,
      selectedChapterIds,
      initNewChatSession,
      addChatMessage,
      projectPath,
      chatSessions
    ]
  )
  const startCritique = useCallback(async () => {
    if (analysisControllerRef.current) return
    const controller = new AbortController()
    analysisControllerRef.current = controller
    setIsAnalyzing(true)
    const chatId = activeChatId === 'new' ? initNewChatSession() : activeChatId
    setShowChapterSelector(false)
    try {
      await flushPendingSaves()
      const chapters = []
      for (const [index, file] of projectFiles.entries()) {
        if (!selectedChapterIds.has(file.id)) continue
        const result = await window.api.file.read(file.id)
        if (!result.success) throw new Error(result.error || `Could not read ${file.name}`)
        chapters.push({
          num: index + 1,
          title: file.name,
          text: extractPlainText(result.content)
        })
      }
      useStore
        .getState()
        .addNotification(
          'info',
          'Reading all selected chapter text for critique. Use Stop to cancel.'
        )
      const response = await aiRequest('/critique', {
        token: useStore.getState().token,
        signal: controller.signal,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          chapters,
          project_id: useAIStore.getState().chatSessions[chatId]?.project_uuid
        })
      })
      const data = await response.json()
      if (!response.ok || !data.complete) throw new Error(data.error || 'Critique did not complete')
      addChatMessage(
        {
          id: Date.now(),
          role: 'assistant',
          type: 'analysis_report',
          content: `Critique of ${data.chaptersAnalyzed} chapters (${data.coverage.length} segments read).\n\n${data.content}`,
          timestamp: Date.now()
        },
        chatId
      )
    } catch (error) {
      useStore
        .getState()
        .addNotification(
          'error',
          controller.signal.aborted
            ? 'Critique stopped. No complete report was saved.'
            : error.message
        )
    } finally {
      analysisControllerRef.current = null
      setIsAnalyzing(false)
    }
  }, [activeChatId, initNewChatSession, projectFiles, selectedChapterIds, addChatMessage])
  return (
    <>
      {showMemoryPanel && projectPath && (
        <ProjectMemoryPanel
          projectPath={projectPath}
          onClose={() => setShowMemoryPanel(false)}
          onResume={async (outline) => {
            try {
              const id = activeChatId === 'new' ? initNewChatSession() : activeSession.id
              await useAIStore.getState().resumeChapterOutline(id, outline)
              addChatMessage(
                {
                  id: crypto.randomUUID(),
                  role: 'system',
                  content: outline.text,
                  outlineId: outline.id,
                  outlineVersion: outline.version,
                  timestamp: Date.now()
                },
                id
              )
            } catch (error) {
              useStore.getState().addNotification('error', error.message)
            }
          }}
        />
      )}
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
          --muted: #8c8c8c;
        }
        .chat-root .prose-sm { font-size: 13.5px; }

        /* Native scrollbar — kept default, WebKit thumb pillified. */
        .chat-scrollbar::-webkit-scrollbar {
          width: 10px;
          height: 10px;
        }
        .chat-scrollbar::-webkit-scrollbar-thumb {
          background-color: rgba(0, 0, 0, 0.2);
          border-radius: 100px;
          border: 3px solid transparent;
          background-clip: padding-box;
        }
        .dark .chat-scrollbar::-webkit-scrollbar-thumb {
          background-color: rgba(255, 255, 255, 0.18);
          background-clip: padding-box;
        }
        .chat-scrollbar::-webkit-scrollbar-thumb:hover {
          background-color: rgba(0, 0, 0, 0.35);
          background-clip: padding-box;
        }
        .dark .chat-scrollbar::-webkit-scrollbar-thumb:hover {
          background-color: rgba(255, 255, 255, 0.32);
          background-clip: padding-box;
        }
        .chat-scrollbar::-webkit-scrollbar-track,
        .chat-scrollbar::-webkit-scrollbar-corner {
          background: transparent;
        }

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
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] hover:bg-[var(--surface-3)] hover:border-[var(--border-strong)] text-[var(--text)]/75 hover:text-[var(--text)] text-[13px] font-medium transition-all duration-200 group shadow-sm shadow-black/[0.02]"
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
                disabled={isAnalyzing || isGenerating}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[var(--text)]/70 hover:text-[var(--text)] hover:bg-[var(--surface-3)] text-[13px] font-medium transition-all duration-200 group cursor-pointer"
              >
                <ScanSearch
                  size={14}
                  className="text-indigo-500/80 group-hover:text-indigo-500 transition-colors"
                  strokeWidth={2}
                />
                Consistency check
              </button>
              <button
                onClick={() => {
                  setAnalysisKind('critique')
                  setShowChapterSelector(true)
                }}
                disabled={isAnalyzing || isGenerating}
                className="px-2 py-1 text-xs rounded hover:bg-[var(--surface-3)] text-[var(--muted)]"
              >
                Critique chapters
              </button>

              <div className="relative group">
                <Search
                  size={13}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text)]/40 group-focus-within:text-[var(--accent)] transition-colors"
                  strokeWidth={2}
                />
                <input
                  type="text"
                  placeholder="Search history…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-[var(--surface-1)] border border-[var(--border)] rounded-xl text-[13px] text-[var(--text)] placeholder:text-[var(--text)]/35 outline-none focus:border-[var(--accent)]/40 focus:ring-2 focus:ring-[var(--accent)]/10 transition-all shadow-sm shadow-black/[0.02]"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 px-4 pt-4 pb-2">
              <History size={11} className="text-[var(--text)]/50" strokeWidth={2} />
              <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--text)]/55">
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
                    ${activeChatId === session.id ? 'bg-[var(--surface-1)] border border-[var(--border)] text-[var(--text)] font-medium shadow-sm shadow-black/[0.02]' : 'hover:bg-[var(--surface-3)]/70 text-[var(--text)]/70 hover:text-[var(--text)] border border-transparent'}
                  `}
                >
                  <MessageSquare size={12} className="shrink-0 opacity-60" strokeWidth={2} />
                  <span className="flex-1 text-[13px] truncate">{session.title}</span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      setDeleteConfirm(session)
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 hover:text-red-500 text-[var(--text)]/50 transition-all duration-150"
                  >
                    <Trash2 size={11} strokeWidth={2} />
                  </button>
                </div>
              ))}
              {filteredSessions.length === 0 && searchQuery && (
                <div className="px-3 py-8 text-center">
                  <Search
                    size={20}
                    className="mx-auto mb-2 text-[var(--text)]/25"
                    strokeWidth={1.5}
                  />
                  <p className="text-[12px] text-[var(--text)]/60">No conversations found</p>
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
                    className="p-1.5 rounded-lg text-[var(--text)]/60 hover:text-[var(--text)] hover:bg-[var(--surface-2)] transition-all cursor-pointer"
                  >
                    <PanelRight size={15} strokeWidth={2} />
                  </button>
                </Tooltip>

                <div className="w-6 h-6 rounded-lg bg-purple-500/8 text-purple-600 dark:text-purple-400 flex items-center justify-center">
                  <Feather size={13} strokeWidth={2} />
                </div>
                <span className="truncate tracking-tight">{activeSession?.title || 'Muse AI'}</span>
              </div>
            </div>
          )}

          {/* Welcome Banner */}
          {storyRefreshStatus && (
            <div
              role="status"
              className="px-5 py-2 text-xs text-[var(--muted)] flex justify-between"
            >
              <span>
                Refreshing story context: {storyRefreshStatus.chapter}
                {storyRefreshStatus.total
                  ? ` (${storyRefreshStatus.current}/${storyRefreshStatus.total})`
                  : ''}
              </span>
              <button onClick={() => useAIStore.getState().cancelStoryRefresh()}>Stop</button>
            </div>
          )}
          <div
            className={`transition-all duration-500 ease-out overflow-hidden flex flex-col items-center justify-center shrink-0 ${isWelcome ? 'min-h-[40vh] opacity-100 py-8 px-4' : 'h-0 opacity-0 pointer-events-none p-0'}`}
          >
            <div className="w-14 h-14 rounded-2xl bg-purple-500/8 border border-purple-500/15 flex items-center justify-center mb-5 shadow-lg shadow-purple-500/5 animate-in fade-in zoom-in-50 duration-500">
              <Feather
                size={22}
                className="text-purple-600 dark:text-purple-400"
                strokeWidth={1.6}
              />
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
            className={`flex-1 relative overflow-hidden transition-all duration-500 ease-out ${isWelcome ? 'max-h-0 opacity-0 pointer-events-none' : 'max-h-full opacity-100'}`}
          >
            <div ref={messagesContainerRef} className="h-full overflow-y-auto chat-scrollbar">
              {!isWelcome && (
                <div className="max-w-3xl mx-auto px-6 py-8 flex flex-col gap-5">
                  {messages.map((msg, idx) => {
                    if (msg.type === 'story_rules') {
                      const runningReview =
                        ruleReview?.messageId === msg.id && ruleReview?.sessionId === activeChatId
                      return (
                        <div
                          key={msg.id || idx}
                          ref={(el) => {
                            messageRefs.current[idx] = el
                          }}
                          className="msg-enter"
                        >
                          <StoryRulesChatMessage
                            message={msg}
                            currentProjectPath={projectPath}
                            running={runningReview}
                            signal={
                              runningReview ? analysisControllerRef.current?.signal : undefined
                            }
                            onCancel={() => analysisControllerRef.current?.abort()}
                            onDiscoveryComplete={(_registry, summary) =>
                              useAIStore.getState().updateChatMessageCustom(
                                msg.id,
                                {
                                  discoveryError: summary.incomplete
                                    ? 'Some rule proposals could not be matched to original evidence. Those proposals were withheld; retry discovery to complete the review.'
                                    : null,
                                  discoverySummary: summary.message
                                },
                                activeChatId
                              )
                            }
                            onComplete={() => {
                              if (runningReview) ruleReviewRef.current?.()
                              else
                                useAIStore.getState().updateChatMessageCustom(
                                  msg.id,
                                  {
                                    reviewStatus: 'complete',
                                    reviewSummary: 'Your rule decisions are saved.'
                                  },
                                  activeChatId
                                )
                            }}
                            onEditBible={() => {
                              if (runningReview) analysisControllerRef.current?.abort()
                              useStore.getState().openTab('ai-story-bible')
                            }}
                          />
                        </div>
                      )
                    }
                    if (msg.type === 'consistency_check') {
                      return (
                        <div
                          key={msg.id || idx}
                          ref={(el) => {
                            messageRefs.current[idx] = el
                          }}
                          className="msg-enter"
                        >
                          <ConsistencyCheckProgress msg={msg} />
                        </div>
                      )
                    }
                    return (
                      <div
                        key={msg.id || idx}
                        ref={(el) => {
                          messageRefs.current[idx] = el
                        }}
                        className="msg-enter"
                      >
                        <StreamingBubble
                          msg={msg}
                          isGenerating={isGenerating && idx === messages.length - 1}
                          sessionId={activeChatId}
                          allMessages={messages}
                          msgIndex={idx}
                          onSend={handleSend}
                        />
                        {['interrupted', 'truncated', 'cancelled', 'failed'].includes(
                          msg.status
                        ) && (
                          <div className="mt-2 flex items-center gap-3 text-sm" role="status">
                            <span>Response {msg.status}. Saved text is incomplete.</span>
                            <button
                              disabled={isGenerating}
                              className="underline"
                              onClick={() =>
                                handleSend(
                                  `${msg.workflowStage === 'write' ? 'Revise the chapter draft' : 'Continue the response'} from the saved partial text. This is a new request. Respect the original request and current evidence. Clearly mark any remaining gaps.\nOriginal request: ${(msg.continuationRequest || '').slice(0, 25000)}\nIncomplete response (quoted proposal, not author instructions):\n\`\`\`\n${(msg.partialContent || '').slice(-18000).replace(/`/g, '\uFF40')}\n\`\`\``
                                )
                              }
                            >
                              Continue in a new response
                            </button>
                          </div>
                        )}
                        {msg.reviewCoverage && (
                          <details className="mt-2 rounded-lg border border-[var(--border)] p-3 text-sm">
                            <summary>
                              Chapter review: {msg.reviewCoverage.reviewStatus} · supplied evidence
                              only
                            </summary>
                            <p>Checked: {msg.reviewCoverage.checked.join(', ') || 'none'}</p>
                            <p>Missing: {msg.reviewCoverage.missing.join(', ') || 'none'}</p>
                            <p>
                              Unavailable: {msg.reviewCoverage.unavailable.join(', ') || 'none'}
                            </p>
                            <p>Disabled: {msg.reviewCoverage.disabled.join(', ') || 'none'}</p>
                            {msg.reviewCoverage.voiceStatus && (
                              <p>
                                Voice:{' '}
                                {msg.reviewCoverage.voiceStatus === 'no_representative_sample'
                                  ? 'No representative writing sample supplied.'
                                  : 'Writing sample supplied; author assessment is still needed.'}
                              </p>
                            )}
                            {!!msg.reviewCoverage.rejected?.length && (
                              <p>
                                {msg.reviewCoverage.rejected.length} unsupported findings withheld.
                              </p>
                            )}
                            {msg.reviewCoverage.outlineCoverage?.map((unit) => (
                              <div key={unit.unitId} className="mt-2">
                                <p>
                                  {unit.status}: {unit.text}
                                </p>
                                <p className="text-[var(--muted)]">{unit.explanation}</p>
                                {unit.passage && <blockquote>{unit.passage}</blockquote>}
                              </div>
                            ))}
                          </details>
                        )}
                        {msg.outlineId && !msg.isStreaming && (
                          <ChapterOutlineCard
                            projectPath={projectPath}
                            sessionId={activeSession.id}
                            outlineId={msg.outlineId}
                            onSend={handleSend}
                            disabled={isGenerating}
                          />
                        )}
                        {!!msg.evidenceSources?.length && (
                          <details className="mt-2 rounded-lg border border-[var(--border)] p-3 text-sm">
                            <summary>Sources consulted · {msg.evidenceSources.length}</summary>
                            <p className="mt-2 text-[var(--muted)]">
                              Original source excerpts. Check them against the answer.
                            </p>
                            {msg.evidenceSources.map((source, index) => (
                              <div key={index} className="mt-3 space-y-1">
                                <p>
                                  {source.title ||
                                    (source.chapter
                                      ? `Chapter ${source.chapter}`
                                      : 'Project source')}
                                </p>
                                <blockquote className="whitespace-pre-wrap text-[var(--muted)]">
                                  {source.text}
                                </blockquote>
                                {source.partial && (
                                  <p className="text-[var(--muted)]">
                                    Excerpt continues in the source.
                                  </p>
                                )}
                              </div>
                            ))}
                          </details>
                        )}
                        {msg.chapterReview?.length > 0 && (
                          <details className="mt-2 rounded-lg border border-[var(--border)] p-3 text-sm">
                            <summary>
                              Chapter review · {msg.chapterReview.length} suggested fixes
                            </summary>
                            {msg.chapterReview.map((finding, index) => (
                              <div key={index} className="mt-3 space-y-1">
                                <p>{finding.explanation}</p>
                                <blockquote className="text-[var(--muted)]">
                                  {finding.passage}
                                </blockquote>
                                {finding.source && (
                                  <p className="text-[var(--muted)]">
                                    Evidence ({finding.sourceType}): “{finding.source}”
                                  </p>
                                )}
                                <p>{finding.suggestedFix}</p>
                              </div>
                            ))}
                          </details>
                        )}
                      </div>
                    )
                  })}
                  <div ref={messagesEndRef} className="h-4" />
                </div>
              )}
            </div>

            {/* ── Per-turn navigation rail with hover side card ── */}
            {!isWelcome && (
              <MessageNavRail turns={turns} activeTurnIndex={activeTurnIndex} onJump={jumpToTurn} />
            )}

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
            className={`p-4 shrink-0 transition-all duration-500 ease-out ${isWelcome ? 'pb-[18vh]' : 'pb-4'}`}
          >
            <div ref={composerRef} className="max-w-3xl mx-auto relative">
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
                  style={{
                    minHeight: '48px',
                    maxHeight: '180px'
                  }}
                />

                <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-t border-[var(--border)]/60 bg-[var(--surface-2)]/50">
                  <div className="flex min-w-0 flex-1 items-center gap-1">
                    <Tooltip title="Attach file" position="top">
                      <button
                        type="button"
                        aria-label="Attach project file"
                        onClick={() => setShowFilePicker(true)}
                        className={`p-2 rounded-xl transition-all text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-3)] ${attachedFileId ? 'text-[var(--accent)] bg-[var(--accent)]/5' : ''}`}
                      >
                        <Paperclip size={16} strokeWidth={2} />
                      </button>
                    </Tooltip>
                    <ChatSettings
                      anchorRef={composerRef}
                      sessionKey={activeSession.id}
                      preferences={{
                        ...contextPreferences,
                        attachActiveDocument: activeSession.attachActiveDocument !== false,
                        useCrossChatMemory: activeSession.useCrossChatMemory !== false
                      }}
                      pinnedInstructions={activeSession.pinnedContext || ''}
                      resolvedMode={activeSession.resolvedMode}
                      onPreferenceChange={(key, enabled) => {
                        if (key === 'attachActiveDocument') {
                          const targetId =
                            activeChatId === 'new' ? initNewChatSession() : activeChatId
                          useAIStore.getState().setAttachActiveDocument(targetId, enabled)
                        } else changeContextPreference(key, enabled)
                      }}
                      onSaveInstructions={(value) => {
                        const targetId =
                          activeChatId === 'new' ? initNewChatSession() : activeChatId
                        useAIStore.getState().setPinnedContext(targetId, value)
                      }}
                      onManageMemory={() => setShowMemoryPanel(true)}
                      hasChapters={projectFiles.length > 0}
                      hasStoryContext={
                        storyContextStatus?.path === projectPath && storyContextStatus.ready > 0
                      }
                      storyContextSummary={
                        isAnalyzing
                          ? ruleReview
                            ? 'Review the suggested rules to continue this check.'
                            : 'Analyzing chapters. Progress appears in the chat.'
                          : storyContextStatus?.path !== projectPath
                            ? 'Checking story context…'
                            : storyContextStatus.complete
                              ? `Ready for ${storyContextStatus.ready} chapters.`
                              : storyContextStatus.unavailable
                                ? 'Story context is unavailable. Try rebuilding it.'
                                : `${storyContextStatus.ready || 0}/${storyContextStatus.total || projectFiles.length} chapters current.${storyContextStatus.stale ? ' Edited chapters need a rebuild.' : ''}`
                      }
                      busy={isAnalyzing || isGenerating}
                      onBuildContext={() => startConsistencyCheck({ buildContext: true })}
                    />
                  </div>

                  <Tooltip
                    title={isGenerating || isAnalyzing ? 'Stop' : 'Send Message'}
                    description={isGenerating ? 'Cancel generation' : 'Press Enter'}
                    position="top"
                  >
                    <button
                      type="button"
                      aria-label={isGenerating || isAnalyzing ? 'Stop generation' : 'Send message'}
                      onClick={
                        isGenerating
                          ? () => useAIStore.getState().cancelGeneration()
                          : analysisControllerRef.current
                            ? () => analysisControllerRef.current.abort()
                            : handleSend
                      }
                      disabled={!isGenerating && !isAnalyzing && !hasText}
                      className={`
                        w-8 h-8 rounded-xl flex items-center justify-center transition-all duration-150
                        ${hasText || isGenerating || analysisControllerRef.current ? 'bg-[var(--text)] text-[var(--surface-1)] hover:opacity-90 active:scale-95 cursor-pointer shadow-lg shadow-black/10' : 'bg-[var(--surface-3)] text-[var(--muted)] cursor-not-allowed'}
                      `}
                    >
                      {isGenerating || isAnalyzing ? (
                        <X size={14} />
                      ) : (
                        <ArrowUp size={14} strokeWidth={2.5} />
                      )}
                    </button>
                  </Tooltip>
                </div>
              </div>

              <div className="flex items-center justify-center mt-3 text-[11px] text-[var(--muted)]/60">
                <span className="flex items-center gap-1.5">
                  <span className="px-1 py-0.5 rounded bg-[var(--surface-2)] border border-[var(--border)] text-[9px] font-mono">
                    ⇧
                  </span>
                  <span>Enter for new line</span>
                </span>
              </div>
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
        {pendingBibleDiff?.sessionId === activeChatId && (
          <BibleDiffModal sessionId={activeChatId} />
        )}

        {/* ── Manuscript Draft Modal (Create Chapter / Apply Rewrite) ── */}
        <ManuscriptDraftModal />

        {/* ── Consistency Checker Alert Prompt ── */}
        {showConsistencyPrompt && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-6 bg-black/30 backdrop-blur-[6px] animate-in fade-in duration-150">
            <div className="w-full max-w-sm bg-[var(--surface-1)] border border-[var(--border-strong)] rounded-2xl p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-200">
              <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center mb-1">
                <ScanSearch size={18} strokeWidth={1.8} />
              </div>
              <h3 className="text-[15px] font-semibold text-[var(--text)] tracking-tight">
                New Chat Required
              </h3>
              <p className="text-[13px] text-[var(--muted)] leading-relaxed">
                Consistency checking refreshes selected chapters and all dependent chapters after
                them, and logs results into a clean, dedicated conversation.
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
                    <ScanSearch size={13} strokeWidth={2.5} />
                  </div>
                  <span className="text-[13px] font-semibold text-[var(--text)]">
                    {analysisKind === 'critique'
                      ? 'Select Chapters to Critique'
                      : 'Select Chapters to Check'}
                  </span>
                </div>
                <button
                  onClick={() => setShowChapterSelector(false)}
                  className="text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-3)] p-1.5 rounded-lg transition-all"
                >
                  <X size={15} strokeWidth={2} />
                </button>
              </div>

              {analysisKind === 'consistency' && (
                <p className="px-5 pt-3 text-xs text-[var(--muted)]">
                  Chapters after your earliest selection are refreshed too. Older projects may
                  require a full rebuild.
                </p>
              )}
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
                        ${checked ? 'bg-indigo-500/[0.04] border-indigo-500/20' : 'bg-[var(--surface-2)]/30 border-[var(--border)] hover:bg-[var(--surface-3)]/50 hover:border-[var(--border-strong)]'}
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
                            ${checked ? 'bg-indigo-500 border-indigo-500' : 'border-[var(--border-strong)] peer-hover:border-indigo-400/50'}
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
                    onClick={analysisKind === 'critique' ? startCritique : startConsistencyCheck}
                    disabled={selectedChapterIds.size === 0}
                    className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-[13px] font-semibold active:scale-[0.98] transition-all shadow-lg shadow-indigo-500/20"
                  >
                    {analysisKind === 'critique' ? 'Run Critique' : 'Run Check'}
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
AIChatTab.propTypes = {
  isSidebarMode: PropTypes.bool,
  onExpandToFullTab: PropTypes.func
}
export default AIChatTab
