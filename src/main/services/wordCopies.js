import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { resolveWithin } from './projectPaths.js'
import { writeAtomicFile } from '../../shared/atomicFile.js'

const hash = (data) => createHash('sha256').update(data).digest('hex')
const registryPath = (project) => resolveWithin(project, '.ai/word-copies.json')
function registry(project) {
  const file = registryPath(project)
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}
}
export function recordWordCopy(project, item) {
  const file = resolveWithin(project, item.filePath)
  if (!fs.existsSync(file)) return
  fs.mkdirSync(resolveWithin(project, '.ai'), { recursive: true })
  const records = registry(project)
  records[item.id] = hash(fs.readFileSync(file))
  writeAtomicFile(registryPath(project), JSON.stringify(records))
}
export function externalWordCopy(project, item) {
  const file = resolveWithin(project, item.filePath)
  if (!item.filePath?.endsWith('.docx') || !fs.existsSync(file)) return null
  const revision = hash(fs.readFileSync(file))
  let known
  try {
    known = registry(project)[item.id]
  } catch {
    return {
      hash: revision,
      message:
        'Word-copy tracking is unreadable. Your editor version was preserved; import the Word copy separately before repairing its tracking file.'
    }
  }
  if (known === revision) return null
  if (!known) {
    const json = file.slice(0, -5) + '.json'
    if (!fs.existsSync(json) || fs.statSync(file).mtimeMs <= fs.statSync(json).mtimeMs) {
      try {
        recordWordCopy(project, item)
      } catch {
        return {
          hash: revision,
          message: 'Word-copy tracking could not be saved. Your editor version was preserved.'
        }
      }
      return null
    }
  }
  return {
    hash: revision,
    message: 'The Word copy changed outside the app. Your editor version was preserved.'
  }
}
export function acknowledgeWordCopy(project, item, expectedHash) {
  const file = resolveWithin(project, item.filePath),
    content = fs.readFileSync(file)
  if (hash(content) !== expectedHash)
    throw new Error('The Word copy changed again. Reload before continuing.')
  const archive = resolveWithin(project, `.ai/word-history/${expectedHash}.docx`)
  fs.mkdirSync(resolveWithin(project, '.ai/word-history'), { recursive: true })
  if (!fs.existsSync(archive)) writeAtomicFile(archive, content)
  recordWordCopy(project, item)
}
