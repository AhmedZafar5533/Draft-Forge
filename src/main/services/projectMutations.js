import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { writeAtomicFile } from '../../shared/atomicFile.js'
import { validateProjectTree } from '../../shared/projectTree.js'
import { resolveWithin } from './projectPaths.js'

// The caller's manifest remains the committed view until disk acknowledges it.
export function commitManifest(projectPath, manifest, next) {
  validateProjectTree(next.tree)
  for (const item of Object.values(next.tree))
    if (item.filePath) resolveWithin(projectPath, item.filePath)
  next.lastModified = new Date().toISOString()
  const file = resolveWithin(projectPath, 'manifest.json')
  if (fs.existsSync(file) && fs.statSync(file).isFile())
    writeAtomicFile(file + '.bak', fs.readFileSync(file))
  const serialized = JSON.stringify(next, null, 2)
  try {
    writeAtomicFile(file, serialized)
  } catch (error) {
    // Directory fsync can fail after rename has already published the file.
    // Preserve that committed view and its source files; never roll back by
    // deleting newly created documents referenced by the published manifest.
    if (
      fs.existsSync(file) &&
      fs.statSync(file).isFile() &&
      fs.readFileSync(file, 'utf8') === serialized
    ) {
      Object.assign(manifest, next)
      error.committed = true
      error.message = `The change reached disk, but storage confirmation failed: ${error.message}`
    }
    throw error
  }
  Object.assign(manifest, next)
  return { success: true }
}

export function createExclusiveFile(file, content, createdPaths) {
  const descriptor = fs.openSync(file, 'wx', 0o600)
  createdPaths.push(file)
  try {
    fs.writeFileSync(descriptor, content)
    fs.fsyncSync(descriptor)
  } finally {
    fs.closeSync(descriptor)
  }
  if (process.platform !== 'win32') {
    const directory = fs.openSync(path.dirname(file), 'r')
    try {
      fs.fsyncSync(directory)
    } finally {
      fs.closeSync(directory)
    }
  }
}

export function mutationFailure(error) {
  return { success: false, error: error.message, ...(error.committed ? { committed: true } : {}) }
}

export function validateParent(manifest, parentId, type) {
  validateProjectTree(manifest.tree)
  const parent = manifest.tree[parentId]
  if (
    !parent ||
    !['project-root', 'folder', 'file'].includes(parent.type) ||
    (parent.type === 'file' && type !== 'note')
  )
    throw new Error('Choose a valid parent for this item')
}

export function copyRecoveryPath(projectPath, relative, destination) {
  const source = resolveWithin(projectPath, relative)
  if (!fs.existsSync(source)) return false
  if (fs.lstatSync(source).isSymbolicLink()) throw new Error('Recovery cannot copy symlinks')
  fs.mkdirSync(path.dirname(destination), { recursive: true })
  if (fs.statSync(source).isDirectory()) {
    fs.mkdirSync(destination, { recursive: true })
    for (const entry of fs.readdirSync(source))
      copyRecoveryPath(projectPath, path.join(relative, entry), path.join(destination, entry))
  } else {
    writeAtomicFile(destination, fs.readFileSync(source))
  }
  return true
}

function flushRecoveryDirectories(directory) {
  if (process.platform === 'win32') return
  for (const entry of fs.readdirSync(directory, { withFileTypes: true }))
    if (entry.isDirectory()) flushRecoveryDirectories(path.join(directory, entry.name))
  const descriptor = fs.openSync(directory, 'r')
  try {
    fs.fsyncSync(descriptor)
  } finally {
    fs.closeSync(descriptor)
  }
}

// Preserve originals before publishing deletion. If publication fails, nothing
// is removed. A crash after publication leaves either originals or trash copies.
export function removeToTrash(projectPath, manifest, itemId) {
  validateProjectTree(manifest.tree)
  if (itemId === 'root' || !manifest.tree[itemId]) throw new Error('Invalid deletion')
  const next = structuredClone(manifest),
    ids = [],
    pending = [itemId]
  while (pending.length) {
    const id = pending.pop()
    ids.push(id)
    pending.push(...(next.tree[id].children || []))
  }
  const relativePaths = new Set()
  for (const id of ids) {
    const item = next.tree[id]
    if (item.filePath) {
      relativePaths.add(item.filePath)
      relativePaths.add(item.filePath + '.bak')
      if (item.filePath.endsWith('.docx')) {
        relativePaths.add(item.filePath.slice(0, -5) + '.json')
        relativePaths.add(item.filePath.slice(0, -5) + '.json.bak')
      }
    }
    relativePaths.add(path.join('.snapshots', id))
    delete next.tree[id]
  }
  for (const item of Object.values(next.tree))
    if (item.children) item.children = item.children.filter((id) => !ids.includes(id))
  validateProjectTree(next.tree)
  const trashPath = resolveWithin(projectPath, path.join('.trash', randomUUID()))
  fs.mkdirSync(trashPath, { recursive: true })
  const copied = []
  for (const relative of relativePaths) {
    const destination = resolveWithin(trashPath, relative)
    if (copyRecoveryPath(projectPath, relative, destination)) copied.push(relative)
  }
  writeAtomicFile(
    path.join(trashPath, 'recovery.json'),
    JSON.stringify(
      {
        version: 1,
        deletedAt: new Date().toISOString(),
        itemId,
        manifest,
        files: copied
      },
      null,
      2
    )
  )
  flushRecoveryDirectories(trashPath)
  if (process.platform !== 'win32') {
    for (const parent of [path.dirname(trashPath), projectPath]) {
      const descriptor = fs.openSync(parent, 'r')
      try {
        fs.fsyncSync(descriptor)
      } finally {
        fs.closeSync(descriptor)
      }
    }
  }
  commitManifest(projectPath, manifest, next)
  const warnings = []
  for (const relative of copied) {
    try {
      fs.rmSync(resolveWithin(projectPath, relative), { recursive: true, force: true })
    } catch (error) {
      warnings.push(error.message)
    }
  }
  // Assets are deliberately retained: deleted chapters in .trash may need them.
  return {
    success: true,
    deletedIds: ids,
    trashPath,
    ...(warnings.length
      ? { warning: 'Deleted from the binder; some original files could not be cleaned up.' }
      : {})
  }
}
