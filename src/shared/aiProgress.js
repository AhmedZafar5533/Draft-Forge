const labels = {
  connecting: 'Preparing request',
  routing: 'Understanding your request',
  building_context: 'Selecting relevant context',
  reasoning: 'Thinking',
  streaming: 'Writing response',
  retrieving_context: 'Reading requested context',
  reviewing_chapter: 'Reviewing chapter continuity'
}

export function statusStep(status, round = 0) {
  const label = labels[status]
  return label ? { id: `model:${round}:${status}`, label, status: 'active' } : null
}

export function toolStep(tool, round, tree = {}) {
  const title = tree[tool.arguments?.fileId]?.name
  const label =
    {
      search_story_bible: 'Reading story bible',
      search_project_memory: 'Reading memory',
      search_previous_chats: 'Reading previous conversations',
      search_manuscript: 'Searching manuscript',
      read_manuscript_passage: title ? `Reading ${title}` : 'Reading manuscript passage',
      read_context_source: 'Reading summary or continuity source',
      get_story_state: 'Checking story continuity',
      load_approved_outline: 'Reading approved outline'
    }[tool.name] || 'Reading requested context'
  return { id: `tool:${round}:${tool.id}`, label, status: 'active' }
}

export function advanceProgress(steps = [], event, now = Date.now()) {
  if (!event) return steps
  const next = steps.map((step) => ({ ...step }))
  if (event.status === 'active' && !event.parallel) {
    for (const step of next)
      if (step.status === 'active') {
        step.status = 'complete'
        step.completedAt = now
      }
  }
  const index = next.findIndex((step) => step.id === event.id)
  const previous = index >= 0 ? next[index] : null
  const updated = {
    ...previous,
    ...event,
    startedAt: previous?.startedAt ?? now,
    ...(event.status !== 'active' ? { completedAt: now } : {})
  }
  if (index >= 0) next[index] = updated
  else next.push(updated)
  return next
}

export function finishProgress(steps = [], status = 'complete', now = Date.now()) {
  return steps.map((step) =>
    step.status === 'active' ? { ...step, status, completedAt: now } : step
  )
}
