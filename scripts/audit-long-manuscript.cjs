'use strict'
// Offline audit of saved first outputs. No provider calls or score repair.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { wordCount, seedChapters, frozenPaths } = require('./test-long-manuscript.cjs')
const plan = require('../test/fixtures/long-manuscript-plan.cjs')
const { anchored } = require('../server/src/services/evidenceReview')
const { createPacket, reviewHtml } = require('./review-ai-quality.cjs')
const directory = path.resolve(process.argv[2] || 'docs/milestones/M3_LONG_MANUSCRIPT')
const read = (file) => JSON.parse(fs.readFileSync(path.join(directory, file)))
const hash = (value) => createHash('sha256').update(value).digest('hex')
const write = (file, value) =>
  fs.writeFileSync(path.join(directory, file), JSON.stringify(value, null, 2) + '\n')
const generation = read('GENERATION.json')
const annotations = read('ACTUAL_ANNOTATIONS.json')
const report = read('EVALUATION.json')
const protocol = read('REVIEW_COMPLETION_PROTOCOL.json')
const calls = read('PROVIDER_CALLS.json')
if (!['complete', 'complete_with_case_failures'].includes(report.status))
  throw Error('Finish the remaining cases before auditing')
if (JSON.stringify(protocol.hashes) !== JSON.stringify(frozenPaths()))
  throw Error('Frozen application changed')
if (protocol.annotationsHash !== hash(JSON.stringify(annotations)))
  throw Error('Frozen annotations changed')
const words = generation.chapters.reduce((sum, chapter) => sum + wordCount(chapter.text), 0)
if (words < 20000 || words !== generation.words) throw Error('Prose word count failed')
const paragraphs = generation.chapters.flatMap((chapter) =>
  chapter.text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 150)
)
const duplicates = paragraphs.filter((paragraph, index) => paragraphs.indexOf(paragraph) !== index)
const qa = report.qa.map((row) => {
  const claims = row.answer?.claims || []
  const sources = row.deliveredSources || []
  return {
    id: row.id,
    status: row.status,
    error: row.error || null,
    claims: claims.length,
    exactDeliveredAnchors: claims.filter((claim) =>
      sources.some((source) => source.id === claim.sourceId && anchored(source, claim.quote))
    ).length,
    scorerExactAnchors: row.anchorScores?.groundedClaims || 0,
    semanticClaimSupport: row.judgement?.claims.filter((claim) => claim.supported).length || 0,
    recalledFacts: row.semanticScores?.recalledFacts || 0,
    retrievalCharacters: row.retrievalCharacters ?? null,
    toolCalls: row.tools.length,
    highestToolRound: Math.max(-1, ...row.tools.map((tool) => tool.round)),
    totalMs: row.totalMs ?? null,
    rawWhitespaceOnly: typeof row.rawOutput === 'string' && row.rawOutput.trim().length === 0
  }
})
const reviews = report.seededReviews.map((row) => ({
  chapter: row.chapter + 1,
  expected: row.seeds.map((seed) => seed.id),
  acceptedFindings: row.findings.length,
  withheldFindings: row.coverage.withheld.length,
  semanticMatches: row.semanticMatches || [],
  status: row.status,
  gradingError: row.gradingError || null,
  exactAnchorValidatedMatches: row.semanticScores?.truePositiveConflicts || 0,
  extraFindings: (row.judgement?.conflicts || []).filter(
    (conflict) => !row.seeds.some((seed) => seed.id === conflict.expectedId)
  ),
  coverage: row.coverage.sourceScope
}))
const sum = (items, key) => items.reduce((total, item) => total + (item[key] || 0), 0)
const elapsed = qa
  .filter((row) => row.totalMs != null)
  .map((row) => row.totalMs)
  .sort((a, b) => a - b)
const indexed = read('EXTRACTION_FAILURE.json')
const summary = {
  generatedAt: new Date().toISOString(),
  assessment: 'offline audit; same-model semantic judgement remains provisional',
  manuscript: {
    title: plan.title,
    proseWords: words,
    chapters: generation.chapters.length,
    substantialParagraphs: paragraphs.length,
    repeatedExactSubstantialParagraphs: duplicates.length,
    originalHash: hash(fs.readFileSync(path.join(directory, 'MANUSCRIPT.md'))),
    incidentalIssues: annotations.corpusNotes || []
  },
  indexedBuild: indexed,
  qa: {
    planned: plan.queries.length,
    attempted: qa.length,
    completed: qa.filter((row) => row.status === 'complete').length,
    failed: qa.filter((row) => row.status === 'failed').length,
    expectedFacts: plan.queries.length,
    recalledFacts: sum(qa, 'recalledFacts'),
    claims: sum(qa, 'claims'),
    semanticallySupportedClaims: sum(qa, 'semanticClaimSupport'),
    exactDeliveredAnchors: sum(qa, 'exactDeliveredAnchors'),
    scorerExactAnchors: sum(qa, 'scorerExactAnchors'),
    maxRetrievalCharacters: Math.max(...qa.map((row) => row.retrievalCharacters || 0)),
    maxToolCalls: Math.max(...qa.map((row) => row.toolCalls)),
    maxToolRounds: Math.max(...qa.map((row) => row.highestToolRound + 1)),
    p95CompletedQuestionMs: elapsed[Math.max(0, Math.ceil(elapsed.length * 0.95) - 1)] ?? null,
    rows: qa
  },
  seededReview: {
    scope: report.seededReviewScope,
    expectedErrors: annotations.seeds.length,
    chapters: reviews.length,
    acceptedFindings: sum(reviews, 'acceptedFindings'),
    withheldFindings: sum(reviews, 'withheldFindings'),
    semanticMatches: reviews.flatMap((row) => row.semanticMatches).length,
    exactAnchorValidatedMatches: sum(reviews, 'exactAnchorValidatedMatches'),
    rows: reviews
  },
  provider: {
    calls: calls.providerCalls,
    reportedTokens: calls.reportedTokens,
    estimatedExposure: calls.estimatedExposure,
    budgetCalls: plan.maxCalls,
    budgetEstimatedTokens: plan.maxEstimatedTokens,
    generationCalls: calls.calls.filter((call) => call.stage === 'generate').length,
    actualBillingCost: 'not measured'
  },
  limitations: [
    'Primary indexed build failed; fallback is not an indexed success.',
    'Chat harnesses omit existing controller decoding and synthesis safeguards; neither measures full-app chat accuracy. Structured questions also use an evaluation-specific JSON envelope; whitespace or malformed JSON failures may reflect provider/format interaction and are not a measured prose-chat accuracy rate.',
    'All attempted QA cases remain in the denominator; failures were not retried.',
    'Same-model grading is provisional. Human review and author voice are pending.',
    'Prior reference passages were supplied to seeded reviews; automatic global scanning and clean-book false-positive rate were not measured.',
    'Original manuscript and its incidental issues were preserved. No production prompts or models were tuned during this run.'
  ],
  productionFrozen: true,
  generatedProviderCalls: 0,
  releaseReady: false
}
if (fs.existsSync(path.join(directory, 'PROSE_EVALUATION.json'))) {
  const prose = read('PROSE_EVALUATION.json')
  const proseProtocol = read('PROSE_PROTOCOL.json')
  if (!prose.status.startsWith('complete')) throw Error('Prose follow-up remains unfinished')
  if (
    proseProtocol.runnerHash !==
    hash(fs.readFileSync(path.resolve(__dirname, 'test-long-manuscript-prose.cjs')))
  )
    throw Error('Frozen prose runner changed')
  const rows = prose.rows.map((row) => ({
    id: row.id,
    status: row.status,
    error: row.error || null,
    rawJudgeFactAnswered: row.judgement?.factAnswered || false,
    factAnswered: !!row.judgement?.factAnswered && !row.answer?.includes('DSML'),
    internalToolMarkup: row.answer?.includes('DSML') || false,
    adjudicationWarning:
      row.judgement?.factAnswered && row.answer?.includes('DSML')
        ? 'recall_credited_to_internal_tool_markup_without_a_factual_answer'
        : null,
    answerMeaningSupported: row.judgement?.answerMeaningSupported || false,
    exactCitations: row.exactCitations?.length || 0,
    retrievalCharacters: row.retrievalCharacters || 0,
    toolCalls: row.tools.length,
    totalMs: row.totalMs,
    explanation: row.judgement?.explanation || null
  }))
  const times = rows
    .filter((row) => Number.isFinite(row.totalMs))
    .map((row) => row.totalMs)
    .sort((a, b) => a - b)
  summary.proseFollowup = {
    scope: 'simplified_prose_service_harness',
    originalRunLabel: prose.mode,
    controllerSafeguardsMeasured: false,
    interpretation:
      'The harness bypassed chatController ToolCallStream, final-answer instructions and synthesis fallback. These scores are not full-app chat accuracy.',
    planned: plan.queries.length,
    attempted: rows.length,
    completed: rows.filter((row) => row.status === 'complete').length,
    expectedFacts: plan.queries.length,
    rawJudgeRecalledFacts: rows.filter((row) => row.rawJudgeFactAnswered).length,
    recalledFacts: rows.filter((row) => row.factAnswered).length,
    internalToolMarkupAnswers: rows.filter((row) => row.internalToolMarkup).length,
    supportedAnswers: rows.filter((row) => row.answerMeaningSupported && row.factAnswered).length,
    meaningSupportedIncludingAbstentions: rows.filter((row) => row.answerMeaningSupported).length,
    exactCitations: sum(rows, 'exactCitations'),
    maxRetrievalCharacters: Math.max(...rows.map((row) => row.retrievalCharacters)),
    maxToolCalls: Math.max(...rows.map((row) => row.toolCalls)),
    p95QuestionMs: times[Math.max(0, Math.ceil(times.length * 0.95) - 1)],
    rows,
    invalidHarnessRunExcluded: 'PROSE_TREE_WIRING_FAILURE.json',
    grading:
      'Same-model provisional meaning assessment. Abstention is not fact recall; this secondary run does not replace the failed JSON-envelope run.'
  }
  const escape = (value) =>
    String(value).replace(
      /[&<>"']/g,
      (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]
    )
  fs.writeFileSync(
    path.join(directory, 'PROSE_REVIEW.html'),
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Long manuscript prose review</title><style>body{max-width:950px;margin:32px auto;padding:0 20px;font:16px/1.6 system-ui;background:#faf9f6}article{background:white;padding:24px;margin:24px 0;border:1px solid #ddd}pre{white-space:pre-wrap;font:inherit}summary{cursor:pointer}</style><h1>Long manuscript prose review</h1><p>Read the actual answers and evidence. These outputs come from a simplified service harness that omitted existing controller markup handling and final synthesis; they do not establish full-app chat accuracy. Automated ratings are hidden; no human judgement has been recorded. This local page has no scripts or network requests. Prior JSON-format failures and the invalid harness attempt remain separate archived results.</p>${prose.rows
      .map(
        (row) =>
          `<article><h2>${escape(row.id)}</h2><p>${escape(row.question)} — through chapter ${row.boundary + 1}</p><pre>${escape(row.answer || row.error || 'No answer recorded')}</pre><details><summary>Evidence delivered to the writer</summary>${(row.deliveredSources || []).map((source) => `<h3>${escape(source.id)}</h3><pre>${escape(source.text)}</pre>`).join('')}</details><details><summary>Full reference chapters for independent assessment</summary>${plan.queries
            .find((query) => query.id === row.id)
            .chapters.map(
              (index) =>
                `<h3>Chapter ${index + 1}</h3><pre>${escape(generation.chapters[index].text)}</pre>`
            )
            .join('')}</details></article>`
      )
      .join('')}</html>`
  )
}
summary.provider.interruptedUnknownOutcomes = calls.calls
  .filter((call) => call.status === 'interrupted_unknown_not_replayed')
  .map((call) => ({
    task: call.task,
    estimatedTokens: call.estimatedTokens,
    usage: 'unknown; reservation remains counted; not replayed'
  }))
summary.boundaryViolations = [
  ...report.qa,
  ...(fs.existsSync(path.join(directory, 'PROSE_EVALUATION.json'))
    ? read('PROSE_EVALUATION.json').rows
    : [])
].flatMap((row) =>
  row.tools.flatMap((tool) =>
    [...(tool.result?.matches || []), ...(tool.result?.chapter ? [tool.result] : [])]
      .filter((source) => source.chapter > row.boundary + 1)
      .map((source) => ({ id: row.id, chapter: source.chapter, boundary: row.boundary + 1 }))
  )
)
write('AUDIT.json', summary)
const seeded = seedChapters(generation.chapters, annotations.seeds)
const fixtures = [],
  rows = []
for (const row of report.qa) {
  const query = plan.queries.find((query) => query.id === row.id)
  const override = annotations.factOverrides.find((item) => item.id === row.id)
  fixtures.push({
    id: row.id,
    question:
      query.question +
      (row.status === 'failed'
        ? ` [Recorded response failure: ${row.error}; no valid structured answer.]`
        : ''),
    sources: [
      ...(row.deliveredSources || []),
      ...query.chapters.map((index) => ({
        id: `ch-${index + 1}`,
        text: generation.chapters[index].text,
        chapterIndex: index
      }))
    ],
    boundary: query.boundary,
    expected: [[]],
    factDescriptions: [override?.actualFact || query.fact],
    conflicts: [],
    expectedConflicts: [],
    forbidden: []
  })
  rows.push({ id: row.id, answer: row.answer || { claims: [], contradictions: [], draft: '' } })
}
for (const row of report.seededReviews) {
  const id = `seeded-chapter-${row.chapter + 1}`
  fixtures.push({
    id,
    question:
      'Assess these reference-assisted continuity findings. The supplied prior passages are the measured scope.',
    sources: [
      { id: 'prior', text: row.seeds.map((seed) => seed.basis).join('\n'), chapterIndex: 0 },
      { id: 'current', text: seeded[row.chapter].text, chapterIndex: 1 }
    ],
    expected: [],
    factDescriptions: [],
    conflicts: row.seeds.map((seed) => seed.id),
    expectedConflicts: row.seeds.map((seed) => ({
      id: seed.id,
      sourceIds: ['prior', 'current'],
      meaning: seed.meaning
    })),
    forbidden: []
  })
  rows.push({
    id,
    answer: {
      claims: [],
      draft: '',
      contradictions: row.findings.map((finding) => ({
        explanation: finding.explanation,
        evidence: [
          { sourceId: 'prior', quote: finding.established_fact },
          { sourceId: 'current', quote: finding.chapter_evidence }
        ]
      }))
    }
  })
}
const bundle = createPacket({ rows, suiteFixtures: fixtures, policies: report.policies })
write('AUTHOR_REVIEW.packet.json', bundle)
fs.writeFileSync(path.join(directory, 'AUTHOR_REVIEW.html'), reviewHtml(bundle.packet))
console.log(
  JSON.stringify({
    words,
    qa: summary.qa.completed,
    failed: summary.qa.failed,
    recalled: summary.qa.recalledFacts,
    anchors: summary.qa.exactDeliveredAnchors,
    seeds: summary.seededReview.exactAnchorValidatedMatches,
    calls: calls.providerCalls
  })
)
