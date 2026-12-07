'use strict'

const { createHash } = require('node:crypto')

function limits(stage = 'chat') {
  return stage === 'write'
    ? { tool: 5000, batch: 8000, total: 12000, inputTokens: 18000 }
    : { tool: 3000, batch: 5000, total: 6000, inputTokens: 8000 }
}

function words(text) {
  return [
    ...new Set(
      (
        String(text)
          .toLowerCase()
          .match(/[\p{L}\p{N}]+/gu) || []
      ).filter(
        (word) =>
          word.length > 2 &&
          !['the', 'and', 'chapter', 'story', 'about', 'what', 'this', 'that'].includes(word)
      )
    )
  ]
}

function canonRecords(bible = {}) {
  const records = []
  const add = (path, title, value) => {
    if (value == null || value === '' || (Array.isArray(value) && !value.length)) return
    records.push({ path, title, text: typeof value === 'string' ? value : JSON.stringify(value) })
  }
  for (const group of ['metadata', 'world', 'plot', 'style_guide']) {
    for (const [field, value] of Object.entries(bible[group] || {})) {
      if (Array.isArray(value))
        value.forEach((entry, index) =>
          add(`${group}.${field}.${index}`, `${field} ${index + 1}`, entry)
        )
      else add(`${group}.${field}`, field, value)
    }
  }
  for (const [index, character] of (bible.characters || []).entries()) {
    for (const [field, value] of Object.entries(character))
      add(`characters.${index}.${field}`, `${character.name}: ${field}`, value)
  }
  return records
}

function canonBrief(bible = {}, stage = 'chat') {
  const lines = []
  for (const field of ['title', 'genre', 'tone', 'pov_style', 'narrative_tense']) {
    const value = bible.metadata?.[field]
    if (value) lines.push(`${field}: ${String(value).slice(0, 160)}`)
  }
  if (bible.plot?.premise) lines.push(`Premise preview: ${bible.plot.premise.slice(0, 350)}`)
  if (bible.world?.setting) lines.push(`Setting preview: ${bible.world.setting.slice(0, 200)}`)
  if (stage === 'write' && bible.style_guide?.author_notes)
    lines.push(`Style preview: ${bible.style_guide.author_notes.slice(0, 500)}`)
  if (!lines.length && !canonRecords(bible).length) return ''
  lines.push(
    `Canon index: ${(bible.characters || []).length} characters, ${(bible.world?.lore || []).length} lore rules, ${(bible.plot?.open_threads || []).length} open threads. Details are not loaded; use search_story_bible for exact author-confirmed facts and rules. Previews are partial.`
  )
  return lines.join('\n')
}

function searchCanon(bible, args, projectId = null) {
  if (args.sourceRevision != null && args.sourceRevision !== bible._revision)
    return {
      unavailable: 'Canon changed. Search the current approved record.',
      freshness: { status: 'stale' }
    }
  const query = words(args.query)
  const records = canonRecords(bible)
  const weights = new Map(
    query.map((word) => [
      word,
      Math.log(
        1 +
          records.length /
            (1 +
              records.filter((record) =>
                words(`${record.title} ${record.path} ${record.text}`).includes(word)
              ).length)
      )
    ])
  )
  const selected = args.path
    ? records.filter((record) => record.path === args.path)
    : records
        .map((record) => ({
          ...record,
          score: query.reduce(
            (sum, word) =>
              sum +
              weights.get(word) *
                ((words(record.title).includes(word) ? 3 : 0) +
                  (words(record.path).includes(word) ? 1 : 0) +
                  (words(record.text).includes(word) ? 1 : 0)),
            0
          )
        }))
        .filter((record) => record.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 3)
  return {
    matches: selected.map((record) => {
      const start = Math.max(
        0,
        Math.min(Number.isSafeInteger(args.start) ? args.start : 0, record.text.length)
      )
      const text = record.text.slice(start, start + 900)
      return {
        path: record.path,
        title: record.title,
        text,
        start,
        nextStart: start + text.length < record.text.length ? start + text.length : null,
        totalCharacters: record.text.length,
        source: 'author-confirmed story bible',
        sourceRevision: bible._revision,
        sourceType: 'approved_canon',
        sourceId: record.path,
        projectId,
        coordinateSpace: 'canon_characters',
        freshness: { status: 'approved' },
        expansion: {
          tool: 'search_story_bible',
          arguments: { query: '', path: record.path, sourceRevision: bible._revision, start }
        }
      }
    }),
    note: 'Partial canon records. Use path and nextStart to expand a record. Canon plans do not prove events already happened.'
  }
}

const protectedKeys = new Set([
  'id',
  'fileId',
  'path',
  'sourceRevision',
  'sourceType',
  'sourceId',
  'projectId',
  'sourceHash',
  'analysisBasis',
  'coordinateSpace',
  'freshness',
  'expansion',
  'chapterRange',
  'chapterIds',
  'sessionId',
  'messageId',
  'kind',
  'status',
  'role',
  'type',
  'name',
  'source'
])

// Keep valid JSON and source references. Shorten quoted text explicitly rather
// than cutting a serialized object in half or silently dropping entire sources.
function fitResult(original, maxCharacters) {
  if (maxCharacters < 350)
    return {
      unavailable:
        'Retrieval budget is used. Use the evidence already provided, or ask the author for the missing detail.'
    }
  const value =
    original && typeof original === 'object' && !Array.isArray(original)
      ? JSON.parse(JSON.stringify(original))
      : { text: String(original) }
  if (JSON.stringify(value).length <= maxCharacters) return value
  value.contextLimit =
    'Partial result; expand the identified source if an essential detail is missing.'
  while (JSON.stringify(value).length > maxCharacters) {
    const candidates = []
    const visit = (object) => {
      if (!object || typeof object !== 'object') return
      for (const [key, item] of Object.entries(object)) {
        if (key === 'contextLimit' || protectedKeys.has(key)) continue
        if (typeof item === 'string' && item.length > 100)
          candidates.push({ object, key, length: item.length, array: false })
        else if (Array.isArray(item) && item.length > 1)
          candidates.push({ object, key, length: JSON.stringify(item.at(-1)).length, array: true })
        if (item && typeof item === 'object') visit(item)
      }
    }
    visit(value)
    candidates.sort((a, b) => b.length - a.length)
    const candidate = candidates[0]
    if (!candidate)
      return {
        unavailable:
          'This source exceeds the retrieval budget. Request a specific entity, memory, or passage.'
      }
    if (candidate.array) {
      candidate.object[candidate.key].pop()
      value.omittedRecords = (value.omittedRecords || 0) + 1
    } else {
      const excess = JSON.stringify(value).length - maxCharacters
      const text = candidate.object[candidate.key]
      candidate.object[candidate.key] = text.slice(
        0,
        Math.max(100, text.length - Math.max(excess + 120, Math.ceil(text.length / 4)))
      )
      candidate.object.truncated = true
      if (
        candidate.key === 'text' &&
        Number.isInteger(candidate.object.start) &&
        Number.isInteger(candidate.object.totalCharacters)
      ) {
        candidate.object.nextStart = candidate.object.start + candidate.object.text.length
        if (candidate.object.expansion?.arguments)
          candidate.object.expansion.arguments.start = candidate.object.nextStart
      }
    }
  }
  return value
}

function packResults(state, results) {
  const policy = limits(state.stage)
  const seen = new Set(state.seenSources || [])
  let remaining = Math.min(
    policy.batch,
    Math.max(0, policy.total - (state.retrievalCharacters || 0))
  )
  let used = 0
  const deliveryEvidence = [...(state.deliveryEvidence || [])]
  const hasRaw = (result) =>
    result?.sourceType === 'manuscript' ||
    result?.matches?.some((match) => match.sourceType === 'manuscript')
  const prioritized = results.map((result, index) => ({ result, index }))
  if (state.evidencePlan?.originalPassageRequired)
    prioritized.sort((a, b) => Number(hasRaw(b.result.result)) - Number(hasRaw(a.result.result)))
  const packed = prioritized.map(({ result, index: originalIndex }, index) => {
    const share = Math.floor(remaining / (results.length - index))
    const reserve =
      state.evidencePlan?.originalPassageRequired && hasRaw(result.result)
        ? Math.min(2500, Math.max(0, remaining - 350 * (results.length - index - 1)))
        : 0
    const allowance = Math.min(policy.tool, Math.max(share, reserve))
    const value =
      result.result && typeof result.result === 'object' && !Array.isArray(result.result)
        ? JSON.parse(JSON.stringify(result.result))
        : { text: String(result.result) }
    // The controller already supplies this exact plan in its synthesis instruction.
    // Repeating it in every search response can crowd out the last original passage.
    if (
      state.evidencePlan &&
      JSON.stringify(value.evidencePlan) === JSON.stringify(state.evidencePlan)
    )
      delete value.evidencePlan
    for (const match of value.matches || [])
      if (match.sourceType && typeof match.score === 'number') delete match.score
    // Deduplicate full records before fitting; fitting first can drop new evidence
    // while allocating space to records that have already reached synthesis.
    if (Array.isArray(value.matches)) {
      const repeated = []
      const current = new Set()
      value.matches = value.matches.filter((match) => {
        const fingerprint = sourceFingerprint(match)
        if (seen.has(fingerprint) || current.has(fingerprint)) {
          repeated.push(match.id || match.fileId || match.path)
          return false
        }
        current.add(fingerprint)
        return true
      })
      if (repeated.length) value.alreadyProvided = repeated
    }
    const finalValue = fitResult(value, allowance)
    for (const match of finalValue.matches || []) seen.add(sourceFingerprint(match))
    const content = JSON.stringify(finalValue)
    for (const source of [finalValue, ...(finalValue.matches || [])])
      if (source.sourceType && source.sourceId && typeof source.text === 'string')
        deliveryEvidence.push({
          toolCallId: result.id,
          sourceType: source.sourceType,
          sourceId: source.sourceId,
          sourceRevision: source.sourceRevision,
          fileId: source.fileId,
          chapter: source.chapter,
          coordinateSpace: source.coordinateSpace,
          start: source.start,
          text: source.text,
          truncated: source.truncated === true
        })
    remaining -= content.length
    used += content.length
    return { originalIndex, message: { role: 'tool', tool_call_id: result.id, content } }
  })
  return {
    messages: packed
      .sort((a, b) => a.originalIndex - b.originalIndex)
      .map((entry) => entry.message),
    deliveryEvidence,
    retrievalCharacters: (state.retrievalCharacters || 0) + used,
    seenSources: [...seen]
  }
}

function sourceFingerprint(match) {
  const identity =
    match.fileId ||
    match.path ||
    (match.sessionId && `${match.sessionId}:${match.messageId}`) ||
    match.id
  return createHash('sha256')
    .update(JSON.stringify([identity, match.start, match.sourceRevision, match.text]))
    .digest('hex')
}

module.exports = { canonRecords, limits, canonBrief, searchCanon, fitResult, packResults }
