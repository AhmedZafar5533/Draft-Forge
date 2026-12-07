export function memoryPreferences(session = {}) {
  const legacy = session.isMemoryEnabled !== false
  return {
    useStoryFacts: session.useStoryFacts ?? legacy,
    useNarrativeSummaries: session.useNarrativeSummaries ?? legacy
  }
}

export function scopeSummaries(summaries, chapterIndex = null) {
  const end = chapterIndex === null ? Infinity : chapterIndex
  const all_chapters = (summaries.all_chapters || []).filter(
    (chapter) =>
      Number.isInteger(chapter.chapter_index) &&
      chapter.chapter_index >= 0 &&
      chapter.chapter_index <= end
  )
  const consolidated_arcs = (summaries.consolidated_arcs || []).filter(
    (arc) =>
      Number.isInteger(arc.start_chapter) &&
      Number.isInteger(arc.end_chapter) &&
      arc.start_chapter >= 1 &&
      arc.end_chapter >= arc.start_chapter &&
      arc.end_chapter <= end + 1
  )
  const covered = Math.max(
    0,
    ...consolidated_arcs.filter((arc) => !arc.stale).map((arc) => arc.end_chapter)
  )
  return {
    ...summaries,
    all_chapters,
    consolidated_arcs,
    recent_chapters: all_chapters.filter(
      (chapter) => !chapter.stale && chapter.chapter_index + 1 > covered
    )
  }
}

export async function retrieveChapterPassages(summaries, files, query, readContent) {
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
  const recent = new Set((summaries.recent_chapters || []).map((chapter) => chapter.chapter_index))
  const relevant = (summaries.all_chapters || [])
    .filter(
      (chapter) =>
        !chapter.stale &&
        (!recent.has(chapter.chapter_index) || explicit.has(chapter.chapter_index))
    )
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
          : terms.filter((term) => words.has(term)).length
      }
    })
    .filter((entry) => entry.score >= 2)
    .sort((a, b) => b.score - a.score || b.chapter.chapter_index - a.chapter.chapter_index)
    .slice(0, 2)
  const passages = []
  for (const { chapter } of relevant) {
    const file = files[chapter.chapter_index]
    if (!file) continue
    const text = await readContent(file)
    if (!text) continue
    const lower = text.toLowerCase()
    const positions = terms.map((term) => lower.indexOf(term)).filter((position) => position >= 0)
    const start = Math.max(0, (positions.length ? Math.min(...positions) : 0) - 300)
    const excerpt = text.slice(start, start + 2000)
    passages.push({
      chapter_index: chapter.chapter_index,
      chapter_name: file.name,
      excerpt,
      truncated: start > 0 || start + excerpt.length < text.length
    })
  }
  return passages
}
