'use strict'
const { authorEvidence } = require('../shared/authorEvidence.mjs')

// This policy is shared by generation, review and evaluation. Plans describe
// desired future events; they are never proof that those events have occurred.
const groundingInstructions =
  'Distinguish established manuscript events from future plans, assistant proposals, speculation, flashbacks and unreliable narration. Latest explicit author decisions replace earlier plans; rejected suggestions and corrections are not contradictions. Report a continuity contradiction only when two statements about the same entity, time and narrative reality cannot both be true. A changed possession, injury, location or allegiance is not a contradiction when an intervening event explains it. Cite the actual source text and identity, never a prompt heading, wrapper or index. Evidence must support the meaning of the claim, not merely mention the same words.'

const writingInstructions =
  'Preserve approved beat outcomes, their order, POV and tense; paraphrased actions count. Do not substitute another outcome. Ordinary connective description is welcome. Consequential changes to capabilities, causality, character history, relationships or world rules require existing evidence or explicit author approval. Resolve actions using means compatible with the established setting and constraints, including extraordinary means when established or approved. An unspecified mechanism does not authorize inventing a new capability or causal rule. Distinguish atmospheric metaphor from events that actually change the story. If a consequential choice is essential and unresolved, propose it during outlining or ask one focused question before drafting. Match the rhythm, diction, viewpoint distance and dialogue of supplied style examples without copying them; do not claim a voice match when no representative sample is available.'

const factualTypes = new Set([
  'manuscript',
  'attached_manuscript',
  'story_state',
  'chapter_summary',
  'arc_summary',
  'approved_canon',
  'accepted_rule'
])

// Only source text is quotable. Metadata, generated wrappers and sibling source
// boundaries cannot anchor a citation. IDs below are unique within this review.
function reviewSources(evidence, outline, authorInstructions = '') {
  const sources = []
  const add = (text, type = 'context', identity = '', details = {}) => {
    if (typeof text !== 'string' || !text.trim()) return
    sources.push({
      sourceId: `source-${sources.length + 1}`,
      sourceType: type,
      identity: String(identity),
      text,
      ...Object.fromEntries(
        ['fileId', 'chapter', 'title', 'start', 'sourceRevision', 'coordinateSpace', 'freshness']
          .filter((key) => details[key] != null)
          .map((key) => [key, details[key]])
      )
    })
  }
  const visit = (value, type = 'context', identity = '') => {
    if (Array.isArray(value)) return value.forEach((item) => visit(item, type, identity))
    if (typeof value === 'string') {
      try {
        return visit(JSON.parse(value), type, identity)
      } catch {
        return add(value, type, identity)
      }
    }
    if (!value || typeof value !== 'object') return
    if (value.unavailable || ['stale', 'superseded', 'rejected'].includes(value.freshness?.status))
      return
    const source = value.source || {}
    const nextType = value.sourceType || source.sourceType || type
    const nextIdentity = value.sourceId || source.sourceId || value.fileId || value.id || identity
    if (value.status && ['rejected', 'superseded'].includes(value.status)) return
    if (value.role === 'assistant' || source.role === 'assistant') return
    if (typeof value.text === 'string') return add(value.text, nextType, nextIdentity, value)
    if (typeof value.content === 'string') return add(value.content, nextType, nextIdentity, value)
    if (
      Array.isArray(value.sources) &&
      value.sources.some((item) => item.sourceType === 'story_state') &&
      Number.isInteger(value.chapterIndex) &&
      value.characters
    ) {
      if (value.sources.some((item) => item.freshness?.status === 'stale')) return
      const payload = Object.fromEntries(
        ['characters', 'plot', 'locations', 'lore_rules', 'key_items', 'timeline']
          .filter((key) => value[key] != null)
          .map((key) => [key, value[key]])
      )
      return add(JSON.stringify(payload), 'story_state', `checkpoint:${value.chapterIndex}`)
    }
    // Retrieval results have different envelopes; inspect payloads, not fields
    // such as coverage notes, tool names, paths or expansion instructions.
    for (const key of [
      'matches',
      'results',
      'entries',
      'passage',
      'summary',
      'data',
      'state',
      'opening',
      'ending'
    ]) {
      if (value[key] != null) visit(value[key], nextType, nextIdentity)
    }
  }
  visit(evidence)
  if (outline?.text) add(outline.text, 'outline', 'approved-outline')
  add(authorEvidence(authorInstructions), 'author_instructions', 'latest-author-instructions')
  return sources
}

function outlineUnits(outline) {
  const units = (outline?.text || '')
    .split(/\n+|(?<=[.!?])\s+(?=[\p{Lu}])/u)
    .map((text) => text.trim())
    .filter((text) => text && !/^#{1,6}\s+Chapter Outline\b/i.test(text))
  const grouped = units.length > 40 ? [...units.slice(0, 39), units.slice(39).join('\n')] : units
  return grouped.map((text, index) => ({ unitId: `outline-${index + 1}`, text }))
}

function validateOutlineCoverage(rows, units, draft) {
  return units.map((unit) => {
    const matches = (Array.isArray(rows) ? rows : []).filter((row) => row?.unitId === unit.unitId)
    const row = matches.length === 1 ? matches[0] : null
    const valid =
      row &&
      ['covered', 'missing', 'uncertain'].includes(row.status) &&
      typeof row.explanation === 'string' &&
      row.explanation.trim() &&
      (row.status !== 'covered' || anchored({ text: draft }, row.passage))
    return {
      ...unit,
      status: valid ? row.status : 'uncertain',
      passage: valid ? row.passage || '' : '',
      explanation: valid ? row.explanation : 'This outline requirement could not be verified.'
    }
  })
}

function canonPreviewSources(bible = {}) {
  const sources = []
  const add = (identity, text, limit) => {
    if (typeof text === 'string' && text)
      sources.push({
        sourceId: identity,
        sourceType: canonReviewType(identity),
        text: text.slice(0, limit)
      })
  }
  for (const field of ['title', 'genre', 'tone', 'pov_style', 'narrative_tense'])
    add(`metadata.${field}`, bible.metadata?.[field], 160)
  add('plot.premise', bible.plot?.premise, 350)
  add('world.setting', bible.world?.setting, 200)
  add('style_guide.author_notes', bible.style_guide?.author_notes, 500)
  return sources
}

function canonReviewType(path) {
  if (path === 'metadata.title') return 'context'
  if (/^(metadata|style_guide)\./.test(path)) return 'style'
  if (/^plot\.(premise|open_threads)\b/.test(path)) return 'story_plan'
  return 'approved_canon'
}

function anchored(source, quote) {
  return (
    typeof quote === 'string' &&
    quote.length >= 4 &&
    typeof source?.text === 'string' &&
    source.text.includes(quote)
  )
}

function validateFindings(parsed, draft, sources) {
  if (!Array.isArray(parsed.findings))
    throw Object.assign(new Error('Invalid chapter review'), { status: 502 })
  const accepted = [],
    rejected = []
  for (const finding of parsed.findings.slice(0, 6)) {
    const source = sources.find((item) => item.sourceId === finding?.sourceId)
    const category = finding?.category
    const relation = {
      continuity: 'incompatible',
      outline: 'missing_beat',
      style: 'voice_departure',
      approval: 'unapproved_addition'
    }[category]
    const valid =
      relation &&
      finding.relation === relation &&
      finding.certainty === 'supported' &&
      finding.authorDecision === 'none' &&
      anchored({ text: draft }, finding.passage) &&
      anchored(source, finding.source) &&
      typeof finding.explanation === 'string' &&
      finding.explanation.trim() &&
      typeof finding.suggestedFix === 'string' &&
      finding.suggestedFix.trim() &&
      (category !== 'continuity' || factualTypes.has(source.sourceType)) &&
      (category !== 'outline' || source.sourceType === 'outline') &&
      (category !== 'style' ||
        [
          'style',
          'style_sample',
          'manuscript',
          'attached_manuscript',
          'author_instructions',
          'approved_canon'
        ].includes(source.sourceType)) &&
      (category !== 'approval' ||
        ['outline', 'author_instructions', 'approved_canon', 'accepted_rule'].includes(
          source.sourceType
        ))
    if (!valid) {
      const inspected = require('./reviewRecovery').inspectFinding(finding, draft, sources)
      const diagnostics = [
        ...inspected.evidenceErrors,
        ...inspected.metadataErrors,
        ...(finding?.authorDecision && finding.authorDecision !== 'none'
          ? ['author_decision_not_eligible']
          : [])
      ]
      rejected.push({
        category: category || 'unknown',
        reason: diagnostics[0] || 'unsupported_or_ineligible_evidence',
        diagnostics
      })
      continue
    }
    if (
      accepted.some(
        (item) =>
          item.category === category &&
          item.passage === finding.passage &&
          item.sourceId === finding.sourceId
      )
    )
      continue
    accepted.push({
      category,
      relation,
      passage: finding.passage,
      sourceId: source.sourceId,
      sourceType: source.sourceType,
      sourceIdentity: source.identity,
      source: finding.source,
      explanation: finding.explanation,
      suggestedFix: finding.suggestedFix
    })
  }
  return { findings: accepted, rejected }
}

module.exports = {
  groundingInstructions,
  writingInstructions,
  factualTypes,
  reviewSources,
  anchored,
  validateFindings,
  outlineUnits,
  validateOutlineCoverage,
  canonPreviewSources,
  canonReviewType
}

// These excerpts are copied from supplied evidence, never generated by the model.
// They show consulted sources; they do not certify every assertion in an answer.
function sourceExcerpts(messages) {
  const sources = reviewSources(
    messages.filter((message) => message.role === 'tool').map((message) => message.content)
  )
  const seen = new Set()
  return sources
    .filter((source) => {
      const key = JSON.stringify([source.identity, source.start, source.text])
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, 8)
    .map((source) => ({
      sourceId: source.identity || source.sourceId,
      sourceType: source.sourceType,
      text: source.text.slice(0, 700),
      partial: source.text.length > 700,
      ...Object.fromEntries(
        ['fileId', 'chapter', 'title', 'start', 'sourceRevision']
          .filter((key) => source[key] != null)
          .map((key) => [key, source[key]])
      )
    }))
}
module.exports.sourceExcerpts = sourceExcerpts
