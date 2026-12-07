'use strict'
const { comparisonRank } = require('./continuityConstraints')
// Consolidate only verified nominations for the identical located current claim,
// entity, property and slot. Different statements/positions remain separate.
function consolidateContinuityFindings(findings, detailsFor = (finding) => finding) {
  const result = [],
    groups = new Map()
  for (const finding of findings) {
    const details = detailsFor(finding) || {},
      pair = details.nomination
    const range = details.draftRange || (pair?.current && { start: pair.current.start })
    const entity = pair?.current.entityKey || pair?.prior.entityKey
    const property = pair?.current.comparisonAttribute || pair?.current.attribute
    const slot = pair?.current.comparisonSlot || pair?.current.slotKey || pair?.current.slot
    const quote = finding.passage || finding.chapter_evidence
    const eligible = pair && entity && property && slot && Number.isSafeInteger(range?.start)
    const key = eligible ? JSON.stringify([entity, property, slot, range.start, quote]) : null
    const evidence = {
      candidateId: finding.candidateId || finding.candidate_id,
      quote: finding.source || finding.established_fact,
      reference: details.reference || pair?.prior.reference,
      explanation: finding.explanation
    }
    const previous = key && groups.get(key)
    if (!previous) {
      const entry = {
        finding,
        evidence: [evidence],
        score: pair ? comparisonRank(pair) : 0,
        index: result.length
      }
      result.push(finding)
      if (key) groups.set(key, entry)
      continue
    }
    previous.evidence.push(evidence)
    if (comparisonRank(pair) > previous.score) {
      previous.finding = finding
      previous.score = comparisonRank(pair)
    }
    result[previous.index] = {
      ...previous.finding,
      supportingEvidence: previous.evidence.slice(),
      consolidatedCandidates: previous.evidence.length
    }
  }
  return result
}
module.exports = { consolidateContinuityFindings }
