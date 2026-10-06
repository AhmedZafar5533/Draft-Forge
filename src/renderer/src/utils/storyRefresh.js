import { runStoryAnalysis } from './storyAnalysis.js'

export async function refreshStoryContext({ projectPath, files, api, request, signal, onProgress = () => {} }) {
  const current = await api.consistency.readSummaries(projectPath)
  if (current.coverage?.complete && current.ruleCoverage?.complete !== false) return { unchanged: true }
  const indices = [current.coverage?.firstInvalidIndex, current.ruleCoverage?.firstInvalidIndex].filter(Number.isInteger)
  return runStoryAnalysis({ projectPath, files, api, request, signal, onProgress,
    startIndex: indices.length ? Math.min(...indices) : 0, buildContext: true })
}
