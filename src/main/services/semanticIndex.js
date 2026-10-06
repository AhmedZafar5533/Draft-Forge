import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { resolveWithin } from './projectPaths.js'
import { writeAtomicFile } from '../../shared/atomicFile.js'
const digest = (record) =>
  createHash('sha256')
    .update(`${record.topic || record.title || ''}\n${record.text}`)
    .digest('hex')
export function readIndex(project) {
  const file = resolveWithin(project, '.ai/retrieval-index.json')
  if (!fs.existsSync(file)) return { model: '', entries: {}, pending: {} }
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}
export function prepareIndex(project, records, model) {
  const index = readIndex(project)
  const entries = index.model === model ? index.entries : {}
  const valid = {}
  const missing = []
  for (const record of records) {
    const hash = digest(record)
    if (entries[record.id]?.hash === hash) valid[record.id] = entries[record.id]
    else
      missing.push({
        id: record.id,
        hash,
        text: `${record.topic || record.title || ''}\n${record.text}`
      })
  }
  fs.mkdirSync(resolveWithin(project, '.ai'), { recursive: true })
  writeAtomicFile(
    resolveWithin(project, '.ai/retrieval-index.json'),
    JSON.stringify({
      model,
      entries: valid,
      pending: Object.fromEntries(missing.map((record) => [record.id, record.hash]))
    })
  )
  return missing
}
export function saveVectors(project, model, entries) {
  const index = readIndex(project)
  if (index.model !== model) throw new Error('Search model changed; rebuild its index')
  for (const entry of entries) {
    if (
      typeof entry.id !== 'string' ||
      !/^[a-f0-9]{64}$/.test(entry.hash) ||
      !Array.isArray(entry.vector) ||
      entry.vector.length > 4096 ||
      !entry.vector.every(Number.isFinite)
    )
      throw new Error('Invalid search vector')
    if (index.pending?.[entry.id] !== entry.hash) continue
    index.entries[entry.id] = { hash: entry.hash, vector: entry.vector }
    delete index.pending[entry.id]
  }
  writeAtomicFile(resolveWithin(project, '.ai/retrieval-index.json'), JSON.stringify(index))
}
export function semanticFor(project, records, queryVector, model) {
  if (
    !Array.isArray(queryVector) ||
    !queryVector.length ||
    queryVector.length > 4096 ||
    !queryVector.every(Number.isFinite)
  )
    return null
  const index = readIndex(project)
  if (index.model !== model) return null
  return {
    queryVector,
    vectors: Object.fromEntries(
      records
        .filter((record) => index.entries[record.id]?.hash === digest(record))
        .map((record) => [record.id, index.entries[record.id].vector])
    )
  }
}
export function removeVectors(project, predicate) {
  const index = readIndex(project)
  if (!index.model) return
  index.entries = Object.fromEntries(Object.entries(index.entries).filter(([id]) => !predicate(id)))
  index.pending = Object.fromEntries(
    Object.entries(index.pending || {}).filter(([id]) => !predicate(id))
  )
  writeAtomicFile(resolveWithin(project, '.ai/retrieval-index.json'), JSON.stringify(index))
}
