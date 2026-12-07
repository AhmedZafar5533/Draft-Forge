import { useState } from 'react'
import PropTypes from 'prop-types'
import { Feather, Loader2 } from 'lucide-react'
import StoryRulesPanel from './StoryRulesPanel'

export default function StoryRulesChatMessage({
  message,
  currentProjectPath,
  running = false,
  signal,
  onComplete,
  onDiscoveryComplete,
  onCancel,
  onEditBible
}) {
  const [expanded, setExpanded] = useState(false)
  const discovering = running && message.reviewStatus === 'discovering'
  const completed = message.reviewStatus === 'complete'
  const sameProject = message.projectPath === currentProjectPath
  return (
    <section aria-label="Suggested story rules" className="space-y-4 min-w-0 text-[var(--text)]">
      <div className="flex items-start gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-[var(--accent)]">
          <Feather size={15} aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <h3 className="text-sm font-semibold">Suggested story rules</h3>
          <p className="text-[13px] leading-relaxed text-[var(--muted)]">
            {completed
              ? message.reviewSummary || 'Your rule decisions are saved.'
              : 'Choose which rules to add to your story. You can edit their wording, scope, and conditions before adding them.'}
          </p>
        </div>
        {running && (
          <button
            type="button"
            onClick={onCancel}
            className="shrink-0 rounded-lg border border-[var(--border)] px-3 py-2 text-xs hover:bg-[var(--surface-3)]"
          >
            Cancel check
          </button>
        )}
      </div>
      {discovering ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-[var(--border)] p-4 text-sm text-[var(--muted)]"
        >
          <Loader2 size={16} className="shrink-0 animate-spin" aria-hidden="true" />
          {message.discoveryProgress || 'Reading the opening chapters for suggested rules…'}
        </div>
      ) : !sameProject ? (
        <p className="text-xs text-[var(--muted)]">
          Open this conversation’s project to review its saved rules.
        </p>
      ) : (
        <>
          {message.discoverySummary && !completed && (
            <p role="status" className="text-xs text-[var(--muted)]">
              {message.discoverySummary}
            </p>
          )}
          {message.discoveryError && (
            <p role="alert" className="text-xs text-[var(--muted)]">
              {message.discoveryError} You can retry discovery below.
            </p>
          )}
          {!running &&
            message.requiresSetup &&
            ['discovering', 'reviewing', 'cancelled'].includes(message.reviewStatus) && (
              <p className="text-xs text-[var(--muted)]">
                This check is paused. You can review saved suggestions here and start a new check
                when ready.
              </p>
            )}
          {completed && (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
              className="rounded-lg border border-[var(--border)] px-3 py-2 text-xs hover:bg-[var(--surface-3)]"
            >
              {expanded ? 'Hide rules' : 'Review saved rules'}
            </button>
          )}
          {(!completed || expanded) && (
            <StoryRulesPanel
              projectPath={message.projectPath}
              projectId={message.projectId}
              inlineChat
              signal={signal}
              onEditBible={onEditBible}
              onReviewComplete={onComplete}
              onDiscoveryComplete={onDiscoveryComplete}
              reviewActionLabel={
                running
                  ? message.discoveryError
                    ? 'Continue without suggested rules'
                    : 'Continue consistency check'
                  : 'Done reviewing'
              }
            />
          )}
        </>
      )}
    </section>
  )
}
StoryRulesChatMessage.propTypes = {
  message: PropTypes.object.isRequired,
  currentProjectPath: PropTypes.string,
  running: PropTypes.bool,
  signal: PropTypes.object,
  onComplete: PropTypes.func,
  onDiscoveryComplete: PropTypes.func,
  onCancel: PropTypes.func,
  onEditBible: PropTypes.func.isRequired
}
