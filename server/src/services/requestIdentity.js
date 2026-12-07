'use strict'
const { randomUUID } = require('node:crypto')
function createRequestIdentity({ now = Date.now, ttl = 3600000, limit = 8192 } = {}) {
  const seen = new Map()
  return (user, supplied) => {
    const id = supplied || randomUUID()
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{8,128}$/.test(id))
      throw Object.assign(new Error('Invalid request identity'), { status: 400 })
    const time = now()
    for (const [key, expires] of seen) if (expires <= time) seen.delete(key)
    const key = `${user}:${id}`
    if (seen.has(key))
      throw Object.assign(
        new Error(
          'This AI request already started; review its result before starting a new request'
        ),
        { status: 409 }
      )
    if (seen.size >= limit)
      throw Object.assign(new Error('AI request registry is busy'), { status: 503 })
    seen.set(key, time + ttl)
    return id
  }
}
module.exports = { createRequestIdentity, claimRequest: createRequestIdentity() }
