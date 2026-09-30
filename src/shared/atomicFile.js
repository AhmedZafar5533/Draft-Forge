import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

export function writeAtomicFile(target, content, options = {}) {
  const temp = target + '.' + randomUUID() + '.tmp'
  let descriptor
  try {
    descriptor = fs.openSync(temp, 'wx', options.mode ?? 0o600)
    fs.writeFileSync(descriptor, content, options.encoding || 'utf8')
    fs.fsyncSync(descriptor)
    fs.closeSync(descriptor)
    descriptor = undefined
    fs.renameSync(temp, target)
    if (process.platform !== 'win32') {
      descriptor = fs.openSync(path.dirname(target), 'r')
      fs.fsyncSync(descriptor)
      fs.closeSync(descriptor)
      descriptor = undefined
    }
  } finally {
    if (descriptor !== undefined) fs.closeSync(descriptor)
    if (fs.existsSync(temp)) fs.unlinkSync(temp)
  }
}
