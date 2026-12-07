const VERSION = 'question-evidence-v2'
const ignored = new Set(
  'a i an the and or that this with from chapter chapters story about what when where who why how would could should can do does did is are was were has have had of to in on at by for as it its be been not me my our your you we us he she his her they their them no yes so if up out all each over during before after later earlier please write outline remember previous through end latest final finally ultimately actually happened happen caused cause current currently now outcome resolution sequence history explain established confirmed'.split(
    ' '
  )
)
function terms(text = '') {
  const identifiers = new Set(
    [...String(text).matchAll(/\b([\p{L}][\p{L}\p{N}-]*)\s+([A-Z])\b/gu)]
      .filter((match) => !ignored.has(match[1].toLowerCase()))
      .map((match) => match[2].toLowerCase())
  )
  return [
    ...new Set(
      (
        String(text)
          .toLowerCase()
          .match(/[\p{L}\p{N}]+/gu) || []
      ).filter((word) => !ignored.has(word) || identifiers.has(word))
    )
  ]
}

// Deterministic request policy, not a story oracle. Unrecognized wording remains relevance-only.
function evidencePlan(question = '', scope = {}) {
  const request = String(question)
    .slice(0, 60000)
    .replace(/^\[Attached File:[^\]]+\][\s\S]*?"""[\s\S]*?"""\s*/i, '')
    .trim()
  const boundaryMatch = request.match(
    /\b(?:through|up to|as of|by|at|in)\s+(?:the\s+)?(?:end of\s+)?chapter\s+(\d+)\b/i
  )
  const requestedBoundary =
    boundaryMatch && Number(boundaryMatch[1]) > 0 ? Number(boundaryMatch[1]) - 1 : null
  const permitted =
    Number.isSafeInteger(scope.chapterIndex) && scope.chapterIndex >= 0 ? scope.chapterIndex : null
  const boundary =
    requestedBoundary == null
      ? permitted
      : permitted == null
        ? requestedBoundary
        : Math.min(requestedBoundary, permitted)
  const creative =
    /\b(?:brainstorm|suggest|invent|imagine|what if|how (?:could|should)|ideas? for|write|draft|rewrite|outline|plan (?:a|the|my|next))\b/i.test(
      request
    )
  let intent = 'exploration'
  if (!creative) {
    if (
      /\b(?:sequence|history|timeline|chronological|over time|each (?:handoff|transfer|change)|all (?:handoffs|transfers|changes)|trace|how did .* (?:change|move|pass))\b/i.test(
        request
      )
    )
      intent = 'event_history'
    else if (
      /\b(?:why|cause|caused|root cause|responsible|explain .* (?:failure|fault|happened))\b/i.test(
        request
      )
    )
      intent = 'causal_resolution'
    else if (
      /\b(?:final|finally|latest|ultimately|eventually|end up|by the end|really happened)\b/i.test(
        request
      )
    )
      intent = 'final_latest_outcome'
    else if (
      requestedBoundary != null ||
      /\b(?:currently|current|now|who (?:has|holds|owns)|where is|is .* (?:alive|dead))\b/i.test(
        request
      )
    )
      intent = 'state_at_boundary'
    else if (/^(?:who|what|which|where|when|how|identify|find|quote)\b/i.test(request))
      intent = 'factual_lookup'
  }
  const order =
    intent === 'event_history'
      ? 'chronological'
      : ['state_at_boundary', 'final_latest_outcome', 'causal_resolution'].includes(intent)
        ? 'latest'
        : 'relevance'
  return {
    version: VERSION,
    intent,
    topics: terms(request)
      .filter((term) => !/^\d+$/.test(term))
      .slice(0, 32),
    entities: [
      ...new Set(
        (request.match(/\b[A-Z][\p{L}\p{N}-]*(?:\s+[A-Z][\p{L}\p{N}-]*)*/gu) || []).filter(
          (name) => !ignored.has(name.toLowerCase())
        )
      )
    ].slice(0, 12),
    requestedBoundary,
    boundary,
    order,
    originalPassageRequired: intent !== 'exploration'
  }
}

function entityLabels(query, state = {}) {
  const lower = String(query).toLowerCase()
  const groups = []
  const contains = (name) => {
    const escaped = String(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return (
      escaped &&
      new RegExp(`(?:^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, 'iu').test(lower)
    )
  }
  for (const group of ['characters', 'key_items', 'locations'])
    for (const [name, value] of Object.entries(state[group] || {})) {
      const labels = [name, ...(Array.isArray(value?.aliases) ? value.aliases : [])].filter(
        (label) => typeof label === 'string' && label.trim()
      )
      if (
        labels.some((label) => contains(label) || contains(label.replace(/^(?:the|a|an)\s+/i, '')))
      )
        groups.push(labels)
    }
  return groups
}

function expandAliases(query, state = {}) {
  return [...new Set([String(query), ...entityLabels(query, state).flat()])].join(' ')
}

function synthesisInstruction(plan, retrievalEnabled = true) {
  if (!plan.originalPassageRequired) return ''
  return `Evidence plan (${VERSION}): ${plan.intent}; order ${plan.order}; permitted chapter boundary ${plan.boundary == null ? 'session range' : plan.boundary + 1}. Answer the requested facts first. ${retrievalEnabled ? 'Search original permitted manuscript passages even when summaries match; expand decisive passages if the previews are incomplete.' : 'Use only supplied evidence; if original permitted manuscript passages are missing, state that limitation.'} Ground consequential assertions in chapter references and short exact quotations. Separate character beliefs, rumors, memories and hypotheses from confirmed narrative events; later chapter position alone does not establish story time or truth. For event history preserve the relevant sequence. State unresolved evidence limits rather than inventing an outcome. Avoid unsolicited creative suggestions for this factual request.`
}

export { VERSION, terms, evidencePlan, entityLabels, expandAliases, synthesisInstruction }
export default { VERSION, terms, evidencePlan, entityLabels, expandAliases, synthesisInstruction }
