'use strict'
const fs = require('node:fs'),
  path = require('node:path')
const { performance } = require('node:perf_hooks')
const { sourceManifest } = require('./manuscript-controller-harness.cjs')
const { instrumentProvider, save, hash } = require('./manuscript-provider-ledger.cjs')
const { cases } = require('../test/fixtures/live-continuity-contracts.cjs')
const verification = require('../server/src/services/continuityVerification')
const builder = require('../server/src/services/continuityCandidates')
const ROOT = path.resolve(__dirname, '..')
const LIMITS = Object.freeze({ maxCalls: 16, maxEstimatedTokens: 120000 })
const DIRECTORY = path.join(ROOT, 'docs/milestones/M3_AI_QUALITY/LIVE_CONTRACTS_2026-10-21_RUN_2')
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const identity = () => ({
  model: process.env.AI_MODEL || 'deepseek-v4-flash',
  providerHost: new URL(process.env.AI_BASE_URL || 'https://api.deepseek.com').hostname,
  providerBaseHash: hash(process.env.AI_BASE_URL || 'https://api.deepseek.com'),
  structuredThinking: process.env.AI_STRUCTURED_THINKING || 'disabled'
})
const normalize = (value) =>
  String(value).normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ')
const roleName = (value) => normalize(value).replace(/^the /, '')
function reference(item) {
  return {
    sourceType: 'manuscript',
    sourceId: 'prior-chapter',
    identity: 'prior-chapter',
    sourceRevision: hash(item.prior),
    text: item.prior,
    start: 0,
    chapter: 1,
    coordinateSpace: 'manuscript_characters',
    freshness: { status: 'fresh', basisVerified: true }
  }
}
function candidate(item) {
  return {
    candidateId: hash(`${item.prior}\0${item.passage || item.draft}`).slice(0, 20),
    type: 'continuity',
    passage: item.passage || item.draft,
    source: item.prior,
    reference: reference(item),
    explanation:
      'Compare the supplied assertions, chronology, narrative frame and any actual transitions.'
  }
}
function validateCases(matrix) {
  if (
    !Array.isArray(matrix) ||
    matrix.length !== 10 ||
    new Set(matrix.map((item) => item.id)).size !== matrix.length
  )
    throw Error('The frozen matrix must contain ten unique cases')
  for (const item of matrix) {
    if (
      !['verification', 'normalization'].includes(item.stage) ||
      !item.prior ||
      !item.draft ||
      !item.rationale
    )
      throw Error('Invalid evaluation case')
    if (item.passage && !item.draft.includes(item.passage))
      throw Error('Candidate is not literal draft text')
    if (
      item.stage === 'verification' &&
      !['conflict', 'explained', 'uncertain'].includes(item.expected)
    )
      throw Error('Missing expected verification label')
    if (item.stage === 'normalization') {
      if (typeof item.expectCustodyPair !== 'boolean' || item.roles?.length !== 2)
        throw Error('Missing role/pair requirements')
      for (const role of item.roles) {
        const text = role.current ? item.draft : item.prior
        if (!text.includes(role.object) || !text.includes(role.holder))
          throw Error('Role oracle must use original literal mentions')
      }
    }
  }
}
function score(item, output) {
  if (item.stage === 'verification') {
    const row = output.rows?.[0]
    return {
      expected: item.expected,
      actual: row?.verdict || 'unavailable',
      matchesExpected:
        row?.verdict === item.expected &&
        (item.expected !== 'conflict' || verification.supported(row)),
      supportedConflict: verification.supported(row),
      firstPassContractValid:
        output.attempts?.[0]?.rows?.every((entry) => entry.contractValidity === 'valid') || false,
      firstPassVerdict: output.attempts?.[0]?.rows?.[0]?.verdict || 'unavailable',
      finalContractValid: row?.contractValidity === 'valid',
      comparisonBinding: row?.comparisonBinding || 'unverified',
      diagnostics: row?.diagnostics || [],
      contractRepair: output.contractRepair?.status
    }
  }
  const requirements = item.roles.map((role, index) => ({
    id: `${item.id}-role-${index + 1}`,
    ...role,
    covered: (output.propositions || []).some(
      (row) =>
        row.current === role.current &&
        row.attribute === 'custody' &&
        rowNameMatches(row.custody, role)
    )
  }))
  const custodyPairs = (output.candidates || []).filter(
    (pair) => pair.current.attribute === 'custody'
  )
  const pairMatches = item.expectCustodyPair ? custodyPairs.length > 0 : custodyPairs.length === 0
  return {
    requirements,
    rolesCovered: requirements.filter((row) => row.covered).length,
    rolesRequired: requirements.length,
    custodyPairs: custodyPairs.length,
    pairMatches,
    coverageComplete: output.coverage?.complete === true,
    matchesExpected:
      requirements.every((row) => row.covered) && pairMatches && output.coverage?.complete === true,
    rejected: output.rejected || []
  }
}
function rowNameMatches(actual, expected) {
  return (
    actual &&
    roleName(actual.object) === roleName(expected.object) &&
    normalize(actual.holder) === normalize(expected.holder) &&
    actual.property === expected.property &&
    actual.status === expected.status
  )
}
function summarize(matrix, results) {
  const checked = results.filter((row) => row.stage === 'verification')
  const positive = checked.filter((row) => row.expected === 'conflict')
  const controls = checked.filter((row) => row.expected === 'explained')
  const normalization = results.filter((row) => row.stage === 'normalization')
  return {
    verification: {
      cases: matrix.filter((item) => item.stage === 'verification').length,
      executed: checked.filter((row) => row.status === 'complete').length,
      expectedMatches: checked.filter((row) => row.score?.matchesExpected).length,
      positives: positive.length,
      supportedPositives: positive.filter((row) => row.score?.supportedConflict).length,
      controls: controls.length,
      falseAlarms: controls.filter((row) => row.score?.supportedConflict).length,
      supportedExplanations: controls.filter((row) => row.score?.actual === 'explained').length,
      uncertain: checked.filter((row) => row.score?.actual === 'uncertain').length,
      firstPassContractValid: checked.filter((row) => row.score?.firstPassContractValid).length,
      finalContractValid: checked.filter((row) => row.score?.finalContractValid).length,
      repairCases: checked.filter((row) => row.output?.attempts?.length > 1).length
    },
    normalization: {
      cases: matrix.filter((item) => item.stage === 'normalization').length,
      executed: normalization.filter((row) => row.status === 'complete').length,
      casesMatching: normalization.filter((row) => row.score?.matchesExpected).length,
      rolesRequired: matrix
        .filter((item) => item.stage === 'normalization')
        .reduce((sum, item) => sum + item.roles.length, 0),
      rolesCovered: normalization.reduce((sum, row) => sum + (row.score?.rolesCovered || 0), 0),
      completeCoverage: normalization.filter((row) => row.score?.coverageComplete).length
    },
    independentReview: 'pending',
    interpretation:
      'Stage-level synthetic development diagnostics against predeclared authored expectations. No independent human labels, full-book accuracy, primary-review recall or end-to-end QA score.'
  }
}
function humanReview(matrix) {
  return {
    reviewer: '',
    confirmedIndependent: false,
    instructions:
      'Label the supplied assertions and roles independently. Expected labels and model results are omitted. Do not populate these answers automatically.',
    cases: matrix.map(({ id, stage, prior, draft, passage }) => ({
      id,
      stage,
      prior,
      draft,
      ...(passage ? { passage } : {}),
      verdict: '',
      roles: [],
      reasoning: ''
    }))
  }
}
function prepare(directory = DIRECTORY) {
  validateCases(cases)
  if (fs.existsSync(directory)) throw Error('Use a new directory; an existing pool cannot be reset')
  const protocol = {
    version: 'live-continuity-contracts-v1',
    frozenAt: new Date().toISOString(),
    authorization:
      'User requested a live model accuracy test after the continuity claim-binding and custody fixes.',
    ...LIMITS,
    provider: identity(),
    cases: structuredClone(cases),
    sourceHashes: sourceManifest(ROOT),
    policies: { verification: verification.VERSION, nomination: builder.VERSION },
    scope:
      'Six verifier cases and four custody normalization cases. One final outcome per case; no manuscript generation, indexing, QA, model judge or production changes.',
    scoring:
      'Verifier decisions match predeclared authored labels. Normalization requires all literal role requirements, complete coverage and expected custody-pair presence/absence. Only a leading English determiner the and case/space/Unicode normalization are ignored in role-name comparison; other aliases are not guessed.',
    rules: [
      'All SDK attempts count, including failures and production format repairs.',
      'At most two verifier calls and one normalization call per case; SDK retries disabled.',
      'Reserve conservative input estimate plus maximum output before each attempt.',
      'No semantic retries, favourable replacements, protocol edits or production edits after freezing.',
      'Stop the pool on a cap, HTTP/provider failure, truncation, timeout or unresolved provider outcome.',
      'Retain original inputs, outputs, validation, timing and provider usage.',
      'Historical evaluations remain unchanged. Human labels and Q5 readiness remain pending.'
    ]
  }
  fs.mkdirSync(directory, { recursive: true })
  fs.writeFileSync(
    path.join(directory, 'PROTOCOL.json'),
    JSON.stringify(protocol, null, 2) + '\n',
    { flag: 'wx' }
  )
  save(path.join(directory, 'HUMAN_REVIEW.json'), humanReview(protocol.cases))
  return { directory, cases: cases.length, ...LIMITS, provider: protocol.provider }
}
function checkProtocol(directory) {
  const protocol = read(path.join(directory, 'PROTOCOL.json'))
  validateCases(protocol.cases)
  if (JSON.stringify(protocol.sourceHashes) !== JSON.stringify(sourceManifest(ROOT)))
    throw Error('Frozen sources changed; no provider call is allowed')
  if (JSON.stringify(protocol.provider) !== JSON.stringify(identity()))
    throw Error('Frozen provider/model configuration changed')
  if (
    protocol.maxCalls !== LIMITS.maxCalls ||
    protocol.maxEstimatedTokens !== LIMITS.maxEstimatedTokens
  )
    throw Error('Frozen limits changed')
  if (JSON.stringify(protocol.cases) !== JSON.stringify(cases)) throw Error('Frozen cases changed')
  return protocol
}
async function executeCase(item, provider) {
  if (item.stage === 'verification')
    return verification.verifyContinuity({
      draft: item.draft,
      candidates: [candidate(item)],
      supportingContext: { boundary: 1 },
      provider,
      task: `live-contract-verification-${item.id}`
    })
  return builder.nominateContinuity({
    draft: item.draft,
    evidence: [reference(item)],
    chapterIndex: 1,
    provider,
    task: `live-contract-normalization-${item.id}`
  })
}
async function preflight(directory = DIRECTORY) {
  const protocol = checkProtocol(directory)
  const requests = []
  for (const item of protocol.cases) {
    await executeCase(item, {
      getChatCompletion: async (messages, task, attempts, retries, options) => {
        requests.push({
          case: item.id,
          stage: item.stage,
          task,
          attempts,
          retries,
          serializedCharacters: JSON.stringify(messages).length,
          reservedTokens: Math.ceil(JSON.stringify(messages).length / 2) + options.max_tokens,
          maxOutputTokens: options.max_tokens
        })
        // An empty received response exercises the production contract-repair cap.
        return {
          content: item.stage === 'normalization' ? '{"propositions":[]}' : '{"verifications":[]}'
        }
      }
    }).catch(() => {})
  }
  const estimate = requests.reduce((sum, row) => sum + row.reservedTokens, 0)
  if (requests.length > protocol.maxCalls || estimate > protocol.maxEstimatedTokens)
    throw Error('Offline request estimate exceeds the frozen pool')
  const report = {
    providerCalls: 0,
    plannedRequestsIncludingSyntheticRepairs: requests.length,
    estimatedExposure: estimate,
    caveat:
      'Actual malformed responses can be longer; the SDK ledger enforces the cap independently.',
    requests
  }
  save(path.join(directory, 'PREFLIGHT.json'), report)
  return report
}
async function run(directory = DIRECTORY, { provider, notify = () => {} } = {}) {
  const protocol = checkProtocol(directory)
  for (const name of ['RUN_LOCK', 'RESULTS.json', 'PROVIDER_CALLS.json'])
    if (fs.existsSync(path.join(directory, name)))
      throw Error('Pool already started; no implicit replay')
  if (!provider && !process.env.DEEPSEEK_API_KEY) throw Error('AI provider is not configured')
  fs.writeFileSync(path.join(directory, 'RUN_LOCK'), new Date().toISOString(), { flag: 'wx' })
  const ai = provider || require('../server/src/services/aiService')
  const tracked = instrumentProvider(ai, directory, protocol)
  const results = [],
    started = new Date().toISOString()
  let stopReason = null
  const persist = () =>
    save(path.join(directory, 'RESULTS.json'), {
      started,
      updatedAt: new Date().toISOString(),
      status: stopReason
        ? 'stopped'
        : results.length === protocol.cases.length &&
            results.every((row) => row.status !== 'running')
          ? 'complete'
          : 'running',
      stopReason,
      results,
      summary: summarize(protocol.cases, results),
      ledger: tracked.ledger,
      independentReview: 'pending'
    })
  persist()
  try {
    for (const item of protocol.cases) {
      if (stopReason) {
        results.push({
          id: item.id,
          stage: item.stage,
          expected: item.expected,
          status: 'not_run',
          reason: stopReason
        })
        continue
      }
      const record = {
        id: item.id,
        stage: item.stage,
        expected: item.expected,
        origin: item.origin,
        status: 'running'
      }
      results.push(record)
      const start = performance.now(),
        previousCalls = tracked.ledger.providerCalls
      persist()
      try {
        record.output = await tracked.withTask(item.id, () => executeCase(item, ai))
        record.status = record.output.status === 'unavailable' ? 'unavailable' : 'complete'
        record.score = score(item, record.output)
      } catch (error) {
        record.status = 'failed'
        record.error = error.code || error.message
        if (error.verificationAttempts) record.attempts = error.verificationAttempts
        stopReason = record.error
      }
      record.totalMs = Math.round(performance.now() - start)
      record.providerCalls = tracked.ledger.providerCalls - previousCalls
      const failed = tracked.ledger.calls.find((call) => call.status !== 'complete')
      if (failed)
        stopReason ||= `Provider attempt ${failed.sequence} ended ${failed.status}; dependent work stopped`
      if (record.status === 'unavailable')
        stopReason ||= 'Normalization stage unavailable; no implicit replay'
      if (record.output?.contractRepair?.error)
        stopReason ||= `Contract repair unavailable: ${record.output.contractRepair.error}`
      if (
        item !== protocol.cases.at(-1) &&
        (tracked.ledger.providerCalls >= protocol.maxCalls ||
          tracked.ledger.estimatedExposure >= protocol.maxEstimatedTokens)
      )
        stopReason ||= 'Frozen provider budget exhausted'
      persist()
      notify({
        case: item.id,
        status: record.status,
        matchesExpected: record.score?.matchesExpected,
        providerCalls: tracked.ledger.providerCalls,
        estimatedExposure: tracked.ledger.estimatedExposure
      })
    }
    persist()
    return read(path.join(directory, 'RESULTS.json'))
  } finally {
    tracked.restore()
  }
}
module.exports = {
  LIMITS,
  cases,
  validateCases,
  reference,
  candidate,
  score,
  summarize,
  humanReview,
  prepare,
  preflight,
  checkProtocol,
  executeCase,
  run
}
if (require.main === module) {
  require('../server/node_modules/dotenv').config({
    path: path.join(ROOT, 'server/.env'),
    quiet: true
  })
  const action = process.argv[2]
  const operation =
    action === '--prepare'
      ? () => prepare()
      : action === '--preflight'
        ? () => preflight()
        : action === '--run'
          ? () => run(DIRECTORY, { notify: (value) => console.log(JSON.stringify(value)) })
          : null
  if (!operation) throw Error('Choose --prepare, --preflight or --run')
  Promise.resolve()
    .then(operation)
    .then((result) => {
      console.log(
        JSON.stringify(
          action === '--run'
            ? {
                directory: DIRECTORY,
                status: result.status,
                summary: result.summary,
                providerCalls: result.ledger.providerCalls,
                reportedTokens: result.ledger.reportedTokens,
                estimatedExposure: result.ledger.estimatedExposure
              }
            : result,
          null,
          2
        )
      )
      if (action === '--run' && result.status !== 'complete') process.exitCode = 1
    })
    .catch((error) => {
      console.error(error.code || error.message)
      process.exitCode = 1
    })
}
