'use strict'

// Only identities verified by the authentication provider enter the cache.
function createTokenVerifier(
  client,
  { now = Date.now, cacheTTL = 60_000, maxEntries = 1000 } = {}
) {
  const cache = new Map()
  return async function verifyToken(token) {
    if (typeof token !== 'string' || token.length > 16384) throw new Error('Invalid token')
    let payload
    try {
      const parts = token.split('.')
      if (parts.length !== 3 || !parts.every(Boolean)) throw new Error('Invalid token')
      payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
    } catch {
      throw new Error('Invalid token')
    }
    const time = now()
    if (
      !payload.sub ||
      !Number.isFinite(payload.exp) ||
      payload.exp * 1000 <= time ||
      (payload.nbf && payload.nbf * 1000 > time)
    ) {
      cache.delete(token)
      throw new Error('Token has expired or is not yet valid')
    }
    const cached = cache.get(token)
    if (cached && cached.expiresAt > time) return cached.user
    cache.delete(token)
    let response
    try {
      response = await client.auth.getUser(token)
    } catch (cause) {
      const error = new Error('Authentication service unavailable')
      error.isNetworkError = true
      error.cause = cause
      throw error
    }
    if (response.error || !response.data?.user?.id || response.data.user.id !== payload.sub) {
      const error = new Error('Invalid or revoked authentication token')
      error.isNetworkError = /fetch failed|timeout|network|econn|etimedout/i.test(
        response.error?.message || ''
      )
      throw error
    }
    if (cache.size >= maxEntries) cache.delete(cache.keys().next().value)
    cache.set(token, {
      user: response.data.user,
      expiresAt: Math.min(now() + cacheTTL, payload.exp * 1000)
    })
    return response.data.user
  }
}

module.exports = { createTokenVerifier }
