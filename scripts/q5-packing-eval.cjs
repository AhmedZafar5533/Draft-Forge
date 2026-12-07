'use strict'
// Small controlled QA follow-up; original continuity/book results are not rescored.
const fs = require('node:fs'),
  path = require('node:path'),
  { pathToFileURL } = require('node:url')
const { hash, save, instrumentProvider } = require('./manuscript-provider-ledger.cjs')
const { sourceManifest, runControllerChat } = require('./manuscript-controller-harness.cjs')
const assessment = require('./manuscript-assessment.cjs')
const root = path.resolve(__dirname, '..'),
  base = path.join(root, 'docs/milestones/M3_AI_QUALITY')
function freeze(dir) {
  const previous = JSON.parse(fs.readFileSync(path.join(base, 'Q5_RUN_4/Q5_PROTOCOL.json')))
  const inputs = {},
    usage = []
  for (const revision of [2, 3, 4]) {
    const file = path.join(base, `Q5_RUN_${revision}/compact/PROVIDER_CALLS.json`),
      ledger = JSON.parse(fs.readFileSync(file))
    if (ledger.calls.some((row) => ['started', 'unknown_or_failed'].includes(row.status)))
      throw Error('Resolve existing provider outcomes first')
    inputs[file] = hash(fs.readFileSync(file))
    usage.push({ revision, calls: ledger.providerCalls, exposure: ledger.estimatedExposure })
  }
  const file = path.join(base, 'Q5_RUN_4/Q5_PROTOCOL.json')
  inputs[file] = hash(fs.readFileSync(file))
  const cases = structuredClone(previous.matrix.qa)
  const protocol = {
    version: 'q5-passage-packing-follow-up-v1',
    frozenAt: new Date().toISOString(),
    hashes: sourceManifest(root),
    inputs,
    cases,
    model: previous.model,
    variants: ['planner_on', 'planner_off'],
    body: {
      mode: 'brainstormer',
      contextTools: true,
      includeStoryFacts: false,
      includeNarrativeSummaries: true,
      useCrossChatMemory: false,
      title: 'Development evidence test',
      turnCount: 1
    },
    budgets: {
      maxCalls: Math.min(
        cases.length * 2 * 6,
        340 - usage.reduce((sum, row) => sum + row.calls, 0)
      ),
      maxEstimatedTokens: 8000000 - usage.reduce((sum, row) => sum + row.exposure, 0)
    },
    priorUsage: usage,
    scope:
      'Same six frozen QA requests and atomic requirements, both planner variants, actual controller and local tools. The only application change after revision 4 is removing duplicated plan/ranking metadata and deduplicating before fitting. Source anchors and two-round/6000-character chat limits remain. No answer replacement, no book-score claim, no independent human labels.'
  }
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(
    path.join(dir, 'PACKING_PROTOCOL.json'),
    JSON.stringify(protocol, null, 2) + '\n',
    { flag: 'wx' }
  )
  return protocol
}
async function run(dir) {
  const protocol = JSON.parse(fs.readFileSync(path.join(dir, 'PACKING_PROTOCOL.json')))
  if (JSON.stringify(sourceManifest(root)) !== JSON.stringify(protocol.hashes))
    throw Error('Frozen packing code changed')
  for (const [file, digest] of Object.entries(protocol.inputs))
    if (hash(fs.readFileSync(file)) !== digest) throw Error('Frozen previous input changed')
  if ((process.env.AI_MODEL || 'deepseek-v4-flash') !== protocol.model)
    throw Error('Frozen model changed')
  const file = path.join(dir, 'PACKING_RESULTS.json')
  if (fs.existsSync(file)) throw Error('Packing trial already attempted')
  const ai = require('../server/src/services/aiService'),
    ledger = instrumentProvider(ai, dir, protocol.budgets)
  const planner = require('../server/src/shared/evidencePlan.cjs'),
    originalPlan = planner.evidencePlan
  const { executeContextTool } = await import(
    pathToFileURL(path.join(root, 'src/main/services/projectContextTools.js'))
  )
  const report = {
      version: protocol.version,
      status: 'running',
      qa: [],
      humanReview: 'pending',
      releaseReady: false
    },
    persist = () => save(file, report)
  try {
    persist()
    for (const item of protocol.cases)
      for (const variant of protocol.variants) {
        const row = {
          id: item.id,
          variant,
          question: item.question,
          requirements: item.requirements,
          status: 'running',
          assessment: assessment.questionRecord({ requirements: item.requirements })
        }
        report.qa.push(row)
        persist()
        try {
          if (variant === 'planner_off')
            planner.evidencePlan = (_question, scope) => ({
              ...originalPlan('', scope),
              topics: [],
              entities: []
            })
          const tree = Object.fromEntries(
            item.chapters.map((_text, index) => [
              `ch-${index + 1}`,
              { id: `ch-${index + 1}`, type: 'file', name: `Chapter ${index + 1}` }
            ])
          )
          const body = {
            ...protocol.body,
            userMessage: item.question,
            chapterIndex: item.boundary,
            project_id: `q5-packing-${item.id}-${variant}`
          }
          row.result = await ledger.withTask(`packing-${variant}-${item.id}`, () =>
            runControllerChat({
              body,
              owner: 'q5-packing',
              executeTool: (tool, scope) =>
                executeContextTool({
                  project: dir,
                  tree,
                  sessions: {},
                  scope,
                  tool,
                  readFile: async (file) => ({
                    success: true,
                    content: item.chapters[Number(file.id.slice(3)) - 1]
                  })
                })
            })
          )
          row.status = row.result.status
          row.grading = await assessment.gradeAnswer({
            input: {
              question: item.question,
              answer: row.result.answer,
              boundary: item.boundary,
              requirements: item.requirements,
              sources: item.chapters
                .slice(0, item.boundary + 1)
                .map((text, index) => ({ id: `ch-${index + 1}`, text, chapterIndex: index })),
              consulted: assessment.consultedSources(row.result)
            },
            complete: (messages, kind) =>
              ledger.withTask(`packing-grade-${variant}-${item.id}-${kind}`, () =>
                ai.getChatCompletion(messages, 'q5-answer-grade', 1, 0, {
                  max_tokens: 3200,
                  response_format: { type: 'json_object' }
                })
              )
          })
          row.assessment = assessment.questionRecord({
            result: row.result,
            requirements: item.requirements,
            grading: row.grading
          })
        } catch (error) {
          row.status = 'failed'
          row.error = error.code || error.message
        } finally {
          planner.evidencePlan = originalPlan
        }
        persist()
        console.log(
          JSON.stringify({
            id: item.id,
            variant,
            status: row.status,
            correct: row.grading?.scores?.recalledFacts,
            characters: row.result?.metadata?.contextCoverage?.retrievalCharacters
          })
        )
        if (
          ledger.ledger.calls.some((row) => ['started', 'unknown_or_failed'].includes(row.status))
        )
          throw Error('Unresolved provider outcome')
        if (row.grading?.attempts.some((attempt) => attempt.status === 'provider_failed'))
          throw Error(row.grading.attempts.at(-1).error)
      }
    report.status = 'complete'
  } catch (error) {
    report.status = 'incomplete'
    report.error = error.code || error.message
    process.exitCode = 1
  } finally {
    planner.evidencePlan = originalPlan
    persist()
    ledger.restore()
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
    if (stage === 'freeze') {
      const protocol = freeze(path.resolve(directory))
      console.log(
        JSON.stringify({
          cases: protocol.cases.length,
          variants: protocol.variants,
          budgets: protocol.budgets
        })
      )
      return
    }
    if (stage === 'run' && process.argv.includes('--live')) return run(path.resolve(directory))
    throw Error('Use freeze OUTPUT or run OUTPUT --live')
  })().catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
module.exports = { freeze }
