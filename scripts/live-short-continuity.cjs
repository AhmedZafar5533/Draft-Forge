'use strict'
// Short component regression: original retrieved prose, fresh normalization and verification.
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { sourceManifest } = require('./manuscript-controller-harness.cjs')
const { hash, save, instrumentProvider } = require('./manuscript-provider-ledger.cjs')
const { stopGuard } = require('./live-manuscript-continuity.cjs')
const { nominateContinuity } = require('../server/src/services/continuityCandidates')
const {
  verifyContinuity,
  supported,
  expandFromSuppliedSources
} = require('../server/src/services/continuityVerification')
const policies = require('../server/src/shared/aiPolicies.cjs')
const root = path.resolve(__dirname, '..')
const base = path.join(root, 'docs/milestones/M3_AI_QUALITY')
const outputIndex = process.argv.indexOf('--output')
if (outputIndex >= 0 && !process.argv[outputIndex + 1]) throw Error('--output requires a directory')
const directory =
  outputIndex >= 0
    ? path.resolve(process.argv[outputIndex + 1])
    : path.join(base, 'SHORT_CONTINUITY_2026-10-21_RUN_1')
const inputsFile = path.join(base, 'REALISTIC_HALF_MANUSCRIPT_2026-10-21_RUN_1/INPUTS.json')
const oldFile = path.join(base, 'HYBRID_CONTINUITY_LIVE_2026-10-21_RUN_1/RESULTS.json')
const read = (file) => JSON.parse(fs.readFileSync(file))
function verify(protocol) {
  assert.deepEqual(sourceManifest(root), protocol.sources)
  assert.equal(hash(fs.readFileSync(inputsFile)), protocol.inputsHash)
  assert.equal(hash(fs.readFileSync(oldFile)), protocol.priorResultsHash)
}
function freeze() {
  if (fs.existsSync(path.join(directory, 'PROTOCOL.json'))) throw Error('Already frozen')
  fs.mkdirSync(directory, { recursive: true })
  save(path.join(directory, 'PROTOCOL.json'), {
    version: 'short-continuity-component-v2',
    frozenAt: new Date().toISOString(),
    sources: sourceManifest(root),
    policies,
    inputsHash: hash(fs.readFileSync(inputsFile)),
    priorResultsHash: hash(fs.readFileSync(oldFile)),
    maxCalls: 24,
    maxEstimatedTokens: 750000,
    order: ['thumb-control', 'thumb-edited', 'age-control', 'age-edited'],
    scope:
      'Fresh production nomination and verification on four complete chapter drafts using unchanged prior-run automatically retrieved original passages. No old derived states relabeled fresh, primary auditor, checkpoint refresh, new retrieval or independent semantic grader. Only first eight chapters of the existing manuscript. Known regression, not unseen generalization.',
    scoring:
      'Report accepted verifier conflicts, exact prior/current seed quotation alignment, all additional warnings and partial coverage separately. Literal target alignment is a development diagnostic, not independent semantic accuracy. Thumb is definite physical target; age is dialogue challenge. Controls are not certified error-free. Human review pending.',
    stop: 'Preserve first outputs; any provider failure, truncation or budget rejection stops further calls. Existing bounded normalization repair and two-call repair/expansion per six-comparison batch are allowed; no favorable semantic retry. An unavailable model response remains unscored while independent cases can finish.'
  })
  console.log(
    'Frozen four cases; maximum 24 calls / 750000 estimated tokens, including bounded verification batches.'
  )
}
async function run() {
  const protocol = read(path.join(directory, 'PROTOCOL.json'))
  verify(protocol)
  if (fs.existsSync(path.join(directory, 'PROVIDER_CALLS.json'))) throw Error('Already attempted')
  require('../server/node_modules/dotenv').config({
    path: path.join(root, 'server/.env'),
    quiet: true
  })
  if (
    (process.env.AI_MODEL || policies.model) !== policies.model ||
    new URL(process.env.AI_BASE_URL || 'https://api.deepseek.com').hostname !== 'api.deepseek.com'
  )
    throw Error('Provider/model mismatch')
  const ai = require('../server/src/services/aiService')
  const ledger = instrumentProvider(ai, directory, protocol)
  const stopped = stopGuard(ai, ledger)
  const input = read(inputsFile).suites.regression,
    previous = read(oldFile)
  const results = {
    status: 'running',
    startedAt: new Date().toISOString(),
    humanReview: 'pending',
    cases: protocol.order.map((id) => ({ id, status: 'not_run' }))
  }
  const persist = () => save(path.join(directory, 'RESULTS.json'), results)
  try {
    for (const id of protocol.order) {
      const [target, variant] = id.split('-'),
        seed = input.seeds.find((x) => x.id === target)
      const original = input.book.chapters[seed.chapter].text
      const draft = variant === 'edited' ? original.replace(seed.before, seed.after) : original
      const evidence = structuredClone(previous.cases.find((x) => x.id === id).evidence)
      // The cached retrieval packet's completeness remains historical and explicit.
      const row = results.cases.find((item) => item.id === id)
      Object.assign(row, {
        status: 'running',
        originalRetrievalCoverage: { status: evidence.status, complete: evidence.complete },
        evidence
      })
      persist()
      row.nomination = await ledger.withTask(id + '-nomination', () =>
        nominateContinuity({
          draft,
          chapterIndex: seed.chapter,
          evidence: evidence.sources,
          provider: ai
        })
      )
      if (stopped()) throw Error(stopped())
      const candidates = row.nomination.candidates.map((pair) => ({
        candidateId: pair.id,
        passage: pair.current.quote,
        source: pair.prior.quote,
        reference: pair.prior.reference,
        origins: pair.origins
      }))
      row.verification = candidates.length
        ? await ledger.withTask(id + '-verification', () =>
            verifyContinuity({
              draft,
              candidates,
              evidence: evidence.sources,
              provider: ai,
              expandEvidence: (requests) => expandFromSuppliedSources(requests, evidence.sources)
            })
          )
        : { rows: [] }
      if (stopped()) throw Error(stopped())
      row.accepted = row.verification.rows.filter(supported)
      row.literalTargetAligned =
        row.verification.status === 'unavailable'
          ? null
          : variant === 'edited' &&
            row.accepted.some(
              (x) => x.draftQuote.includes(seed.after) && x.sourceQuote.includes(seed.basis)
            )
      row.coverageComplete =
        evidence.complete === true &&
        row.nomination.coverage.complete &&
        row.verification.rows.every((x) => x.verdict !== 'uncertain')
      row.status = row.verification.status === 'unavailable' ? 'unavailable' : 'complete'
      persist()
      console.log(
        JSON.stringify({
          id,
          accepted: row.accepted.length,
          literalTargetAligned: row.literalTargetAligned,
          coverageComplete: row.coverageComplete,
          calls: ledger.ledger.providerCalls
        })
      )
    }
    results.status = results.cases.every((row) => row.status === 'complete')
      ? 'complete'
      : 'incomplete'
  } catch (error) {
    const active = results.cases.find((row) => row.status === 'running')
    if (active) {
      active.status = 'failed'
      active.error = error.code || error.message
      active.verificationAttempts = error.verificationAttempts || []
    }
    results.status = 'incomplete'
    results.error = error.code || error.message
  } finally {
    results.completedAt = new Date().toISOString()
    results.usage = {
      calls: ledger.ledger.providerCalls,
      reportedTokens: ledger.ledger.reportedTokens,
      estimatedExposure: ledger.ledger.estimatedExposure
    }
    try {
      verify(protocol)
      save(path.join(directory, 'INTEGRITY.json'), {
        sourceAndHistoricalHashesMatch: true,
        providerInputsMatch: ledger.ledger.calls.every(
          (c) => hash(JSON.stringify(read(path.join(directory, c.inputPath)))) === c.inputHash
        )
      })
    } catch (error) {
      results.status = 'incomplete'
      results.integrityError = error.message
    }
    persist()
    ledger.restore()
  }
  console.log(
    JSON.stringify({ status: results.status, usage: results.usage, error: results.error })
  )
  if (results.status !== 'complete') process.exitCode = 1
}
if (require.main === module)
  Promise.resolve()
    .then(() => (process.argv.includes('--freeze') ? freeze() : run()))
    .catch((error) => {
      console.error(error.message)
      process.exitCode = 1
    })
