const { assertSafeJson } = require('./validation')

function planCloudRetention(manifest, objects, prefix, { days = 30, now = Date.now() } = {}) {
  assertSafeJson(manifest)
  if (!Number.isInteger(days) || days < 1 || !Number.isFinite(now))
    throw new Error('Invalid retention policy')
  const files = manifest?.cloudBackup?.files
  if (
    manifest?.cloudBackup?.version !== 2 ||
    !files ||
    typeof files !== 'object' ||
    Array.isArray(files)
  )
    throw new Error('Retention requires a validated version 2 backup manifest')
  if (typeof prefix !== 'string' || !/^users\/[^/]+\/[^/]+\/$/.test(prefix))
    throw new Error('Invalid backup namespace')
  const hashes = Object.values(files)
  if (!hashes.every((hash) => typeof hash === 'string' && /^[a-f0-9]{64}$/.test(hash)))
    throw new Error('Manifest contains an invalid content hash')
  const protectedHashes = new Set(hashes)
  const cutoff = now - days * 86400000
  return objects
    .filter((object) => {
      if (typeof object.key !== 'string' || !object.key.startsWith(prefix)) return false
      const relative = object.key.slice(prefix.length)
      const hash = relative.match(/^\.backup-content\/([a-f0-9]{64})$/)?.[1]
      const modified = object.lastModified ? new Date(object.lastModified).getTime() : NaN
      return hash && !protectedHashes.has(hash) && Number.isFinite(modified) && modified < cutoff
    })
    .map(({ key, size, lastModified, etag }) => ({ key, size, lastModified, etag }))
}

module.exports = { planCloudRetention }
