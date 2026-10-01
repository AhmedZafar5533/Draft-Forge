import { createHash } from 'node:crypto'
import { extractPlainText } from '../../renderer/src/utils/textUtils.js'

export function chapterSourceHash(content) {
  return createHash('sha256').update(extractPlainText(content).trim()).digest('hex')
}

export async function inspectStoryContext(summaries, chapters, readChapter) {
  const stored = new Map(
    (summaries.all_chapters || []).map((chapter) => [chapter.chapter_index, chapter])
  )
  const checked = []
  for (let offset = 0; offset < chapters.length; offset += 4) {
    checked.push(
      ...(await Promise.all(
        chapters.slice(offset, offset + 4).map(async (file, batchIndex) => {
          const index = offset + batchIndex
          const summary = stored.get(index)
          if (!summary) return { index, missing: true }
          try {
            const result = await readChapter(file)
            if (!result.success) throw new Error(result.error || 'Unreadable chapter')
            const hash = chapterSourceHash(result.content)
            const identityMatches = summary.chapter_id
              ? summary.chapter_id === file.id
              : summary.chapter_name === file.name
            return {
              index,
              stale: !identityMatches || !summary.source_hash || summary.source_hash !== hash
            }
          } catch {
            return { index, stale: true }
          }
        })
      ))
    )
  }
  const firstInvalid = checked.find((chapter) => chapter.stale || chapter.missing)?.index ?? null
  const all_chapters = (summaries.all_chapters || []).map((chapter) => ({
    ...chapter,
    stale:
      chapter.chapter_index >= chapters.length ||
      (firstInvalid !== null && chapter.chapter_index >= firstInvalid)
  }))
  const consolidated_arcs = (summaries.consolidated_arcs || []).map((arc) => ({
    ...arc,
    stale:
      arc.end_chapter > chapters.length || (firstInvalid !== null && arc.end_chapter > firstInvalid)
  }))
  const lastCovered = Math.max(
    0,
    ...consolidated_arcs.filter((arc) => !arc.stale).map((arc) => arc.end_chapter)
  )
  const recent_chapters = all_chapters.filter(
    (chapter) => !chapter.stale && chapter.chapter_index + 1 > lastCovered
  )
  const ready = all_chapters.filter((chapter) => !chapter.stale).length
  const missing = checked.filter((chapter) => chapter.missing).length
  return {
    ...summaries,
    all_chapters,
    consolidated_arcs,
    recent_chapters,
    coverage: {
      total: chapters.length,
      ready,
      missing,
      stale: all_chapters.filter((chapter) => chapter.stale).length,
      firstInvalidIndex: firstInvalid,
      complete: ready === chapters.length && chapters.length > 0
    }
  }
}
