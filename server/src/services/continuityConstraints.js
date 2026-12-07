'use strict'
const { createHash } = require('node:crypto')
const VERSION = 'source-constraints-v3'
const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex')

// These cues find assertions worth comparing. They establish neither identity,
// truth, permanence nor a contradiction. In particular, dialogue stays dialogue.
const cues = {
  age: /\b(?:\d+|(?:(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|and)[- ]?){1,6})[- ]years?[- ]old\b|\baged?\s+\d+\b/gi,
  anatomy:
    /\b(?:(?:left|right)\s+)?(?:(?:index|middle|ring|little)\s+)?(?:thumb|finger|hand|arm|leg|foot|eye|ear)\b/gi,
  life_status: /\b(?:alive|dead|died|deceased|revived|resurrected)\b/gi,
  custody:
    /\b(?:held|holds|carried|carries|entrusted|handed|owned|owns|borrowed|returned|possession|custody)\b/gi,
  location: /\b(?:arrived|departed|crossing|journey|aboard|travel\w*)\b/gi
}
const body =
  /\b(?:(left|right)\s+)?(?:(index|middle|ring|little)\s+)?(thumb|finger|hand|arm|leg|foot|eye|ear)\b/gi
function sameAnatomy(prior, current) {
  const first = [...prior.matchAll(body)],
    second = [...current.matchAll(body)]
  return first.some((a) =>
    second.some(
      (b) =>
        a[3].toLowerCase() === b[3].toLowerCase() &&
        (!a[1] || !b[1] || a[1].toLowerCase() === b[1].toLowerCase()) &&
        (!a[2] || !b[2] || a[2].toLowerCase() === b[2].toLowerCase())
    )
  )
}
function explicitAbsence(quote) {
  return /\b(?:no|without|missing|lost|amputated)\s+(?:(?:his|her|their|its|a|an|the|both|left|right|hand|index|middle|ring|little)\s+){0,5}(?:thumb|finger|hand|arm|leg|foot|eye|ear)\b|\bstump\b|\b(?:thumb|finger|hand|arm|leg|foot|eye|ear)\b.{0,25}\b(?:missing|amputated|severed)\b/i.test(
    quote
  )
}
function ageValue(quote) {
  const matches = [...quote.matchAll(cues.age)]
  return matches.length === 1 ? matches[0][0].toLowerCase().replace(/[- ]+/g, ' ') : null
}
function literalMention(text, locator) {
  const escaped = locator.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, 'iu').test(text)
}
function property(row) {
  if (row.comparisonAttribute === 'anatomy') return 'anatomy'
  if (row.attribute === 'dated_attribute' && /\bage\b/i.test(row.slot)) return 'age'
  return row.attribute
}
// Ranking is a discovery heuristic, never a contradiction decision. Literal
// assertions outrank incidental context; identity remains the verifier's job.
function comparisonRank(pair) {
  const kind = property(pair.prior)
  let score = 0
  if (kind === 'anatomy' && sameAnatomy(pair.prior.quote, pair.current.quote))
    score += explicitAbsence(pair.prior.quote) ? 100 : 5
  if (kind === 'age' && ageValue(pair.prior.quote) && ageValue(pair.current.quote)) score += 90
  if (kind === 'life_status') score += 30
  const locator = pair.prior.custody?.object || pair.prior.entity
  if (
    locator &&
    !/^(?:he|she|it|they|him|her|them|you|i|we|entity in cited passage)$/i.test(locator)
  ) {
    if (literalMention(pair.current.quote, locator)) score += 20
  }
  return score
}
function selectComparisons(pairs, limit) {
  const groups = new Map()
  for (const pair of pairs.slice().sort((a, b) => comparisonRank(b) - comparisonRank(a))) {
    const key = `${property(pair.prior)}:${pair.prior.entityKey}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(pair)
  }
  const ordered = []
  while ([...groups.values()].some((items) => items.length)) {
    const active = [...groups.values()].filter((items) => items.length)
    active.sort((a, b) => comparisonRank(b[0]) - comparisonRank(a[0]))
    for (const items of active) ordered.push(items.shift())
  }
  return { selected: ordered.slice(0, limit), deferred: ordered.slice(limit) }
}
function spans(text, limit = 384) {
  const result = [],
    seen = new Set()
  let omitted = 0
  for (const [property, pattern] of Object.entries(cues)) {
    pattern.lastIndex = 0
    for (const match of text.matchAll(pattern)) {
      // A bounded contiguous sentence; offsets always address the original text.
      const before = Math.max(0, match.index - 240)
      const prefix = text.slice(before, match.index)
      const split = Math.max(
        prefix.lastIndexOf('. '),
        prefix.lastIndexOf('! '),
        prefix.lastIndexOf('? '),
        prefix.lastIndexOf('\n')
      )
      const start = split < 0 ? before : before + split + (prefix[split] === '\n' ? 1 : 2)
      const suffix = text.slice(match.index, start + 600)
      const end = suffix.search(/[.!?](?=["”’']?(?:\s|$))|\n/)
      const quote = text.slice(start, end < 0 ? start + 600 : match.index + end + 1).trimEnd()
      const key = `${property}:${start}:${quote}`
      if (seen.has(key)) continue
      seen.add(key)
      if (result.length >= limit) {
        omitted++
        continue
      }
      result.push({ property, start, quote })
    }
  }
  return { entries: result, omitted }
}
function constraint(row) {
  return {
    ...row,
    id: hash([
      'constraint',
      row.reference.sourceId,
      row.reference.sourceRevision,
      row.start,
      row.quote,
      property(row)
    ]),
    constraintVersion: VERSION,
    constraintStatus: 'source_assertion',
    interpretation: 'pending_contextual_verification'
  }
}
function literalRecord(source, span, entity = '') {
  return {
    id: hash([source.sourceId, source.sourceRevision, source.start + span.start, span.quote]),
    entity: entity || 'Entity in cited passage',
    entityKey: entity.toLowerCase(),
    attribute:
      span.property === 'age'
        ? 'dated_attribute'
        : span.property === 'anatomy'
          ? 'physical_capability'
          : span.property,
    ...(span.property === 'anatomy' ? { comparisonAttribute: 'anatomy' } : {}),
    slot: span.property,
    value: span.quote,
    scope: 'state',
    reality: 'unknown',
    storyTime: '',
    quote: span.quote,
    start: source.start + span.start,
    current: source.current === true,
    provenance: 'literal_verified_semantics_unverified',
    reference: { ...source, text: span.quote, start: source.start + span.start }
  }
}
function buildConstraintChecks({ sources, current, propositions = [], limit = 12 }) {
  const priorSources = sources.filter((source) => !source.current)
  const ledger = [],
    seen = new Set()
  const add = (row) => {
    const item = constraint(row)
    if (seen.has(item.id)) return
    seen.add(item.id)
    ledger.push(item)
  }
  for (const row of propositions.filter((row) => !row.current)) add(row)
  let omittedAnchors = 0
  // Preserve explicit stable assertions even when the normalizer emits no rows.
  for (const source of priorSources) {
    const scan = spans(source.text)
    omittedAnchors += scan.omitted
    for (const span of scan.entries) {
      if (!['age', 'anatomy', 'life_status'].includes(span.property)) continue
      if (span.property === 'anatomy' && !explicitAbsence(span.quote)) continue
      if (
        ledger.some(
          (row) =>
            row.reference.sourceId === source.sourceId &&
            property(row) === span.property &&
            row.quote.includes(span.quote)
        )
      )
        continue
      add(literalRecord(source, span))
    }
  }
  const scanned = spans(current.text)
  omittedAnchors += scanned.omitted
  const groups = new Map()
  const omittedConstraints = Math.max(0, ledger.length - 96)
  for (const prior of ledger.slice(0, 96)) {
    const kind = property(prior) || prior.slot
    for (const span of scanned.entries.filter((span) => span.property === kind)) {
      // Named objects/locations require a literal locator near the candidate.
      // Pronoun age/anatomy claims are deliberately left for the AI to resolve.
      if (['custody', 'location'].includes(kind)) {
        const locator = prior.custody?.object || prior.entity
        // Pronouns and nearby unrelated objects are too weak for an independent
        // lexical nomination. General AI nominations still handle coreference.
        if (!locator || /^(?:he|she|it|they|him|her|them|you|i|we)$/i.test(locator)) continue
        if (!literalMention(span.quote, locator)) continue
      }
      if (prior.quote === span.quote) continue
      if (kind === 'anatomy' && !sameAnatomy(prior.quote, span.quote)) continue
      if (kind === 'age' && ageValue(prior.quote) && ageValue(prior.quote) === ageValue(span.quote))
        continue
      // A lexical match does not resolve a pronoun to the prior character.
      const now = literalRecord(
        current,
        span,
        prior.entity && literalMention(span.quote, prior.entity) ? prior.entity : ''
      )
      const pair = {
        id: hash([prior.id, now.id]),
        prior,
        current: now,
        priority: 3,
        nominationOnly: true,
        origins: ['source_constraint'],
        constraintId: prior.id
      }
      const group = `${kind}:${prior.entityKey}`
      if (!groups.has(group)) groups.set(group, [])
      groups.get(group).push(pair)
    }
  }
  const pairs = [...groups.values()].flat()
  const { selected: candidates, deferred } = selectComparisons(pairs, limit)
  const all = pairs.length
  return {
    version: VERSION,
    ledger: ledger.slice(0, 96),
    candidates,
    deferred: deferred.slice(0, 96).map((pair) => ({
      id: pair.id,
      reason: 'comparison_budget',
      prior: pair.prior.reference,
      current: pair.current.reference
    })),
    coverage: {
      complete: !omittedAnchors && !omittedConstraints && all <= limit,
      scope:
        'all validated normalized prior assertions; lexical checks for explicit age, anatomy, life status and normalized custody/location assertions within supplied originals',
      constraints: Math.min(ledger.length, 96),
      locatedPassages: scanned.entries.length,
      nominatedComparisons: candidates.length,
      omittedAnchors,
      omittedConstraints,
      omittedPairs: all - candidates.length,
      deferredDetailsOmitted: Math.max(0, deferred.length - 96)
    }
  }
}
module.exports = {
  VERSION,
  buildConstraintChecks,
  selectComparisons,
  comparisonRank,
  literalMention,
  explicitAbsence
}
