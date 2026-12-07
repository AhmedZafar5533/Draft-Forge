import fs from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { resolveWithin } from './projectPaths.js'
import { writeAtomicFile } from '../../shared/atomicFile.js'
import { MEMORY_KINDS, MEMORY_STATUSES, rankRecords, excerpt } from '../../shared/aiContext.js'
import { removeVectors } from './semanticIndex.js'
import { authorEvidence } from '../../shared/authorEvidence.js'

const hash = (value) => createHash('sha256').update(value).digest('hex')
const empty = () => ({ version: 1, revision: 0, entries: [], outlines: [], style: null })
function fileFor(project) {
  return resolveWithin(project, '.ai/context.json')
}
export function readProjectMemory(project) {
  const file = fileFor(project)
  if (!fs.existsSync(file)) return empty()
  const record = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (record.version !== 1 || !Array.isArray(record.entries) || !Array.isArray(record.outlines))
    throw new Error('Project memory is unreadable; its file was preserved')
  return record
}
function save(project, record) {
  const file = fileFor(project)
  fs.mkdirSync(resolveWithin(project, '.ai'), { recursive: true })
  record.revision++
  writeAtomicFile(file, JSON.stringify(record), { mode: 0o600 })
  return record
}
export function updateMemoryEntry(project, input) {
  if (
    !input ||
    typeof input.text !== 'string' ||
    !input.text.trim() ||
    input.text.length > 4000 ||
    !MEMORY_KINDS.includes(input.kind) ||
    !MEMORY_STATUSES.includes(input.status)
  )
    throw new Error('Invalid memory entry')
  const record = readProjectMemory(project)
  const index = input.id ? record.entries.findIndex((e) => e.id === input.id) : -1
  if (input.id && index < 0) throw new Error('Memory entry no longer exists')
  const entry = {
    id: index >= 0 ? input.id : randomUUID(),
    topic: String(input.topic || '').slice(0, 120),
    text: input.text.trim(),
    kind: input.kind,
    status: input.status,
    source:
      index >= 0
        ? input.text.trim() === record.entries[index].text
          ? record.entries[index].source
          : { type: 'author', previousSource: record.entries[index].source }
        : input.source || { type: 'author' },
    updatedAt: Date.now()
  }
  if (input.supersedes) {
    const old = record.entries.find((e) => e.id === input.supersedes)
    if (old) old.status = 'superseded'
  }
  if (index >= 0) record.entries[index] = entry
  else record.entries.push(entry)
  save(project, record)
  return entry
}
export function forgetMemory(project, id) {
  const record = readProjectMemory(project)
  record.entries = record.entries.filter((e) => e.id !== id)
  save(project, record)
  removeVectors(project, (vectorId) => vectorId === id)
}
export function removeSessionMemory(project, sessionId) {
  const record = readProjectMemory(project)
  const ids = new Set(
    record.entries.filter((e) => e.source?.sessionId === sessionId).map((e) => e.id)
  )
  record.entries = record.entries.filter((e) => e.source?.sessionId !== sessionId)
  record.outlines = record.outlines.filter((e) => e.sessionId !== sessionId)
  save(project, record)
  removeVectors(project, (id) => ids.has(id) || id.startsWith(`chat:${sessionId}:`))
}
export function excludeSessionMemory(project, sessionId) {
  const record = readProjectMemory(project)
  const ids = new Set(
    record.entries.filter((e) => e.source?.sessionId === sessionId).map((e) => e.id)
  )
  record.entries = record.entries.filter((e) => e.source?.sessionId !== sessionId)
  record.outlines = record.outlines.map((o) =>
    o.sessionId === sessionId ? { ...o, private: true } : o
  )
  save(project, record)
  removeVectors(project, (id) => ids.has(id) || id.startsWith(`chat:${sessionId}:`))
}

// Extracted entries must be anchored to exact user words, never assistant inventions.
export function applyExtractedMemory(project, entries, session, turnIndex) {
  const user = session.messageHistory?.[turnIndex * 2]
  if (!user || user.role !== 'user' || !Array.isArray(entries)) return []
  const record = readProjectMemory(project)
  const saved = []
  const instructions = authorEvidence(user.authorInstructions ?? user.content)
  for (const entry of entries.slice(0, 8)) {
    if (
      !MEMORY_KINDS.includes(entry.kind) ||
      !['proposed', 'approved', 'rejected'].includes(entry.status) ||
      typeof entry.text !== 'string' ||
      entry.text.length > 1500 ||
      !entry.text.trim() ||
      typeof entry.quote !== 'string' ||
      entry.quote.length < 4 ||
      !instructions.includes(entry.quote)
    )
      continue
    const id = hash(`${session.id}:${turnIndex}:${entry.kind}:${entry.topic}:${entry.text}`)
    if (record.entries.some((e) => e.id === id)) continue
    const value = {
      id,
      topic: String(entry.topic || '').slice(0, 120),
      kind: entry.kind,
      status:
        entry.kind === 'decision' &&
        entry.status === 'approved' &&
        !/\b(?:approve[ds]?|decided|decision|let'?s (?:use|keep|go)|yes|write it)\b/i.test(
          instructions
        )
          ? 'proposed'
          : entry.status,
      text: entry.text,
      updatedAt: Date.now(),
      source: {
        type: 'chat',
        role: 'author',
        approval: 'extracted; reviewable',
        sessionId: session.id,
        turnIndex,
        quote: entry.quote,
        revision: hash(user.content)
      }
    }
    // Supersession requires explicit correction evidence and an existing entry ID.
    if (
      entry.supersedes &&
      /\b(?:instead|change|actually|no longer|forget|replace|rather|correction)\b/i.test(
        entry.quote
      )
    ) {
      const old = record.entries.find((e) => e.id === entry.supersedes)
      if (old) {
        value.supersedes = old.id
        value.source.previousSource = old.source
        old.status = 'superseded'
      }
    }
    record.entries.push(value)
    saved.push(value)
  }
  if (saved.length) save(project, record)
  return saved
}

export function saveOutline(project, input) {
  const record = readProjectMemory(project)
  const old = input.id && record.outlines.find((o) => o.id === input.id)
  if (input.id && !old) throw new Error('Outline no longer exists')
  if (old && input.version !== old.version)
    throw new Error('Outline changed; reopen its current version')
  const text = input.text?.trim()
  if (!text || text.length > 30000) throw new Error('Invalid chapter outline')
  const outline = {
    id: old?.id || randomUUID(),
    title: String(input.title || old?.title || 'Chapter outline').slice(0, 160),
    text,
    version: old ? old.version + (text !== old.text ? 1 : 0) : 1,
    status: 'proposed',
    approvedVersion: null,
    sessionId: input.sessionId || old?.sessionId,
    private: input.private ?? old?.private ?? false,
    updatedAt: Date.now()
  }
  if (old) record.outlines[record.outlines.indexOf(old)] = outline
  else record.outlines.push(outline)
  save(project, record)
  return outline
}
export function approveOutline(project, id, version) {
  const record = readProjectMemory(project)
  const outline = record.outlines.find((o) => o.id === id)
  if (!outline || outline.version !== version)
    throw new Error('Outline changed; review its current version')
  outline.status = 'approved'
  outline.approvedVersion = version
  save(project, record)
  return outline
}
export function saveStyle(project, input) {
  if (
    typeof input.guidance !== 'string' ||
    input.guidance.length > 6000 ||
    typeof input.planning !== 'string' ||
    input.planning.length > 1500
  )
    throw new Error('Invalid writing style')
  const record = readProjectMemory(project)
  record.style = { ...input, updatedAt: Date.now() }
  save(project, record)
  return record.style
}
export function searchProjectMemory(project, query, limit = 6) {
  return rankRecords(
    readProjectMemory(project).entries.filter(
      (e) => !['rejected', 'superseded'].includes(e.status)
    ),
    query,
    Math.min(limit, 8)
  )
}
export function chatRecords(sessions, excludeSessionId) {
  const records = []
  for (const session of Object.values(sessions)) {
    if (session.id === excludeSessionId || session.useCrossChatMemory === false) continue
    for (const [index, message] of (session.messages || []).entries()) {
      if (
        !['user', 'assistant'].includes(message.role) ||
        message.isStreaming ||
        message.status === 'failed' ||
        message.status === 'cancelled' ||
        typeof message.content !== 'string'
      )
        continue
      for (let start = 0; start < message.content.length; start += 1400)
        records.push({
          id: `chat:${session.id}:${message.id}:${start}`,
          sessionId: session.id,
          messageId: message.id,
          title: session.title,
          role: message.role,
          text: message.content.slice(start, start + 1800),
          updatedAt: message.timestamp || 0,
          index,
          start
        })
    }
  }
  return records
}
export function searchChats(
  sessions,
  query,
  { excludeSessionId, limit = 5, semantic = null } = {}
) {
  return rankRecords(
    chatRecords(sessions, excludeSessionId),
    query,
    Math.min(limit, 6),
    semantic
  ).map((record) => {
    const session = sessions[record.sessionId]
    const adjacent = session.messages[record.index + (record.role === 'assistant' ? -1 : 1)]
    const preview = excerpt(record.text, query)
    return {
      ...record,
      ...preview,
      start: record.start + preview.start,
      adjacent: adjacent
        ? { role: adjacent.role, text: excerpt(String(adjacent.content), query, 800).text }
        : null,
      note: 'Conversation evidence; suggestions are not established story facts.'
    }
  })
}
