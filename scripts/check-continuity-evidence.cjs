'use strict'
const fs = require('node:fs')
const { hash } = require('./manuscript-provider-ledger.cjs')
const {
  cases,
  candidateFor,
  authoredDecision
} = require('../test/fixtures/continuity-evidence-cases.cjs')
const {
  verificationContext,
  validateConflictVerification,
  supported,
  VERSION
} = require('../server/src/services/continuityVerification')
function check() {
  const rows = cases.map((item) => {
    const candidate = candidateFor(item),
      input = authoredDecision(item)
    const context = verificationContext({ draft: item.draft, candidates: [candidate] })
    const [decision] = validateConflictVerification([input], [candidate], context)
    return {
      id: item.id,
      category: item.category,
      expected: item.expected,
      draft: item.draft,
      sources: context.sources,
      suppliedAuthoredDecision: input,
      validatedDecision: decision,
      wouldPublish: supported(decision)
    }
  })
  if (
    rows.some(
      (row) =>
        row.expected !== row.validatedDecision.verdict ||
        row.wouldPublish !== (row.expected === 'conflict')
    )
  )
    throw Error('Authored contract routing regression')
  return {
    version: VERSION,
    assessment:
      'authored decision contract checks, not live model recall or false-alarm measurement',
    liveProviderCalls: 0,
    humanReview: 'pending',
    productionSemanticAccuracy: 'not_measured',
    hypotheticalExceptionPolicy:
      'unsupported explanations become uncertain, not automatic conflict',
    counters: {
      fixtureCandidates: rows.length,
      authoredConflicts: rows.filter((row) => row.expected === 'conflict').length,
      authoredControls: rows.filter((row) => row.expected === 'explained').length,
      eligibleConflictDecisions: rows.filter((row) => row.wouldPublish).length,
      controlsEligibleForPublication: rows.filter(
        (row) => row.expected === 'explained' && row.wouldPublish
      ).length
    },
    sourceHashes: Object.fromEntries(
      [
        'server/src/services/continuityVerification.js',
        'test/fixtures/continuity-verification.cjs',
        'test/fixtures/continuity-evidence-cases.cjs',
        'scripts/check-continuity-evidence.cjs'
      ].map((file) => [file, hash(fs.readFileSync(file))])
    ),
    rows
  }
}
if (require.main === module) {
  const result = check(),
    output = process.argv[2]
  if (output) fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' })
  console.log(
    JSON.stringify({
      output: output || null,
      ...result.counters,
      liveProviderCalls: 0,
      assessment: result.assessment
    })
  )
}
module.exports = { check }
