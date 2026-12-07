import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { resolveWithin } from './projectPaths.js'

const excluded = /\.tmp(?:_|\.)|\.tmp$|\.bak$|\.corrupt$/
// Capture synchronously before yielding to network work. App writes cannot
// interleave with this copy; uploads read only the private staged files.
export function captureBackup(projectPath) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'writing-backup-'))
  const files = new Map()
  const copy = (relative) => {
    const source = resolveWithin(projectPath, relative)
    if (!fs.existsSync(source)) return
    if (fs.lstatSync(source).isSymbolicLink())
      throw new Error('Symlinks cannot be included in backups')
    if (fs.statSync(source).isDirectory()) {
      for (const entry of fs.readdirSync(source)) copy(path.join(relative, entry))
    } else if (!excluded.test(relative)) {
      const destination = path.join(directory, relative)
      fs.mkdirSync(path.dirname(destination), { recursive: true })
      fs.copyFileSync(source, destination)
      fs.chmodSync(destination, 0o600)
      files.set(relative.replaceAll(path.sep, '/'), destination)
    }
  }
  try {
    for (const relative of [
      'manifest.json',
      'custom-dictionary.txt',
      'Documents',
      'Notes',
      'assets',
      '.snapshots',
      '.consistency',
      '.ai'
    ])
      copy(relative)
    return { files, dispose: () => fs.rmSync(directory, { recursive: true, force: true }) }
  } catch (error) {
    fs.rmSync(directory, { recursive: true, force: true })
    throw error
  }
}
