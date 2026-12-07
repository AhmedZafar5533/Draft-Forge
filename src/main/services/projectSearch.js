import { extractPlainText } from '../../renderer/src/utils/textUtils.js'

export async function searchProjectFiles({ projectPath, tree, query, read }) {
  if (typeof query !== 'string' || !query)
    return { results: [], coverage: { complete: true, unavailable: [], searched: 0 } }
  const files = Object.entries(tree || {}).filter(([, item]) =>
    ['file', 'note'].includes(item.type)
  )
  const results = new Array(files.length),
    unavailable = []
  let next = 0,
    searched = 0
  const lowerQuery = query.toLowerCase()
  const worker = async () => {
    while (next < files.length) {
      const index = next++,
        [id, item] = files[index]
      try {
        const response = await read(projectPath, item)
        if (response?.success !== true) throw Error(response?.error || 'Document could not be read')
        const text = extractPlainText(response.content),
          lower = text.toLowerCase(),
          matches = []
        let offset = lower.indexOf(lowerQuery)
        while (offset >= 0) {
          matches.push({
            index: offset,
            snippet:
              '...' +
              text.slice(Math.max(0, offset - 20), offset + query.length + 20).replace(/\n/g, ' ') +
              '...'
          })
          offset = lower.indexOf(lowerQuery, offset + 1)
        }
        searched++
        if (matches.length)
          results[index] = { fileId: id, name: item.name, path: item.path, matches }
      } catch (error) {
        unavailable.push({ fileId: id, name: item.name, error: error.message })
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, files.length) }, worker))
  return {
    results: results.filter(Boolean),
    coverage: { complete: unavailable.length === 0, searched, unavailable }
  }
}
