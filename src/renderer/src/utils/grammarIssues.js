import { buildOffsetMap } from './pmOffsetMap.js'

// Keep sidebar labels, underline colors and ignore identities consistent.
const STYLE_TYPES = new Set(['style', 'spacing', 'punctuation'])
export const grammarSidebarType = (issue) =>
  issue.optional || STYLE_TYPES.has(issue.type) ? 'style' : 'grammar'

export function grammarContext(text, from, to) {
  return {
    before: text
      .slice(Math.max(0, from - 30), from)
      .split('\n')
      .pop(),
    after: text.slice(to, to + 30).split('\n')[0]
  }
}

export function isGrammarIgnored(issue, text, once, all) {
  const context = grammarContext(text, issue.from, issue.to)
  // Honor existing saved ignores as well as the new individual rule identities.
  return [issue.ruleId, issue.category || issue.type || null].some(
    (id) =>
      all.has(`${id}|${issue.match}`) ||
      once.has(`${id}|${issue.match}|${context.before}|${context.after}`)
  )
}

export function normalisePluginIssues(rawIssues, doc) {
  const { text, map, length } = buildOffsetMap(doc, '\n')
  const reverse = new Map()
  for (let i = 0; i < length; i++) reverse.set(map[i], i)
  const issues = rawIssues.flatMap((issue) => {
    const start = reverse.get(issue.pmFrom)
    // End is exclusive. Looking up the final character also handles the end
    // of a paragraph/document, which has no character at pmTo.
    const last = reverse.get(issue.pmTo - 1)
    if (start === undefined || last === undefined) return []
    const end = last + 1
    if (text.slice(start, end) !== issue.match) return []
    return [
      {
        ...issue,
        start,
        end,
        actual: issue.match,
        expected: typeof issue.suggestion === 'string' ? [issue.suggestion] : [],
        type: grammarSidebarType(issue),
        source: issue.category || issue.type,
        ruleId: issue.ruleId || issue.category || issue.type,
        context: grammarContext(text, start, end)
      }
    ]
  })
  return { issues, fullText: text }
}
