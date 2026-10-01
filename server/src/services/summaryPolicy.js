const BATCH_SIZE = 5
const RECENT_MINIMUM = 3

function recentChapters(summaries) {
  const lastCovered = Math.max(
    0,
    ...(summaries.consolidated_arcs || [])
      .filter((arc) => !arc.stale)
      .map((arc) => arc.end_chapter || 0)
  )
  return (summaries.all_chapters || [])
    .filter((chapter) => !chapter.stale && chapter.chapter_index + 1 > lastCovered)
    .sort((a, b) => a.chapter_index - b.chapter_index)
}

function selectOlderChapters(summaries, query, limit = 2) {
  const chapters = (summaries.all_chapters || []).filter((chapter) => !chapter.stale)
  const explicit = new Set(
    [...query.matchAll(/\b(?:chapter|ch\.?)[\s#]*(\d+)\b/gi)].map((match) => Number(match[1]) - 1)
  )
  const terms = [
    ...new Set(
      (query.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(
        (word) =>
          word.length >= 4 &&
          ![
            'chapter',
            'about',
            'what',
            'when',
            'where',
            'this',
            'that',
            'with',
            'from',
            'does',
            'story',
            'summary',
            'summarize'
          ].includes(word)
      )
    )
  ]
  return chapters
    .map((chapter) => {
      const words = new Set(
        `${chapter.title || ''} ${chapter.summary || ''} ${(chapter.key_events || []).join(' ')}`
          .toLowerCase()
          .match(/[\p{L}\p{N}]+/gu) || []
      )
      return {
        chapter,
        score: explicit.has(chapter.chapter_index)
          ? 1000
          : terms.reduce((sum, word) => sum + Number(words.has(word)), 0)
      }
    })
    .filter((entry) => entry.score >= 2 || explicit.has(entry.chapter.chapter_index))
    .sort((a, b) => b.score - a.score || b.chapter.chapter_index - a.chapter.chapter_index)
    .slice(0, limit)
    .map((entry) => entry.chapter)
}

module.exports = { BATCH_SIZE, RECENT_MINIMUM, recentChapters, selectOlderChapters }
