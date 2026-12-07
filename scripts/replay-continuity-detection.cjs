'use strict'
// Read-only contract audit of first live replies. No completions or semantic scores.
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { hash } = require('./manuscript-provider-ledger.cjs')
const {
  verificationContext,
  validateConflictVerification,
  VERSION
} = require('../server/src/services/continuityVerification')
const root = path.resolve(__dirname, '..')
const base = path.join(root, 'docs/milestones/M3_AI_QUALITY')
const resultFile = path.join(base, 'SHORT_CONTINUITY_2026-10-21_RUN_1/RESULTS.json')
const inputFile = path.join(base, 'REALISTIC_HALF_MANUSCRIPT_2026-10-21_RUN_1/INPUTS.json')
function replay() {
  const files = [resultFile, inputFile],
    before = files.map((file) => hash(fs.readFileSync(file)))
  const results = JSON.parse(fs.readFileSync(resultFile)),
    input = JSON.parse(fs.readFileSync(inputFile)).suites.regression
  const cases = results.cases.map((trial) => {
    const [id, variant] = trial.id.split('-'),
      seed = input.seeds.find((seed) => seed.id === id)
    const original = input.book.chapters[seed.chapter].text
    const draft = variant === 'edited' ? original.replace(seed.before, seed.after) : original
    const candidates = trial.nomination.candidates.map((pair) => ({
      candidateId: pair.id,
      passage: pair.current.quote,
      source: pair.prior.quote,
      reference: pair.prior.reference,
      origins: pair.origins
    }))
    const context = verificationContext({ draft, candidates, evidence: trial.evidence.sources })
    const first = JSON.parse(trial.verification.attempts[0].output).verifications
    const checked = validateConflictVerification(first, candidates, context, {
      requireTemporalProof: true
    })
    return {
      id: trial.id,
      comparisons: checked.length,
      claimSupportContractFailures: checked.filter((row) =>
        row.diagnostics.includes('invalid_claim_support_contract')
      ).length,
      priorAutomaticContractRepair: trial.verification.contractRepair.status,
      contextLinkedComparisons: context.requests.filter(
        (request) => request.priorContextSourceIds.length > 1
      ).length,
      rows: checked.map((row) => ({
        index: row.index,
        originalVerdict: row.originalVerdict,
        verdict: row.verdict,
        contractValidity: row.contractValidity,
        diagnostics: row.diagnostics
      }))
    }
  })
  assert.deepEqual(
    files.map((file) => hash(fs.readFileSync(file))),
    before
  )
  return {
    version: VERSION,
    liveProviderCalls: 0,
    historicalArtifactsUnchanged: true,
    sourceHashes: before,
    assessment:
      'Recorded first-reply contract diagnosis only. No missing assessments fabricated, no format completion attempted and no new accuracy score.',
    cases
  }
}
if (require.main === module) process.stdout.write(JSON.stringify(replay(), null, 2) + '\n')
module.exports = { replay }
