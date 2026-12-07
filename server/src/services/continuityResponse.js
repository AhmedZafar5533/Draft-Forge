'use strict'
const { parseModelJson, fail } = require('./validation')
const FORMAT = 'continuity-flat-v1'
// Wire fields are flat except for lists of literal evidence. The decoder only
// moves supplied values; it does not repair JSON, infer a verdict or fill claims.
const example = {
  index: 0,
  verdict: 'conflict|explained|uncertain',
  entityRelation: 'same|different|unknown',
  entityExplanation: 'identity',
  timeRelation: 'same_interval|ordered|different|unknown',
  timeExplanation: 'chronology/scope',
  calendar: 'known|unknown',
  order: 'prior_before_current|current_before_prior|same_event|unknown',
  currentScope: 'point|interval|unknown',
  interval: 'covers_prior|overlaps|disjoint|not_required|unknown',
  timeEvidence: [{ sourceId: 'draft or eligible source ID', quote: 'literal temporal support' }],
  realityRelation: 'same|different|qualified|unknown',
  realityExplanation: 'narrative frame',
  priorSupport: 'supported|unsupported|unknown',
  priorSupportExplanation: 'meaning of immutable prior quote',
  currentSupport: 'supported|unsupported|unknown',
  currentSupportExplanation: 'meaning of immutable current quote',
  priorClaimId: 'copy candidate claimIds.prior',
  currentClaimId: 'copy candidate claimIds.current',
  priorMeaning: 'prior proposition',
  currentMeaning: 'current proposition',
  comparisonRelation: 'incompatible|compatible|unknown',
  comparisonScope: 'same_attribute|different_attributes|absence_only|unknown',
  comparisonEvidence: [],
  resolutionKind:
    'none|transition|context|equivalent_assertions|author_decision|hypothetical|unknown',
  transitionClaim: 'actual change when applicable',
  resolutionEffect:
    'between_claims|corrects_prior|qualifies_current|prior_claim_is_transition|current_claim_is_transition when applicable',
  resolutionEvidence: [{ sourceId: 'actual source ID or draft', quote: 'literal support' }],
  missingEvidence: [
    {
      kind: 'source_context|identity|time|reality|author_decision',
      detail: 'what is needed',
      sourceId: 'optional existing reference ID',
      query: 'optional targeted search terms'
    }
  ],
  explanation: 'specific assessment'
}
const fields = new Set(Object.keys(example))
function rejectDuplicateKeys(content) {
  const text = String(content)
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
  const stack = []
  const tokens = /"(?:\\.|[^"\\])*"|[{}[\],:]/g
  for (const token of text.matchAll(tokens)) {
    const value = token[0]
    if (value === '{' || value === '[') stack.push(value === '{' ? new Set() : null)
    else if (value === '}' || value === ']') stack.pop()
    else if (
      value.startsWith('"') &&
      stack.at(-1) &&
      /^\s*:/.test(text.slice(token.index + value.length))
    ) {
      const key = JSON.parse(value)
      if (stack.at(-1).has(key)) fail('Duplicate continuity response key', 502)
      stack.at(-1).add(key)
    }
  }
}
function decodeVerificationResponse(content) {
  if (String(content).length > 250000) fail('Continuity response exceeds bounded size', 502)
  const value = parseModelJson(content)
  rejectDuplicateKeys(content)
  // Existing in-memory integrations may return the internal representation.
  if (!Object.hasOwn(value, 'format')) {
    if (value.verifications?.some?.((row) => row && Object.hasOwn(row, 'entityRelation')))
      fail('Missing continuity wire format', 502)
    return value.verifications
  }
  if (value.format !== FORMAT || !Array.isArray(value.verifications))
    fail('Invalid continuity wire format', 502)
  return value.verifications.map((row) => {
    if (
      !row ||
      typeof row !== 'object' ||
      Array.isArray(row) ||
      Object.keys(row).some((key) => !fields.has(key))
    )
      return { index: row?.index }
    return {
      index: row.index,
      verdict: row.verdict,
      entity: { relation: row.entityRelation, explanation: row.entityExplanation },
      time: {
        relation: row.timeRelation,
        explanation: row.timeExplanation,
        proof: {
          calendar: row.calendar,
          order: row.order,
          currentScope: row.currentScope,
          interval: row.interval,
          evidence: row.timeEvidence
        }
      },
      reality: { relation: row.realityRelation, explanation: row.realityExplanation },
      claimSupport: {
        prior: { relation: row.priorSupport, explanation: row.priorSupportExplanation },
        current: { relation: row.currentSupport, explanation: row.currentSupportExplanation }
      },
      comparison: {
        claimIds: { prior: row.priorClaimId, current: row.currentClaimId },
        prior: row.priorMeaning,
        current: row.currentMeaning,
        relation: row.comparisonRelation,
        scope: row.comparisonScope,
        evidence: row.comparisonEvidence
      },
      resolution: {
        kind: row.resolutionKind,
        transitionClaim: row.transitionClaim,
        effect: row.resolutionEffect,
        evidence: row.resolutionEvidence
      },
      missingEvidence: row.missingEvidence,
      explanation: row.explanation
    }
  })
}
const responseExample = () => JSON.stringify({ format: FORMAT, verifications: [example] })
module.exports = { FORMAT, responseExample, decodeVerificationResponse }
