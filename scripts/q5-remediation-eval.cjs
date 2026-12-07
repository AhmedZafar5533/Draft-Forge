'use strict'
// A separate explicitly approved allowance; historical Q5 ledgers are immutable.
const fs = require('node:fs'),
  path = require('node:path'),
  { spawn } = require('node:child_process')
const { sourceManifest } = require('./manuscript-controller-harness.cjs')
const { hash, save, instrumentProvider } = require('./manuscript-provider-ledger.cjs')
const { provisionalMetrics } = require('./q5-evaluation.cjs')
const root = path.resolve(__dirname, '..')
const base = path.join(root, 'docs/milestones/M3_AI_QUALITY')
const read = (file) => JSON.parse(fs.readFileSync(file))
const matrix = require('../test/fixtures/q5-development.cjs')
function prepare(directory) {
  if (fs.existsSync(directory)) throw Error('Use a new run directory; never overwrite a freeze')
  const source = path.join(base, 'Q5_RUN_4/books')
  const inputs = {},
    priorUsage = []
  for (const scope of ['books', 'compact'])
    for (const usage of require('./q5-targeted-eval.cjs').used(scope)) {
      inputs[usage.file] = usage.hash
      priorUsage.push({
        revision: Number(usage.file.match(/Q5_RUN_(\d+)/)[1]),
        scope,
        providerCalls: usage.calls,
        estimatedExposure: usage.tokens
      })
    }
  const old = read(path.join(source, 'TEST_PROTOCOL.json'))
  const oldLedger = read(path.join(source, 'PROVIDER_CALLS.json'))
  const call = oldLedger.calls.find(
    (row) => row.task.startsWith('judge-qa-') && row.status === 'complete'
  )
  const recordedFile = path.join(source, call.inputPath)
  const recordedBody = read(recordedFile)
  inputs[recordedFile] = hash(fs.readFileSync(recordedFile))
  const graderBody = Object.fromEntries(
    Object.entries(recordedBody).filter(([key]) => key !== 'messages')
  )
  const policies = require('../server/src/shared/aiPolicies.cjs')
  if (graderBody.model !== policies.model)
    throw Error('Recorded grading model differs from current model')
  const copied = ['REGRESSION_GENERATION.json', 'FRESH_GENERATION.json', 'ANNOTATIONS.json']
  for (const file of copied)
    inputs[path.join(source, file)] = hash(fs.readFileSync(path.join(source, file)))
  inputs[path.join(source, 'TEST_PROTOCOL.json')] = hash(
    fs.readFileSync(path.join(source, 'TEST_PROTOCOL.json'))
  )
  const protocol = {
    version: 'q5-remediation-current-head-v1',
    frozenAt: new Date().toISOString(),
    hashes: sourceManifest(root),
    inputs,
    model: policies.model,
    providerHost: new URL(process.env.AI_BASE_URL || 'https://api.deepseek.com').hostname,
    budgets: {
      compact: { maxCalls: 130, maxEstimatedTokens: 2000000 },
      books: { maxCalls: 470, maxEstimatedTokens: 8000000 }
    },
    allowance:
      'NEW approval required: up to 600 provider calls and 10000000 estimated tokens. Historical Q5 caps and usage remain unchanged; no implicit transfer between pools.',
    priorUsage,
    targets: old.targets,
    matrix: structuredClone(matrix),
    scope:
      '26 compact cases; native indexing of both unchanged observed books; all 27 frozen QA questions and 18 control/seeded full-draft reviews. Fresh primary/proposition/verification outputs; same raw prose, atomic requirements and evaluator. Full-reference SDK transport uses recorded grader options. Original scores are never overwritten. These are development books, not a new holdout.',
    stopConditions:
      'First unresolved provider outcome or pool-budget exhaustion stops dependent work. No new answers after failures, no automatic run replay, at most one verifier contract repair OR evidence expansion.',
    humanReview: 'pending',
    releaseReady: false
  }
  fs.mkdirSync(path.join(directory, 'books'), { recursive: true })
  fs.mkdirSync(path.join(directory, 'compact'))
  fs.writeFileSync(
    path.join(directory, 'REMEDIATION_PROTOCOL.json'),
    JSON.stringify(protocol, null, 2) + '\n',
    { flag: 'wx' }
  )
  for (const file of copied)
    fs.copyFileSync(
      path.join(source, file),
      path.join(directory, 'books', file),
      fs.constants.COPYFILE_EXCL
    )
  const bookProtocol = {
    ...old,
    version: protocol.version,
    frozenAt: protocol.frozenAt,
    hashes: protocol.hashes,
    policies,
    maxProviderCalls: protocol.budgets.books.maxCalls,
    maxEstimatedTokens: protocol.budgets.books.maxEstimatedTokens,
    graderTransport: { mode: 'direct-sdk', body: graderBody },
    sourceProtocol: '../REMEDIATION_PROTOCOL.json',
    scope: protocol.scope
  }
  fs.writeFileSync(
    path.join(directory, 'books/TEST_PROTOCOL.json'),
    JSON.stringify(bookProtocol, null, 2) + '\n',
    { flag: 'wx' }
  )
  return protocol
}
function check(directory) {
  const protocol = read(path.join(directory, 'REMEDIATION_PROTOCOL.json'))
  if (JSON.stringify(sourceManifest(root)) !== JSON.stringify(protocol.hashes))
    throw Error('Current head changed after freeze')
  for (const [file, digest] of Object.entries(protocol.inputs))
    if (hash(fs.readFileSync(file)) !== digest) throw Error('Frozen historical input changed')
  if (
    (process.env.AI_MODEL || 'deepseek-v4-flash') !== protocol.model ||
    new URL(process.env.AI_BASE_URL || 'https://api.deepseek.com').hostname !==
      protocol.providerHost
  )
    throw Error('Frozen provider/model changed')
  return protocol
}
async function run(directory) {
  const protocol = check(directory)
  const file = path.join(directory, 'REMEDIATION_RESULTS.json')
  if (fs.existsSync(file)) throw Error('Run already attempted; no implicit replay')
  const report = {
    version: protocol.version,
    status: 'running',
    steps: [],
    humanReview: 'pending',
    releaseReady: false
  }
  const persist = () => save(file, report)
  persist()
  const compactFile = path.join(directory, 'compact/COMPACT_RESULTS.json')
  const compact = {
    status: 'running',
    rows: [],
    ablations: [],
    qa: [],
    humanReview: 'pending',
    releaseReady: false
  }
  const ai = require('../server/src/services/aiService')
  const ledger = instrumentProvider(ai, path.join(directory, 'compact'), protocol.budgets.compact)
  const unresolved = (value) =>
    value.calls.some((row) => ['started', 'unknown_or_failed'].includes(row.status))
  try {
    save(compactFile, compact)
    for (const item of [...protocol.matrix.continuity, ...protocol.matrix.ambiguous]) {
      const row = {
        id: item.id,
        category: item.category,
        expected: item.expected,
        status: 'running'
      }
      compact.rows.push(row)
      save(compactFile, compact)
      try {
        row.result = await ledger.withTask(`compact-${item.id}`, () =>
          require('../server/src/services/chapterWorkflow').reviewDetailed(
            item.draft,
            null,
            [
              {
                sourceType: 'manuscript',
                sourceId: 'prior',
                identity: 'prior',
                text: item.prior,
                sourceRevision: hash(item.prior),
                start: 0,
                chapter: 1,
                coordinateSpace: 'manuscript_characters',
                freshness: { status: 'fresh', basisVerified: true }
              }
            ],
            item.authorInstructions || ''
          )
        )
        row.status = 'complete'
      } catch (error) {
        row.status = 'failed'
        row.error = error.code || error.message
      }
      save(compactFile, compact)
      console.log(
        JSON.stringify({
          stage: 'compact',
          id: row.id,
          status: row.status,
          warnings: row.result?.findings.length || 0,
          calls: ledger.ledger.providerCalls
        })
      )
      if (unresolved(ledger.ledger)) throw Error('Unresolved compact provider outcome')
      if (
        row.result?.coverage.unavailable.some((failure) =>
          /budget exhausted/i.test(failure.error || '')
        )
      )
        throw Error('Compact budget exhausted')
    }
    compact.status = 'complete'
    compact.measurement = provisionalMetrics(compact.rows)
  } catch (error) {
    compact.status = 'incomplete'
    compact.error = error.code || error.message
    report.error = compact.error
  } finally {
    save(compactFile, compact)
    ledger.restore()
    report.compactStatus = compact.status
    persist()
  }
  if (unresolved(ledger.ledger)) {
    report.status = 'incomplete'
    persist()
    return report
  }
  for (const suite of ['regression', 'fresh']) {
    for (const stage of ['index', 'evaluate']) {
      check(directory)
      const row = { suite, stage, status: 'running', startedAt: new Date().toISOString() }
      report.steps.push(row)
      persist()
      const log = path.join(directory, `${suite.toUpperCase()}_${stage.toUpperCase()}.log`)
      const fd = fs.openSync(log, 'wx')
      let code
      try {
        code = await new Promise((resolve, reject) => {
          const child = spawn(
            process.execPath,
            [
              'scripts/retest-long-manuscript.cjs',
              '--stage',
              stage,
              '--suite',
              suite,
              '--output',
              path.join(directory, 'books'),
              '--live'
            ],
            { cwd: root, stdio: ['ignore', fd, fd] }
          )
          child.once('error', reject)
          child.once('close', resolve)
        })
      } finally {
        fs.closeSync(fd)
      }
      const target = path.join(
        directory,
        'books',
        `${suite.toUpperCase()}_${stage === 'index' ? 'INDEX' : 'EVALUATION'}.json`
      )
      row.exitCode = code
      row.status =
        code === 0 && fs.existsSync(target) && read(target).status === 'complete'
          ? 'complete'
          : 'incomplete'
      row.finishedAt = new Date().toISOString()
      persist()
      console.log(JSON.stringify({ stage, suite, status: row.status }))
      const bookLedger = path.join(directory, 'books/PROVIDER_CALLS.json')
      if (fs.existsSync(bookLedger) && unresolved(read(bookLedger))) {
        report.status = 'incomplete'
        report.error = 'Unresolved book provider outcome'
        persist()
        return report
      }
      if (row.status !== 'complete') break
    }
  }
  report.status =
    compact.status === 'complete' &&
    report.steps.length === 4 &&
    report.steps.every((row) => row.status === 'complete')
      ? 'complete'
      : 'incomplete'
  report.assessment = 'Execution status only; unchanged semantic gates require independent review.'
  persist()
  return report
}
if (require.main === module) {
  require('../server/node_modules/dotenv').config({
    path: path.join(root, 'server/.env'),
    quiet: true
  })
  const [stage, dir] = process.argv.slice(2)
  ;(async () => {
    if (stage === 'prepare') {
      const p = prepare(path.resolve(dir))
      console.log(
        JSON.stringify({ version: p.version, budgets: p.budgets, approval: 'required before run' })
      )
      return
    }
    if (stage === 'run' && process.argv.includes('--live')) {
      await run(path.resolve(dir))
      return
    }
    throw Error('Use prepare DIR or run DIR --live after explicit budget approval')
  })().catch((error) => {
    console.error(error.code || error.message)
    process.exitCode = 1
  })
}
module.exports = { prepare, check, run }
