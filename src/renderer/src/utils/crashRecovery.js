// Reset only disposable UI state. Manuscript recovery, project location and
// unknown future storage records must survive even when reading storage fails.
export function resetWorkspacePreferences(storage) {
  storage.removeItem('writing-app-storage')
}

export function exportRecoveryCopies(storage) {
  const entries = {}
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index)
    if (key?.startsWith('writing_app_crash_backup_')) entries[key] = storage.getItem(key)
  }
  return JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), entries }, null, 2)
}

export async function restoreRecoveryCopy({ apply, save, acknowledge }) {
  apply()
  const result = await save()
  if (result?.success !== true)
    throw new Error(
      result?.error || 'The restored writing has not been saved. Its recovery copy is retained.'
    )
  acknowledge()
  return result
}

export function recoveryStorageKey({ projectPath, fileId }) {
  const prefix = 'writing_app_crash_backup_'
  return projectPath ? `${prefix}v2:${JSON.stringify([projectPath, fileId])}` : `${prefix}${fileId}`
}

export function readRecoveryCopy(storage, { projectPath, fileId }) {
  const scopedKey = recoveryStorageKey({ projectPath, fileId })
  const keys = [...new Set([scopedKey, `writing_app_crash_backup_${fileId}`])]
  for (const key of keys) {
    const raw = storage.getItem(key)
    if (!raw) continue
    try {
      const record = JSON.parse(raw)
      if (
        record?.fileId !== fileId ||
        !record.content ||
        (record.projectPath && record.projectPath !== projectPath)
      )
        continue
      return { ...record, legacy: key !== scopedKey, storageKey: key, serialized: raw }
    } catch {
      /* Preserve an unreadable copy for recovery export. */
    }
  }
  return null
}

export function acknowledgeRecoveryCopy(storage, record) {
  // A newer checkpoint may have appeared while the recovery save was pending.
  if (storage.getItem(record.storageKey) === record.serialized)
    storage.removeItem(record.storageKey)
}

export function clearSavedRecoveryCopy(storage, identity, content) {
  const key = recoveryStorageKey(identity)
  const raw = storage.getItem(key)
  if (!raw) return
  const record = JSON.parse(raw)
  const withoutTitle = (value) => {
    const copy = { ...value }
    delete copy.title
    return copy
  }
  if (
    record.fileId === identity.fileId &&
    record.projectPath === identity.projectPath &&
    JSON.stringify(withoutTitle(record.content)) === JSON.stringify(withoutTitle(content))
  ) {
    acknowledgeRecoveryCopy(storage, { storageKey: key, serialized: raw })
  }
}
