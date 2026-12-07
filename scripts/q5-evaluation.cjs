'use strict'
const fs = require('node:fs'),
  path = require('node:path'),
  Module = require('node:module')
const { hash, save, instrumentProvider } = require('./manuscript-provider-ledger.cjs')
const { sourceManifest, runControllerChat } = require('./manuscript-controller-harness.cjs')
const assessment = require('./manuscript-assessment.cjs')
const root = path.resolve(__dirname, '..')
const baseline = path.join(root, 'docs/milestones/M3_LONG_MANUSCRIPT_REMEDIATION/RUN_5')
const matrix = require('../test/fixtures/q5-development.cjs')
function loadWorkflow(overrides = {}) {
  const filename = path.join(root, 'server/src/services/chapterWorkflow.js')
  const mod = new Module(filename, module)
  mod.filename = filename
  mod.paths = Module._nodeModulePaths(path.dirname(filename))
  const real = mod.require.bind(mod)
  mod.require = (name) => overrides[name] || real(name)
  mod._compile(fs.readFileSync(filename, 'utf8'), filename)
  return mod.exports
}
function oldVerifier() {
  const filename = path.join(root, 'server/src/services/legacyVerificationEvaluationOnly.js')
  const mod = new Module(filename, module)
  mod.filename = filename
  mod.paths = Module._nodeModulePaths(path.dirname(filename))
  mod._compile(
    fs.readFileSync(
      path.join(baseline, 'FROZEN_SOURCES/server/src/services/continuityVerification.js.txt'),
      'utf8'
    ),
    filename
  )
  return {
    ...mod.exports,
    expandFromSuppliedSources: require('../server/src/services/continuityVerification')
      .expandFromSuppliedSources
  }
}
function frozenInputs(dir) {
  const protocol = JSON.parse(fs.readFileSync(path.join(dir, 'Q5_PROTOCOL.json')))
  if (JSON.stringify(protocol.hashes) !== JSON.stringify(sourceManifest(root)))
    throw Error(
      'Q5 code/evaluator changed after freeze; preserve run and create a new protocol revision'
    )
  for (const [file, digest] of Object.entries(protocol.inputs))
    if (hash(fs.readFileSync(file)) !== digest) throw Error(`Q5 input changed: ${file}`)
  return protocol
}
function freeze(dir, replayDirectory = null, refreshPropositions = false) {
  fs.mkdirSync(dir, { recursive: true })
  const targets = {
    terminalStates: 1,
    permissionViolations: 0,
    fabricatedAcceptedAnchors: 0,
    graderUsable: 0.95,
    atomicAccuracy: 0.85,
    continuityRecall: 0.8,
    controlFalseAlarms: 0.05,
    positiveEachCategory: true,
    humanReviewRequired: true
  }
  const inputs = Object.fromEntries(
    [
      'PROVIDER_CALLS.json',
      'REGRESSION_GENERATION.json',
      'FRESH_GENERATION.json',
      'REGRESSION_INDEX.json',
      'FRESH_INDEX.json',
      'ANNOTATIONS.json',
      'HUMAN_REVIEW_PACKET.json'
    ].map((file) => [path.join(baseline, file), hash(fs.readFileSync(path.join(baseline, file)))])
  )
  if (replayDirectory) {
    const file = path.join(path.resolve(replayDirectory), 'COMPACT_RESULTS.json')
    const replay = JSON.parse(fs.readFileSync(file))
    if (replay.status !== 'complete') throw Error('Finish original compact run before replay')
    inputs[file] = hash(fs.readFileSync(file))
  }
  const priorBookLedger = replayDirectory
    ? path.join(path.dirname(path.resolve(replayDirectory)), 'books/PROVIDER_CALLS.json')
    : null
  const priorBooks =
    priorBookLedger && fs.existsSync(priorBookLedger)
      ? JSON.parse(fs.readFileSync(priorBookLedger))
      : { providerCalls: 0, estimatedExposure: 0 }
  if (priorBookLedger && fs.existsSync(priorBookLedger))
    inputs[priorBookLedger] = hash(fs.readFileSync(priorBookLedger))
  const priorProtocol = replayDirectory
    ? JSON.parse(
        fs.readFileSync(path.join(path.dirname(path.resolve(replayDirectory)), 'Q5_PROTOCOL.json'))
      )
    : null
  const priorCompactLedger = replayDirectory
    ? JSON.parse(fs.readFileSync(path.join(path.resolve(replayDirectory), 'PROVIDER_CALLS.json')))
    : null
  const protocol = {
    version: 'q5-integrated-development-v1',
    frozenAt: new Date().toISOString(),
    hashes: sourceManifest(root),
    inputs,
    model: process.env.AI_MODEL || 'deepseek-v4-flash',
    smallModel: process.env.AI_SMALL_MODEL || null,
    providerHost: new URL(process.env.AI_BASE_URL || 'https://api.deepseek.com').hostname,
    targets,
    budgets: {
      compact: {
        maxCalls: refreshPropositions
          ? priorProtocol.budgets.compact.maxCalls - priorCompactLedger.providerCalls
          : replayDirectory
            ? 180
            : 340,
        maxEstimatedTokens: refreshPropositions
          ? priorProtocol.budgets.compact.maxEstimatedTokens - priorCompactLedger.estimatedExposure
          : replayDirectory
            ? 4000000
            : 8000000
      },
      books: {
        maxCalls: (priorProtocol?.budgets.books.maxCalls || 400) - priorBooks.providerCalls,
        maxEstimatedTokens:
          (priorProtocol?.budgets.books.maxEstimatedTokens || 6000000) -
          priorBooks.estimatedExposure
      }
    },
    callGraph: {
      compact: replayDirectory
        ? 'Replay 26 unchanged primary/proposition outputs: <=26 metadata calls +52 verifier calls; six QA <=36 calls; six fresh native cases <=42 calls. Hard cap 180 calls and 4 million estimated tokens, including failure paths. Original ablations remain in revision 2; no favorable outputs replace earlier results.'
        : '24 matched continuity cases plus 2 ambiguous, each up to 1 primary review + 1 proposition pass + 1 metadata repair + 2 verifications; 12 old-verifier paired replays; six QA requests planner off/on each up to 4 controller streams + 2 grader attempts. Upper bound 322 calls; 340 includes explicitly recorded error paths, not repeats.',
      books:
        '28 chapters with compatible fact-cache reuse; each up to one summary synthesis + one proposition pass + one metadata repair + two verifications. 27 QA <=6 calls each. 20 control/seeded reviews up to 8 section reviews + proposition + metadata + two verifications + one judgement; whole-run hard cap 400 stops rather than claiming completion.'
    },
    comparison:
      'Repair off/on and model-only/combined replay identical retained primary/proposition outputs; new verification remains real. Old/new verifier comparison for the first matched positive/control in each category. QA planner off/on uses isolated evaluation-time policy override, never a persisted production preference. Equal model, corpus and evaluator per comparison.',
    baselineReview:
      'Blinded baseline packet plus important withheld candidates. Independent human labels absent; all semantic gates provisional and human-dependent gates pending.',
    noHoldout:
      'Both books and compact fixtures are development material. Q7 requires new frozen prose after Q5 passes.',
    monetaryCap:
      'not specified; bounded calls and conservative estimated token exposure, no unverified dollar estimate',
    refreshPropositions,
    replayDirectory: replayDirectory ? path.resolve(replayDirectory) : null,
    revision: refreshPropositions
      ? 'Revision 4: remove competing IDs from proposition payloads and admit fresh prior prose for native primary candidates. Refresh propositions over retained original primary findings. QA and fresh native extraction results are retained unchanged from revision 3, including its extraction failure; original ablations remain in revision 2. Budgets subtract preceding revision calls rather than resetting allowances.'
      : replayDirectory
        ? 'Revision 3: fixes renderer ESM interop and verifier ID namespace; preserves literal checks and targets. Reuses original primary/proposition outputs; original ablations retained in revision 2. Six fresh native integrations and six planner-on controller QA cases are new live calls.'
        : 'Initial paid development run',
    matrix: JSON.parse(JSON.stringify(matrix))
  }
  fs.writeFileSync(path.join(dir, 'Q5_PROTOCOL.json'), JSON.stringify(protocol, null, 2) + '\n', {
    flag: 'wx'
  })
  return protocol
}
const reference = (text, id = 'prior') => ({
  sourceType: 'manuscript',
  sourceId: id,
  sourceRevision: hash(text),
  chapter: 1,
  start: 0,
  coordinateSpace: 'manuscript_characters',
  freshness: { status: 'fresh', basisVerified: true },
  text
})
async function continuityRun(item, workflow, label, ledger) {
  const started = performance.now()
  try {
    const result = await ledger.withTask(label, () =>
      workflow.reviewDetailed(
        item.draft,
        null,
        [reference(item.prior)],
        item.authorInstructions || ''
      )
    )
    return {
      id: item.id,
      category: item.category,
      expected: item.expected,
      status: 'complete',
      result,
      totalMs: performance.now() - started
    }
  } catch (error) {
    return {
      id: item.id,
      category: item.category,
      expected: item.expected,
      status: 'failed',
      error: error.code || error.message,
      totalMs: performance.now() - started
    }
  }
}
function replayProvider(ai, base, { repair = true } = {}) {
  const review = base.result.reviewOutputs.map((row) => row.content)
  let index = 0
  return {
    ...ai,
    getChatCompletion: async (messages, task, ...args) => {
      if (task === 'chapter-review') return { content: review[index++] }
      if (!repair && task === 'chapter-review-metadata-repair')
        throw Error('Metadata repair disabled for frozen ablation')
      return ai.getChatCompletion(messages, task, ...args)
    }
  }
}
async function compact(dir) {
  const protocol = frozenInputs(dir)
  if ((process.env.AI_MODEL || 'deepseek-v4-flash') !== protocol.model)
    throw Error('Frozen model changed')
  const ai = require('../server/src/services/aiService')
  const ledger = instrumentProvider(ai, dir, protocol.budgets.compact)
  const report = {
    version: protocol.version,
    status: 'running',
    rows: [],
    nativeIntegration: [],
    ablations: [],
    qa: [],
    humanReview: 'pending',
    semanticAssessment: 'provisional_model_only',
    releaseReady: false
  }
  const file = path.join(dir, 'COMPACT_RESULTS.json')
  if (fs.existsSync(file)) throw Error('Compact run already attempted; preserve first results')
  const persist = () => save(file, report)
  const stopUnresolved = () => {
    if (ledger.ledger.calls.some((row) => ['started', 'unknown_or_failed'].includes(row.status)))
      throw Error('Unresolved provider outcome; dependent live calls stopped')
  }
  try {
    persist()
    const replay = protocol.replayDirectory
      ? JSON.parse(fs.readFileSync(path.join(protocol.replayDirectory, 'COMPACT_RESULTS.json')))
      : null
    const builder = require('../server/src/services/continuityCandidates')
    for (const item of [...protocol.matrix.continuity, ...protocol.matrix.ambiguous]) {
      const base = replay?.rows.find((row) => row.id === item.id)
      const workflow = base
        ? loadWorkflow({
            './aiService': replayProvider(ai, base),
            './continuityCandidates': protocol.refreshPropositions
              ? builder
              : {
                  ...builder,
                  nominateContinuity: async () => ({
                    ...structuredClone(base.result.candidateGeneration),
                    usage: [],
                    attempts: [],
                    replayed: true
                  })
                }
          })
        : loadWorkflow()
      const row = await continuityRun(item, workflow, `compact-${item.id}`, ledger)
      if (base) {
        row.replayedPrimary = true
        row.replayedPropositions = !protocol.refreshPropositions
      }
      report.rows.push(row)
      persist()
      stopUnresolved()
      console.log(
        JSON.stringify({
          stage: 'compact',
          id: item.id,
          status: row.status,
          published: row.result?.findings.length,
          candidates: row.result?.candidateMerge.total
        })
      )
    }
    for (const item of protocol.replayDirectory ? [] : protocol.matrix.continuity) {
      const base = report.rows.find((row) => row.id === item.id)
      if (!base.result) continue
      for (const variant of [
        'repair_off',
        'model_only',
        ...(item.id.includes('-variant-') ? [] : ['old_verifier'])
      ]) {
        const provider = replayProvider(ai, base, { repair: variant !== 'repair_off' })
        const overrides = {
          './aiService': provider,
          './continuityCandidates': protocol.refreshPropositions
            ? builder
            : {
                ...builder,
                nominateContinuity: async () =>
                  variant === 'model_only'
                    ? {
                        ...base.result.candidateGeneration,
                        candidates: [],
                        usage: [],
                        attempts: [],
                        status: 'disabled_for_ablation',
                        coverage: { ...base.result.candidateGeneration.coverage, complete: true }
                      }
                    : {
                        ...structuredClone(base.result.candidateGeneration),
                        usage: [],
                        attempts: [],
                        replayed: true
                      }
              }
        }
        if (variant === 'old_verifier') overrides['./continuityVerification'] = oldVerifier()
        const row = await continuityRun(
          item,
          loadWorkflow(overrides),
          `ablation-${variant}-${item.id}`,
          ledger
        )
        report.ablations.push({ ...row, variant })
        persist()
        stopUnresolved()
        console.log(
          JSON.stringify({
            stage: 'ablation',
            variant,
            id: item.id,
            published: row.result?.findings.length,
            status: row.status
          })
        )
      }
    }
    const { pathToFileURL } = require('node:url')
    const { executeContextTool } = await import(
      pathToFileURL(path.join(root, 'src/main/services/projectContextTools.js'))
    )
    const planner = require('../server/src/shared/evidencePlan.cjs'),
      actualPlan = planner.evidencePlan
    if (protocol.refreshPropositions) {
      report.qa = structuredClone(replay.qa)
      report.qa.forEach((row) => {
        row.replayedFrom = protocol.replayDirectory
      })
    }
    for (const item of protocol.refreshPropositions ? [] : protocol.matrix.qa)
      for (const variant of protocol.replayDirectory
        ? ['planner_on']
        : ['planner_on', 'planner_off']) {
        const row = {
          id: item.id,
          variant,
          requirements: item.requirements,
          status: 'running',
          assessment: assessment.questionRecord({ requirements: item.requirements })
        }
        report.qa.push(row)
        persist()
        try {
          if (variant === 'planner_off')
            planner.evidencePlan = (question, scope) => ({
              ...actualPlan('', scope),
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
            userMessage: item.question,
            chapterIndex: item.boundary,
            mode: 'brainstormer',
            contextTools: true,
            includeStoryFacts: false,
            includeNarrativeSummaries: true,
            useCrossChatMemory: false,
            project_id: `q5-${item.id}-${variant}`,
            title: 'Development evidence test',
            turnCount: 1
          }
          row.result = await ledger.withTask(`qa-${variant}-${item.id}`, () =>
            runControllerChat({
              body,
              owner: 'q5-development',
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
              ledger.withTask(`grader-${variant}-${item.id}-${kind}`, () =>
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
          planner.evidencePlan = actualPlan
        }
        persist()
        stopUnresolved()
        console.log(
          JSON.stringify({
            stage: 'compact-qa',
            variant,
            id: item.id,
            status: row.status,
            correct: row.grading?.scores?.recalledFacts
          })
        )
      }
    if (protocol.refreshPropositions) {
      report.nativeIntegration = structuredClone(replay.nativeIntegration)
      report.nativeIntegration.forEach((row) => {
        row.replayedFrom = protocol.replayDirectory
      })
    }
    if (protocol.replayDirectory && !protocol.refreshPropositions) {
      const { captureResponse } = require('./manuscript-controller-harness.cjs')
      for (const item of protocol.matrix.continuity.filter(
        (row) => row.expected === 'conflict' && !row.id.includes('-variant-')
      )) {
        const response = captureResponse(),
          started = performance.now()
        const prior = reference(item.prior, 'prior')
        prior.fileId = 'prior'
        await ledger.withTask(`fresh-native-${item.id}`, () =>
          require('../server/src/controllers/consistencyController').handleExtract(
            {
              body: {
                project_id: `q5-native-${item.id}`,
                expectedCanonRevision: 0,
                chapterIndex: 1,
                chapterId: 'current',
                chapterName: 'Native integration',
                chapterContent: item.draft,
                chapterSourceHash: hash(item.draft),
                buildContext: true,
                isFirst: false,
                isLast: false,
                masterFile: {
                  timeline: [
                    {
                      chapter_index: 0,
                      event_id: 'prior',
                      quote: item.prior,
                      summary: item.prior,
                      narrative_reality: 'present'
                    }
                  ]
                },
                entityLedger: {},
                contradictionsLog: [],
                chapterSummaries: {
                  all_chapters: [
                    {
                      chapter_index: 0,
                      chapter_id: 'prior',
                      source_hash: prior.sourceRevision,
                      summary: item.prior
                    }
                  ],
                  consolidated_arcs: []
                },
                continuityEvidence: { sources: [prior], complete: true }
              },
              user: { id: 'q5-native' }
            },
            response
          )
        )
        report.nativeIntegration.push({
          id: item.id,
          category: item.category,
          status: response.statusCode >= 400 ? 'failed' : 'complete',
          result: response.body,
          totalMs: performance.now() - started
        })
        persist()
        stopUnresolved()
        console.log(
          JSON.stringify({
            stage: 'fresh-native',
            id: item.id,
            status: report.nativeIntegration.at(-1).status
          })
        )
      }
    }
    report.status = 'complete'
  } catch (error) {
    report.status = 'incomplete'
    report.error = error.code || error.message
    process.exitCode = 1
  } finally {
    persist()
    ledger.restore()
  }
  return report
}
function provisionalMetrics(rows) {
  const positive = rows.filter((row) => row.expected === 'conflict'),
    controls = rows.filter((row) => row.expected === 'explained')
  const published = (row) => (row.result?.findings || []).length
  return {
    positiveCases: positive.length,
    positiveCasesWithPublishedWarnings: positive.filter((row) => published(row) > 0).length,
    controls: controls.length,
    controlsWithPublishedWarnings: controls.filter((row) => published(row) > 0).length,
    categories: Object.fromEntries(
      [...new Set(positive.map((row) => row.category))].map((category) => [
        category,
        {
          attempted: positive.filter((row) => row.category === category).length,
          published: positive.filter((row) => row.category === category && published(row) > 0)
            .length
        }
      ])
    ),
    assessment:
      'warning presence against authored labels; target alignment and false alarms need independent semantic review, not certified recall'
  }
}
function prepareBooks(dir) {
  const protocol = frozenInputs(dir),
    output = path.join(dir, 'books')
  fs.mkdirSync(output, { recursive: true })
  for (const suite of ['REGRESSION', 'FRESH']) {
    fs.copyFileSync(
      path.join(baseline, `${suite}_GENERATION.json`),
      path.join(output, `${suite}_GENERATION.json`),
      fs.constants.COPYFILE_EXCL
    )
  }
  const annotations = JSON.parse(fs.readFileSync(path.join(baseline, 'ANNOTATIONS.json')))
  const { withRequirements } = require('../test/fixtures/manuscript-atomic-requirements.cjs')
  const { terms } = require('../server/src/shared/evidencePlan.cjs')
  for (const suite of ['regression', 'fresh']) {
    const book = JSON.parse(
      fs.readFileSync(path.join(output, `${suite.toUpperCase()}_GENERATION.json`))
    )
    annotations.suites[suite].queries = withRequirements(annotations.suites[suite].queries, suite)
    for (const query of annotations.suites[suite].queries)
      for (const requirement of query.requirements) {
        const words = terms(requirement.proposition)
        requirement.decisiveEvidence = requirement.referenceIds
          .map((id) => {
            const text = book.chapters[Number(id.slice(3)) - 1].text
            const sentences = text.match(/[^.!?\n]+[.!?]+(?:[”"’']|$)?/g) || [text]
            const ranked = sentences
              .map((quote) => ({
                quote: quote.trim(),
                score: words.filter((word) => terms(quote).includes(word)).length
              }))
              .filter((row) => row.quote.length >= 4 && row.quote.length <= 600)
              .sort((a, b) => b.score - a.score)
            return ranked[0]?.score ? { sourceId: id, quote: ranked[0].quote } : null
          })
          .filter(Boolean)
        requirement.annotationStatus =
          'predeclared provisional source-sentence locator; independent semantic confirmation pending'
      }
  }
  annotations.q5Scope =
    'existing observed development books; atomic requirements preserved; literal passage locators frozen before new outputs'
  fs.writeFileSync(
    path.join(output, 'ANNOTATIONS.json'),
    JSON.stringify(annotations, null, 2) + '\n',
    { flag: 'wx' }
  )
  const oldDirectory = path.join(root, 'docs/milestones/M3_LONG_MANUSCRIPT')
  const testProtocol = {
    version: 'q5-existing-books-regression-v1',
    frozenAt: protocol.frozenAt,
    hashes: protocol.hashes,
    evaluatorVersion: assessment.VERSION,
    policies: require('../server/src/shared/aiPolicies.cjs'),
    maxProviderCalls: protocol.budgets.books.maxCalls,
    maxEstimatedTokens: protocol.budgets.books.maxEstimatedTokens,
    originalManuscriptHash: hash(fs.readFileSync(path.join(oldDirectory, 'MANUSCRIPT.md'))),
    annotationsHash: hash(fs.readFileSync(path.join(output, 'ANNOTATIONS.json'))),
    sourceProtocol: '../Q5_PROTOCOL.json',
    targets: protocol.targets,
    humanReview: 'pending',
    scope:
      'Native cached extraction/review and actual chatController over the same two observed books. Neither book is a new holdout.'
  }
  fs.writeFileSync(
    path.join(output, 'TEST_PROTOCOL.json'),
    JSON.stringify(testProtocol, null, 2) + '\n',
    { flag: 'wx' }
  )
  return testProtocol
}
function summary(dir) {
  const protocol = frozenInputs(dir)
  const compactPath = path.join(dir, 'compact/COMPACT_RESULTS.json')
  const data = fs.existsSync(compactPath) ? JSON.parse(fs.readFileSync(compactPath)) : null
  const results = {
    version: protocol.version,
    status: 'checkpoint_incomplete',
    humanReview: 'pending',
    releaseReady: false,
    targets: protocol.targets,
    compact: data
      ? {
          status: data.status,
          combined: provisionalMetrics(data.rows),
          ablations: Object.fromEntries(
            ['repair_off', 'model_only', 'old_verifier'].map((variant) => [
              variant,
              provisionalMetrics(data.ablations.filter((row) => row.variant === variant))
            ])
          ),
          qa: Object.fromEntries(
            ['planner_on', 'planner_off'].map((variant) => [
              variant,
              assessment.summarizeQuestions(data.qa.filter((row) => row.variant === variant))
            ])
          )
        }
      : null,
    books: Object.fromEntries(
      ['REGRESSION', 'FRESH'].map((suite) => {
        const target = path.join(dir, 'books', `${suite}_EVALUATION.json`)
        return [suite, fs.existsSync(target) ? JSON.parse(fs.readFileSync(target)) : null]
      })
    ),
    gate: 'Human-dependent semantic gates remain pending. Authored labels, model decisions, structural validation and human review must remain distinct.'
  }
  save(path.join(dir, 'Q5_RESULTS.json'), results)
  return results
}
if (require.main === module) {
  require('../server/node_modules/dotenv').config({
    path: path.join(root, 'server/.env'),
    quiet: true
  })
  const dir = path.resolve(process.argv[3] || 'docs/milestones/M3_AI_QUALITY/Q5_RUN_1')
  const stage = process.argv[2] || 'validate'
  ;(async () => {
    if (stage === 'freeze') {
      const at = process.argv.indexOf('--replay-compact')
      return freeze(
        dir,
        at < 0 ? null : process.argv[at + 1],
        process.argv.includes('--refresh-propositions')
      )
    }
    if (stage === 'compact') {
      if (!process.argv.includes('--live')) throw Error('Live compact evaluation requires --live')
      return compact(dir)
    }
    if (stage === 'prepare-books') return prepareBooks(dir)
    if (stage === 'summary') return summary(dir)
    if (stage === 'validate')
      return console.log(
        JSON.stringify({
          continuity: matrix.continuity.length,
          positive: matrix.continuity.filter((row) => row.expected === 'conflict').length,
          controls: matrix.continuity.filter((row) => row.expected === 'explained').length,
          ambiguous: matrix.ambiguous.length,
          qa: matrix.qa.length
        })
      )
    throw Error('Unknown Q5 stage')
  })().catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
module.exports = { freeze, frozenInputs, loadWorkflow, provisionalMetrics, prepareBooks, summary }
