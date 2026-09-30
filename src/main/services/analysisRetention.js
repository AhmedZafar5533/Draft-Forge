import fs from 'node:fs'
import path from 'node:path'

export function pruneAnalysisBackups(
  projectPath,
  { keep = 5, days = 30, now = Date.now(), dryRun = true } = {}
) {
  if (!Number.isInteger(keep) || keep < 1 || !Number.isInteger(days) || days < 1)
    throw new Error('Retention must keep at least one backup and one day of history')
  const current = path.join(projectPath, '.consistency')
  if (
    !fs.existsSync(current) ||
    !fs.lstatSync(current).isDirectory() ||
    fs.lstatSync(current).isSymbolicLink()
  )
    return []
  const backups = fs
    .readdirSync(projectPath, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\.consistency-backup-\d{13}$/.test(entry.name))
    .map((entry) => ({
      name: entry.name,
      created: Number(entry.name.slice('.consistency-backup-'.length))
    }))
    .sort((a, b) => b.created - a.created)
  const expired = backups.slice(keep).filter((backup) => backup.created < now - days * 86400000)
  for (const backup of expired) {
    const target = path.join(projectPath, backup.name)
    if (!dryRun && !fs.lstatSync(target).isSymbolicLink()) fs.rmSync(target, { recursive: true })
  }
  return expired.map((backup) => backup.name)
}
