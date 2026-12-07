// Shared policy: memories describe their source and approval, never implicit canon.
export const MEMORY_STATUSES = ['proposed', 'approved', 'established', 'rejected', 'superseded']
export const MEMORY_KINDS = ['preference', 'decision', 'question', 'style', 'fact']

import evidencePolicy from '../../server/src/shared/evidencePlan.mjs'
export const terms = evidencePolicy.terms

export function rankRecords(records, query, limit = 6, semantic = null) {
  const words = terms(query)
  if (!words.length && !semantic?.queryVector) return []
  const indexed = records.map((record) => ({
    record,
    tokens: new Set(terms(record.text)),
    title: new Set(terms(record.topic || record.title || ''))
  }))
  const frequencies = new Map(
    words.map((word) => [word, indexed.filter((entry) => entry.tokens.has(word)).length])
  )
  return indexed
    .map(({ record, tokens, title }) => {
      let score = words.reduce(
        (sum, word) =>
          sum +
          (tokens.has(word) ? Math.log(1 + records.length / (1 + frequencies.get(word))) : 0) +
          (title.has(word) ? 2 : 0),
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

// Keep evidence across chapters rather than spending every preview on one scene.
export function rankManuscriptRecords(
  records,
  query,
  limit = 3,
  semantic = null,
  order = 'relevance',
  anchors = [],
  identities = []
) {
  const anchored = anchors.length
    ? records.filter((record) => {
        const tokens = terms(record.text)
        if (identities.length)
          return identities.some((labels) =>
            labels.some((label) => terms(label).every((word) => tokens.includes(word)))
          )
        const distinguishing = anchors.filter((anchor) => anchor.length <= 2)
        return (
          distinguishing.every((anchor) => tokens.includes(anchor)) &&
          anchors.some((anchor) => tokens.includes(anchor))
        )
      })
    : records
  const ranked = rankRecords(anchored, query, anchored.length, semantic)
  if (!ranked.length) return []
  const temporal = order === 'latest' || order === 'chronological'
  const relevant =
    temporal && !anchors.length
      ? ranked.filter((record) => record.score >= ranked[0].score * 0.55)
      : ranked
  if (temporal)
    relevant.sort(
      (a, b) =>
        (order === 'latest' ? -1 : 1) *
          ((a.chapter || a.chapterRange?.end || 0) - (b.chapter || b.chapterRange?.end || 0)) ||
        (order === 'latest' ? -1 : 1) * ((a.start || 0) - (b.start || 0)) ||
        b.score - a.score
    )
  const selected = [],
    groups = new Set()
  const group = (record) =>
    record.sourceType === 'story_state'
      ? record.sourceId
      : record.fileId || record.sourceId || record.id
  for (const record of relevant) {
    const key = group(record)
    if (groups.has(key)) continue
    selected.push(record)
    groups.add(key)
    if (selected.length === limit) break
  }
  for (const record of relevant) {
    if (selected.length === limit) break
    if (!selected.includes(record)) selected.push(record)
    if (selected.length === limit) break
  }
  if (order === 'chronological')
    selected.sort(
      (a, b) =>
        (a.chapter || a.chapterRange?.end || 0) - (b.chapter || b.chapterRange?.end || 0) ||
        (a.start || 0) - (b.start || 0)
    )
  return selected
}

export function excerpt(text, query, max = 1600) {
  const lower = text.toLowerCase(),
    words = terms(query)
  const positions = words.flatMap((word) => {
    const found = []
    let start = 0,
      at
    while ((at = lower.indexOf(word, start)) >= 0 && found.length < 100) {
      found.push(at)
      start = at + word.length
    }
    return found
  })
  const candidates = [
    ...new Set([0, ...positions.map((at) => Math.max(0, at - Math.min(180, Math.floor(max / 4))))])
  ]
  let start = 0,
    best = -1
  for (const at of candidates) {
    const window = lower.slice(at, at + max)
    const coverage = words.reduce((sum, word) => sum + (window.includes(word) ? 1 : 0), 0)
    if (coverage > best) {
      start = at
      best = coverage
    }
  }
  if (start && /[\uDC00-\uDFFF]/.test(text[start])) start--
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
