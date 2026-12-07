'use strict'
// Explicitly authorized standalone smoke pool: 10 SDK calls / 50,000 estimated
// tokens. This does not reset, borrow from, or overwrite any frozen Q5 pool.
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os')
const { pathToFileURL } = require('node:url')
require('../server/node_modules/dotenv').config({
  path: path.join(__dirname, '../server/.env'),
  quiet: true
})
const { sourceManifest } = require('./manuscript-controller-harness.cjs')
const { instrumentProvider, save, hash } = require('./manuscript-provider-ledger.cjs')
const policy = require('../server/src/shared/storyRules.cjs')
const { EMPTY_BIBLE } = require('../server/src/services/bibleStore')
const { verifyContinuity, supported } = require('../server/src/services/continuityVerification')
const { evaluateRules } = require('../server/src/services/storyRuleEvaluator')
const { extractChapter } = require('../server/src/services/chapterExtraction')
const root = path.resolve(__dirname, '..')
const directory = path.join(root, 'docs/milestones/M3_AI_QUALITY/APP_AUDIT_2026-10-21')
const prior = 'At 08:00 on the fourth day, Talia placed the cedar token inside the sealed vault.'
const cases = [
  {
    id: 'interval-conflict',
    stage: 'verification',
    prior,
    draft:
      'At 09:00 on that same fourth day, Talia recorded the full interval from 07:00 to 10:00: throughout those three hours, the cedar token remained on her belt and never entered the vault.',
    expected: 'conflict'
  },
  {
    id: 'explicit-return-control',
    stage: 'verification',
    prior,
    draft:
      'At 08:30 on the fourth day, Talia removed the cedar token from the vault and fastened it to her belt. At 09:00 on that same fourth day, the cedar token was on her belt.',
    passage: 'At 09:00 on that same fourth day, the cedar token was on her belt.',
    expected: 'explained'
  },
  {
    id: 'new-rule',
    stage: 'rule_evaluation',
    text: 'Every lumen bridge requires a living voice to open.',
    expected: 'compatible'
  },
  {
    id: 'conflicting-rule',
    stage: 'rule_evaluation',
    text: 'A lumen bridge can open in complete silence even when no one speaks.',
    expected: 'conflict',
    accepted: 'Every lumen bridge requires a living voice to open.'
  },
  {
    id: 'cached-discovery',
    stage: 'cached_rule_discovery',
    text: 'Every warded lock requires a silver feather. Irena opens the southern lock.',
    expected: 'anchored_candidate'
  },
  {
    id: 'factual-retrieval',
    stage: 'retrieval_prompt_diagnostic',
    text: 'At the quay, the clerk opened the record book. Leena Rao signed the blue ledger. She wrote 14 Frost 2081 beneath her name. Nobody else signed it that morning.',
    question: 'Who signed the blue ledger, and which date did they record?',
    expected: ['Leena Rao', '14 Frost 2081']
  }
]
function rawRule(text) {
  return {
    statement: text,
    scope: 'lumen bridges',
    category: 'world',
    operation: 'add',
    evidence: [{ quote: text, start: 0, kind: 'narration' }]
  }
}
function registry() {
  return { ...policy.emptyRegistry('smoke'), enabled: true, canonRevision: 0 }
}
function acceptedRule(text) {
  let current = registry()
  const raw = { ...rawRule(text), manual: true },
    candidate = policy.candidate(raw, { text: '' })
  current = policy.applyEvaluations(current, {
    candidates: [raw],
    source: null,
    canonRevision: 0,
    comparedBasis: policy.basis(current),
    complete: true,
    assessments: [
      {
        id: candidate.id,
        complete: true,
        relationship: 'compatible',
        constraintChange: 'none',
        conflicts: [],
        evidenceSufficient: true,
        reliable: true,
        scopeSupported: true,
        evidenceBasis: 'explicit',
        preservesConstraint: true,
        reason: 'Predeclared author-approved fixture'
      }
    ]
  })
  return policy.authorDecision(current, { type: 'approve', proposalId: candidate.id })
}
function prepare() {
  if (fs.existsSync(directory))
    throw new Error('The standalone evaluation directory already exists; no implicit replay')
  fs.mkdirSync(directory, { recursive: true })
  const protocol = {
    createdAt: new Date().toISOString(),
    authorization: 'User approved a separate capped live evaluation in this conversation.',
    maxCalls: 10,
    maxEstimatedTokens: 50000,
    cases,
    sourceHashes: sourceManifest(root),
    rules: [
      'One first outcome per case',
      'Only normal production contract repairs; no semantic retries',
      'Unknown provider outcomes stop the pool',
      'SDK attempts, including errors, consume the call cap',
      'Estimated exposure includes maximum output',
      'No historical Q5 scores are overwritten',
      'Independent human review remains pending'
    ],
    scope:
      'Synthetic changed-stage smoke test, including a retrieval/prompt diagnostic. No full controller/book accuracy claim.'
  }
  save(path.join(directory, 'PROTOCOL.json'), protocol)
  console.log(
    'Prepared standalone 10-call / 50,000-estimated-token evaluation; no provider calls made.'
  )
}
async function run() {
  const protocol = JSON.parse(fs.readFileSync(path.join(directory, 'PROTOCOL.json')))
  if (JSON.stringify(protocol.sourceHashes) !== JSON.stringify(sourceManifest(root)))
    throw new Error(
      'Sources changed after freezing; prepare a reviewed protocol before any provider call'
    )
  if (
    fs.existsSync(path.join(directory, 'RESULTS.json')) ||
    fs.existsSync(path.join(directory, 'PROVIDER_CALLS.json'))
  )
    throw new Error('The first evaluation already started; do not replay it')
  const ai = require('../server/src/services/aiService')
  const instrument = instrumentProvider(ai, directory, {
    maxCalls: protocol.maxCalls,
    maxEstimatedTokens: protocol.maxEstimatedTokens
  })
  const results = []
  for (const item of protocol.cases) {
    if (
      instrument.ledger.calls.some((call) => ['started', 'unknown_or_failed'].includes(call.status))
    )
      break
    const record = { id: item.id, stage: item.stage, status: 'running', humanReview: 'pending' }
    results.push(record)
    try {
      record.output = await instrument.withTask(item.id, async () => {
        if (item.stage === 'verification') {
          const candidate = {
            type: 'continuity',
            passage: item.passage || item.draft,
            source: item.prior,
            explanation: 'Compare the two explicit token locations over the supplied interval.',
            reference: {
              sourceType: 'manuscript',
              identity: 'prior-chapter',
              sourceRevision: hash(item.prior),
              text: item.prior,
              freshness: { status: 'fresh' }
            }
          }
          return verifyContinuity({
            draft: item.draft,
            candidates: [candidate],
            supportingContext: { boundary: 1 },
            provider: ai,
            task: item.id
          })
        }
        if (item.stage === 'rule_evaluation') {
          const current = item.accepted ? acceptedRule(item.accepted) : registry()
          return evaluateRules({
            registry: current,
            candidates: [rawRule(item.text)],
            source: {
              text: item.text,
              chapterId: item.id,
              chapterIndex: 0,
              sourceHash: policy.hash(item.text)
            },
            bible: { ...structuredClone(EMPTY_BIBLE), _revision: 0 },
            ai
          })
        }
        if (item.stage === 'cached_rule_discovery') {
          const facts = {
            chapter_summary: { title: 'The locks', summary: item.text, key_events: [] },
            new_entities: { characters: {}, locations: {}, key_items: {}, lore_rules: {} },
            entity_updates: { characters: {}, locations: {}, key_items: {}, lore_rules: {} },
            timeline_events: [],
            contradictions: []
          }
          const options = {
            text: item.text,
            chapterIndex: 0,
            chapterName: 'The locks',
            promptFor: () => [{ role: 'user', content: item.text }]
          }
          const initial = await extractChapter({
            ...options,
            ai: {
              getChatCompletion: async (_messages, task) => ({
                content: JSON.stringify(
                  task.endsWith('narrative-summary') ? facts.chapter_summary : facts
                )
              })
            }
          })
          return extractChapter({
            ...options,
            ruleContext: { activeRules: [] },
            cachedExtraction: initial.cache,
            ai
          })
        }
        const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'writing-quality-'))
        try {
          const { executeContextTool } = await import(
            pathToFileURL(path.join(root, 'src/main/services/projectContextTools.js'))
          )
          const tree = {
            root: { id: 'root', type: 'folder', children: ['chapter'] },
            chapter: { id: 'chapter', type: 'file', name: 'The ledger' }
          }
          const evidence = await executeContextTool({
            project: temporary,
            tree,
            sessions: {},
            readFile: async () => ({
              success: true,
              content: {
                type: 'doc',
                content: [{ type: 'paragraph', content: [{ type: 'text', text: item.text }] }]
              }
            }),
            brain: {},
            tool: { name: 'search_manuscript', arguments: { query: item.question, tier: 'raw' } },
            scope: {
              useStoryFacts: false,
              useNarrativeSummaries: true,
              userMessage: item.question,
              chapterIndex: 0
            }
          })
          const { buildMessages } = require('../server/src/services/contextBuilder')
          const messages = buildMessages({
            mode: 'brainstormer',
            bible: structuredClone(EMPTY_BIBLE),
            recentTurns: [],
            userMessage: item.question,
            pinnedContext: 'Retrieved original manuscript passages: ' + JSON.stringify(evidence)
          })
          const answer = await ai.getChatCompletion(messages, 'factual-prompt-diagnostic', 1, 0, {
            max_tokens: 700
          })
          return { evidence, answer }
        } finally {
          fs.rmSync(temporary, { recursive: true, force: true })
        }
      })
      record.status = 'complete'
      if (item.stage === 'verification')
        record.diagnosticMatchesExpectation =
          record.output.rows[0]?.verdict === item.expected &&
          (item.expected !== 'conflict' || supported(record.output.rows[0]))
      if (item.stage === 'rule_evaluation')
        record.diagnosticMatchesExpectation =
          record.output.assessments?.[0]?.relationship === item.expected &&
          record.output.complete === true
      if (item.stage === 'cached_rule_discovery')
        record.diagnosticMatchesExpectation =
          record.output.ruleCandidates?.some((candidate) =>
            candidate.evidence?.some((evidence) => item.text.includes(evidence.quote))
          ) === true
      if (item.stage === 'retrieval_prompt_diagnostic')
        record.diagnosticMatchesExpectation = item.expected.every((text) =>
          record.output.answer.content.includes(text)
        )
    } catch (error) {
      record.status = 'failed'
      record.error = error.message
    }
    save(path.join(directory, 'RESULTS.json'), {
      scope: protocol.scope,
      results,
      ledger: instrument.ledger,
      independentReview: 'pending'
    })
    console.log(
      JSON.stringify({
        case: item.id,
        status: record.status,
        diagnosticMatchesExpectation: record.diagnosticMatchesExpectation,
        providerCalls: instrument.ledger.providerCalls,
        estimatedExposure: instrument.ledger.estimatedExposure
      })
    )
  }
  for (const item of protocol.cases) {
    if (!results.some((record) => record.id === item.id))
      results.push({
        id: item.id,
        stage: item.stage,
        status: 'not_run',
        reason: 'An earlier provider outcome was unresolved; no further calls were allowed.',
        humanReview: 'pending'
      })
  }
  save(path.join(directory, 'RESULTS.json'), {
    scope: protocol.scope,
    results,
    ledger: instrument.ledger,
    independentReview: 'pending'
  })
  instrument.restore()
  save(path.join(directory, 'HUMAN_REVIEW.json'), {
    instructions:
      'Rate the supplied assertions and context independently. Expected labels and model scores are intentionally omitted. Do not fill these fields automatically.',
    reviewer: '',
    cases: protocol.cases.map((item) => ({
      id: item.id,
      text: item.text,
      prior: item.prior,
      draft: item.draft,
      question: item.question,
      verdict: '',
      reasoning: ''
    }))
  })
  console.log(
    JSON.stringify({
      finished: true,
      providerCalls: instrument.ledger.providerCalls,
      estimatedExposure: instrument.ledger.estimatedExposure,
      reportedTokens: instrument.ledger.reportedTokens,
      humanReview: 'pending'
    })
  )
}
module.exports = { cases, acceptedRule }
if (require.main === module) {
  if (process.argv.includes('--prepare')) prepare()
  else if (process.argv.includes('--run'))
    run().catch((error) => {
      console.error(error.message)
      process.exitCode = 1
    })
  else throw new Error('Use --prepare or --run explicitly')
}
