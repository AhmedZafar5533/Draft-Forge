// Shared policy: memories describe their source and approval, never implicit canon.
export const MEMORY_STATUSES = ['proposed', 'approved', 'established', 'rejected', 'superseded']
export const MEMORY_KINDS = ['preference', 'decision', 'question', 'style', 'fact']

export function terms(text = '') {
  const ignored = new Set(
    'the and that this with from chapter story about what when where would could please write outline remember previous'.split(
      ' '
    )
  )
  return [
    ...new Set(
      (
        String(text)
          .toLowerCase()
          .match(/[\p{L}\p{N}]+/gu) || []
      ).filter((w) => w.length > 2 && !ignored.has(w))
    )
  ]
}

export function rankRecords(records, query, limit = 6, semantic = null) {
  const words = terms(query)
  if (!words.length && !semantic?.queryVector) return []
  const frequencies = new Map(
    words.map((word) => [word, records.filter((r) => terms(r.text).includes(word)).length])
  )
  return records
    .map((record) => {
      const tokens = terms(record.text)
      const title = terms(record.topic || record.title || '')
      let score = words.reduce(
        (sum, word) =>
          sum +
          (tokens.includes(word) ? Math.log(1 + records.length / (1 + frequencies.get(word))) : 0) +
          (title.includes(word) ? 2 : 0),
        0
      )
      const vector = semantic?.vectors?.[record.id]
      const queryVector = semantic?.queryVector
      if (vector && queryVector && vector.length === queryVector.length) {
        const dot = vector.reduce((sum, n, i) => sum + n * queryVector[i], 0)
        const norm = Math.sqrt(
          vector.reduce((sum, n) => sum + n * n, 0) * queryVector.reduce((sum, n) => sum + n * n, 0)
        )
        const similarity = norm ? dot / norm : 0
        if (similarity > 0.35) score += similarity * 5
      }
      return { ...record, score }
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || (b.updatedAt || 0) - (a.updatedAt || 0))
    .slice(0, limit)
}

export function excerpt(text, query, max = 1600) {
  const lower = text.toLowerCase()
  const positions = terms(query)
    .map((word) => lower.indexOf(word))
    .filter((n) => n >= 0)
  const start = Math.max(0, (positions.length ? Math.min(...positions) : 0) - 250)
  return {
    text: text.slice(start, start + max),
    start,
    truncated: start > 0 || text.length > start + max
  }
}
export function packMemory(records, maxCharacters = 8500) {
  const kept = []
  for (const entry of records) {
    const { id, topic, kind, text, status } = entry
    const source = entry.source
      ? {
          type: entry.source.type,
          sessionId: entry.source.sessionId,
          turnIndex: entry.source.turnIndex
        }
      : undefined
    const candidate = { id, topic, kind, text, status, source }
    if (JSON.stringify([...kept, candidate]).length <= maxCharacters) kept.push(candidate)
  }
  return { entries: kept, omitted: records.length - kept.length }
}

export function selectWorkflow(message, outline = null) {
  const request = message.replace(/^\[Attached File:[^\]]+\][\s\S]*?"""[\s\S]*?"""\s*/i, '').trim()
  const direct =
    /\b(?:skip|without|no) (?:the |an? )?outline\b|\b(?:directly|straight to) (?:write|draft|prose)\b/i.test(
      request
    )
  const newChapter =
    /\b(?:write|draft|create|outline|plan) (?:me )?(?:an? |the |new |next )*(?:chapter|scene)\b/i.test(
      request
    )
  const approval =
    /^(?:looks good|approved|approve(?: the outline)?|go ahead|proceed|write it|draft it|let'?s write it|yes[, ]+write it)[.!\s]*$/i.test(
      request
    )
  if (/\b(?:rewrite|revise|polish) (?:this |the )?(?:chapter|chapter draft)\b/i.test(request))
    return 'write'
  if (direct && newChapter) return 'write'
  if (outline && approval) return 'write'
  if (newChapter) return 'outline'
  if (
    outline &&
    outline.status === 'proposed' &&
    /\b(?:change|revise|modify|adjust|remove|add|instead|pacing|scene|beat|outline)\b/i.test(
      request
    )
  )
    return 'outline'
  return 'chat'
}
export function startsNewChapter(message) {
  const explicit =
    /\b(?:write|draft|create|outline|plan) (?:me )?(?:an? |the |new |next )*(?:chapter|scene)\b/i.test(
      message
    )
  const revision =
    /\b(?:revise|rewrite|adjust|modify|change|existing|current|this outline|the outline)\b/i.test(
      message
    )
  return explicit && !revision
}
export function parseOutline(content) {
  const heading = content.match(/^\s*#{1,3}\s+Chapter Outline:\s*([^\n]+)/im)
  if (
    !heading ||
    /<manuscript_chapter\b/i.test(content) ||
    !content.slice(heading.index + heading[0].length).trim()
  )
    return null
  return { title: heading[1].trim(), text: content }
}

// Conservative estimate used for admission, leaving room for output and tool results.
export function estimateTokens(text) {
  let size = 0
  for (const char of String(text || '')) size += char.codePointAt(0) > 127 ? 1 : 0.5
  return Math.ceil(size)
}

export function compactionRange(history, snapshots = [], budget = 12000) {
  if (history.length < 6) return null
  let start = 1
  for (const chunk of [...snapshots].sort((a, b) => a.turns_covered[0] - b.turns_covered[0])) {
    if (chunk.turns_covered[0] === start) start = chunk.turns_covered[1] + 1
  }
  const turns = Math.floor(history.length / 2)
  const remaining = history
    .slice((start - 1) * 2)
    .reduce((sum, m) => sum + estimateTokens(m.content), 0)
  if (remaining < budget) return null
  let end = Math.min(start + 4, turns - 2)
  let accumulated = 0
  for (let turn = start; turn <= end; turn++) {
    const size =
      estimateTokens(history[(turn - 1) * 2]?.content) +
      estimateTokens(history[(turn - 1) * 2 + 1]?.content)
    if (turn > start && accumulated + size > 28000) {
      end = turn - 1
      break
    }
    accumulated += size
  }
  return end >= start ? [start, end] : null
}
