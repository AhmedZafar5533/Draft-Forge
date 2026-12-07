'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const builder = require('../server/src/services/continuityCandidates')
const {
  verificationContext,
  validateConflictVerification,
  supported
} = require('../server/src/services/continuityVerification')
const {
  cases,
  rowsFor,
  authoredDecision
} = require('../test/fixtures/continuity-candidate-cases.cjs')
const { parseModelJson } = require('../server/src/services/validation')
const hash = (value) => createHash('sha256').update(value).digest('hex')
function inventory(root = 'docs/milestones/M3_LONG_MANUSCRIPT_REMEDIATION/RUN_5') {
  const ledger = JSON.parse(fs.readFileSync(path.join(root, 'PROVIDER_CALLS.json')))
  const books = Object.fromEntries(
    ['regression', 'fresh'].map((suite) => [
      suite,
      JSON.parse(fs.readFileSync(path.join(root, `${suite.toUpperCase()}_GENERATION.json`)))
    ])
  )
  const rows = []
  for (const call of ledger.calls) {
    const match = call.task.match(/^index-(regression|fresh)-(\d+)$/)
    if (!match || typeof call.content !== 'string') continue
    let output
    try {
      output = parseModelJson(call.content)
    } catch {
      continue
    }
    if (!Array.isArray(output.timeline_events)) continue
    const original = books[match[1]].chapters[Number(match[2]) - 1]?.text || ''
    rows.push({
      suite: match[1],
      chapter: Number(match[2]),
      sequence: call.sequence,
      events: output.timeline_events.length,
      literalOriginalQuotes: output.timeline_events.filter(
        (event) =>
          typeof event.quote === 'string' &&
          event.quote.length >= 4 &&
          original.includes(event.quote)
      ).length,
      explicitReality: output.timeline_events.filter(
        (event) => typeof event.narrative_reality === 'string'
      ).length,
      explicitStoryTime: output.timeline_events.filter(
        (event) => typeof event.narrative_time === 'string' && event.narrative_time.trim()
      ).length
    })
  }
  return {
    scope:
      'immutable historical extraction outputs; literal quote presence is not freshness, revision verification or semantic assessment',
    attributeProvenance:
      'Existing entity attributes lack per-attribute original quotes/revisions; they remain lookup hints, not direct pairing evidence.',
    migration:
      'Existing timeline details_json retains quote and narrative qualifiers; no new database schema is required.',
    extractionOutputs: rows.length,
    events: rows.reduce((sum, row) => sum + row.events, 0),
    literalOriginalQuotes: rows.reduce((sum, row) => sum + row.literalOriginalQuotes, 0),
    rows,
    inputHashes: Object.fromEntries(
      ['PROVIDER_CALLS.json', 'REGRESSION_GENERATION.json', 'FRESH_GENERATION.json'].map((file) => [
        path.join(root, file),
        hash(fs.readFileSync(path.join(root, file)))
      ])
    )
  }
}
function check() {
  const rows = cases.map((item) => {
    const sources = [
      {
        id: 'prior',
        sourceId: 'original-prior',
        identity: 'prior-chapter',
        sourceType: 'manuscript',
        sourceRevision: hash(item.prior),
        start: 0,
        text: item.prior,
        chapter: 1,
        current: false,
        coordinateSpace: 'manuscript_characters'
      },
      {
        id: 'draft',
        sourceId: 'current-draft',
        identity: 'current-draft',
        sourceType: 'attached_manuscript',
        sourceRevision: hash(item.draft),
        start: 0,
        text: item.draft,
        chapter: 2,
        current: true,
        coordinateSpace: 'manuscript_characters'
      }
    ]
    const authoredPropositions = rowsFor(item, sources)
    const normalized = builder.validatePropositions(authoredPropositions, sources)
    const nomination = builder.pairPropositions(normalized.accepted)
    if (nomination.selected.length !== 1) throw Error(`Missing nomination: ${item.id}`)
    const supplemental = builder.candidateBatch(nomination.selected[0], 'native')
    const primary = item.primaryCandidate
      ? [{ ...supplemental, id: 'primary', origins: ['model'], nomination: null }]
      : []
    const merged = builder.mergeCandidateBatches(primary, [supplemental])
    const candidate = {
      candidateId: item.id,
      passage: item.passage,
      source: item.prior,
      reference: supplemental.sources[0]
    }
    const context = verificationContext({ draft: item.draft, candidates: [candidate] })
    const [decision] = validateConflictVerification([authoredDecision(item)], [candidate], context)
    const wouldPublish = supported(decision)
    if (wouldPublish !== (item.expected === 'conflict'))
      throw Error(`Authored verification routing failed: ${item.id}`)
    return {
      id: item.id,
      category: item.category,
      expected: item.expected,
      authoredPropositions,
      primaryCandidates: primary.length,
      supplementalCandidates: nomination.selected.length,
      combinedCandidates: merged.total,
      origins: merged.batches[0].origins,
      validatedVerdict: decision.verdict,
      wouldPublish
    }
  })
  const files = [
    'server/src/services/continuityCandidates.js',
    'src/main/services/storyRetrieval.js',
    'test/fixtures/continuity-candidate-cases.cjs',
    'test/fixtures/continuity-evidence-cases.cjs',
    'server/src/services/continuityVerification.js',
    'scripts/check-continuity-candidates.cjs'
  ]
  return {
    version: builder.VERSION,
    assessment:
      'authored proposition/primary/verifier fixtures; local nomination coverage and contract routing only, not live model recall or accuracy',
    liveProviderCalls: 0,
    humanReview: 'pending',
    semanticAccuracy: 'not_measured',
    inventory: inventory(),
    counters: {
      cases: rows.length,
      primaryCandidateCases: rows.filter((row) => row.primaryCandidates > 0).length,
      combinedCandidateCases: rows.filter((row) => row.combinedCandidates > 0).length,
      addedMissedCustodyCases: rows.filter(
        (row) => !row.primaryCandidates && row.combinedCandidates > 0
      ).length,
      authoredPositiveDecisions: rows.filter((row) => row.expected === 'conflict').length,
      authoredControls: rows.filter((row) => row.expected === 'explained').length,
      controlsEligibleForPublication: rows.filter(
        (row) => row.expected === 'explained' && row.wouldPublish
      ).length
    },
    rows,
    sourceHashes: Object.fromEntries(files.map((file) => [file, hash(fs.readFileSync(file))]))
  }
}
if (require.main === module) {
  const report = check()
  if (process.argv[2])
    fs.writeFileSync(process.argv[2], JSON.stringify(report, null, 2) + '\n', { flag: 'wx' })
  console.log(JSON.stringify(report.counters))
}
module.exports = { check }
