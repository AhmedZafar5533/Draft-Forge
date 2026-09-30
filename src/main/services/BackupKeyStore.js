import { app, safeStorage } from 'electron'
import { join } from 'path'
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'fs'
import { randomBytes, createHash } from 'crypto'

const pathFor = (userId) =>
  join(app.getPath('userData'), 'backup-keys', createHash('sha256').update(userId).digest('hex'))
export function loadBackupKey(userId) {
  if (
    !safeStorage.isEncryptionAvailable() ||
    safeStorage.getSelectedStorageBackend?.() === 'basic_text'
  )
    throw new Error('Secure key storage is unavailable on this device')
  const file = pathFor(userId)
  if (!existsSync(file)) return null
  return Buffer.from(safeStorage.decryptString(readFileSync(file)), 'base64')
}
export function saveBackupKey(userId, key) {
  if (
    !safeStorage.isEncryptionAvailable() ||
    safeStorage.getSelectedStorageBackend?.() === 'basic_text'
  )
    throw new Error('Secure key storage is unavailable on this device')
  if (!Buffer.isBuffer(key) || key.length !== 32) throw new Error('Invalid backup recovery key')
  const file = pathFor(userId)
  mkdirSync(join(app.getPath('userData'), 'backup-keys'), { recursive: true })
  writeFileSync(file + '.tmp', safeStorage.encryptString(key.toString('base64')), { mode: 0o600 })
  renameSync(file + '.tmp', file)
}
export function createBackupKey(userId) {
  const key = randomBytes(32)
  saveBackupKey(userId, key)
  return key
}
