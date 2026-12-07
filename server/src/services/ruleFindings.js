'use strict'
const policy = require('../shared/storyRules.cjs')
const { canonRecords } = require('./contextPolicy')

// Validate the evidence and link accepted rule versions after reconciliation.
// Unaccepted candidates cannot supply the established side of a rule finding.
function reconcileFindings(
  findings,
  {
    text,
    registry,
    bible,
    observations,
    chapterId,
    chapterIndex,
    sourceHash,
    manuscriptEvidence = []
  }
) {
  const accepted = policy.activeRules(registry, chapterIndex)
  const canon = canonRecords(bible)
  const stringifyValues = (value) =>
    value && typeof value === 'object'
      ? Object.values(value).flatMap(stringifyValues)
      : typeof value === 'string'
        ? [value]
        : []
  const facts = [
    ...stringifyValues({ ...observations, lore_rules: undefined, power_systems: undefined }),
    ...canon.map((c) => c.text),
    ...manuscriptEvidence
      .filter((source) => require('./continuityCandidates').eligible(source, chapterIndex))
      .map((source) => source.text)
  ]
  const kept = new Map()
  for (const finding of findings || []) {
    if (
      !finding ||
      typeof finding.chapter_evidence !== 'string' ||
      finding.chapter_evidence.length < 4 ||
      !text.includes(finding.chapter_evidence) ||
      typeof finding.established_fact !== 'string' ||
      finding.established_fact.length < 4
    )
      continue
    const established = finding.established_fact
    const anchor = policy.validateEvidence(
      { quote: finding.chapter_evidence, start: finding.evidence_start },
      { text, chapterId, chapterIndex, sourceHash }
    )
    if (!anchor) continue
    const rule = accepted.find((r) =>
      [r.statement, r.conditions, ...r.explanations.map((e) => e.statement)].some(
        (value) => value && value.includes(established)
      )
    )
    const canonSource = canon.find((c) => c.text.includes(established))
    if (finding.type === 'world_rule' && !rule && !canonSource) continue
    if (
      finding.rule_id &&
      (!rule || finding.rule_id !== rule.id || finding.rule_version !== rule.version)
    )
      continue
    if (
      !rule &&
      !canonSource &&
      !facts.some((f) => f.includes(established)) &&
      !text.includes(established)
    )
      continue
    const item = {
      ...finding,
      chapter_id: chapterId,
      source_hash: sourceHash,
      evidence_start: anchor.start,
      evidence_end: anchor.end,
      ...(rule ? { rule_id: rule.id, rule_version: rule.version } : {}),
      ...(canonSource ? { canon_path: canonSource.path, canon_revision: bible._revision } : {})
    }
    item.finding_id = policy.hash([
      chapterId,
      sourceHash,
      item.rule_id || item.canon_path || finding.entity,
      item.rule_version,
      finding.chapter_evidence,
      established
    ])
    kept.set(item.finding_id, item)
  }
  return [...kept.values()]
}
module.exports = { reconcileFindings }
