import { runStoryAnalysis } from './storyAnalysis.js'

export async function refreshStoryContext({
  projectPath,
  files,
  api,
  request,
  signal,
  maxChapters = Infinity,
  onProgress = () => {}
}) {
  const current = await api.consistency.readSummaries(projectPath)
  if (signal?.aborted) throw new Error('Analysis stopped')
  if (current.coverage?.unavailable || current.ruleCoverage?.unavailable) {
    return {
      deferred: true,
      reason:
        'Story context could not be verified with the service. Reconnect and retry; your saved context is preserved.'
    }
  }
  if (
    current.coverage?.complete &&
    current.ruleCoverage?.complete !== false &&
    !Number.isInteger(current.coverage?.firstSynthesisRetryIndex)
  )
    return { unchanged: true }
  const indices = [
    current.coverage?.firstInvalidIndex,
    current.coverage?.firstSynthesisRetryIndex,
    current.ruleCoverage?.firstInvalidIndex
  ].filter(Number.isInteger)
  const startIndex = indices.length ? Math.min(...indices) : 0
  const chapters = Math.max(0, files.length - startIndex)
  if (chapters > maxChapters)
    return {
      deferred: true,
      chapters,
      reason: `Refreshing story context requires ${chapters} chapters; the automatic limit is ${maxChapters}. Start it manually or raise the limit.`
    }
  return runStoryAnalysis({
    projectPath,
    files,
    api,
    request,
    signal,
    onProgress,
    startIndex,
    buildContext: true
  })
}
