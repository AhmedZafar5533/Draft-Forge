import { extractPlainText } from './textUtils.js'

// User-started checks review the foundation before publishing continuity findings.
// Opening discovery commits only its rules; no analysis job stays open during review.
export async function runReviewedStoryAnalysis(options) {
  const { api, projectPath, signal, reviewInitialRules, files, onRulesLoaded = () => {} } = options
  if (signal?.aborted) throw new Error('Analysis stopped')
  if (!files.length) throw new Error('Add a manuscript chapter before checking consistency.')
  if (!api.rules?.read || !api.rules?.decide)
    throw new Error('Story rule review is unavailable. Restart the app and retry.')
  let registry = await api.rules.read(projectPath)
  // A saved disabled registry is an author preference. Only initialize a new one.
  if (!registry.enabled && registry.revision === 0)
    registry = await api.rules.decide(projectPath, registry.revision, {
      type: 'settings',
      enabled: true,
      automatic: false
    })
  onRulesLoaded(registry)
  if (registry.enabled && !registry.setupComplete) {
    if (typeof reviewInitialRules !== 'function')
      throw new Error('Review the initial story rules before running this check.')
    await reviewInitialRules({ registry, projectPath, signal })
    if (signal?.aborted) throw new Error('Analysis stopped')
    registry = await api.rules.read(projectPath)
    if (registry.enabled && !registry.setupComplete)
      throw new Error('Finish initial rule review before running this check.')
  }
  if (signal?.aborted) throw new Error('Analysis stopped')
  return runStoryAnalysis(options)
}

// Both user-started checks and background refreshes use this transaction.
export async function runStoryAnalysis({
  projectPath,
  files,
  api,
  request,
  signal,
  startIndex = 0,
  buildContext = true,
  setupCount = 0,
  onProgress = () => {},
  onChapter = () => {},
  onBegin = () => {}
}) {
  if (signal?.aborted) throw new Error('Analysis stopped')
  let job
  const requestId = crypto.randomUUID()
  const cancelBegin = () => {
    void Promise.resolve(api.rules?.cancel?.(projectPath, requestId)).catch(() => {})
  }
  signal?.addEventListener('abort', cancelBegin, { once: true })
  try {
    job = await api.consistency.beginAnalysis(projectPath, startIndex, {
      resume: buildContext && !setupCount,
      setupCount,
      requestId
    })
  } catch (err) {
    if (err.message?.includes('already running') && !signal?.aborted) {
      await new Promise((r) => setTimeout(r, 600))
      if (signal?.aborted) throw new Error('Analysis stopped')
      job = await api.consistency.beginAnalysis(projectPath, startIndex, {
        resume: buildContext && !setupCount,
        setupCount,
        requestId
      })
    } else {
      throw err
    }
  } finally {
    signal?.removeEventListener('abort', cancelBegin)
  }
  let report = null
  const ruleDiscoveryIssues = []
  const end = setupCount ? Math.min(setupCount, files.length) : files.length
  try {
    if (signal?.aborted) throw new Error('Analysis stopped')
    onBegin(job)
    for (let index = job.startIndex; index < end; index++) {
      if (signal?.aborted) throw new Error('Analysis stopped')
      const file = files[index]
      onProgress({ current: index + 1, total: end, chapter: file.name })
      onChapter({ id: file.id, name: file.name, status: 'processing', startedAt: Date.now() })
      try {
        const source = await api.file.read(file.id)
        if (!source.success) throw new Error(source.error || 'Could not read chapter')
        const [state, summaries, rules] = await Promise.all([
          api.consistency.readState(job.path),
          api.consistency.readSummaries(job.path),
          api.rules?.read(job.path)
        ])
        const continuityEvidence =
          index > 0 && api.consistency.readEvidence
            ? await api.consistency
                .readEvidence(
                  job.path,
                  index - 1,
                  source.plainText ?? extractPlainText(source.content).trim()
                )
                .catch(() => ({ sources: [], status: 'unavailable', complete: false }))
            : {
                sources: [],
                status: index === 0 ? 'not_needed' : 'unavailable',
                complete: index === 0
              }
        const cachedExtraction = api.rules?.cache
          ? await api.rules.cache(job.path, file.id, source.sourceHash)
          : null
        const response = await request('/consistency/extract', {
          signal,
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            project_id: job.manifestId,
            expectedCanonRevision: job.canonRevision,
            jobId: job.id,
            registryRevision: rules?.revision,
            ruleRegistry: rules?.enabled
              ? { ...rules, history: [], operations: [], coverage: {}, canonRules: [] }
              : undefined,
            cachedExtraction,
            continuityEvidence,
            chapterIndex: index,
            chapterName: file.name,
            chapterId: file.id,
            chapterSourceHash: source.sourceHash,
            chapterContent: source.plainText ?? extractPlainText(source.content).trim(),
            buildContext: buildContext || !!setupCount,
            isFirst: index === 0,
            isLast: index === end - 1,
            masterFile: state.masterFile,
            entityLedger: state.entityLedger,
            contradictionsLog: state.contradictionsLog,
            chapterSummaries: summaries
          })
        })
        const data = await response.json()
        if (signal?.aborted) throw new Error('Analysis stopped')
        if (data.extractionCache && api.rules?.cache)
          await api.rules.cache(job.path, file.id, source.sourceHash, data.extractionCache)
        if (!response.ok) throw new Error(data.error || 'Analysis unavailable')
        if (data.coverage?.ruleDiscoveryComplete === false) {
          ruleDiscoveryIssues.push({
            chapterId: file.id,
            chapterName: file.name,
            withheld: data.coverage.withheldRuleCandidates || 0
          })
        }
        if (data.ruleEvaluation) await api.rules.stage(job.path, data.ruleEvaluation, file.id)
        await api.consistency.writeState(job.path, {
          masterFile: data.masterFile,
          entityLedger: data.entityLedger,
          contradictionsLog: data.contradictionsLog,
          chapterInfo: {
            chapterIndex: index,
            chapterName: file.name,
            chapterId: file.id,
            sourceHash: source.sourceHash,
            analysisBasis: data.chapterSummaries?.all_chapters?.find(
              (chapter) => chapter.chapter_index === index
            )?.analysis_basis
          }
        })
        await api.consistency.writeSummaries(job.path, data.chapterSummaries)
        if (api.consistency.writeExtraction)
          await api.consistency.writeExtraction(
            job.path,
            `ch_${String(index + 1).padStart(2, '0')}_extraction.json`,
            data.result
          )
        if (data.report) {
          report = data.report
          await api.consistency.writeReport(job.path, report)
        }
        onChapter({
          id: file.id,
          name: file.name,
          status: 'done',
          result: data.result,
          summarySynthesisStatus: data.summaryCoverage?.synthesisStatus,
          continuityReviewStatus:
            data.coverage?.findingsComplete === false ? 'partial' : 'complete',
          continuityReviewIssues: data.coverage?.issues || [],
          ruleDiscoveryIncomplete: data.coverage?.ruleDiscoveryComplete === false,
          withheldRuleCandidates: data.coverage?.withheldRuleCandidates || 0
        })
      } catch (error) {
        onChapter({ id: file.id, name: file.name, status: 'error', result: error.message })
        throw error
      }
    }
    if (signal?.aborted) throw new Error('Analysis stopped')
    const finished = await api.consistency.finishAnalysis(job.id, true, {
      keepProgress: buildContext && !setupCount
    })
    job = null
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('story-rules-updated'))
    return { ...finished, report, ruleDiscoveryIssues }
  } finally {
    if (job)
      await api.consistency
        .finishAnalysis(job.id, false, { keepProgress: buildContext && !setupCount })
        .catch(() => {})
  }
}
