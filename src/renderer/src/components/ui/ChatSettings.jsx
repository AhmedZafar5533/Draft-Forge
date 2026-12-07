import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import PropTypes from 'prop-types'
import { ChevronDown, SlidersHorizontal, X } from 'lucide-react'
import ProjectAIControls from './ProjectAIControls'

const tabs = [
  ['context', 'Context'],
  ['instructions', 'Instructions'],
  ['project', 'Project AI']
]
const sources = [
  ['attachActiveDocument', 'Current draft', 'Include the active manuscript document.'],
  ['useStoryFacts', 'Story facts', 'Use approved canon and extracted story facts.'],
  [
    'useNarrativeSummaries',
    'Chapter context',
    'Use summaries, relevant passages, and earlier writing samples.'
  ],
  [
    'useCrossChatMemory',
    'Cross-chat memory',
    'Recall project decisions and earlier chats. Turning this off also excludes this conversation from future recall.'
  ]
]
const actionClass =
  'rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-medium hover:bg-[var(--surface-3)] disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-[var(--accent)]'

export default function ChatSettings({
  anchorRef,
  sessionKey,
  preferences,
  pinnedInstructions,
  resolvedMode,
  onPreferenceChange,
  onSaveInstructions,
  onManageMemory,
  storyContextSummary,
  hasChapters,
  hasStoryContext,
  busy,
  onBuildContext
}) {
  const [open, setOpen] = useState(false)
  const [portalHost, setPortalHost] = useState(null)
  const [tab, setTab] = useState('context')
  const [instructions, setInstructions] = useState(pinnedInstructions || '')
  const [availableHeight, setAvailableHeight] = useState(400)
  const triggerRef = useRef(null)
  const panelRef = useRef(null)
  const [previousSession, setPreviousSession] = useState({
    id: sessionKey,
    instructions: pinnedInstructions
  })
  const id = useId()
  const enabledCount = sources.filter(([key]) => preferences[key]).length
  // Reset local editing state when selecting a different conversation. A
  // conversation created by changing a setting keeps its current panel open.
  if (previousSession.id !== sessionKey || previousSession.instructions !== pinnedInstructions) {
    const switched = previousSession.id !== sessionKey
    setPreviousSession({ id: sessionKey, instructions: pinnedInstructions })
    if (!switched || previousSession.id !== 'new') setInstructions(pinnedInstructions || '')
    if (switched && previousSession.id !== 'new') setOpen(false)
  }
  useEffect(() => {
    if (!open) return
    const resize = () =>
      setAvailableHeight(
        Math.max(100, (anchorRef.current?.getBoundingClientRect().top || 416) - 16)
      )
    resize()
    const observer = new ResizeObserver(resize)
    if (anchorRef.current) observer.observe(anchorRef.current)
    window.addEventListener('resize', resize)
    panelRef.current?.querySelector('[role="tab"][aria-selected="true"]')?.focus()
    const outside = (event) => {
      if (!panelRef.current?.contains(event.target) && !triggerRef.current?.contains(event.target))
        setOpen(false)
    }
    const escape = (event) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
      triggerRef.current?.focus()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', resize)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open, anchorRef])
  const close = () => {
    setOpen(false)
    triggerRef.current?.focus()
  }
  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={`${id}-settings`}
        onClick={() => {
          setPortalHost(anchorRef.current)
          setOpen(!open)
        }}
        className={`flex min-w-0 items-center gap-2 rounded-xl px-2.5 py-2 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${open ? 'bg-[var(--surface-3)] text-[var(--text)]' : 'text-[var(--muted)] hover:bg-[var(--surface-3)] hover:text-[var(--text)]'}`}
      >
        <SlidersHorizontal size={14} className="shrink-0" aria-hidden="true" />
        <span>Context</span>
        <span
          className="text-[10px] tabular-nums"
          aria-label={`${enabledCount} of 4 context sources enabled`}
        >
          {enabledCount}/4
        </span>
        <ChevronDown
          size={12}
          className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      {open &&
        portalHost &&
        createPortal(
          <div
            ref={panelRef}
            id={`${id}-settings`}
            role="dialog"
            aria-label="Chat settings"
            className="absolute bottom-full left-0 z-40 mb-3 flex w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-1)] text-[var(--text)] shadow-xl shadow-black/15"
            style={{ maxHeight: Math.min(480, availableHeight) }}
          >
            <div className="flex shrink-0 items-center justify-between px-4 pb-2 pt-4">
              <div>
                <h3 className="text-sm font-semibold">Chat settings</h3>
                <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                  {tab === 'project' ? 'Applies to this project' : 'Applies to this conversation'}
                </p>
              </div>
              <button
                type="button"
                onClick={close}
                aria-label="Close chat settings"
                className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--surface-3)] hover:text-[var(--text)]"
              >
                <X size={15} />
              </button>
            </div>
            <div
              role="tablist"
              aria-label="Settings sections"
              className="mx-4 mb-3 flex shrink-0 gap-1 rounded-xl bg-[var(--surface-2)] p-1"
            >
              {tabs.map(([key, label], index) => (
                <button
                  key={key}
                  id={`${id}-${key}-tab`}
                  type="button"
                  role="tab"
                  aria-selected={tab === key}
                  aria-controls={`${id}-${key}-panel`}
                  tabIndex={tab === key ? 0 : -1}
                  onClick={() => setTab(key)}
                  onKeyDown={(event) => {
                    let next
                    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length
                    else if (event.key === 'ArrowLeft')
                      next = (index + tabs.length - 1) % tabs.length
                    else if (event.key === 'Home') next = 0
                    else if (event.key === 'End') next = tabs.length - 1
                    else return
                    event.preventDefault()
                    setTab(tabs[next][0])
                    document.getElementById(`${id}-${tabs[next][0]}-tab`)?.focus()
                  }}
                  className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${tab === key ? 'bg-[var(--surface-1)] text-[var(--text)] shadow-sm' : 'text-[var(--muted)] hover:text-[var(--text)]'}`}
                >
                  {label}
                  {key === 'instructions' && !!pinnedInstructions && (
                    <span
                      className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
                      aria-label="Instructions saved"
                    />
                  )}
                </button>
              ))}
            </div>
            <div
              id={`${id}-${tab}-panel`}
              role="tabpanel"
              aria-labelledby={`${id}-${tab}-tab`}
              tabIndex={0}
              className="min-h-0 overflow-y-auto px-4 pb-4 chat-scrollbar"
            >
              {tab === 'context' && (
                <>
                  <div className="divide-y divide-[var(--border)]">
                    {sources.map(([key, label, description]) => (
                      <label key={key} className="flex cursor-pointer items-start gap-4 py-3">
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-medium">{label}</span>
                          <span className="mt-1 block text-[11px] leading-relaxed text-[var(--muted)]">
                            {description}
                          </span>
                        </span>
                        <span className="relative mt-0.5 shrink-0">
                          <input
                            type="checkbox"
                            className="peer sr-only"
                            checked={preferences[key]}
                            onChange={(event) => onPreferenceChange(key, event.target.checked)}
                            aria-label={label}
                          />
                          <span
                            aria-hidden="true"
                            className="block h-5 w-8 rounded-full bg-[var(--muted)]/30 transition-colors peer-checked:bg-[var(--accent)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--accent)] after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:after:translate-x-3"
                          />
                        </span>
                      </label>
                    ))}
                  </div>
                  <button
                    type="button"
                    className={`${actionClass} mt-1`}
                    onClick={() => {
                      setOpen(false)
                      onManageMemory()
                    }}
                  >
                    Manage saved memory
                  </button>
                  {hasChapters && (
                    <div className="mt-4 space-y-2 border-t border-[var(--border)] pt-3">
                      <p className="text-xs font-medium">Manuscript context</p>
                      <p role="status" className="text-[11px] leading-relaxed text-[var(--muted)]">
                        {storyContextSummary}
                      </p>
                      <button
                        type="button"
                        className={actionClass}
                        disabled={busy}
                        onClick={() => {
                          setOpen(false)
                          onBuildContext()
                        }}
                      >
                        {hasStoryContext ? 'Rebuild story context' : 'Build story context'}
                      </button>
                    </div>
                  )}
                  {resolvedMode && (
                    <p className="mt-3 text-[11px] text-[var(--muted)]">
                      Assistant mode:{' '}
                      {{ brainstormer: 'Brainstormer', editor: 'Editor', critique: 'Critique' }[
                        resolvedMode
                      ] || resolvedMode}
                    </p>
                  )}
                </>
              )}
              {tab === 'instructions' && (
                <div className="space-y-3">
                  <label className="block text-xs font-medium">
                    Pinned instructions
                    <textarea
                      rows={5}
                      value={instructions}
                      onChange={(event) => setInstructions(event.target.value)}
                      placeholder="For example: Use British English and keep dialogue informal."
                      className="mt-2 w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2.5 text-xs leading-relaxed outline-none focus:border-[var(--accent)]/50"
                    />
                  </label>
                  <p className="text-[11px] leading-relaxed text-[var(--muted)]">
                    Saved instructions are sent with every message in this conversation.
                  </p>
                  <button
                    type="button"
                    className={actionClass}
                    disabled={instructions === (pinnedInstructions || '')}
                    onClick={() => onSaveInstructions(instructions)}
                  >
                    {instructions === (pinnedInstructions || '') ? 'Saved' : 'Save instructions'}
                  </button>
                </div>
              )}
              {tab === 'project' && <ProjectAIControls embedded busy={busy} />}
            </div>
          </div>,
          portalHost
        )}
    </>
  )
}
ChatSettings.propTypes = {
  anchorRef: PropTypes.object.isRequired,
  sessionKey: PropTypes.string.isRequired,
  preferences: PropTypes.object.isRequired,
  pinnedInstructions: PropTypes.string,
  resolvedMode: PropTypes.string,
  onPreferenceChange: PropTypes.func.isRequired,
  onSaveInstructions: PropTypes.func.isRequired,
  onManageMemory: PropTypes.func.isRequired,
  storyContextSummary: PropTypes.string,
  hasChapters: PropTypes.bool,
  hasStoryContext: PropTypes.bool,
  busy: PropTypes.bool,
  onBuildContext: PropTypes.func.isRequired
}
