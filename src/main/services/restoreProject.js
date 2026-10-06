import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { resolveWithin } from './projectPaths.js'
import { readRules } from './storyRuleStore.js'

function safeRelative(value) {
  if (
    typeof value !== 'string' ||
    value.startsWith('/') ||
    /[\\\0]/.test(value) ||
    value
      .split('/')
      .some((part) => !part || ['.', '..', '__proto__', 'constructor', 'prototype'].includes(part))
  )
    throw new Error('Unsafe path in cloud backup')
}
export async function restoreProject({
  projectName,
  destPath,
  remoteFiles,
  download,
  ownerId = null,
  progress = () => {}
}) {
  if (
    typeof projectName !== 'string' ||
    !projectName ||
    path.basename(projectName) !== projectName ||
    projectName === '.' ||
    projectName === '..' ||
    /[\\\0]/.test(projectName)
  )
    throw new Error('Invalid project name')
  const name = projectName.replace(/--[a-f0-9-]{36}$/i, '')
  if (!name) throw new Error('Invalid project name')
  const projectDir = resolveWithin(destPath, name)
  if (fs.existsSync(projectDir))
    throw new Error('Destination project already exists; choose a different folder')
  const stage = fs.mkdtempSync(path.join(destPath, '.restore-'))
  const restoredIndex = Object.create(null)
  let processed = 0
  let total = remoteFiles.size
  const copy = async (relPath, expectedHash, remoteName = relPath) => {
    safeRelative(relPath)
    const version = remoteFiles.get(remoteName)
    if (!version) throw new Error(`Backup file missing: ${relPath}`)
    const local = resolveWithin(stage, relPath)
    progress({
      phase: 'processing',
      projectName,
      currentFile: relPath,
      processed,
      total,
      percent: Math.round((processed / total) * 100)
    })
    await download(`${projectName}/${remoteName}`, local)
    const hash = createHash('sha256').update(fs.readFileSync(local)).digest('hex')
    if (expectedHash && hash !== expectedHash)
      throw new Error(`Backup changed or is incomplete: ${relPath}`)
    restoredIndex[relPath] = { hash, etag: version.etag }
    processed++
  }
  try {
    await copy('manifest.json')
    const file = path.join(stage, 'manifest.json')
    const manifest = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (!manifest || typeof manifest.tree !== 'object' || !manifest.tree || !manifest.name)
      throw new Error('Invalid backup manifest')
    for (const item of Object.values(manifest.tree))
      if (item.filePath) resolveWithin(stage, item.filePath)
    if (manifest.cloudBackup) {
      const declared = manifest.cloudBackup.files
      if (
        ![1, 2].includes(manifest.cloudBackup.version) ||
        !declared ||
        typeof declared !== 'object' ||
        Array.isArray(declared)
      )
        throw new Error('Invalid backup file index')
      total = Object.keys(declared).length + 1
      for (const [relPath, hash] of Object.entries(declared)) {
        if (relPath === 'manifest.json' || !/^[a-f0-9]{64}$/.test(hash))
          throw new Error('Invalid backup integrity record')
        await copy(
          relPath,
          hash,
          manifest.cloudBackup.version === 2 ? `.backup-content/${hash}` : relPath
        )
      }
    } else {
      // Existing backups retain compatibility with their original file layout.
      for (const relPath of remoteFiles.keys()) if (relPath !== 'manifest.json') await copy(relPath)
    }
    if (fs.existsSync(path.join(stage, '.rule-analysis-commit.json')))
      throw new Error('Backup contains an incomplete rule analysis commit')
    if (fs.existsSync(path.join(stage, '.ai/story-rules.json'))) {
      if (!manifest.id) throw new Error('Rule backup has no project identity')
      readRules(stage, manifest.id)
    }
    for (const name of ['bible.json', 'chat-sessions.json']) {
      const metadata = path.join(stage, '.ai', name)
      if (!fs.existsSync(metadata)) continue
      const stored = JSON.parse(fs.readFileSync(metadata, 'utf8'))
      if (stored.projectId !== manifest.id || (ownerId && stored.ownerId !== ownerId))
        throw new Error('AI backup belongs to another owner or project')
    }
    manifest.projectPath = projectDir
    fs.writeFileSync(file, JSON.stringify(manifest, null, 2))
    fs.writeFileSync(path.join(stage, '.sync-index.json'), JSON.stringify(restoredIndex))
    fs.renameSync(stage, projectDir)
    progress({ phase: 'done', projectName, currentFile: '', processed, total, percent: 100 })
    return { success: true, path: projectDir, filesImported: processed }
  } catch (error) {
    fs.rmSync(stage, { recursive: true, force: true })
    return {
      success: false,
      error: `Backup restore failed: ${error.message}. Existing projects were preserved.`
    }
  }
}
