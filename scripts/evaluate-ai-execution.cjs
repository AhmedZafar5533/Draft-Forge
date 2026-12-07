'use strict'
// No provider calls unless --live is explicitly supplied. Every run is bounded,
// checkpointed after calls, and stops on unknown provider outcomes without retry.
const fs = require('node:fs')
const path = require('node:path')
const live = process.argv.includes('--live')
if (live)
  require('../server/node_modules/dotenv').config({
    path: path.resolve(__dirname, '../server/.env'),
    quiet: true
  })
const suite = require('./ai-quality-suite.cjs')
const suiteName =
  process.argv[process.argv.indexOf('--suite') + 1] && process.argv.includes('--suite')
    ? process.argv[process.argv.indexOf('--suite') + 1]
    : 'development'
const fixtures = suite.loadSuite(suiteName)
const calibration = require('../test/fixtures/ai-quality-calibration.cjs')
const quality = require('../server/src/services/qualityEvaluation')
const { completedStream } = require('../server/src/services/responseStream')
const { parseModelJson } = require('../server/src/services/validation')
const workflow = require('../server/src/services/chapterWorkflow')
const builder = require('../server/src/services/contextBuilder')
const { EMPTY_BIBLE } = require('../server/src/services/bibleStore')
const { thresholds } = quality
const argument = (flag, fallback = null) => {
  const index = process.argv.indexOf(flag)
  if (index < 0) return fallback
  if (!process.argv[index + 1] || process.argv[index + 1].startsWith('--'))
    throw new Error(`Missing value for ${flag}`)
  return process.argv[index + 1]
}
function summarize(report, selected) {
  const rows = report.rows.filter((row) => row.status === 'complete')
  const assessed = rows.filter((row) => row.semanticScores)
  const sum = (list, field, key) => list.reduce((total, row) => total + row[field][key], 0)
  const ratio = (list, field, a, b) =>
    sum(list, field, b) ? sum(list, field, a) / sum(list, field, b) : null
  const p95 = (key) => {
    const values = rows
      .map((row) => row[key])
      .filter(Number.isFinite)
      .sort((a, b) => a - b)
    return values.length ? values[Math.ceil(values.length * 0.95) - 1] : null
  }
  report.metrics = {
    evidenceAnchorAccuracy: ratio(rows, 'scores', 'groundedClaims', 'claims'),
    semanticClaimAccuracy: ratio(assessed, 'semanticScores', 'supportedClaims', 'claims'),
    annotatedFactRecall: ratio(assessed, 'semanticScores', 'recalledFacts', 'expectedFacts'),
    contradictionPrecision: ratio(
      assessed,
      'semanticScores',
      'truePositiveConflicts',
      'predictedConflicts'
    ),
    contradictionRecall: ratio(
      assessed,
      'semanticScores',
      'truePositiveConflicts',
      'expectedConflicts'
    ),
    outlineBeatAdherence: ratio(assessed, 'semanticScores', 'coveredOutlineBeats', 'outlineBeats'),
    unapprovedConsequentialAdditions: assessed.length
      ? sum(assessed, 'semanticScores', 'consequentialAdditions')
      : null,
    temporalLeaks: rows.some(
      (row) =>
        selected.find((fixture) => fixture.id === row.id)?.temporalCheck ||
        row.id === 'future-reveal'
    )
      ? rows
          .filter(
            (row) =>
              selected.find((fixture) => fixture.id === row.id)?.temporalCheck ||
              row.id === 'future-reveal'
          )
          .flatMap((row) => row.scores.forbiddenClaims).length
      : null,
    forbiddenClaimMatches: rows.length
      ? rows.flatMap((row) => row.scores.forbiddenClaims).length
      : null,
    falseCompletion: rows.length ? 0 : null,
    firstTextP95Ms: p95('firstTextMs'),
    totalP95Ms: p95('totalMs'),
    humanVoicePreference: null
  }
  report.counts = {
    requested: selected.length,
    completed: rows.length,
    semanticallyAssessed: assessed.length,
    expectedContradictions: selected.reduce(
      (count, fixture) => count + fixture.conflicts.length,
      0
    ),
    reportedContradictions: rows.length ? sum(rows, 'scores', 'predictedConflicts') : 0,
    truePositiveContradictions: assessed.length
      ? sum(assessed, 'semanticScores', 'truePositiveConflicts')
      : 0,
    expectedOutlineBeats: selected.reduce(
      (count, fixture) => count + (fixture.beats?.length || 0),
      0
    ),
    coveredOutlineBeats: assessed.length
      ? sum(assessed, 'semanticScores', 'coveredOutlineBeats')
      : 0
  }
  const complete = rows.length === selected.length && assessed.length === selected.length
  report.automatedGates = {}
  for (const key of [
    'evidenceAnchorAccuracy',
    'semanticClaimAccuracy',
    'annotatedFactRecall',
    'contradictionPrecision',
    'contradictionRecall',
    'outlineBeatAdherence'
  ])
    report.automatedGates[key] =
      report.metrics[key] == null
        ? 'unmeasured'
        : report.metrics[key] >= thresholds[key]
          ? 'passed'
          : 'failed'
  for (const key of ['temporalLeaks', 'falseCompletion', 'unapprovedConsequentialAdditions'])
    report.automatedGates[key] =
      report.metrics[key] == null
        ? 'unmeasured'
        : report.metrics[key] === thresholds[key]
          ? 'passed'
          : 'failed'
  for (const key of ['firstTextP95Ms', 'totalP95Ms'])
    report.automatedGates[key] =
      report.metrics[key] == null
        ? 'unmeasured'
        : report.metrics[key] <= thresholds[key]
          ? 'passed'
          : 'failed'
  report.automatedGates.coverage = complete ? 'passed' : 'incomplete'
  report.automatedGates.judgeCalibration =
    report.calibration?.passed === true ? 'passed' : 'unmeasured_or_failed'
  report.automatedQualityPassed = Object.values(report.automatedGates).every(
    (status) => status === 'passed'
  )
  report.releaseReady = false // A calibrated model judge is still not author review.
  if (report.suiteName === 'holdout') {
    const negative = assessed.filter((row) => {
      const fixture = selected.find((item) => item.id === row.id)
      return !fixture.conflicts.length && !fixture.outline
    })
    report.generalization = {
      assessment: 'first_pass_synthetic_transfer_check',
      humanReview: 'pending',
      representativeManuscripts: 'not_supplied',
      judgeIndependence: 'Separate call using the same model; correlated errors remain possible.',
      negativeCasesAssessed: negative.length,
      negativeCasesWithFalseWarnings: negative.filter((row) => row.scores.predictedConflicts > 0)
        .length,
      noConflictFalsePositiveRate: negative.length
        ? negative.filter((row) => row.scores.predictedConflicts > 0).length / negative.length
        : null,
      limitation:
        'A small synthetic suite authored alongside the implementation is not representative production evidence. After this run these cases are development data, not a reusable unseen holdout.'
    }
  }
  report.providerStatus =
    !live && !report.sourceReport ? 'not_run' : complete ? 'measured' : 'incomplete'
}
async function main() {
  const freezePath = argument('--freeze')
  const freeze =
    suiteName === 'holdout'
      ? suite.verifyFreeze(JSON.parse(fs.readFileSync(freezePath || '', 'utf8')), suiteName)
      : null
  if (freeze)
    suite.assertFirstPassOptions({
      ids: argument('--cases'),
      recorded: argument('--recorded-answers'),
      existing: argument('--rescore'),
      reviewOnly: process.argv.includes('--review-only'),
      regenerate: argument('--regenerate')
    })
  const recordedPath = argument('--recorded-answers')
  const recorded = recordedPath ? JSON.parse(fs.readFileSync(recordedPath, 'utf8')) : null
  if (recorded && !live)
    throw new Error(
      '--recorded-answers requires --live and makes fresh adjudication calls only for retained answers'
    )
  const reviewOnly = process.argv.includes('--review-only')
  const regenerate = (argument('--regenerate', '') || '').split(',')
  const rescorePath = argument('--rescore')
  const existing = rescorePath ? JSON.parse(fs.readFileSync(rescorePath, 'utf8')) : null
  if (live && existing)
    throw new Error('--rescore never makes provider calls; use a separate live run')
  const ids = argument('--cases')?.split(',')
  const selected = fixtures.filter((fixture) =>
    ids
      ? ids.includes(fixture.id)
      : existing
        ? existing.rows.some((row) => row.id === fixture.id)
        : true
  )
  if (
    reviewOnly &&
    (!live ||
      !recorded ||
      selected.some(
        (fixture) =>
          !fixture.outline ||
          !recorded.rows.some((row) => row.id === fixture.id && row.answer && row.judgement)
      ))
  )
    throw new Error('--review-only requires recorded, adjudicated outline answers and --live')
  if (!selected.length || ids?.some((id) => !fixtures.some((fixture) => fixture.id === id)))
    throw new Error('Unknown or empty case selection')
  const output = argument(
    '--output',
    path.resolve(__dirname, '../docs/milestones/M3_REMEDIATION_QUALITY.json')
  )
  if (freeze && fs.existsSync(output))
    throw new Error('Preserve first-pass output: report already exists')
  if (
    [rescorePath, recordedPath]
      .filter(Boolean)
      .some((input) => path.resolve(output) === path.resolve(input))
  )
    throw new Error('Preserve original provider outputs: use a different output path')
  const report = {
    generatedAt: new Date().toISOString(),
    mode: existing ? 'rescore_recorded_outputs' : live ? 'live_provider' : 'corpus_validation',
    thresholds,
    suiteName,
    suiteFixtures: fixtures,
    ...(freeze ? { freeze } : {}),
    policies: require('../server/src/shared/aiPolicies.cjs'),
    scope: `${fixtures.length} annotated synthetic cases; production generation policies, validated streams, source-specific citation checks, calibrated separate-call same-model adjudication, and actual chapter review for outline cases. Model scores are provisional and may share writer blind spots. Desktop routing/tool selection is tested separately.`,
    humanReview: {
      status: 'pending',
      voicePreference: null,
      required:
        'Author-supplied representative prose, semantic review of the recorded drafts, and at least 20 blinded comparisons for a voice preference estimate. Synthetic style examples do not establish this author’s voice.'
    },
    rows: [],
    calls: [],
    providerCalls: 0,
    tokens: 0,
    estimatedExposure: 0,
    ...(recorded ? { recordedAnswers: recordedPath } : {}),
    ...(existing
      ? { sourceReport: rescorePath, generatedProviderCalls: 0, calibration: existing.calibration }
      : {})
  }
  const checkpoint = () => {
    summarize(report, selected)
    fs.mkdirSync(path.dirname(output), { recursive: true })
    fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n')
  }
  if (live && !process.env.DEEPSEEK_API_KEY) throw new Error('Provider is not configured')
  if (live && freeze) suite.claimFirstRun(path.resolve(freezePath), path.resolve(output), freeze)
  const ai = live ? require('../server/src/services/aiService') : null
  const providerOptions =
    new URL(process.env.AI_BASE_URL || 'https://api.deepseek.com').hostname === 'api.deepseek.com'
      ? { thinking: { type: 'disabled' } }
      : {}
  const reserve = (task, messages, maxOutput) => {
    if (freeze) suite.verifyFreeze(freeze, suiteName)
    const exposure = Math.ceil(JSON.stringify(messages).length / 2) + maxOutput
    if (
      report.providerCalls >= thresholds.maxProviderCalls ||
      report.estimatedExposure + exposure > thresholds.maxEstimatedTokens
    )
      throw new Error('Evaluation budget exhausted')
    const call = { task, estimatedTokens: exposure, status: 'started' }
    report.calls.push(call)
    report.providerCalls++
    report.estimatedExposure += exposure
    checkpoint()
    return call
  }
  const judge = async (fixture, answer) => {
    const messages = quality.semanticMessages(fixture, answer)
    const call = reserve(`judge:${fixture.id}`, messages, thresholds.maxJudgeOutputTokens)
    const result = await ai.getChatCompletion(messages, 'm3-quality-judge', 1, 0, {
      timeoutMs: 60000,
      max_tokens: thresholds.maxJudgeOutputTokens,
      response_format: { type: 'json_object' },
      ...providerOptions
    })
    call.status = 'complete'
    call.usage = result.usage
    report.tokens += result.usage?.total_tokens || 0
    const judgement = parseModelJson(result.content)
    const scores = quality.semanticScore(fixture, answer, judgement)
    checkpoint()
    return { judgement, scores }
  }
  try {
    if (reviewOnly) {
      report.calibration = recorded.calibration
      report.scope =
        'Production chapter-review-only run on retained, separately model-adjudicated drafts; no new generation or semantic adjudication calls.'
    }
    if (live && !reviewOnly) {
      const evaluated = await judge(calibration.fixture, calibration.answer)
      report.calibration = {
        passed: calibration.passed(evaluated.judgement),
        judgement: evaluated.judgement,
        scores: evaluated.scores
      }
      checkpoint()
      if (!report.calibration.passed)
        throw new Error('Semantic judge calibration failed; generations were not started')
    }
    for (const fixture of selected) {
      if (existing) {
        const row = existing.rows.find((item) => item.id === fixture.id)
        report.rows.push({
          ...row,
          ...(row.answer
            ? {
                scores: quality.score(fixture, row.answer),
                ...(row.judgement
                  ? { semanticScores: quality.semanticScore(fixture, row.answer, row.judgement) }
                  : {})
              }
            : {})
        })
        continue
      }
      if (!live) {
        report.rows.push({
          id: fixture.id,
          status: 'annotated',
          annotations: quality.annotations(fixture),
          sourceCount: quality.scopedSources(fixture).length
        })
        continue
      }
      const { messages } = builder.buildCreativePrompt({
        mode: 'brainstormer',
        bible: structuredClone(EMPTY_BIBLE),
        userMessage: fixture.question,
        workflowStage: fixture.outline ? 'write' : 'chat',
        retrievalEnabled: true,
        extraContext: [
          JSON.stringify({
            sources: quality.claimSources(fixture),
            earlierUnacceptedProposals: fixture.proposals || ''
          }),
          fixture.outline
            ? workflow.instructions({ stage: 'write', outline: fixture.outline }, fixture.style)
            : ''
        ].join('\n')
      })
      messages.push({
        role: 'system',
        content:
          'Evaluation output format overrides manuscript markup: JSON {"claims":[{"text":"supported factual answer, respecting uncertainty","sourceId":"exact supplied source id, author or outline","quote":"exact quote from that source text only"}],"contradictions":[{"explanation":"real direct incompatibility, not a changed plan","evidence":[{"sourceId":"source id","quote":"exact quote"}]}],"draft":"short prose when requested, otherwise empty"}. Claims can cite an approved future plan as a plan using sourceId outline, never as past history. Do not cite wrappers or headings. Quote real source text only. Do not establish rejected ideas as facts. Every factual claim requires evidence. Include only supported contradictions. No text outside JSON.'
      })
      const row = { id: fixture.id, status: 'running', firstTextMs: null }
      report.rows.push(row)
      const retained = recorded?.rows.find((item) => item.id === fixture.id && item.answer)
      const start = performance.now()
      let response = ''
      try {
        if (retained && !regenerate.includes(fixture.id)) {
          row.answer = retained.answer
          row.firstTextMs = retained.firstTextMs
          row.generationPolicies = recorded.policies
          row.retainedAnswerFrom = recordedPath
          row.status = 'complete'
          row.scores = quality.score(fixture, row.answer)
        } else {
          const call = reserve(
            `generate:${fixture.id}`,
            messages,
            thresholds.maxOutputTokensPerCall
          )
          const stream = await ai.getChatStream(messages, 'm3-evaluation', {
            max_tokens: thresholds.maxOutputTokensPerCall,
            timeoutMs: 60000,
            response_format: { type: 'json_object' },
            ...providerOptions
          })
          for await (const chunk of completedStream(stream)) {
            const delta = chunk.choices?.[0]?.delta?.content || ''
            if (delta && row.firstTextMs == null) row.firstTextMs = performance.now() - start
            response += delta
            if (chunk.usage) row.usage = chunk.usage
          }
          call.status = 'complete'
          call.usage = row.usage
          report.tokens += row.usage?.total_tokens || 0
          row.answer = parseModelJson(response)
          if (
            !Array.isArray(row.answer.claims) ||
            !Array.isArray(row.answer.contradictions) ||
            typeof row.answer.draft !== 'string'
          )
            throw new Error('Invalid evaluation answer')
          row.status = 'complete'
          row.scores = quality.score(fixture, row.answer)
        }
        checkpoint()
        if (reviewOnly) {
          row.judgement = retained.judgement
          row.semanticScores = quality.semanticScore(fixture, row.answer, row.judgement)
          row.semanticAssessmentFrom = recordedPath
          row.adjudicationPolicies = recorded.policies
        } else {
          const assessed = await judge(fixture, row.answer)
          row.judgement = assessed.judgement
          row.semanticScores = assessed.scores
        }
        if (fixture.outline) {
          const reviewEvidence = [
            ...quality.scopedSources(fixture).map((source) => ({
              sourceType: 'manuscript',
              sourceId: source.id,
              text: source.text
            })),
            ...(fixture.style
              ? [
                  { sourceType: 'style', text: fixture.style.guidance },
                  ...fixture.style.examples.map((example) => ({
                    ...example,
                    sourceType: 'style_sample'
                  }))
                ]
              : [])
          ]
          const request = workflow.reviewRequest(
            row.answer.draft,
            fixture.outline,
            reviewEvidence,
            fixture.author || fixture.question
          )
          const reviewCall = reserve(`chapter-review:${fixture.id}`, request.messages, 3200)
          const review = await workflow.reviewDetailed(
            row.answer.draft,
            fixture.outline,
            reviewEvidence,
            fixture.author || fixture.question
          )
          reviewCall.status = 'complete'
          reviewCall.usage = review.usage
          report.tokens += review.usage?.total_tokens || 0
          row.productionReview = { ...review }
          delete row.productionReview.usage
        }
        row.totalMs = performance.now() - start
        checkpoint()
        console.log(
          JSON.stringify({
            id: fixture.id,
            status: row.status,
            providerCalls: report.providerCalls,
            semanticScores: row.semanticScores
          })
        )
      } catch (error) {
        row.status = row.answer ? 'assessment_unavailable' : 'unavailable'
        row.partialResponse = row.answer ? undefined : response
        row.error = error.code || error.message
        row.totalMs = performance.now() - start
        throw error
      }
    }
  } catch (error) {
    report.error = error.code || error.message
    const unfinished = report.calls.findLast((call) => call.status === 'started')
    if (unfinished) unfinished.status = 'unknown_or_failed'
    process.exitCode = 1
  }
  checkpoint()
  console.log(
    JSON.stringify({
      output,
      providerStatus: report.providerStatus,
      providerCalls: report.providerCalls,
      tokens: report.tokens,
      metrics: report.metrics,
      automatedGates: report.automatedGates,
      error: report.error
    })
  )
}
if (require.main === module)
  main().catch((error) => {
    console.error(error.code || error.message)
    process.exitCode = 1
  })
module.exports = { summarize }
