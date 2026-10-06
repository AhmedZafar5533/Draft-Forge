import { extractPlainText } from './textUtils.js'

// User-started checks review the foundation before publishing continuity findings.
// Opening discovery commits only its rules; no analysis job stays open during review.
export async function runReviewedStoryAnalysis(options) {
  const { api, projectPath, signal, reviewInitialRules, files } = options
  if (signal?.aborted) throw new Error('Analysis stopped')
  if (!files.length) throw new Error('Add a manuscript chapter before checking consistency.')
  if (!api.rules?.read || !api.rules?.decide)
    throw new Error('Story rule review is unavailable. Restart the app and retry.')
  let registry = await api.rules.read(projectPath)
  // A saved disabled registry is an author preference. Only initialize a new one.
  if (!registry.enabled && registry.revision === 0)
    registry = await api.rules.decide(projectPath, registry.revision, {
      type: 'settings',
      enabled: true
    })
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
  let job = await api.consistency.beginAnalysis(projectPath, startIndex, {
    resume: buildContext && !setupCount,
    setupCount
  })
  let report = null
  const end = setupCount ? Math.min(setupCount, files.length) : files.length
  onBegin(job)
  try {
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
        const cachedExtraction =
          rules?.enabled && api.rules?.cache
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
        if (!response.ok) throw new Error(data.error || 'Analysis unavailable')
        if (signal?.aborted) throw new Error('Analysis stopped')
        if (data.extractionCache && api.rules?.cache)
          await api.rules.cache(job.path, file.id, source.sourceHash, data.extractionCache)
        if (data.ruleEvaluation) await api.rules.stage(job.path, data.ruleEvaluation, file.id)
        await api.consistency.writeState(job.path, {
          masterFile: data.masterFile,
          entityLedger: data.entityLedger,
          contradictionsLog: data.contradictionsLog,
          chapterInfo: { chapterIndex: index, chapterName: file.name, chapterId: file.id }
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
        onChapter({ id: file.id, name: file.name, status: 'done', result: data.result })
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
    return { ...finished, report }
  } finally {
    if (job)
      await api.consistency
        .finishAnalysis(job.id, false, { keepProgress: buildContext && !setupCount })
        .catch(() => {})
  }
}
