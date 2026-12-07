const fs = require('node:fs')
const path = require('node:path')
const { randomUUID } = require('node:crypto')
const configured = (value) =>
  typeof value === 'string' && value.trim().length > 0 && !/placeholder|your_|<[^>]+>/i.test(value)

function checkReadiness({
  env = process.env,
  mongoState = 0,
  directory = path.join(__dirname, '../../data'),
  probeStorage
} = {}) {
  const authentication =
    configured(env.SUPABASE_URL) &&
    configured(env.SUPABASE_ANON_KEY) &&
    configured(env.CLIENT_APP_SECRET)
  const provider = configured(env.DEEPSEEK_API_KEY)
  const backup = ['R2_ENDPOINT', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'].every((key) =>
    configured(env[key])
  )
  let storage = true
  try {
    if (probeStorage) probeStorage()
    else
      for (const name of ['usage', 'owned-bibles']) {
        const target = path.join(directory, name)
        fs.mkdirSync(target, { recursive: true })
        const file = path.join(target, `.ready-${randomUUID()}`)
        const descriptor = fs.openSync(file, 'wx', 0o600)
        try {
          fs.writeFileSync(descriptor, 'ready')
          fs.fsyncSync(descriptor)
        } finally {
          fs.closeSync(descriptor)
          fs.unlinkSync(file)
        }
      }
  } catch {
    storage = false
  }
  const ready =
    authentication && provider && storage && (env.REQUIRE_CLOUD_BACKUP !== 'true' || backup)
  return {
    status: ready ? 'ready' : 'not_ready',
    ready,
    checks: {
      authentication: authentication ? 'configured' : 'unconfigured',
      aiProvider: provider ? 'configured' : 'unconfigured',
      storage: storage ? 'writable' : 'unavailable',
      cloudBackup: backup ? 'configured' : 'unconfigured',
      analytics: mongoState === 1 ? 'connected' : 'degraded'
    },
    scope: 'Configuration and local storage checks; external provider availability is not probed.'
  }
}
module.exports = { checkReadiness }
