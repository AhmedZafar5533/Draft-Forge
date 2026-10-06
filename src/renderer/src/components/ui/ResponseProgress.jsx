import { useState } from 'react'
import PropTypes from 'prop-types'
import { Brain, Check, ChevronDown, CircleAlert, FileText, LoaderCircle } from 'lucide-react'

export default function ResponseProgress({
  msg,
  isGenerating,
  hasContent,
  attachedFileName,
  activeStatus
}) {
  const preparing = isGenerating && !(msg.responseStarted || hasContent)
  const phase = preparing ? 'preparing' : 'response'
  const [disclosure, setDisclosure] = useState({ phase, expanded: preparing })
  // A new lookup reopens the process; the first answer token collapses it.
  // Keep manual expansion available during streaming and after completion.
  if (disclosure.phase !== phase) setDisclosure({ phase, expanded: preparing })
  const steps = msg.processSteps || []
  const activeStep = [...steps].reverse().find((step) => step.status === 'active')
  const duration =
    msg.processCompletedAt && msg.processStartedAt
      ? Math.max(1, Math.round((msg.processCompletedAt - msg.processStartedAt) / 1000))
      : msg.thoughtDuration
  const label = isGenerating
    ? `${activeStep?.label || (activeStatus === 'reviewing_chapter' ? 'Reviewing chapter continuity' : preparing ? 'Thinking' : 'Writing response')}…`
    : msg.status === 'cancelled'
      ? 'Response stopped'
      : msg.status === 'failed'
        ? 'Response interrupted'
        : `Process${duration ? ` · ${duration}s` : ''}`
  return (
    <div className="select-none">
      <button
        type="button"
        onClick={() => setDisclosure({ phase, expanded: !disclosure.expanded })}
        aria-expanded={disclosure.expanded}
        title={disclosure.expanded ? 'Hide process' : 'View process'}
        className="inline-flex items-center gap-1.5 text-[12px] text-[var(--muted)] hover:text-[var(--text)] transition-colors group py-0.5 -ml-0.5"
      >
        <Brain
          size={12}
          className={isGenerating ? 'text-purple-500 animate-pulse' : 'text-purple-500/70'}
        />
        <span className={isGenerating ? 'shiny-shimmer-text' : 'font-medium'}>{label}</span>
        <ChevronDown
          size={11}
          className={`opacity-50 transition-transform duration-200 ${disclosure.expanded ? 'rotate-180' : ''}`}
        />
      </button>
      {disclosure.expanded && (
        <div className="mt-2 ml-[5px] pl-4 border-l border-[var(--border)]/60 space-y-2 text-[12px]">
          {attachedFileName && !steps.length && (
            <div className="flex items-center gap-2 text-[var(--muted)]">
              <FileText size={11} />
              <span>{preparing ? `Reading ${attachedFileName}…` : `Read ${attachedFileName}`}</span>
            </div>
          )}
          {steps.length ? (
            steps.map((step) => (
              <div key={step.id} className="flex items-center gap-2 text-[var(--muted)]">
                {step.status === 'active' ? (
                  <LoaderCircle size={11} className="shrink-0 animate-spin text-purple-500" />
                ) : step.status === 'complete' ? (
                  <Check size={11} className="shrink-0 text-emerald-500/80" />
                ) : (
                  <CircleAlert size={11} className="shrink-0 opacity-60" />
                )}
                <span className={step.status === 'active' ? 'shiny-shimmer-text' : ''}>
                  {step.label}
                  {step.status === 'active'
                    ? '…'
                    : step.status === 'unavailable'
                      ? ' · unavailable'
                      : ''}
                </span>
              </div>
            ))
          ) : (
            <span className="text-[var(--muted)]">
              {preparing ? 'Thinking…' : 'Response ready'}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
ResponseProgress.propTypes = {
  msg: PropTypes.object.isRequired,
  isGenerating: PropTypes.bool,
  hasContent: PropTypes.bool,
  attachedFileName: PropTypes.string,
  activeStatus: PropTypes.string
}
