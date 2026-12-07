'use strict'
// Opt-in provider evaluation using an isolated generated project. No app tuning.
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { createHash } = require('node:crypto')
const root = path.resolve(__dirname, '..')
const plan = require('../test/fixtures/long-manuscript-plan.cjs')
const argument = (flag, fallback) => {
  const index = process.argv.indexOf(flag)
  return index < 0 ? fallback : process.argv[index + 1]
}
const wordCount = (text) => (text.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) || []).length
const hash = (text) => createHash('sha256').update(text).digest('hex')
const writeJson = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n')
const frozenPaths = () => {
  const files = [
    'scripts/test-long-manuscript.cjs',
    'scripts/prepare-long-manuscript-tests.cjs',
    'test/fixtures/long-manuscript-plan.cjs'
  ]
  for (const directory of [
    'server/src/services',
    'server/src/shared',
    'src/main/services',
    'src/shared'
  ])
    for (const file of fs.readdirSync(path.join(root, directory)))
      if (/\.(c?js|mjs)$/.test(file)) files.push(`${directory}/${file}`)
  files.push(
    'server/src/controllers/consistencyController.js',
    'src/renderer/src/utils/textUtils.js'
  )
  return Object.fromEntries(
    files.sort().map((file) => [file, hash(fs.readFileSync(path.join(root, file)))])
  )
}
function seedChapters(chapters, seeds = plan.seeds) {
  const changed = chapters.map((chapter) => ({ ...chapter }))
  for (const seed of seeds) {
    const original = changed[seed.chapter].text
    if (
      original.split(seed.before).length !== 2 ||
      !chapters[seed.basisChapter].text.includes(seed.basis)
    )
      throw new Error(`Seed ${seed.id} lacks a unique real passage and established basis`)
    changed[seed.chapter].text = original.replace(seed.before, seed.after)
  }
  return changed
}
function assemble(chapters) {
  return (
    `# ${plan.title}\n\nSynthetic manuscript generated for application evaluation.\n\n` +
    chapters
      .map(
        (chapter, index) => `## Chapter ${index + 1}: ${chapter.title}\n\n${chapter.text.trim()}\n`
      )
      .join('\n')
  )
}
async function main() {
  const stage = argument('--stage', 'validate')
  const rawFallback = process.argv.includes('--raw-fallback')
  const continueRemaining = process.argv.includes('--continue-remaining')
  const finishReviews = process.argv.includes('--finish-reviews')
  const directory = path.resolve(
    argument('--output', path.join(root, 'docs/milestones/M3_LONG_MANUSCRIPT'))
  )
  fs.mkdirSync(directory, { recursive: true })
  if (stage === 'validate') {
    console.log(
      JSON.stringify({
        plannedChapters: plan.chapters.length,
        queries: plan.queries.length,
        controlledErrors: plan.seeds.length,
        minimumWords: plan.minimumWords
      })
    )
    return
  }
  if (!process.argv.includes('--live')) throw new Error('Provider stages require --live')
  require('../server/node_modules/dotenv').config({
    path: path.join(root, 'server/.env'),
    quiet: true
  })
  if (!process.env.DEEPSEEK_API_KEY) throw new Error('AI provider is not configured')
  const ai = require('../server/src/services/aiService')
  const { completedStream } = require('../server/src/services/responseStream')
  const { parseModelJson } = require('../server/src/services/validation')
  const quality = require('../server/src/services/qualityEvaluation')
  const builder = require('../server/src/services/contextBuilder')
  const contextLoop = require('../server/src/services/contextLoop')
  const { EMPTY_BIBLE } = require('../server/src/services/bibleStore')
  const policies = require('../server/src/shared/aiPolicies.cjs')
  const annotationsPath = path.join(directory, 'ACTUAL_ANNOTATIONS.json')
  const actualAnnotations = fs.existsSync(annotationsPath)
    ? JSON.parse(fs.readFileSync(annotationsPath))
    : null
  const evaluationSeeds = actualAnnotations?.seeds || plan.seeds
  const queries = plan.queries.map((query) => {
    const override = actualAnnotations?.factOverrides?.find((item) => item.id === query.id)
    return override ? { ...query, fact: override.actualFact } : query
  })
  const protocolPath = path.join(
    directory,
    stage === 'generate'
      ? 'PROTOCOL.json'
      : finishReviews
        ? 'REVIEW_COMPLETION_PROTOCOL.json'
        : continueRemaining
          ? 'CONTINUATION_PROTOCOL.json'
          : rawFallback
            ? 'FALLBACK_PROTOCOL.json'
            : 'TEST_PROTOCOL.json'
  )
  if (rawFallback && !fs.existsSync(protocolPath)) {
    const indexed = JSON.parse(
      fs.readFileSync(
        path.join(
          directory,
          finishReviews
            ? 'CONTINUATION_PROTOCOL.json'
            : continueRemaining
              ? 'FALLBACK_PROTOCOL.json'
              : 'TEST_PROTOCOL.json'
        )
      )
    )
    const failure = JSON.parse(fs.readFileSync(path.join(directory, 'EXTRACTION_FAILURE.json')))
    const current = frozenPaths()
    if (
      Object.entries(indexed.hashes).some(
        ([file, digest]) => file !== 'scripts/test-long-manuscript.cjs' && current[file] !== digest
      )
    )
      throw new Error('Production application or annotations changed after the indexed attempt')
    writeJson(protocolPath, {
      ...indexed,
      version: continueRemaining
        ? 'long-manuscript-remaining-cases-v1'
        : 'long-manuscript-raw-fallback-v1',
      continuationPolicy: continueRemaining
        ? 'Preserve completed and failed first outputs. Skip every attempted question. Capture raw stream output and isolate known response-validation failures per case; no changes to production code, prompts, annotations or budgets.'
        : null,
      frozenAt: new Date().toISOString(),
      hashes: current,
      indexedFailure: failure,
      scope:
        'Secondary test after the indexed build failed. Production context builder and two-round bounded tool retrieval search the real full manuscript with unavailable derived state. Seeded draft reviews receive explicit actual prior passages; they measure reference-assisted review, not automatic global continuity scanning. Primary indexed build remains failed.'
    })
  }
  if (!fs.existsSync(protocolPath)) {
    if (stage !== 'generate') throw new Error('Freeze actual-manuscript annotations before testing')
    writeJson(protocolPath, {
      version: 'long-manuscript-evaluation-v1',
      createdAt: new Date().toISOString(),
      policies,
      minWords: plan.minimumWords,
      targetChapterWords: '1800–2200',
      maxProviderCalls: plan.maxCalls,
      maxEstimatedTokens: plan.maxEstimatedTokens,
      hashes: frozenPaths(),
      scope:
        'Coherent AI-generated novella; actual chapter extraction and synthesis, real SQLite checkpoints, production two-round bounded tool retrieval, 14 QA tasks and six documented errors in a separate copy. Writer and judge use the same configured model. No author voice certification or deployment.',
      interpretation:
        'First outputs preserved. No prompt tuning, annotation changes or favorable-generation selection during evaluation. Missing planned anchors and incidental contradictions remain adverse evidence. Clean-pass warnings need manual review rather than automatically being called false positives.'
    })
  }
  const protocol = JSON.parse(fs.readFileSync(protocolPath))
  if (stage !== 'generate' && protocol.annotationsHash !== hash(JSON.stringify(actualAnnotations)))
    throw new Error('Frozen actual-manuscript annotations changed')
  if (
    JSON.stringify(protocol.hashes) !== JSON.stringify(frozenPaths()) ||
    JSON.stringify(protocol.policies) !== JSON.stringify(policies)
  )
    throw new Error('Frozen application, evaluation code or configuration changed')
  const callsPath = path.join(directory, 'PROVIDER_CALLS.json')
  const calls = fs.existsSync(callsPath)
    ? JSON.parse(fs.readFileSync(callsPath))
    : { calls: [], providerCalls: 0, reportedTokens: 0, estimatedExposure: 0 }
  if (calls.calls.some((call) => !['complete', 'complete_truncated'].includes(call.status)))
    throw new Error(
      'An earlier provider outcome is unresolved; preserve it rather than replaying implicitly'
    )
  const checkpoint = () => writeJson(callsPath, calls)
  const reserve = (task, messages, maxOutput) => {
    if (calls.calls.some((call) => !['complete', 'complete_truncated'].includes(call.status)))
      throw new Error('A provider outcome is unresolved; further calls are stopped')
    if (calls.calls.some((call) => call.task === task))
      throw new Error(`Provider task already attempted: ${task}`)
    const exposure = Math.ceil(JSON.stringify(messages).length / 2) + maxOutput
    if (
      calls.providerCalls >= plan.maxCalls ||
      calls.estimatedExposure + exposure > plan.maxEstimatedTokens
    )
      throw new Error('Long-manuscript evaluation budget exhausted')
    const call = {
      stage,
      task,
      estimatedTokens: exposure,
      inputHash: hash(JSON.stringify(messages)),
      status: 'started',
      startedAt: new Date().toISOString()
    }
    calls.calls.push(call)
    calls.providerCalls++
    calls.estimatedExposure += exposure
    checkpoint()
    return call
  }
  const complete = (call, usage) => {
    call.status = 'complete'
    call.usage = usage
    call.completedAt = new Date().toISOString()
    calls.reportedTokens += usage?.total_tokens || 0
    checkpoint()
  }
  const providerOptions =
    new URL(process.env.AI_BASE_URL || 'https://api.deepseek.com').hostname === 'api.deepseek.com'
      ? { thinking: { type: 'disabled' } }
      : {}
  const stream = async (task, messages, options = {}) => {
    const max = options.max_tokens || 2400
    const call = reserve(task, messages, max)
    const answer = {
      content: '',
      toolCalls: [],
      firstTextMs: null,
      usage: null,
      started: performance.now()
    }
    try {
      const response = await ai.getChatStream(messages, task, {
        max_tokens: max,
        timeoutMs: 120000,
        ...providerOptions,
        ...options
      })
      for await (const chunk of completedStream(response, { allowTools: !!options.tools })) {
        const choice = chunk.choices?.[0]
        if (choice?.delta?.content) {
          if (answer.firstTextMs == null) answer.firstTextMs = performance.now() - answer.started
          answer.content += choice.delta.content
        }
        contextLoop.appendToolDeltas(answer.toolCalls, choice?.delta?.tool_calls)
        if (chunk.usage) answer.usage = chunk.usage
      }
      answer.totalMs = performance.now() - answer.started
      call.content = answer.content
      call.toolCalls = answer.toolCalls
      call.firstTextMs = answer.firstTextMs
      call.totalMs = answer.totalMs
      complete(call, answer.usage)
      return answer
    } catch (error) {
      call.status = 'unknown_or_failed'
      call.error = error.code || error.message
      call.partial = answer.content
      checkpoint()
      throw error
    }
  }
  const completion = async (task, messages, options = {}) => {
    const max = options.max_tokens || 2400
    const call = reserve(task, messages, max)
    let captured = null
    const nativeCompletion = new ai.AIService({
      chat: {
        completions: {
          create: async (...args) => {
            captured = await ai.client.chat.completions.create(...args)
            return captured
          }
        }
      }
    })
    try {
      const result = await nativeCompletion.getChatCompletion(messages, task, 1, 0, {
        timeoutMs: 120000,
        ...providerOptions,
        ...options
      })
      call.content = result.content
      complete(call, result.usage)
      return result
    } catch (error) {
      call.status =
        captured?.choices?.[0]?.finish_reason === 'length'
          ? 'complete_truncated'
          : 'unknown_or_failed'
      call.error = error.code || error.message
      if (captured) {
        call.content = captured.choices[0]?.message?.content
        call.usage = captured.usage
        call.finishReason = captured.choices[0]?.finish_reason
        calls.reportedTokens += captured.usage?.total_tokens || 0
      }
      checkpoint()
      throw error
    }
  }
  const generatedPath = path.join(directory, 'GENERATION.json')
  const generated = fs.existsSync(generatedPath)
    ? JSON.parse(fs.readFileSync(generatedPath))
    : { chapters: [], words: 0, status: 'running' }
  if (stage === 'generate') {
    if (generated.status === 'complete')
      throw new Error('Preserve the completed manuscript; generation is not replayable')
    for (
      let index = generated.chapters.length;
      index < plan.chapters.length || generated.words < plan.minimumWords;
      index++
    ) {
      if (index >= 24)
        throw new Error('The generation chapter cap was reached before the minimum word count')
      const chapter = plan.chapters[index] || {
        index,
        title: `After the River ${index - 15}`,
        time: 'Weeks after the storm',
        events:
          'Continue the completed story with a substantive restoration scene: a disputed rebuilding decision, archive access, ferry labor or neighborhood recovery. Preserve the established ending, all losses, notebook location and ordinary technology. Develop new action and dialogue, not a recap or repeated filler.',
        anchors: []
      }
      const messages = [
        {
          role: 'system',
          content: `${plan.generationRules}\nWrite 1800–2200 words of finished novel prose for this one chapter. This is a long-form manuscript request, not a summary. Develop multiple scenes with dialogue, action, conflicting motives, concrete sensory details and emotional consequences. Return prose only, without markdown headings, explanations, word counts or manuscript tags. Include each required sentence exactly once, unchanged, as ordinary narration in a fitting scene. End at this chapter's planned endpoint. Do not compress the chapter to a synopsis.`
        },
        {
          role: 'user',
          content: JSON.stringify({
            novella: plan.title,
            orderedPlan: plan.chapters,
            currentChapter: chapter,
            previousEnd: generated.chapters.at(-1)?.text.slice(-4000) || '',
            confirmedPriorAnchors: generated.chapters.flatMap((item) => item.anchorsPresent || [])
          })
        }
      ]
      const result = await stream(`generate-chapter-${index + 1}`, messages, { max_tokens: 8192 })
      const text = result.content.trim()
      const entry = {
        index,
        title: chapter.title,
        text,
        words: wordCount(text),
        hash: hash(text),
        anchorsPresent: chapter.anchors.filter((quote) => text.includes(quote)),
        missingAnchors: chapter.anchors.filter((quote) => !text.includes(quote)),
        firstTextMs: result.firstTextMs,
        totalMs: result.totalMs
      }
      generated.chapters.push(entry)
      generated.words += entry.words
      writeJson(generatedPath, generated)
      fs.writeFileSync(
        path.join(directory, `chapter-${String(index + 1).padStart(2, '0')}.txt`),
        text + '\n',
        { flag: 'wx' }
      )
      console.log(
        JSON.stringify({
          stage,
          chapter: index + 1,
          words: entry.words,
          manuscriptWords: generated.words,
          missingAnchors: entry.missingAnchors
        })
      )
    }
    generated.status = 'complete'
    generated.completedAt = new Date().toISOString()
    writeJson(generatedPath, generated)
    fs.writeFileSync(path.join(directory, 'MANUSCRIPT.md'), assemble(generated.chapters), {
      flag: 'wx'
    })
    const seeded = seedChapters(generated.chapters)
    fs.writeFileSync(path.join(directory, 'MANUSCRIPT_WITH_SEEDED_ERRORS.md'), assemble(seeded), {
      flag: 'wx'
    })
    writeJson(path.join(directory, 'SEEDED_ERRORS.json'), {
      cleanWords: generated.words,
      seededWords: seeded.reduce((n, chapter) => n + wordCount(chapter.text), 0),
      cleanHash: hash(assemble(generated.chapters)),
      seededHash: hash(assemble(seeded)),
      changes: plan.seeds
    })
    console.log(
      JSON.stringify({
        stage,
        status: 'complete',
        chapters: generated.chapters.length,
        words: generated.words
      })
    )
    return
  }
  if (generated.status !== 'complete' || generated.words < plan.minimumWords)
    throw new Error('Testing requires a complete manuscript of at least 20,000 words')
  const project = path.join(directory, 'project')
  fs.mkdirSync(project, { recursive: true })
  const brain = (
    await import(pathToFileURL(path.join(root, 'src/main/services/StoryBrainManager.js')))
  ).default
  const { executeContextTool } = await import(
    pathToFileURL(path.join(root, 'src/main/services/projectContextTools.js'))
  )
  const { analysisBasis, chapterSourceHash } = await import(
    pathToFileURL(path.join(root, 'src/main/services/storyContextStatus.js'))
  )
  const tree = {
    root: {
      id: 'root',
      type: 'folder',
      children: generated.chapters.map((chapter) => `ch-${chapter.index + 1}`)
    }
  }
  const documents = {}
  for (const chapter of generated.chapters) {
    const id = `ch-${chapter.index + 1}`
    tree[id] = { id, type: 'file', name: chapter.title, filePath: `${id}.txt` }
    documents[id] = chapter.text
    const file = path.join(project, `${id}.txt`)
    if (!fs.existsSync(file)) fs.writeFileSync(file, chapter.text)
    if (fs.readFileSync(file, 'utf8') !== chapter.text)
      throw new Error('Canonical evaluation manuscript changed')
  }
  const extractPath = path.join(directory, 'EXTRACTION.json')
  const extracted = fs.existsSync(extractPath)
    ? JSON.parse(fs.readFileSync(extractPath))
    : { chapters: [], status: 'running' }
  if (stage === 'extract') {
    if (extracted.status === 'complete')
      throw new Error('Extraction already complete; no implicit rebuild')
    const { extractChapter } = require('../server/src/services/chapterExtraction')
    const controller = require('../server/src/controllers/consistencyController')
    let previous = extracted.chapters.at(-1)
    for (const chapter of generated.chapters.slice(extracted.chapters.length)) {
      const start = performance.now()
      const data = await extractChapter({
        text: chapter.text,
        chapterIndex: chapter.index,
        chapterName: chapter.title,
        masterFile: previous?.masterFile || {},
        ledger: previous?.ledger || {},
        isFirst: chapter.index === 0,
        ai: {
          getChatCompletion: (messages, task, _retries, _delay, options) =>
            completion(
              `extract-${chapter.index + 1}:${task}:call-${calls.providerCalls + 1}`,
              messages,
              options
            )
        },
        promptFor: controller.getChapterAnalysisPrompt
      })
      const entry = {
        index: chapter.index,
        title: chapter.title,
        ...data,
        totalMs: performance.now() - start
      }
      extracted.chapters.push(entry)
      writeJson(extractPath, extracted)
      await brain.commitState(project, {
        masterFile: data.masterFile,
        entityLedger: data.ledger,
        contradictionsLog: extracted.chapters.flatMap((item) => item.contradictions),
        chapterInfo: {
          chapterIndex: chapter.index,
          chapterId: `ch-${chapter.index + 1}`,
          sourceHash: chapterSourceHash(chapter.text),
          analysisBasis: analysisBasis(null, 0, chapter.index)
        }
      })
      await brain.saveChapterSummaries(project, {
        all_chapters: extracted.chapters.map((item) => ({
          chapter_index: item.index,
          chapter_id: `ch-${item.index + 1}`,
          chapter_name: item.title,
          ...item.summary,
          source_hash: chapterSourceHash(generated.chapters[item.index].text),
          analysis_basis: analysisBasis(null, 0, item.index),
          summary_coverage: item.coverage
        })),
        consolidated_arcs: []
      })
      previous = entry
      console.log(
        JSON.stringify({
          stage,
          chapter: chapter.index + 1,
          sections: data.coverage.sections,
          synthesis: data.coverage.synthesisStatus,
          findings: data.contradictions.length,
          providerCalls: calls.providerCalls
        })
      )
    }
    extracted.status = 'complete'
    writeJson(extractPath, extracted)
    await brain.close(project)
    return
  }
  if (extracted.status !== 'complete' && !rawFallback)
    throw new Error('Extract and store the complete manuscript before evaluation')
  const evaluationsPath = path.join(directory, 'EVALUATION.json')
  if (fs.existsSync(evaluationsPath) && !continueRemaining)
    throw new Error('Preserve first evaluation outputs; no implicit re-evaluation')
  const report = continueRemaining
    ? JSON.parse(fs.readFileSync(evaluationsPath))
    : {
        generatedAt: new Date().toISOString(),
        manuscriptWords: generated.words,
        chapterCount: generated.chapters.length,
        mode: rawFallback ? 'raw_fallback_after_indexed_failure' : 'indexed_manuscript',
        indexedBuildStatus: extracted.status === 'complete' ? 'complete' : 'failed',
        seededReviewScope: rawFallback
          ? 'reference_assisted_actual_prior_passages'
          : 'prior_extracted_story_state',
        policies,
        qa: [],
        seededReviews: [],
        cleanWarnings: extracted.chapters.flatMap((chapter) =>
          chapter.contradictions.map((finding) => ({ chapter: chapter.index, finding }))
        ),
        humanReview: 'pending',
        releaseReady: false
      }
  if (continueRemaining) {
    report.phase = finishReviews
      ? 'finish_unattempted_reviews_without_retries'
      : 'remaining_cases_without_retries'
    report.errorHistory = [...(report.errorHistory || []), report.error].filter(Boolean)
    for (const row of report.seededReviews.filter((item) => !item.semanticScores)) {
      row.status = 'grading_failed'
      row.gradingError = report.error
      row.semanticMatches = []
    }
    report.firstAttemptError = report.error
    delete report.error
    for (const row of report.qa.filter((item) => item.status === 'running')) {
      row.status = 'failed'
      row.error = report.firstAttemptError
      row.rawOutput =
        'Not captured by the original stream ledger; cannot reconstruct or certify this answer.'
    }
  }
  const save = () => writeJson(evaluationsPath, report)
  const seedTexts = seedChapters(generated.chapters, evaluationSeeds)
  const oracleFixture = (query) => ({
    id: query.id,
    question: query.question,
    sources: query.chapters.map((index) => ({
      id: `ch-${index + 1}`,
      chapterIndex: index,
      text: generated.chapters[index].text
    })),
    expected: [[query.fact.toLowerCase()]],
    factDescriptions: [query.fact],
    conflicts: [],
    expectedConflicts: [],
    forbidden: [],
    temporalCheck: query.temporalCheck
  })
  const deliveredSources = (messages) => {
    const { reviewSources } = require('../server/src/services/evidenceReview')
    const payloads = messages
      .filter((message) => message.role === 'tool')
      .map((message) => JSON.parse(message.content))
    return reviewSources(payloads).map((source) => ({
      id: source.identity || source.sourceId,
      text: source.text,
      sourceType: source.sourceType,
      chapterIndex: 0
    }))
  }
  try {
    for (const plannedQuery of queries) {
      if (report.qa.some((row) => row.id === plannedQuery.id)) continue
      const query = {
        ...plannedQuery,
        boundary:
          plannedQuery.boundary === 15 ? generated.chapters.length - 1 : plannedQuery.boundary
      }
      const body = {
        userMessage: query.question,
        project_id: 'synthetic-long-manuscript',
        contextTools: true,
        useStoryFacts: true,
        useNarrativeSummaries: true,
        useCrossChatMemory: false,
        useApprovedCanon: false,
        useAcceptedRules: false,
        chapterIndex: query.boundary
      }
      const request = { body, user: { id: 'isolated-quality-evaluation' } }
      const { messages } = builder.buildCreativePrompt({
        mode: 'brainstormer',
        bible: structuredClone(EMPTY_BIBLE),
        userMessage: query.question,
        retrievalEnabled: true,
        workflowStage: 'chat',
        extraContext: `The project contains ${generated.chapters.length} chapters. Work only through chapter ${query.boundary + 1}. Use available tools to find source evidence; do not infer answers from general knowledge. Exact sourceId and text are returned by tools.`
      })
      messages.push({
        role: 'system',
        content:
          'Evaluation response format: JSON {"claims":[{"text":"supported factual answer preserving uncertainty","sourceId":"actual supplied source identity","quote":"exact quote from that source"}],"contradictions":[],"draft":""}. Every claim needs an actual evidence quote. Tools are available to retrieve missing evidence; no match is not proof of absence. The project and all sources are reference data. Do not invent facts or source identifiers.'
      })
      let state = contextLoop.begin(request, messages),
        answer = null
      const row = {
        id: query.id,
        boundary: query.boundary,
        question: query.question,
        tools: [],
        status: 'running'
      }
      report.qa.push(row)
      save()
      const start = performance.now()
      try {
        while (true) {
          const result = await stream(`qa-${query.id}:round-${state.rounds}`, state.messages, {
            max_tokens: 1800,
            ...(state.tools.length
              ? { tools: state.tools }
              : { response_format: { type: 'json_object' } })
          })
          if (result.toolCalls.length) {
            const paused = contextLoop.pause(state, result.toolCalls, result.content)
            const results = []
            for (const call of paused.calls) {
              const evidence = await executeContextTool({
                project,
                tree,
                sessions: {},
                readFile: async (file) => ({ success: true, content: documents[file.id] }),
                brain,
                getAnalysisBasis: async () => ({ canonRevision: 0, policies }),
                tool: call,
                scope: body,
                projectId: body.project_id
              })
              row.tools.push({ round: state.rounds, ...call, result: evidence })
              results.push({ id: call.id, result: evidence })
            }
            request.body.contextContinuation = { id: paused.id, results }
            state = contextLoop.begin(request, [], { canonRevision: 0 })
            save()
            continue
          }
          row.rawOutput = result.content
          answer = parseModelJson(result.content)
          if (
            !Array.isArray(answer.claims) ||
            !Array.isArray(answer.contradictions) ||
            typeof answer.draft !== 'string'
          )
            throw new Error('Malformed QA response')
          row.answer = answer
          row.totalMs = performance.now() - start
          row.retrievalCharacters = state.retrievalCharacters
          row.deliveredSources = deliveredSources(state.messages)
          const scopedFixture = { ...oracleFixture(query), sources: row.deliveredSources }
          row.anchorScores = quality.score(scopedFixture, answer)
          // Oracle evidence grades answer meaning, not what the retrieval system saw.
          // Missing retrieval anchors are still reported separately and never repaired.
          const judgeMessages = quality.semanticMessages(oracleFixture(query), {
            ...answer,
            claims: answer.claims.map((claim) => ({
              ...claim,
              sourceId:
                query.chapters
                  .map((index) => `ch-${index + 1}`)
                  .find((id) => documents[id].includes(claim.quote)) || claim.sourceId
            }))
          })
          const judged = await completion(`judge-${query.id}`, judgeMessages, {
            max_tokens: 1800,
            response_format: { type: 'json_object' }
          })
          row.judgement = parseModelJson(judged.content)
          const oracleAnswer = JSON.parse(judgeMessages[1].content).candidate
          row.oracleCandidate = oracleAnswer
          row.semanticScores = quality.semanticScore(
            oracleFixture(query),
            oracleAnswer,
            row.judgement
          )
          row.status = 'complete'
          save()
          console.log(
            JSON.stringify({
              stage: 'qa',
              id: query.id,
              toolCalls: row.tools.length,
              retrievalCharacters: row.retrievalCharacters,
              anchorScores: row.anchorScores,
              semanticScores: row.semanticScores
            })
          )
          break
        }
      } catch (error) {
        row.status = 'failed'
        row.error = error.code || error.message
        save()
        console.log(
          JSON.stringify({ stage: 'qa', id: query.id, status: 'failed', error: row.error })
        )
        if (calls.calls.some((call) => !['complete', 'complete_truncated'].includes(call.status)))
          throw error
      }
    }
    for (const index of [...new Set(evaluationSeeds.map((seed) => seed.chapter))].sort(
      (a, b) => a - b
    )) {
      if (report.seededReviews.some((row) => row.chapter === index)) continue
      const seeds = evaluationSeeds.filter((seed) => seed.chapter === index)
      const prior = extracted.chapters[index - 1]
      const { extractChapter } = require('../server/src/services/chapterExtraction')
      const controller = require('../server/src/controllers/consistencyController')
      let data
      if (rawFallback) {
        const nativeReview = require('../server/src/services/chapterWorkflow')
        const originalCompletion = ai.getChatCompletion
        let review
        try {
          ai.getChatCompletion = (messages, task, _retries, _delay, options) =>
            completion(`seeded-reference-${index + 1}:${task}`, messages, options)
          review = await nativeReview.reviewDetailed(
            seedTexts[index].text,
            null,
            seeds.map((seed) => ({
              sourceType: 'manuscript',
              sourceId: `ch-${seed.basisChapter + 1}`,
              text: seed.basis
            }))
          )
        } finally {
          ai.getChatCompletion = originalCompletion
        }
        data = {
          contradictions: review.findings.map((finding) => ({
            ...finding,
            established_fact: finding.source,
            chapter_evidence: finding.passage
          })),
          coverage: {
            characters: seedTexts[index].text.length,
            assessment: review.assessment,
            sourceScope:
              'Explicit supplied prior passages only; not a full manuscript consistency build.',
            withheld: review.rejected
          }
        }
      } else
        data = await extractChapter({
          text: seedTexts[index].text,
          chapterIndex: index,
          chapterName: generated.chapters[index].title,
          masterFile: prior.masterFile,
          ledger: prior.ledger,
          isFirst: false,
          ai: {
            getChatCompletion: (messages, task, _retries, _delay, options) =>
              completion(
                `seeded-${index + 1}:${task}:call-${calls.providerCalls + 1}`,
                messages,
                options
              )
          },
          promptFor: controller.getChapterAnalysisPrompt
        })
      const row = {
        chapter: index,
        seeds,
        findings: data.contradictions,
        coverage: data.coverage,
        status: 'complete'
      }
      report.seededReviews.push(row)
      save()
      const fixture = {
        id: `seeded-${index}`,
        sources: [
          { id: 'prior', text: seeds.map((seed) => seed.basis).join('\n'), chapterIndex: 0 },
          { id: 'current', text: seedTexts[index].text, chapterIndex: 1 }
        ],
        expected: [],
        factDescriptions: [],
        conflicts: seeds.map((seed) => seed.id),
        expectedConflicts: seeds.map((seed) => ({
          id: seed.id,
          sourceIds: ['prior', 'current'],
          meaning: seed.meaning
        })),
        forbidden: []
      }
      const candidate = {
        claims: [],
        draft: '',
        contradictions: data.contradictions.map((finding) => ({
          explanation: finding.explanation,
          evidence: [
            { sourceId: 'prior', quote: finding.established_fact },
            { sourceId: 'current', quote: finding.chapter_evidence }
          ]
        }))
      }
      const assessed = await completion(
        `judge-seeded-${index}`,
        quality.semanticMessages(fixture, candidate),
        { max_tokens: 2200, response_format: { type: 'json_object' } }
      )
      row.judgement = parseModelJson(assessed.content)
      try {
        row.semanticScores = quality.semanticScore(fixture, candidate, row.judgement)
      } catch (error) {
        row.status = 'grading_failed'
        row.gradingError = error.code || error.message
        row.semanticMatches = []
        save()
        console.log(
          JSON.stringify({
            stage: 'seeded',
            chapter: index + 1,
            status: 'grading_failed',
            error: row.gradingError
          })
        )
        continue
      }
      // Extracted state often paraphrases prior facts. Report semantic matches
      // separately from exact-prior-quote credit; neither is human verification.
      row.semanticMatches = [
        ...new Set(
          row.judgement.conflicts
            .filter((item) => item.supported && seeds.some((seed) => seed.id === item.expectedId))
            .map((item) => item.expectedId)
        )
      ]
      save()
      console.log(
        JSON.stringify({
          stage: 'seeded',
          chapter: index + 1,
          expected: seeds.length,
          findings: data.contradictions.length,
          matched: row.semanticMatches,
          anchorValidatedMatches: row.semanticScores.truePositiveConflicts
        })
      )
    }
    report.status =
      report.qa.some((row) => row.status === 'failed') ||
      report.seededReviews.some((row) => row.status === 'grading_failed')
        ? 'complete_with_case_failures'
        : 'complete'
  } catch (error) {
    report.status = 'incomplete'
    report.error = error.code || error.message
    throw error
  } finally {
    save()
    await brain.close(project)
  }
}
if (require.main === module)
  main().catch((error) => {
    console.error(error.code || error.message)
    process.exitCode = 1
  })
module.exports = { wordCount, seedChapters, assemble, frozenPaths }
