'use strict'
const fs = require('node:fs'),
  path = require('node:path')
const { sourceManifest } = require('./manuscript-controller-harness.cjs')
const { hash, save, instrumentProvider } = require('./manuscript-provider-ledger.cjs')
const { loadWorkflow } = require('./q5-evaluation.cjs')
const builder = require('../server/src/services/continuityCandidates')
const { parseModelJson } = require('../server/src/services/validation')
const root = path.resolve(__dirname, '..')
const base = path.join(root, 'docs/milestones/M3_AI_QUALITY')
const read = (file) => JSON.parse(fs.readFileSync(file))
function used(scope) {
  const revisions = scope === 'compact' ? [2, 3, 4, 6] : [2, 3, 4, 5]
  const original = revisions.map((revision) => {
    const file = path.join(
      base,
      `Q5_RUN_${revision}`,
      revision === 5 || revision === 6 ? '' : scope,
      'PROVIDER_CALLS.json'
    )
    const ledger = read(file)
    if (ledger.calls.some((row) => ['started', 'unknown_or_failed'].includes(row.status)))
      throw Error('Unresolved earlier outcome')
    return {
      file,
      hash: hash(fs.readFileSync(file)),
      calls: ledger.providerCalls,
      tokens: ledger.estimatedExposure
    }
  })
  const targeted = fs
    .readdirSync(base, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        /^Q5_RUN_\d+$/.test(entry.name) &&
        fs.existsSync(path.join(base, entry.name, 'TARGETED_PROTOCOL.json'))
    )
    .map((entry) => path.join(base, entry.name, scope, 'PROVIDER_CALLS.json'))
    .filter((file) => fs.existsSync(file))
    .map((file) => {
      const ledger = read(file)
      if (ledger.calls.some((row) => ['started', 'unknown_or_failed'].includes(row.status)))
        throw Error('Unresolved earlier targeted outcome')
      return {
        file,
        hash: hash(fs.readFileSync(file)),
        calls: ledger.providerCalls,
        tokens: ledger.estimatedExposure
      }
    })
  return [...original, ...targeted]
}
function prepare(directory) {
  if (fs.existsSync(directory)) throw Error('Use a new targeted directory')
  const prior = { compact: used('compact'), books: used('books') }
  const budgets = {
    compact: { maxCalls: 10, maxEstimatedTokens: 45000 },
    books: { maxCalls: 2, maxEstimatedTokens: 20000 }
  }
  for (const scope of ['compact', 'books']) {
    const cap =
      scope === 'compact' ? { calls: 340, tokens: 8000000 } : { calls: 400, tokens: 6000000 }
    if (
      prior[scope].reduce((sum, row) => sum + row.calls, 0) + budgets[scope].maxCalls > cap.calls ||
      prior[scope].reduce((sum, row) => sum + row.tokens, 0) + budgets[scope].maxEstimatedTokens >
        cap.tokens
    )
      throw Error('Targeted allowance exceeds the original pool')
  }
  const input = path.join(base, 'Q5_RUN_4/books/FRESH_EVALUATION.json')
  const corpus = path.join(base, 'Q5_RUN_4/books/FRESH_GENERATION.json')
  const annotation = path.join(base, 'Q5_RUN_4/books/ANNOTATIONS.json')
  const matrix = require('../test/fixtures/q5-development.cjs')
  const protocol = {
    version: 'q5-targeted-remediation-v1',
    frozenAt: new Date().toISOString(),
    hashes: sourceManifest(root),
    model: process.env.AI_MODEL || 'deepseek-v4-flash',
    providerHost: new URL(process.env.AI_BASE_URL || 'https://api.deepseek.com').hostname,
    prior,
    budgets,
    inputs: {
      [input]: hash(fs.readFileSync(input)),
      [corpus]: hash(fs.readFileSync(corpus)),
      [annotation]: hash(fs.readFileSync(annotation))
    },
    compact: matrix.continuity.filter((row) =>
      ['custody-conflict', 'custody-control'].includes(row.id)
    ),
    book: {
      suite: 'FRESH',
      chapter: 11,
      variants: ['control', 'seeded'],
      input,
      corpus,
      annotation
    },
    rationale:
      'One fresh compact custody pair exercises current primary, proposition and verifier prompts. One retained-book vitality pair isolates quotation coordinates and verification using unchanged saved primary/proposition replies. Distinct transitions and frame evidence are checked by matched controls and local tests. No repeated full-book indexing or unchanged QA generation.',
    reuse:
      'Book primary/proposition semantic replies are reused exactly; positions are validated from original quotes. Only Q1/Q2 calls that are actually needed can reach the provider. This does not measure the new normalization prompt on full books.',
    stopConditions:
      'Stop at either small pool cap or any unresolved provider outcome. No run replay, no favourable replacements, no larger allocation.',
    humanReview: 'pending',
    releaseReady: false
  }
  fs.mkdirSync(directory, { recursive: true })
  fs.writeFileSync(
    path.join(directory, 'TARGETED_PROTOCOL.json'),
    JSON.stringify(protocol, null, 2) + '\n',
    { flag: 'wx' }
  )
  return protocol
}
function checked(directory) {
  const p = read(path.join(directory, 'TARGETED_PROTOCOL.json'))
  if (JSON.stringify(sourceManifest(root)) !== JSON.stringify(p.hashes))
    throw Error('Frozen code changed')
  for (const [file, digest] of Object.entries({
    ...p.inputs,
    ...Object.fromEntries(
      Object.values(p.prior)
        .flat()
        .map((row) => [row.file, row.hash])
    )
  }))
    if (hash(fs.readFileSync(file)) !== digest) throw Error('Frozen historical input changed')
  if (
    (process.env.AI_MODEL || 'deepseek-v4-flash') !== p.model ||
    new URL(process.env.AI_BASE_URL || 'https://api.deepseek.com').hostname !== p.providerHost
  )
    throw Error('Frozen provider/model changed')
  return p
}
function replayGeneration(original) {
  const result = structuredClone(original)
  const attempt = result.attempts[0]
  const checked = builder.validatePropositions(
    parseModelJson(attempt.output).propositions,
    attempt.input.sources
  )
  const paired = builder.pairPropositions(checked.accepted)
  result.version = builder.VERSION
  result.propositions = checked.accepted
  result.rejected = checked.rejected
  result.candidates = paired.selected
  result.usage = []
  result.coverage = {
    ...result.coverage,
    totalPairs: paired.total,
    omittedPairs: paired.omitted,
    complete:
      paired.complete &&
      !checked.rejected.length &&
      !result.coverage.omittedCharacters &&
      !result.coverage.omittedSources
  }
  result.status = result.coverage.complete ? 'complete' : 'partial'
  attempt.replayed = true
  attempt.providerCalled = false
  result.replayScope =
    'Exact retained semantic reply; current literal-coordinate validator and pairing only, not a fresh normalization call.'
  return result
}
async function run(directory) {
  const p = checked(directory),
    file = path.join(directory, 'TARGETED_RESULTS.json')
  if (fs.existsSync(file)) throw Error('Targeted run already attempted')
  const report = {
    version: p.version,
    status: 'running',
    compact: [],
    books: [],
    humanReview: 'pending',
    releaseReady: false
  }
  const persist = () => save(file, report)
  const ai = require('../server/src/services/aiService')
  const unresolved = (ledger) =>
    ledger.calls.some((row) => ['started', 'unknown_or_failed'].includes(row.status))
  persist()
  try {
    for (const scope of ['compact', 'books']) {
      const dir = path.join(directory, scope)
      fs.mkdirSync(dir)
      const ledger = instrumentProvider(ai, dir, p.budgets[scope])
      try {
        const cases =
          scope === 'compact'
            ? p.compact
            : read(p.book.input).reviews.filter((row) => row.chapter === p.book.chapter)
        for (const item of cases) {
          let draft, evidence, workflow
          if (scope === 'compact') {
            draft = item.draft
            evidence = [
              {
                sourceId: 'prior',
                identity: 'prior',
                sourceType: 'manuscript',
                text: item.prior,
                chapter: 1,
                start: 0,
                sourceRevision: hash(item.prior),
                coordinateSpace: 'manuscript_characters',
                freshness: { status: 'fresh', basisVerified: true }
              }
            ]
            workflow = loadWorkflow()
          } else {
            const book = read(p.book.corpus)
            const annotations = read(p.book.annotation).suites.fresh
            const targets = annotations.seeds.filter((seed) => seed.chapter === p.book.chapter - 1)
            const { seedChapters } = require('./test-long-manuscript.cjs')
            draft = (
              item.variant === 'seeded'
                ? seedChapters(book.chapters, annotations.seeds)
                : book.chapters
            )[p.book.chapter - 1].text
            const { chapterSourceHash } = await import('../src/main/services/storyContextStatus.js')
            evidence = targets.map((seed) => ({
              sourceId: `ch-${seed.basisChapter + 1}`,
              sourceType: 'manuscript',
              text: seed.basis,
              chapter: seed.basisChapter + 1,
              fileId: `ch-${seed.basisChapter + 1}`,
              start: book.chapters[seed.basisChapter].text.indexOf(seed.basis),
              sourceRevision: chapterSourceHash(book.chapters[seed.basisChapter].text),
              coordinateSpace: 'manuscript_characters',
              freshness: { status: 'fresh', basisVerified: true }
            }))
            let index = 0
            workflow = loadWorkflow({
              './aiService': {
                ...ai,
                getChatCompletion: async (messages, task, ...args) =>
                  task === 'chapter-review'
                    ? { content: item.result.reviewOutputs[index++].content }
                    : ai.getChatCompletion(messages, task, ...args)
              },
              './continuityCandidates': {
                ...builder,
                nominateContinuity: async () => replayGeneration(item.result.candidateGeneration)
              }
            })
          }
          const row = {
            id: item.id || `${p.book.suite}-${p.book.chapter}-${item.variant}`,
            expected: item.expected,
            variant: item.variant,
            status: 'running'
          }
          report[scope].push(row)
          persist()
          try {
            row.result = await ledger.withTask(row.id, () =>
              workflow.reviewDetailed(draft, null, evidence, item.authorInstructions || '')
            )
            row.status = 'complete'
          } catch (error) {
            row.status = 'failed'
            row.error = error.code || error.message
          }
          persist()
          console.log(
            JSON.stringify({
              scope,
              id: row.id,
              status: row.status,
              warnings: row.result?.findings.length || 0,
              calls: ledger.ledger.providerCalls,
              tokens: ledger.ledger.reportedTokens
            })
          )
          if (unresolved(ledger.ledger)) throw Error('Unresolved provider outcome')
          const errors = [
            ...(row.result?.candidateGeneration.attempts || []),
            ...(row.result?.metadataRecovery.attempts || []),
            ...(row.result?.verificationAttempts || [])
          ].map((attempt) => attempt.error || '')
          if (
            ledger.ledger.estimatedExposure >= p.budgets[scope].maxEstimatedTokens ||
            row.error?.includes('budget exhausted') ||
            row.result?.coverage.unavailable.some((f) => /budget exhausted/i.test(f.error || '')) ||
            errors.some((error) => /budget exhausted/i.test(error))
          )
            throw Error('Small targeted budget exhausted')
        }
      } finally {
        ledger.restore()
      }
    }
    report.status = 'complete'
  } catch (error) {
    report.status = 'incomplete'
    report.error = error.code || error.message
  } finally {
    persist()
  }
  return report
}
if (require.main === module) {
  require('../server/node_modules/dotenv').config({
    path: path.join(root, 'server/.env'),
    quiet: true
  })
  const [stage, directory] = process.argv.slice(2)
  ;(async () => {
    if (stage === 'prepare') {
      const p = prepare(path.resolve(directory))
      console.log(JSON.stringify({ budgets: p.budgets, priorAllowancePreserved: true }))
      return
    }
    if (stage === 'run' && process.argv.includes('--live')) {
      await run(path.resolve(directory))
      return
    }
    throw Error('Use prepare DIR or run DIR --live')
  })().catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
module.exports = { prepare, checked, replayGeneration, used }
