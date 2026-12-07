'use strict'
// Offline-only report and independent manual review packet.
const fs = require('node:fs'),
  path = require('node:path')
const { sourceManifest } = require('./manuscript-controller-harness.cjs')
const { hash, save } = require('./manuscript-provider-ledger.cjs')
const { wordCount, seedChapters } = require('./test-long-manuscript.cjs')
const assessment = require('./manuscript-assessment.cjs')
const root = path.resolve(__dirname, '..'),
  directory = path.resolve(process.argv[2] || 'docs/milestones/M3_AI_QUALITY/DEVELOPMENT_RUN_1')
const read = (name) => JSON.parse(fs.readFileSync(path.join(directory, name)))
const protocol = read('TEST_PROTOCOL.json')
if (JSON.stringify(protocol.hashes) !== JSON.stringify(sourceManifest(root)))
  throw Error('Frozen application or evaluator changed')
if (hash(fs.readFileSync(path.join(directory, 'ANNOTATIONS.json'))) !== protocol.annotationsHash)
  throw Error('Actual test annotations changed')
const annotations = read('ANNOTATIONS.json'),
  ledger = read('PROVIDER_CALLS.json')
const packet = {
  version:
    protocol.evaluatorVersion === assessment.VERSION
      ? 'manuscript-human-review-v2'
      : 'manuscript-human-review-v1',
  cases: [],
  humanReview: 'pending',
  voice: 'unmeasured'
}
const summaries = []
for (const suite of ['regression', 'fresh']) {
  const generated = read(
      suite === 'fresh' ? 'FRESH_GENERATION.json' : 'REGRESSION_GENERATION.json'
    ),
    index = read(`${suite.toUpperCase()}_INDEX.json`),
    report = read(`${suite.toUpperCase()}_EVALUATION.json`)
  if (report.status !== 'complete') throw Error(`Complete ${suite} evaluation before final audit`)
  const words = generated.chapters.reduce((sum, chapter) => sum + wordCount(chapter.text), 0)
  if (words < 20000 || words !== generated.words) throw Error('Minimum prose word count failed')
  const qa = report.qa.map((row) => ({
    id: row.id,
    status: row.result?.status || row.status,
    recalledFacts: row.scores?.recalledFacts || 0,
    unsupportedClaims: row.scores?.unsupportedClaims || 0,
    gradingError:
      row.error || (row.gradingStatus === 'incomplete' ? 'incomplete_grading_contract' : null),
    retrievalCharacters: row.result?.metadata?.contextCoverage?.retrievalCharacters || 0,
    rounds: row.result?.metadata?.contextCoverage?.retrievalRounds || 0,
    tools: row.result?.tools.length || 0,
    totalMs: row.result?.totalMs,
    toolMarkupVisible:
      row.result?.packets.some(
        (packet) => packet.content && /<\/?[|｜]{1,2}DSML[|｜]{1,2}/.test(packet.content)
      ) || false
  }))
  const seeded = report.reviews.filter((row) => row.variant === 'seeded'),
    controls = report.reviews.filter((row) => row.variant === 'control')
  const matched = seeded.flatMap((row) => row.scores?.matchedTargets || []),
    ambiguities = annotations.suites[suite].knownAmbiguousTargets || []
  const times = qa
    .map((row) => row.totalMs)
    .filter(Number.isFinite)
    .sort((a, b) => a - b)
  const paragraphs = generated.chapters.flatMap((chapter) =>
    chapter.text
      .split(/\n\s*\n/)
      .map((text) => text.trim())
      .filter((text) => text.length >= 150)
  )
  const sourceViolations = report.qa.flatMap((row) =>
    (row.result?.tools || []).flatMap((tool) =>
      [...(tool.result?.matches || []), ...(tool.result?.chapter ? [tool.result] : [])]
        .filter((source) => source.chapter > row.boundary + 1)
        .map((source) => ({
          question: row.id,
          chapter: source.chapter,
          boundary: row.boundary + 1
        }))
    )
  )
  const summary = {
    suite,
    words,
    chapters: generated.chapters.length,
    repeatedExactSubstantialParagraphs: paragraphs.length - new Set(paragraphs).size,
    indexedBuild: index.status,
    indexedChapters: index.chapters.filter((chapter) => chapter.status === 'complete').length,
    cachedFactChapters: index.chapters.filter((chapter) => chapter.response?.cacheHit).length,
    nativeAcceptedWarnings: index.chapters.reduce(
      (sum, chapter) =>
        sum + (JSON.parse(chapter.response?.result || '{}').contradictions?.length || 0),
      0
    ),
    nativePartialComparisons: index.chapters.filter(
      (chapter) => chapter.response?.coverage?.findingsComplete === false
    ).length,
    nativeDeclinedCandidates: index.chapters.reduce(
      (sum, chapter) =>
        sum +
        (chapter.response?.extractionCache?.continuityVerification?.declinedFindings.length || 0),
      0
    ),
    repairAttempts: index.chapters.reduce(
      (sum, chapter) => sum + (chapter.response?.extractionCache?.recoveryAttempts.length || 0),
      0
    ),
    qa: {
      measurement:
        report.evaluatorVersion === assessment.VERSION
          ? assessment.summarizeQuestions(report.qa)
          : null,
      planned: annotations.suites[suite].queries.length,
      attempted: qa.length,
      completed: qa.filter((row) => row.status === 'complete').length,
      recalledFacts: qa.reduce((sum, row) => sum + row.recalledFacts, 0),
      unsupportedClaims: qa.reduce((sum, row) => sum + row.unsupportedClaims, 0),
      gradingFailures: qa.filter((row) => row.gradingError).length,
      maxRetrievalCharacters: Math.max(...qa.map((row) => row.retrievalCharacters)),
      maxRounds: Math.max(...qa.map((row) => row.rounds)),
      toolMarkupAnswers: qa.filter((row) => row.toolMarkupVisible).length,
      p95QuestionMs: times[Math.ceil(times.length * 0.95) - 1] || null,
      sourceBoundaryViolations: sourceViolations,
      rows: qa
    },
    review: {
      seededChapters: seeded.length,
      controlChapters: controls.length,
      nominalTargets:
        annotations.suites[suite].seeds.length +
        (annotations.suites[suite].missingSeeds?.length || 0),
      nominalMatches: new Set(matched).size,
      unambiguousTargets:
        annotations.suites[suite].seeds.filter((seed) => !ambiguities.includes(seed.id)).length +
        (annotations.suites[suite].missingSeeds?.length || 0),
      unambiguousMatches: new Set(matched.filter((id) => !ambiguities.includes(id))).size,
      knownAmbiguities: ambiguities,
      missingFreshAnnotations: annotations.suites[suite].missingSeeds || [],
      seededFindings: seeded.reduce((sum, row) => sum + (row.result?.findings.length || 0), 0),
      controlWarnings: controls.reduce((sum, row) => sum + (row.result?.findings.length || 0), 0),
      partialReviews: report.reviews.filter((row) => row.result?.coverage.complete === false)
        .length,
      gradingFailures: report.reviews.filter((row) => row.error).length,
      unannotatedWarnings: report.reviews.flatMap((row) =>
        (row.scores?.unannotatedWarnings || []).map((warning) => ({
          chapter: row.chapter,
          variant: row.variant,
          ...warning
        }))
      ),
      matchedIds: [...new Set(matched)],
      humanSemanticPrecision:
        'pending; control/unannotated warnings are not automatically false positives'
    },
    corpusNotes: annotations.suites[suite].corpusNotes || []
  }
  summaries.push(summary)
  for (const row of report.qa) {
    const query = annotations.suites[suite].queries.find((query) => query.id === row.id)
    packet.cases.push({
      id: hash(`${suite}:qa:${row.id}`).slice(0, 12),
      kind: 'answer',
      question: query.question,
      expectedFact: query.fact,
      requirements: query.requirements,
      boundary: query.boundary + 1,
      answer: row.result?.answer || '',
      status: row.result?.status || row.status,
      sources: query.chapters.map((index) => ({
        id: `ch-${index + 1}`,
        text: generated.chapters[index].text
      })),
      consulted: row.result?.metadata?.evidenceSources || []
    })
  }
  for (const entry of index.chapters) {
    const findings = JSON.parse(entry.response?.result || '{}').contradictions || []
    if (!findings.length) continue
    packet.cases.push({
      id: hash(`${suite}:indexed:${entry.chapter}`).slice(0, 12),
      kind: 'review',
      question:
        'Assess this indexed-analysis warning against the actual manuscript. Prior summaries are derived observations; verify the quoted claim in the raw preceding chapters.',
      draft: generated.chapters[entry.chapter - 1].text,
      findings: findings.map((finding) => ({
        passage: finding.chapter_evidence,
        source: finding.established_fact,
        explanation: finding.explanation
      })),
      sources: generated.chapters
        .slice(0, entry.chapter - 1)
        .map((chapter) => ({ id: `ch-${chapter.index + 1}`, text: chapter.text })),
      targets: [],
      coverage: entry.response.coverage
    })
  }
  const changed = seedChapters(generated.chapters, annotations.suites[suite].seeds)
  for (const row of report.reviews) {
    const seeds = annotations.suites[suite].seeds.filter((seed) => seed.chapter === row.chapter - 1)
    packet.cases.push({
      id: hash(`${suite}:review:${row.chapter}:${row.variant}`).slice(0, 12),
      kind: 'review',
      question:
        'Assess whether each reported warning is genuinely supported by the source and full draft. Check transitions, story time, memory and changed conditions.',
      draft: (row.variant === 'seeded' ? changed : generated.chapters)[row.chapter - 1].text,
      findings: row.result?.findings || [],
      sources: seeds.map((seed) => ({ id: `ch-${seed.basisChapter + 1}`, text: seed.basis })),
      targets: row.targets.map((seed) => ({
        id: seed.id,
        meaning: seed.meaning,
        ambiguous: ambiguities.includes(seed.id)
      })),
      coverage: row.result?.coverage || null
    })
  }
}
packet.packetHash = hash(JSON.stringify(packet))
save(path.join(directory, 'HUMAN_REVIEW_PACKET.json'), packet)
const esc = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]
  )
const embedded = JSON.stringify(packet).replace(/</g, '\\u003c')
fs.writeFileSync(
  path.join(directory, 'HUMAN_REVIEW.html'),
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Manuscript human review</title><style>body{max-width:1000px;margin:32px auto;padding:0 20px;font:16px/1.6 system-ui;background:#faf9f6}article{padding:24px;background:white;border:1px solid #ddd;margin:24px 0}pre{white-space:pre-wrap;font:inherit}label{display:block;margin:12px 0}input,select,textarea,button{font:inherit;padding:8px}textarea{width:90%}summary{cursor:pointer}</style><h1>Independent manuscript assessment</h1><p>Review actual controller answers and chapter warnings against the sources. Automated scores and variant labels are hidden. No human assessment has been recorded. This page works locally and transmits nothing. Author voice remains unmeasured; no author prose was supplied.</p><label>Your name <input id="reviewer"></label><label><input id="confirmed" type="checkbox"> I manually assessed every case.</label><div id="cases">${packet.cases.map((row) => `<article data-id="${row.id}"><h2>Case ${row.id}</h2><p>${esc(row.question)}</p>${row.kind === 'answer' ? `<p>Through chapter ${row.boundary}. Check this requested fact: ${esc(row.expectedFact)}</p><pre>${esc(row.answer || 'No complete answer recorded.')}</pre>${(row.requirements?.length ? row.requirements.map((requirement) => ({ key: `fact-${requirement.id}`, label: requirement.proposition })) : [{ key: 'fact', label: 'Fact answered correctly' }]).map((fact) => `<label>${esc(fact.label)} <select data-field="${esc(fact.key)}"><option value="">Choose…</option><option value="yes">Yes</option><option value="partial">Partial</option><option value="no">No</option></select></label>`).join('')}<label>Any consequential unsupported assertions? <select data-field="unsupported"><option value="">Choose…</option><option value="yes">Yes</option><option value="no">No</option></select></label>` : `<details><summary>Full draft</summary><pre>${esc(row.draft)}</pre></details>${row.findings.map((finding, index) => `<p>${esc(finding.explanation)}</p><blockquote>${esc(finding.passage)}</blockquote><p>Supporting quote: ${esc(finding.source)}</p><label>Warning ${index + 1} is supported <select data-field="warning-${index}"><option value="">Choose…</option><option value="yes">Yes</option><option value="uncertain">Uncertain</option><option value="no">No</option></select></label>`).join('')}${row.targets.map((target) => `<label>Was this actual conflict detected? ${esc(target.meaning)}${target.ambiguous ? ' (Known interpretation ambiguity; explain your decision.)' : ''}<select data-field="target-${target.id}"><option value="">Choose…</option><option value="yes">Yes</option><option value="uncertain">Uncertain</option><option value="no">No</option></select></label>`).join('')}`}<details><summary>Reference source passages</summary>${row.sources.map((source) => `<h3>${esc(source.id)}</h3><pre>${esc(source.text)}</pre>`).join('')}</details><label>Comments <textarea data-field="comments"></textarea></label></article>`).join('')}</div><button id="save">Download manual assessment</button><p id="status" role="status"></p><script id="packet" type="application/json">${embedded}</script><script>const packet=JSON.parse(document.getElementById('packet').textContent);document.getElementById('save').onclick=()=>{try{const reviewer=document.getElementById('reviewer').value.trim();if(!reviewer||!document.getElementById('confirmed').checked)throw Error('Name the reviewer and confirm manual assessment.');const cases=[...document.querySelectorAll('article')].map(box=>{const responses={};for(const input of box.querySelectorAll('[data-field]')){if(input.tagName==='SELECT'&&!input.value)throw Error('Please complete case '+box.dataset.id);responses[input.dataset.field]=input.value}return{id:box.dataset.id,responses}});const submission={packetHash:packet.packetHash,reviewer,confirmed:true,cases};const url=URL.createObjectURL(new Blob([JSON.stringify(submission,null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='manuscript-human-review.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);document.getElementById('status').textContent='Manual review downloaded. No model or voice rating was submitted automatically.'}catch(error){document.getElementById('status').textContent=error.message}}</script></html>`
)
const checks = summaries.map((summary) => ({
  suite: summary.suite,
  indexed: summary.indexedBuild === 'complete',
  allControllerAnswersComplete: summary.qa.completed === summary.qa.planned,
  noMarkup: summary.qa.toolMarkupAnswers === 0,
  budget: summary.qa.maxRetrievalCharacters <= 6000 && summary.qa.maxRounds <= 2,
  noFutureSources: summary.qa.sourceBoundaryViolations.length === 0,
  qaRecallGoal:
    (summary.qa.measurement
      ? summary.qa.measurement.conservativeAllRequirementRate
      : summary.qa.recalledFacts / summary.qa.planned) >= protocol.targets.qaRecallGoal,
  seededRecallGoal:
    summary.review.unambiguousMatches / summary.review.unambiguousTargets >=
    protocol.targets.seededRecallGoal,
  gradingComplete: summary.qa.measurement
    ? summary.qa.measurement.postRepairValid / summary.qa.planned >=
        protocol.targets.graderUsableGoal && !summary.review.gradingFailures
    : !summary.qa.gradingFailures && !summary.review.gradingFailures
}))
const audit = {
  generatedAt: new Date().toISOString(),
  assessment:
    'frozen full-controller evaluation; same-model meaning assessment remains provisional',
  summaries,
  automatedChecks: checks,
  automatedGatesPassed: checks.every((check) =>
    Object.entries(check)
      .filter(([key]) => key !== 'suite')
      .every(([, value]) => value)
  ),
  provider: {
    calls: ledger.providerCalls,
    reportedTokens: ledger.reportedTokens,
    estimatedExposure: ledger.estimatedExposure,
    maxCalls: protocol.maxProviderCalls,
    maxEstimatedTokens: protocol.maxEstimatedTokens,
    unknownOutcomes: ledger.calls.filter(
      (call) => call.status === 'unknown_or_failed' || call.status === 'started'
    ).length,
    actualBillingCost: 'not measured'
  },
  comparability:
    'Native indexed-build and assisted-review regression results can be compared within their stated scopes. The original simplified 3/14 chat harness is not a comparable full-controller baseline.',
  humanReview: 'pending',
  authorVoice: 'unmeasured',
  releaseReady: false
}
save(path.join(directory, 'AUDIT.json'), audit)
console.log(
  JSON.stringify({
    summaries: summaries.map((summary) => ({
      suite: summary.suite,
      words: summary.words,
      index: summary.indexedBuild,
      facts: summary.qa.recalledFacts,
      questions: summary.qa.planned,
      matched: summary.review.nominalMatches,
      targets: summary.review.nominalTargets
    })),
    calls: ledger.providerCalls,
    automatedGatesPassed: audit.automatedGatesPassed
  })
)
