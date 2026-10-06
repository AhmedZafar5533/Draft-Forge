import { useCallback, useEffect, useRef, useState } from 'react'
import PropTypes from 'prop-types'
import { useStore } from '../../store/store'
import { aiRequest } from '../../utils/aiRequest'
import { flushPendingSaves } from '../../utils/pendingSaves'
import { getOrderedManuscriptFiles } from '../../utils/textUtils'
import { runStoryAnalysis } from '../../utils/storyAnalysis'

const button =
  'rounded border border-stone-300 dark:border-stone-600 px-3 py-1.5 text-xs disabled:opacity-40 hover:bg-stone-100 dark:hover:bg-stone-800'
const field =
  'w-full rounded border border-stone-300 dark:border-stone-600 bg-transparent p-2 text-sm'
const labels = {
  pending: 'Needs review',
  unevaluated: 'Comparison incomplete',
  invalid: 'Evidence unavailable',
  deferred: 'Deferred',
  rejected: 'Rejected'
}

function ProposalCard({ proposal, registry, busy, decide, propose, showSource }) {
  const [statement, setStatement] = useState(proposal.statement)
  const [scope, setScope] = useState(proposal.scope)
  const [conditions, setConditions] = useState(proposal.conditions)
  const [operation, setOperation] = useState(proposal.operation)
  const [targetId, setTargetId] = useState(proposal.targetId || '')
  const [resolve, setResolve] = useState(false)
  const [reason, setReason] = useState('')
  const [identifiedIds, setIdentifiedIds] = useState([])
  const changed =
    statement !== proposal.statement ||
    scope !== proposal.scope ||
    conditions !== proposal.conditions ||
    operation !== proposal.operation ||
    targetId !== (proposal.targetId || '')
  const conflicts = [
    ...new Set([
      ...(proposal.conflicts || []),
      ...identifiedIds,
      ...(['replace', 'exception'].includes(proposal.operation) ? [proposal.targetId] : [])
    ])
  ].filter(Boolean)
  const canonConflict = conflicts.some(
    (id) =>
      id.startsWith('canon:') &&
      (!proposal.assessment?.complete || (proposal.assessment.conflicts || []).includes(id))
  )
  return (
    <article className="space-y-3 rounded-lg border border-stone-200 dark:border-stone-700 p-4">
      <div className="flex justify-between gap-3 text-xs">
        <strong>{labels[proposal.status] || proposal.status}</strong>
        <span>{proposal.operation}</span>
      </div>
      <label className="block text-xs">
        Rule
        <textarea
          aria-label="Proposed rule"
          className={field}
          value={statement}
          onChange={(e) => setStatement(e.target.value)}
          rows={2}
        />
      </label>
      <label className="block text-xs">
        Applies to
        <input
          aria-label="Rule scope"
          className={field}
          value={scope}
          onChange={(e) => setScope(e.target.value)}
        />
      </label>
      <label className="block text-xs">
        Conditions
        <input
          aria-label="Rule conditions"
          className={field}
          value={conditions}
          onChange={(e) => setConditions(e.target.value)}
        />
      </label>
      <label className="block text-xs">
        Change type
        <select className={field} value={operation} onChange={(e) => setOperation(e.target.value)}>
          <option value="add">New independent rule</option>
          <option value="explain">Supporting explanation</option>
          <option value="replace">Replace an existing rule</option>
          <option value="exception">Scoped exception</option>
        </select>
      </label>
      {operation !== 'add' && (
        <label className="block text-xs">
          Affected rule
          <select className={field} value={targetId} onChange={(e) => setTargetId(e.target.value)}>
            <option value="">Select a rule</option>
            {registry.rules
              .filter((rule) => rule.status !== 'superseded')
              .map((rule) => (
                <option key={rule.id} value={rule.id}>
                  {rule.statement}
                </option>
              ))}
          </select>
        </label>
      )}
      <p className="text-xs text-stone-500">
        {proposal.reason}
        {proposal.assessment?.reason ? ` — ${proposal.assessment.reason}` : ''}
        {proposal.unidentifiedConflict
          ? ' The system could not identify the conflicting rule, so this proposal cannot be approved yet.'
          : ''}
      </p>
      {proposal.unidentifiedConflict && (
        <div className="space-y-2 text-xs">
          <p>Identify the existing rule affected by this change, then explain your resolution.</p>
          {registry.rules
            .filter((r) => r.status === 'active')
            .map((rule) => (
              <label className="flex gap-2" key={rule.id}>
                <input
                  type="checkbox"
                  checked={identifiedIds.includes(rule.id)}
                  onChange={(e) =>
                    setIdentifiedIds((ids) =>
                      e.target.checked ? [...ids, rule.id] : ids.filter((id) => id !== rule.id)
                    )
                  }
                />
                {rule.statement}
              </label>
            ))}
        </div>
      )}
      {(proposal.evidence || []).map((e, i) => (
        <button
          key={`${e.chapterId}-${e.start}-${i}`}
          onClick={() => showSource(e)}
          className="block w-full border-l-2 border-indigo-400 pl-3 text-left text-xs italic"
        >
          “{e.quote}”{' '}
          <span className="not-italic text-stone-500">
            Chapter {(registry.sources[e.chapterId]?.index ?? e.chapterIndex) + 1} · View source
          </span>
        </button>
      ))}
      {!!conflicts.length && (
        <div className="space-y-2 rounded bg-amber-50 dark:bg-amber-950/20 p-3 text-xs">
          <strong>Conflicting constraints</strong>
          {conflicts.map((id) => {
            const rule =
              registry.rules.find((r) => r.id === id) ||
              registry.proposals.find((p) => p.id === id) ||
              registry.canonRules.find((r) => r.id === id)
            return (
              <div key={id}>
                <p>{rule?.statement || id}</p>
                {rule?.evidence?.[0] && (
                  <button className={button} onClick={() => showSource(rule.evidence[0])}>
                    View conflicting source
                  </button>
                )}
              </div>
            )
          })}
          {canonConflict ? (
            <p>
              Edit the conflicting entry in World & Setting or the relevant Story Bible section,
              then re-evaluate this proposal.
            </p>
          ) : (
            <label className="flex gap-2">
              <input
                type="checkbox"
                checked={resolve}
                onChange={(e) => setResolve(e.target.checked)}
              />
              Resolve the listed conflicts: replace conflicting local rules, reject competing
              proposals, and acknowledge any Bible conflict already corrected.
            </label>
          )}
        </div>
      )}
      <label className="block text-xs">
        Decision note{proposal.unidentifiedConflict ? ' (required)' : ' (optional)'}
        <input className={field} value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        {changed ? (
          <button
            className={button}
            disabled={busy || !statement.trim()}
            onClick={() =>
              propose(
                {
                  ...proposal,
                  statement,
                  scope,
                  conditions,
                  operation,
                  targetId: operation === 'add' ? '' : targetId,
                  targetVersion:
                    registry.rules.find((rule) => rule.id === targetId)?.version ?? null,
                  manual: true
                },
                proposal.id
              )
            }
          >
            Check edited proposal
          </button>
        ) : (
          <>
            <button
              className={button}
              disabled={
                busy ||
                proposal.evaluatedCanonRevision !== registry.canonRevision ||
                canonConflict ||
                (proposal.unidentifiedConflict && (!identifiedIds.length || !reason.trim())) ||
                (conflicts.length > 0 && !resolve)
              }
              onClick={() =>
                decide({
                  type: 'approve',
                  proposalId: proposal.id,
                  resolveIds: resolve ? conflicts : [],
                  acknowledgeConflict: proposal.unidentifiedConflict && resolve,
                  reason
                })
              }
            >
              {conflicts.length ? 'Approve resolution' : 'Approve'}
            </button>
            <button
              className={button}
              disabled={busy}
              onClick={() => propose({ ...proposal, manual: true })}
            >
              Re-evaluate
            </button>
          </>
        )}
        <button
          className={button}
          disabled={busy}
          onClick={() => decide({ type: 'reject', proposalId: proposal.id, reason })}
        >
          Reject
        </button>
        <button
          className={button}
          disabled={busy}
          onClick={() => decide({ type: 'defer', proposalId: proposal.id, reason })}
        >
          Defer
        </button>
      </div>
    </article>
  )
}
ProposalCard.propTypes = {
  proposal: PropTypes.object.isRequired,
  registry: PropTypes.object.isRequired,
  busy: PropTypes.bool,
  decide: PropTypes.func.isRequired,
  propose: PropTypes.func.isRequired,
  showSource: PropTypes.func.isRequired
}

export default function StoryRulesPanel({
  projectPath,
  projectId,
  bible,
  onEditBible,
  onReviewComplete
}) {
  const [registry, setRegistry] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState('')
  const [count, setCount] = useState(2)
  const [newRule, setNewRule] = useState('')
  const [source, setSource] = useState(null)
  const [showDeferred, setShowDeferred] = useState(false)
  const [showRejected, setShowRejected] = useState(false)
  const controller = useRef(null)
  const load = useCallback(async () => {
    try {
      setRegistry(await window.api.rules.read(projectPath))
    } catch (e) {
      setError(e.message)
    }
  }, [projectPath, bible?._revision])
  useEffect(() => {
    load()
    window.addEventListener('story-rules-updated', load)
    return () => {
      controller.current?.abort()
      window.removeEventListener('story-rules-updated', load)
    }
  }, [load])
  const perform = async (action) => {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  const decide = (action) =>
    perform(async () => {
      const next = await window.api.rules.decide(projectPath, registry.revision, action)
      setRegistry(next)
      window.dispatchEvent(new Event('story-rules-updated'))
      if (
        action.type === 'completeSetup' ||
        (action.type === 'settings' && action.enabled === false)
      )
        onReviewComplete?.()
    })
  const propose = (candidate, replaces) =>
    perform(async () => {
      let current = await window.api.rules.read(projectPath)
      current = await window.api.rules.propose(projectPath, current.revision, candidate)
      if (replaces)
        current = await window.api.rules.decide(projectPath, current.revision, {
          type: 'reject',
          proposalId: replaces,
          reason: 'Replaced by an author-edited proposal'
        })
      setRegistry(current)
      setNewRule('')
    })
  const scan = () =>
    perform(async () => {
      await flushPendingSaves()
      const files = getOrderedManuscriptFiles(useStore.getState().items)
      if (!files.length) throw new Error('Add a manuscript chapter to discover its rules.')
      controller.current = new AbortController()
      try {
        await runStoryAnalysis({
          projectPath,
          files,
          api: window.api,
          request: (url, options) =>
            aiRequest(url, { ...options, token: useStore.getState().token }),
          signal: controller.current.signal,
          setupCount: registry.setupComplete ? 0 : Math.min(count, files.length),
          onProgress: (p) => setProgress(`Reading ${p.chapter} (${p.current}/${p.total})`)
        })
        await load()
        setProgress('Rules updated. Review the proposals below.')
      } finally {
        controller.current = null
      }
    })
  const showSource = (evidence) =>
    perform(async () => {
      const data = await window.api.file.read(evidence.chapterId)
      if (!data.success) throw new Error(data.error || 'Source unavailable')
      const { extractPlainText } = await import('../../utils/textUtils')
      const text = data.plainText ?? extractPlainText(data.content).trim()
      setSource({
        ...evidence,
        chapterIndex: registry.sources[evidence.chapterId]?.index ?? evidence.chapterIndex,
        stale: data.sourceHash !== evidence.sourceHash,
        context: text.slice(Math.max(0, evidence.start - 400), evidence.end + 400)
      })
    })
  if (!registry)
    return (
      <div className="space-y-2">
        <p className="text-sm">{error || 'Loading story rules…'}</p>
        {error.includes('restore the last valid snapshot') && (
          <button
            className={button}
            disabled={busy}
            onClick={() =>
              perform(async () => {
                await window.api.rules.decide(projectPath, 0, { type: 'recover' })
                await load()
              })
            }
          >
            Restore last valid rule snapshot
          </button>
        )}
      </div>
    )
  const pending = registry.proposals.filter(
    (p) =>
      ['pending', 'unevaluated', 'invalid'].includes(p.status) ||
      (showDeferred && p.status === 'deferred') ||
      (showRejected && p.status === 'rejected')
  )
  return (
    <section className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold">Story Rules</h2>
        <p className="mt-1 text-sm text-stone-500">
          Review your foundation once. Supported compatible rules can then be added automatically;
          conflicts come back to you.
        </p>
      </div>
      {error && (
        <p role="alert" className="rounded bg-red-50 dark:bg-red-950/20 p-3 text-sm text-red-600">
          {error}
        </p>
      )}
      {registry.canonUnavailable && (
        <p role="status" className="text-sm text-amber-600">
          Approved canon could not be refreshed. Automatic rules are suspended and approval requires
          a successful refresh. Your saved decisions are preserved.
        </p>
      )}
      {!registry.enabled ? (
        <button
          className={button}
          disabled={busy}
          onClick={() => decide({ type: 'settings', enabled: true })}
        >
          Set up story rules
        </button>
      ) : (
        <>
          <div className="space-y-3 rounded-lg bg-stone-50 dark:bg-stone-900 p-4">
            <strong className="text-sm">
              {registry.setupComplete ? 'Foundation reviewed' : 'Initial author review'}
            </strong>
            {!registry.setupComplete && (
              <label className="block text-sm">
                Opening chapters to read{' '}
                <input
                  type="number"
                  min="1"
                  max="20"
                  className="ml-2 w-16 rounded border p-1 bg-transparent"
                  value={count}
                  onChange={(e) => setCount(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                />
              </label>
            )}
            <div className="flex flex-wrap gap-2">
              <button className={button} disabled={busy} onClick={scan}>
                {registry.setupComplete ? 'Refresh manuscript rules' : 'Discover opening rules'}
              </button>
              {busy && controller.current && (
                <button className={button} onClick={() => controller.current.abort()}>
                  Stop
                </button>
              )}
              {!registry.setupComplete && (
                <button
                  className={button}
                  disabled={busy}
                  onClick={() => decide({ type: 'completeSetup' })}
                >
                  {onReviewComplete ? 'Finish review and run check' : 'Finish initial review'}
                </button>
              )}
            </div>
            {!registry.setupComplete && (
              <p className="text-xs text-stone-500">
                Approve, edit, reject or defer each proposal. Finishing leaves unresolved proposals
                deferred; you can finish with no rules.
              </p>
            )}
            {registry.setupComplete && (
              <label className="flex gap-2 text-sm">
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={registry.automatic}
                  onChange={(e) => decide({ type: 'settings', automatic: e.target.checked })}
                />
                Automatically accept supported compatible additions
              </label>
            )}
            <label className="flex gap-2 text-sm">
              <input
                type="checkbox"
                disabled={busy}
                checked={!!registry.shadow}
                onChange={(e) => decide({ type: 'settings', shadow: e.target.checked })}
              />
              Preview automatic decisions for author review
            </label>
            <button
              className={button}
              disabled={busy}
              onClick={() => decide({ type: 'settings', enabled: false })}
            >
              Disable dynamic rules
            </button>
            {progress && (
              <p role="status" className="text-xs">
                {progress}
              </p>
            )}
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              propose({
                statement: newRule,
                scope: 'global',
                conditions: '',
                operation: 'add',
                manual: true
              })
            }}
          >
            <input
              className={field}
              aria-label="Add a story rule"
              placeholder="Add a rule in your own words…"
              value={newRule}
              onChange={(e) => setNewRule(e.target.value)}
            />
            <button className={button} disabled={busy || !newRule.trim()}>
              Check rule
            </button>
          </form>
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Review ({pending.length})</h3>
            <div className="flex gap-3">
              <label className="text-xs">
                <input
                  type="checkbox"
                  checked={showDeferred}
                  onChange={(e) => setShowDeferred(e.target.checked)}
                />{' '}
                Show deferred
              </label>
              <label className="text-xs">
                <input
                  type="checkbox"
                  checked={showRejected}
                  onChange={(e) => setShowRejected(e.target.checked)}
                />{' '}
                Show rejected
              </label>
            </div>
          </div>
          {!pending.length && (
            <p className="text-sm text-stone-500">No proposals awaiting review.</p>
          )}
          {pending.map((p) =>
            p.status === 'rejected' ? (
              <article key={p.id} className="rounded border p-4 space-y-2">
                <p className="text-sm">{p.statement}</p>
                <p className="text-xs">Rejected · {p.reason}</p>
                <button
                  className={button}
                  disabled={busy}
                  onClick={() => propose({ ...p, manual: true })}
                >
                  Reconsider
                </button>
              </article>
            ) : (
              <ProposalCard
                key={`${p.id}-${p.status}-${p.statement}`}
                proposal={p}
                registry={registry}
                busy={busy}
                decide={decide}
                propose={propose}
                showSource={showSource}
              />
            )
          )}
          <h3 className="font-semibold">Accepted rules</h3>
          {registry.rules
            .filter((r) => r.status !== 'superseded')
            .map((rule) => {
              const staleCitation = rule.evidence.some(
                (e) => registry.sources[e.chapterId]?.hash !== e.sourceHash
              )
              const staleFoundation = (
                rule.establishingEvidence ||
                rule.evidence.filter((e) => e.chapterIndex <= rule.introducedAt)
              ).some((e) => registry.sources[e.chapterId]?.hash !== e.sourceHash)
              const stale =
                rule.status === 'suspended' ||
                (rule.origin === 'auto_accepted' &&
                  (rule.canonRevision !== registry.canonRevision || staleFoundation))
              return (
                <article
                  key={rule.id}
                  className="space-y-2 rounded-lg border border-stone-200 dark:border-stone-700 p-4"
                >
                  <p className="text-sm font-medium">{rule.statement}</p>
                  <p className="text-xs text-stone-500">
                    {rule.scope}
                    {rule.conditions ? ` · ${rule.conditions}` : ''} ·{' '}
                    {rule.origin === 'author_approved'
                      ? 'Author approved'
                      : 'Automatically accepted'}
                    {stale
                      ? ' · Suspended until revalidated'
                      : staleCitation
                        ? ' · Source citation is outdated'
                        : ''}
                  </p>
                  {rule.explanations?.map((e) => (
                    <div key={e.proposalId} className="flex gap-2 text-xs">
                      <p>{e.statement}</p>
                      <button
                        className={button}
                        disabled={busy}
                        onClick={() =>
                          decide({
                            type: 'undo',
                            ruleId: rule.id,
                            ruleVersion: rule.version,
                            explanationId: e.proposalId
                          })
                        }
                      >
                        Undo explanation
                      </button>
                    </div>
                  ))}
                  <div className="flex flex-wrap gap-2">
                    <button
                      className={button}
                      disabled={busy}
                      onClick={() =>
                        propose({
                          ...rule,
                          operation: 'replace',
                          targetId: rule.id,
                          targetVersion: rule.version,
                          manual: true
                        })
                      }
                    >
                      Propose an edit
                    </button>
                    <button
                      className={button}
                      disabled={busy}
                      onClick={() =>
                        decide({ type: 'undo', ruleId: rule.id, ruleVersion: rule.version })
                      }
                    >
                      Retire / undo
                    </button>
                    {rule.evidence?.[0] && (
                      <button
                        className={button}
                        disabled={busy}
                        onClick={() => showSource(rule.evidence[0])}
                      >
                        View evidence
                      </button>
                    )}
                  </div>
                </article>
              )
            })}
        </>
      )}
      {!!bible?.world?.lore?.length && (
        <div className="space-y-2">
          <h3 className="font-semibold">Approved Story Bible rules</h3>
          {bible.world.lore.map((rule, index) => (
            <p className="border-l-2 border-indigo-400 pl-3 text-sm" key={index}>
              {typeof rule === 'string' ? rule : JSON.stringify(rule)}
            </p>
          ))}
          <button className={button} onClick={onEditBible}>
            Edit in World & Setting
          </button>
        </div>
      )}
      <details>
        <summary className="cursor-pointer text-sm font-semibold">
          Decision history ({registry.history.length})
        </summary>
        <div className="mt-3 space-y-2">
          {registry.history
            .slice()
            .reverse()
            .map((entry, i) => (
              <div key={i} className="border-b border-stone-200 dark:border-stone-700 py-2 text-xs">
                <p>
                  {entry.action.replaceAll('_', ' ')} · {entry.actor} ·{' '}
                  {new Date(entry.at).toLocaleString()}
                </p>
                <p>{entry.statement || entry.reason}</p>
              </div>
            ))}
        </div>
      </details>
      {source && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Rule evidence"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-6"
        >
          <div className="max-h-[80vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white dark:bg-stone-900 p-6 space-y-4">
            <div className="flex justify-between">
              <strong>Chapter {source.chapterIndex + 1}</strong>
              <button className={button} onClick={() => setSource(null)}>
                Close
              </button>
            </div>
            {source.stale && (
              <p className="text-amber-600 text-sm">
                The chapter changed since this evidence was recorded. The quote below is the
                original evidence.
              </p>
            )}
            <blockquote className="border-l-2 border-indigo-400 pl-4">{source.quote}</blockquote>
            <p className="whitespace-pre-wrap text-sm">{source.context}</p>
          </div>
        </div>
      )}
    </section>
  )
}
StoryRulesPanel.propTypes = {
  projectPath: PropTypes.string.isRequired,
  projectId: PropTypes.string.isRequired,
  bible: PropTypes.object,
  onEditBible: PropTypes.func.isRequired,
  onReviewComplete: PropTypes.func
}
