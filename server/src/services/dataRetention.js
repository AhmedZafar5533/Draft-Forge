const fs = require('node:fs')
const path = require('node:path')

function pruneAIData(
  root,
  { metricsDays = 30, usageDays = 7, now = Date.now(), dryRun = true } = {}
) {
  for (const days of [metricsDays, usageDays])
    if (!Number.isInteger(days) || days < 1)
      throw new Error('Retention days must be positive integers')
  const expired = []
  for (const [folder, days] of [
    ['metrics', metricsDays],
    ['usage', usageDays]
  ]) {
    const dir = path.join(root, folder)
    if (
      !fs.existsSync(dir) ||
      !fs.lstatSync(dir).isDirectory() ||
      fs.lstatSync(dir).isSymbolicLink()
    )
      continue
    const cutoff = new Date(now - days * 86400000).toISOString().slice(0, 10)
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isFile()) continue
      const file = path.join(dir, entry.name)
      let day
      if (folder === 'metrics') {
        if (!/^\d{4}-\d{2}-\d{2}\.jsonl$/.test(entry.name)) continue
        day = entry.name.slice(0, 10)
      } else {
        if (!/^[a-f0-9]{64}\.json$/.test(entry.name)) continue
        try {
          day = JSON.parse(fs.readFileSync(file, 'utf8')).day
        } catch {
          continue
        }
        if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) continue
      }
      if (day >= cutoff || fs.lstatSync(file).isSymbolicLink()) continue
      expired.push(path.join(folder, entry.name))
      if (!dryRun) fs.unlinkSync(file)
    }
  }
  return expired
}

module.exports = { pruneAIData }
