'use strict'
// Read-only development replay: recorded model outputs, zero provider requests.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const assert = require('node:assert/strict')
const { nominateContinuity } = require('../server/src/services/continuityCandidates')
const root = path.resolve(__dirname, '..')
const original = path.join(root, 'docs/milestones/M3_AI_QUALITY')
const hash = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const sourcePayload = (sources) =>
  sources.map((source) =>
    Object.fromEntries(
      ['id', 'text', 'start', 'chapter', 'current', 'sourceType'].map((key) => [key, source[key]])
    )
  )
async function replay({
  recordedDirectory = 'CONTINUITY_RECHECK_2026-10-21_RUN_1',
  comparisonLimit = 12
} = {}) {
  const files = [
    path.join(original, 'REALISTIC_HALF_MANUSCRIPT_2026-10-21_RUN_1/INPUTS.json'),
    path.join(original, recordedDirectory, 'RESULTS.json')
  ]
  const before = files.map(hash)
  const input = JSON.parse(fs.readFileSync(files[0])).suites.regression
  const recorded = JSON.parse(fs.readFileSync(files[1]))
  const cases = []
  for (const seed of input.seeds) {
    const trial = recorded.cases.find((item) => item.id === `${seed.id}-edited`)
    const draft = input.book.chapters[seed.chapter].text.replace(seed.before, seed.after)
    const old = trial.response.extractionCache.candidateGeneration
    const attempts = old.attempts.filter((attempt) => attempt.providerCalled)
    let replayed = 0
    const result = await nominateContinuity({
      draft,
      evidence: trial.evidence.sources,
      chapterIndex: seed.chapter,
      comparisonLimit,
      provider: {
        getChatCompletion: async (messages) => {
          const attempt = attempts[replayed++]
          assert.ok(attempt, 'No unrecorded retries allowed')
          const request = JSON.parse(messages[1].content)
          if (attempt.kind === 'proposition_repair') assert.deepEqual(request, attempt.input)
          else assert.deepEqual(request.sources, sourcePayload(attempt.input.sources))
          return { content: attempt.output }
        }
      }
    })
    assert.equal(replayed, attempts.length)
    const matches = (pairs) => pairs.filter((pair) => pair.current.quote.includes(seed.after))
    const targetPairs = matches(result.candidates)
    assert.ok(targetPairs.length, `The ${seed.id} target must reach comparison`)
    cases.push({
      id: seed.id,
      recordedNormalizationReplayed: replayed,
      originalTargetNominations: matches(old.candidates).length,
      hybridTargetNominations: targetPairs.length,
      exactOriginalBasisPaired: targetPairs.some((pair) => pair.prior.quote.includes(seed.basis)),
      totalSelected: result.candidates.length,
      deferredComparisons: result.deferredComparisons,
      constraintCoverage: result.constraints.coverage,
      comparisons: targetPairs.map((pair) => ({
        prior: pair.prior.quote,
        current: pair.current.quote,
        origins: pair.origins,
        nominationOnly: pair.nominationOnly
      }))
    })
  }
  assert.deepEqual(files.map(hash), before, 'Historical artifacts must remain unchanged')
  return {
    assessment:
      'Known development regression replay; nominations only, no semantic accuracy score.',
    liveProviderCalls: 0,
    comparisonLimit,
    historicalArtifactsUnchanged: true,
    sourceHashes: before,
    cases
  }
}
if (require.main === module)
  replay({
    ...(process.argv.includes('--latest-hybrid')
      ? { recordedDirectory: 'HYBRID_CONTINUITY_LIVE_2026-10-21_RUN_1' }
      : {}),
    comparisonLimit: process.argv.includes('--expanded') ? 24 : 12
  })
    .then((result) => process.stdout.write(JSON.stringify(result, null, 2) + '\n'))
    .catch((error) => {
      console.error(error)
      process.exitCode = 1
    })

module.exports = { replay }
