'use strict'
// No repairs or provider calls: inspect whether retained candidates are eligible.
const fs = require('node:fs'),
  path = require('node:path')
const { diagnose } = require('./diagnose-manuscript-baseline.cjs')
const { inspectFinding, VERSION } = require('../server/src/services/reviewRecovery')
function diagnoseEligibility(directory) {
  const baseline = diagnose(directory)
  const ledger = JSON.parse(fs.readFileSync(path.join(directory, 'PROVIDER_CALLS.json')))
  const rows = baseline.suites.flatMap((suite) =>
    suite.primaryReviews.flatMap((review) => {
      const call = ledger.calls.find((call) => call.sequence === review.sequence)
      const body = JSON.parse(fs.readFileSync(path.join(directory, call.inputPath)))
      const request = JSON.parse(body.messages.find((message) => message.role === 'user').content)
      return review.candidates.map((candidate) => {
        const result = inspectFinding(candidate.original, request.draft, request.sources)
        return {
          task: review.task,
          candidateId: candidate.id,
          original: candidate.original,
          evidenceErrors: result.evidenceErrors,
          missingMetadata: result.missing,
          eligibleForBoundedRepair: !result.evidenceErrors.length && result.missing.length > 0
        }
      })
    })
  )
  return {
    version: VERSION,
    assessment: 'offline structural eligibility; no repaired, verified or newly credited findings',
    providerCalls: 0,
    humanReview: 'pending',
    inputHashes: baseline.inputHashes,
    inspectedPrimaryCandidates: rows.length,
    eligibleForRepair: rows.filter((row) => row.eligibleForBoundedRepair).length,
    eligibleMissingAuthorDecision: rows.filter(
      (row) => row.eligibleForBoundedRepair && row.missingMetadata.includes('authorDecision')
    ).length,
    rows
  }
}
if (require.main === module) {
  const [input, output] = process.argv.slice(2)
  if (!input || !output || path.resolve(output).startsWith(path.resolve(input) + path.sep))
    throw Error('Use INPUT_RUN NEW_OUTPUT_FILE outside the retained run')
  const result = diagnoseEligibility(path.resolve(input))
  fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' })
  console.log(
    JSON.stringify({
      output,
      inspected: result.inspectedPrimaryCandidates,
      eligibleForRepair: result.eligibleForRepair,
      providerCalls: 0
    })
  )
}
module.exports = { diagnoseEligibility }
