import { terms } from '../../../shared/aiContext.js'

export function chapterContextIndex(files, query, chapterIndex = null) {
  const permitted = files.filter((_, index) => chapterIndex === null || index <= chapterIndex)
  const explicit = new Set(
    [...query.matchAll(/\b(?:chapter|ch\.?)[\s#]*(\d+)\b/gi)].map((match) => Number(match[1]) - 1)
  )
  const wanted = terms(query)
  const selected = permitted
    .map((file, index) => ({
      fileId: file.id,
      title: String(file.name || '').slice(0, 100),
      chapter: index + 1,
      relevant:
        explicit.has(index) ||
        terms(file.name).some((word) => wanted.includes(word)) ||
        index === permitted.length - 1
    }))
    .filter((file) => file.relevant)
    .slice(-6)
    .map(({ relevant: _relevant, ...file }) => file)
  return {
    catalog: selected,
    totalChapters: permitted.length,
    chapterIndex,
    note: 'Chapter identifiers only; manuscript text and story state are available through retrieval tools.'
  }
}
