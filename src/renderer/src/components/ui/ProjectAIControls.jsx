import { useState, useEffect, useCallback } from 'react'
import PropTypes from 'prop-types'
import { useProjectStore } from '../../store/projectStore'
import { useAIStore } from '../../store/aiStore'
import { projectAISettings } from '../../../../shared/projectAISettings'
import { aiRequest } from '../../utils/aiRequest'
import { useStore } from '../../store/store'
import { getOrderedManuscriptFiles } from '../../utils/textUtils'

export default function ProjectAIControls({ embedded = false, busy = false }) {
  const project = useProjectStore((state) => state.currentProject)
  const saveSettings = useAIStore((state) => state.setProjectAISettings)
  const refresh = useAIStore((state) => state.refreshStoryContextNow)
  const notice = useAIStore((state) => state.storyRefreshNotice)
  const refreshing = useAIStore((state) => !!state.storyRefreshStatus)
  const generating = useAIStore((state) => state.isGenerating)
  const chapterCount = useStore((state) => getOrderedManuscriptFiles(state.items).length)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [usage, setUsage] = useState(null)
  const [tasks, setTasks] = useState([])
  const [expanded, setExpanded] = useState(false)
  useEffect(() => {
    if ((!expanded && !embedded) || !project?.path || !window.api?.project?.aiTasks) return
    let active = true
    const update = () =>
      window.api.project
        .aiTasks(project.path)
        .then((value) => {
          if (active) setTasks(value)
        })
        .catch(() => {})
    void update()
    const timer = setInterval(update, 2000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [expanded, embedded, project?.path])
  const loadUsage = useCallback(async () => {
    try {
      const response = await aiRequest('/auth/usage')
      const data = await response.json()
      if (!response.ok || !data.today) throw new Error(data.error || 'Usage unavailable')
      setUsage(data.today)
      setError('')
    } catch (failure) {
      setError(failure.message)
    }
  }, [])
  useEffect(() => {
    if (embedded && project?.path) void loadUsage()
  }, [embedded, project?.path, loadUsage])
  if (!project) return null
  const settings = projectAISettings(project.manifest?.aiSettings)
  const update = async (changes) => {
    setSaving(true)
    setError('')
    try {
      await saveSettings(changes)
    } catch (failure) {
      setError(failure.message)
    } finally {
      setSaving(false)
    }
  }
  const number = (value) => Number(value || 0).toLocaleString()
  const content = (
    <div className="flex flex-col gap-3 text-xs text-[var(--text)]">
      <button
        disabled={saving}
        onClick={() => update({ paused: !settings.paused })}
        className="self-start rounded-lg border border-[var(--border)] px-3 py-2 font-medium hover:bg-[var(--surface-3)] disabled:opacity-50"
      >
        {settings.paused ? 'Resume project AI' : 'Pause project AI'}
      </button>
      <label className="flex cursor-pointer items-center justify-between gap-3">
        <span>Refresh story context after saves</span>
        <span className="relative shrink-0">
          <input
            type="checkbox"
            className="peer sr-only"
            checked={settings.automaticRefresh}
            disabled={saving}
            onChange={(event) => update({ automaticRefresh: event.target.checked })}
          />
          <span
            aria-hidden="true"
            className="block h-5 w-8 rounded-full bg-[var(--muted)]/30 transition-colors peer-checked:bg-[var(--accent)] peer-disabled:opacity-40 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--accent)] after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:after:translate-x-3"
          />
        </span>
      </label>
      <label className="flex justify-between gap-3 items-center">
        Automatic chapter limit
        <select
          className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1.5"
          aria-label="Automatic chapter limit"
          value={settings.maxAutomaticChapters}
          disabled={saving}
          onChange={(event) => update({ maxAutomaticChapters: Number(event.target.value) })}
        >
          {[...new Set([1, 3, 5, 10, settings.maxAutomaticChapters])]
            .sort((a, b) => a - b)
            .map((count) => (
              <option key={count} value={count}>
                {count}
              </option>
            ))}
        </select>
      </label>
      <p className="text-[11px] leading-relaxed text-[var(--muted)]">
        Larger rebuilds wait for a manual start. Pausing stops AI requests; your writing stays
        available.
      </p>
      {notice && <p role="status">{notice}</p>}
      <p role="status">
        {generating
          ? 'Chat generating'
          : refreshing
            ? 'Story context refreshing'
            : 'No chat or context refresh running'}
      </p>
      {tasks.map((task) => (
        <div key={task.id}>
          {task.task} · {task.cancelling ? 'Cancelling' : 'Running'}{' '}
          <button
            className="underline"
            onClick={() => window.api.rules.cancel(project.path, task.id)}
          >
            Cancel
          </button>
        </div>
      ))}
      <button
        className="self-start rounded-lg border border-[var(--border)] px-3 py-2 font-medium hover:bg-[var(--surface-3)] disabled:opacity-50"
        disabled={settings.paused || refreshing || generating || busy}
        onClick={() => refresh(project.path, { manual: true })}
      >
        Refresh story context now (up to {chapterCount} chapters)
      </button>
      {usage && (
        <details className="rounded-lg border border-[var(--border)] p-3 text-[11px] text-[var(--muted)]">
          <summary className="cursor-pointer">
            Daily allowance · {number(usage.remainingTokens)} tokens remaining
          </summary>
          <p className="mt-2 leading-relaxed">
            Daily allowance: {number(usage.remainingTokens)} remaining · {number(usage.totalTokens)}{' '}
            reported tokens
            {' · '}
            {number(usage.reservedTokens)} reserved · {number(usage.unresolvedTokens)} unresolved
          </p>
        </details>
      )}
      <button className="self-start underline" onClick={loadUsage}>
        Refresh allowance
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  )
  if (embedded) return content
  return (
    <details
      className="px-5 py-2 border-b border-[var(--border)] text-xs text-[var(--muted)]"
      onToggle={(event) => {
        setExpanded(event.currentTarget.open)
        if (event.currentTarget.open) void loadUsage()
      }}
    >
      <summary className="cursor-pointer">
        AI controls ·{' '}
        {settings.paused
          ? 'Paused'
          : settings.automaticRefresh
            ? 'Automatic context'
            : 'Manual context'}
      </summary>
      {content}
    </details>
  )
}
ProjectAIControls.propTypes = { embedded: PropTypes.bool, busy: PropTypes.bool }
