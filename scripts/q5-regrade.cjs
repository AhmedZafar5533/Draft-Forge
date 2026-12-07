'use strict'
// Evaluation-only SDK transport. App admission limits and manuscript answers stay unchanged.
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { hash, save, instrumentProvider } = require('./manuscript-provider-ledger.cjs')
const { sourceManifest } = require('./manuscript-controller-harness.cjs')
const assessment = require('./manuscript-assessment.cjs')
const root = path.resolve(__dirname, '..')
const clone = (value) => JSON.parse(JSON.stringify(value))
const read = (file) => JSON.parse(fs.readFileSync(file))

function inputFor(row) {
  const original = row.grading.input
  const input = {
    question: original.question,
    answer: row.result.answer,
    boundary: original.boundary,
    requirements: row.requirements,
    sources: original.authoritativeReferences,
    consulted: assessment.consultedSources(row.result)
  }
  assert.deepEqual(
    assessment.gradingPayload(input),
    original,
    'Regrading must preserve the exact original grader input'
  )
  return input
}

function retainValidJudgements(previous, next) {
  const combined = clone(next)
  if (!previous?.scores) return combined
  const scores = combined.scores
  if (!scores) {
    combined.scores = clone(previous.scores)
    combined.preservedFactIds = previous.scores.facts
      .filter((row) => row.validity === 'valid')
      .map((row) => row.id)
    return combined
  }
  combined.preservedFactIds = []
  scores.facts = scores.facts.map((fact) => {
    const prior = previous.scores.facts.find(
      (row) => row.id === fact.id && row.validity === 'valid'
    )
    if (!prior) return fact
    combined.preservedFactIds.push(fact.id)
    return clone(prior)
  })
  if (previous.scores.unsupportedClaimAssessment === 'complete') {
    for (const key of ['unsupportedClaimAssessment', 'unsupportedClaimRows', 'unsupportedClaims'])
      scores[key] = clone(previous.scores[key])
  }
  scores.assessedFacts = scores.facts.filter((row) => row.validity === 'valid').length
  scores.recalledFacts = scores.facts.filter((row) => row.credited).length
  scores.assessmentCoverage = scores.assessedFacts / scores.expectedFacts
  scores.accuracyOnAssessed = scores.assessedFacts
    ? scores.recalledFacts / scores.assessedFacts
    : null
  scores.conservativeAllRequirementRate = scores.recalledFacts / scores.expectedFacts
  // Retain frame/extra-ID errors: copying valid facts is not permission to repair other output.
  const frame = scores.diagnostics.filter(
    (issue) => !scores.facts.some((fact) => issue.path === `facts.${fact.id}`)
  )
  scores.diagnostics = [
    ...frame,
    ...scores.facts.flatMap((fact) =>
      fact.diagnostics.map((reason) => ({ path: `facts.${fact.id}`, reason }))
    )
  ]
  scores.validity = scores.diagnostics.length ? 'incomplete' : 'valid'
  return combined
}

async function promptEstimate(input, body) {
  let estimate = 0
  await assessment.gradeAnswer({
    input,
    complete: async (messages) => {
      estimate = Math.ceil(JSON.stringify(messages).length / 2) + body.max_tokens
      // Only capture the real evaluator prompt. This placeholder is never a scored judgement.
      return {
        content: JSON.stringify({
          facts: input.requirements.map((row) => ({
            id: row.id,
            status: 'unknown',
            answerQuote: '',
            evidence: [],
            explanation: 'Unscored preflight placeholder.'
          })),
          unsupportedClaims: []
        })
      }
    }
  })
  return estimate
}

async function freeze(directory, previousDirectory) {
  const previous = path.resolve(previousDirectory)
  const parent = path.dirname(previous)
  const previousProtocol = read(path.join(previous, 'Q5_PROTOCOL.json'))
  const ledger = read(path.join(previous, 'books/PROVIDER_CALLS.json'))
  if (ledger.calls.some((row) => ['started', 'unknown_or_failed'].includes(row.status)))
    throw Error('Original provider outcomes must be resolved')
  const current = sourceManifest(root)
  for (const [file, digest] of Object.entries(previousProtocol.hashes))
    if (current[file] !== digest) throw Error(`Original application or evaluator changed: ${file}`)
  const recorded = ledger.calls.find(
    (row) => row.task.startsWith('judge-qa-') && row.status === 'complete'
  )
  if (!recorded) throw Error('A prior successful grader request is required to bind model/options')
  const recordedBody = read(path.join(previous, 'books', recorded.inputPath))
  const body = Object.fromEntries(
    Object.entries(recordedBody).filter(([key]) => key !== 'messages')
  )
  assert.equal(body.model, previousProtocol.model)
  const inputFiles = [
    path.join(previous, 'Q5_PROTOCOL.json'),
    path.join(previous, 'books/PROVIDER_CALLS.json'),
    path.join(previous, 'books', recorded.inputPath)
  ]
  const targets = []
  for (const suite of ['REGRESSION', 'FRESH']) {
    const file = path.join(previous, 'books', `${suite}_EVALUATION.json`)
    const report = read(file)
    if (report.status !== 'complete') throw Error('Finish book evaluation before regrading')
    inputFiles.push(file)
    for (const row of report.qa)
      if (row.grading.status !== 'complete') {
        const input = inputFor(row)
        targets.push({
          suite,
          id: row.id,
          inputHash: hash(JSON.stringify(input)),
          answerHash: hash(row.result.answer),
          initialEstimatedExposure: await promptEstimate(input, body)
        })
      }
  }
  // Q5 revisions share the original book allowance; a new directory does not reset it.
  const used = []
  for (const name of ['Q5_RUN_2', 'Q5_RUN_3', 'Q5_RUN_4']) {
    const file = path.join(parent, name, 'books/PROVIDER_CALLS.json')
    const prior = read(file)
    inputFiles.push(file)
    used.push({ file, calls: prior.providerCalls, exposure: prior.estimatedExposure })
  }
  const remainingCalls = 400 - used.reduce((sum, row) => sum + row.calls, 0)
  const remainingExposure = 6000000 - used.reduce((sum, row) => sum + row.exposure, 0)
  if (remainingCalls < 1 || remainingExposure < 1)
    throw Error('Original Q5 book allowance is exhausted')
  const protocol = {
    version: 'q5-unchanged-answer-regrading-v1',
    frozenAt: new Date().toISOString(),
    sourceDirectory: previous,
    hashes: current,
    inputs: Object.fromEntries(
      [...new Set(inputFiles)].map((file) => [file, hash(fs.readFileSync(file))])
    ),
    body,
    providerHost: previousProtocol.providerHost,
    evaluatorVersion: assessment.VERSION,
    targets,
    budgets: {
      maxCalls: Math.min(targets.length * 2, remainingCalls),
      maxEstimatedTokens: remainingExposure
    },
    priorUsage: used,
    initialEstimatedExposure: targets.reduce((sum, row) => sum + row.initialEstimatedExposure, 0),
    interpretation:
      'Evaluation-only direct SDK transport replaces the app-size admission guard. The same model, recorded request options, answer, full reference corpus, requirements, grader instructions and literal validation remain fixed. At most one format repair; prior valid fact judgements remain authoritative. Original failures and all new outputs are preserved. This does not change production app context limits or certify human accuracy.',
    humanReview: 'pending'
  }
  fs.mkdirSync(directory, { recursive: true })
  fs.writeFileSync(
    path.join(directory, 'REGRADING_PROTOCOL.json'),
    JSON.stringify(protocol, null, 2) + '\n',
    { flag: 'wx' }
  )
  return protocol
}

function checkFreeze(directory) {
  const protocol = read(path.join(directory, 'REGRADING_PROTOCOL.json'))
  assert.deepEqual(sourceManifest(root), protocol.hashes, 'Regrading source changed after freeze')
  for (const [file, digest] of Object.entries(protocol.inputs))
    assert.equal(hash(fs.readFileSync(file)), digest, `Original input changed: ${file}`)
  return protocol
}

async function run(directory) {
  const protocol = checkFreeze(directory)
  if (protocol.evaluatorVersion !== assessment.VERSION) throw Error('Grader contract changed')
  if (
    new URL(process.env.AI_BASE_URL || 'https://api.deepseek.com').hostname !==
    protocol.providerHost
  )
    throw Error('Configured provider changed')
  const output = path.join(directory, 'REGRADING_RESULTS.json')
  if (fs.existsSync(output)) throw Error('Regrading already attempted; no implicit replay')
  const ai = require('../server/src/services/aiService')
  const ledger = instrumentProvider(ai, directory, protocol.budgets)
  const result = {
    version: protocol.version,
    status: 'running',
    rows: [],
    humanReview: 'pending',
    releaseReady: false
  }
  const persist = () => save(output, result)
  try {
    persist()
    for (const target of protocol.targets) {
      const source = read(
        path.join(protocol.sourceDirectory, 'books', `${target.suite}_EVALUATION.json`)
      ).qa.find((row) => row.id === target.id)
      const input = inputFor(source)
      assert.equal(hash(JSON.stringify(input)), target.inputHash)
      assert.equal(hash(input.answer), target.answerHash)
      const started = performance.now()
      const grading = await assessment.gradeAnswer({
        input,
        complete: (messages, kind) =>
          ledger.withTask(`regrade-${target.suite}-${target.id}-${kind}`, async () => {
            const response = await ai.client.chat.completions.create(
              { ...protocol.body, messages },
              { maxRetries: 0, timeout: 60000 }
            )
            const reason = response.choices?.[0]?.finish_reason
            if (reason !== 'stop')
              throw Error(`Grading did not complete: ${reason || 'missing finish reason'}`)
            return { content: response.choices[0].message.content, usage: response.usage }
          })
      })
      const combined = retainValidJudgements(source.grading, grading)
      result.rows.push({
        suite: target.suite,
        id: target.id,
        inputHash: target.inputHash,
        answerHash: target.answerHash,
        originalStatus: source.grading.status,
        originalGrading: source.grading,
        grading,
        combinedGrading: combined,
        totalMs: performance.now() - started,
        assessment: assessment.questionRecord({
          result: source.result,
          requirements: source.requirements,
          grading: combined
        })
      })
      persist()
      console.log(
        JSON.stringify({
          suite: target.suite,
          id: target.id,
          grader: combined.status,
          assessed: combined.scores?.assessedFacts,
          correct: combined.scores?.recalledFacts,
          calls: ledger.ledger.providerCalls
        })
      )
      if (ledger.ledger.calls.some((row) => ['started', 'unknown_or_failed'].includes(row.status)))
        throw Error('Unresolved provider outcome; no further paid work')
      if (grading.attempts.some((row) => row.status === 'provider_failed'))
        throw Error(grading.attempts.at(-1).error)
    }
    result.status = 'complete'
  } catch (error) {
    result.status = 'incomplete'
    result.error = error.code || error.message
    process.exitCode = 1
  } finally {
    persist()
    ledger.restore()
  }
  return result
}

if (require.main === module) {
  require('../server/node_modules/dotenv').config({
    path: path.join(root, 'server/.env'),
    quiet: true
  })
  const [stage, output, source] = process.argv.slice(2)
  ;(async () => {
    if (stage === 'freeze') {
      const protocol = await freeze(path.resolve(output), source)
      console.log(
        JSON.stringify({
          targets: protocol.targets.length,
          budgets: protocol.budgets,
          initialEstimatedExposure: protocol.initialEstimatedExposure
        })
      )
      return
    }
    if (stage === 'run' && process.argv.includes('--live')) return run(path.resolve(output))
    throw Error('Use freeze OUTPUT PREVIOUS_RUN or run OUTPUT --live')
  })().catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
module.exports = { inputFor, retainValidJudgements, promptEstimate, freeze, checkFreeze }
