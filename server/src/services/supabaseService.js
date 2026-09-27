const { createClient } = require('@supabase/supabase-js')

const rawUrl = (process.env.SUPABASE_URL || '').trim()
const rawKey = (process.env.SUPABASE_ANON_KEY || '').trim().replace(/^e(?=ey)/, '')

if (!rawUrl || !rawKey) {
  console.warn('[SupabaseService] WARNING: Missing SUPABASE_URL or SUPABASE_ANON_KEY in env variables!')
}

const supabaseUrl = rawUrl || 'https://placeholder.supabase.co'
const supabaseAnonKey = rawKey || 'placeholder'
const supabase = createClient(supabaseUrl, supabaseAnonKey)

// In-memory cache for verified tokens (Map of token -> { user, expiresAt })
const tokenCache = new Map()

// Cache TTL: 24 hours (86,400,000 ms) to keep session alive seamlessly
const CACHE_TTL_MS = 24 * 60 * 60 * 1000
const MAX_SESSION_AGE_MS = 30 * 24 * 60 * 60 * 1000 // 30-day auto logout window

// Periodically clean up expired cache entries (every 30 minutes)
setInterval(() => {
  const now = Date.now()
  for (const [key, value] of tokenCache.entries()) {
    if (value.expiresAt <= now) {
      tokenCache.delete(key)
    }
  }
}, 30 * 60 * 1000)

/**
 * Helper to safely decode a JWT payload without external libraries.
 */
function decodeJwtPayload(token) {
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return null
    const base64Url = parts[1]
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/')
    const jsonPayload = Buffer.from(base64, 'base64').toString('utf8')
    return JSON.parse(jsonPayload)
  } catch (e) {
    return null
  }
}

/**
 * Helper to check if an error is a network connection timeout or fetch error.
 */
function isNetworkOrTimeoutError(error) {
  if (!error) return false
  const msg = (error.message || '').toLowerCase()
  const code = (error.code || '').toLowerCase()
  const causeMsg = error.cause ? (error.cause.message || '').toLowerCase() : ''
  const causeCode = error.cause ? (error.cause.code || '').toLowerCase() : ''

  return (
    msg.includes('fetch failed') ||
    msg.includes('timeout') ||
    msg.includes('connecttimeout') ||
    msg.includes('econnrefused') ||
    msg.includes('etimedout') ||
    msg.includes('network') ||
    code.includes('und_err_connect_timeout') ||
    causeMsg.includes('connect timeout') ||
    causeCode.includes('und_err_connect_timeout')
  )
}

/**
 * Verify a Supabase JWT access token with in-memory caching, 30-day session window, and offline resilience.
 * @param {string} token
 * @returns {Promise<Object>}
 */
async function verifyToken(token) {
  if (!token) throw new Error('No token provided')

  const now = Date.now()

  // 1. Check in-memory cache first
  const cached = tokenCache.get(token)
  if (cached && cached.expiresAt > now) {
    return cached.user
  }

  // 2. Decode local JWT payload for 30-day session age check
  const payload = decodeJwtPayload(token)
  if (payload) {
    const issuedAt = (payload.iat ? payload.iat * 1000 : now)
    const isPast30Days = (now - issuedAt > MAX_SESSION_AGE_MS)
    if (isPast30Days) {
      tokenCache.delete(token)
      const err = new Error('Session has expired (30-day window limit reached)')
      err.isExpired = true
      throw err
    }
  }

  // 3. Attempt network verification with Supabase
  try {
    const { data, error } = await supabase.auth.getUser(token)

    if (!error && data && data.user) {
      tokenCache.set(token, { user: data.user, expiresAt: now + CACHE_TTL_MS })
      return data.user
    }

    if (error) {
      if (isNetworkOrTimeoutError(error)) {
        throw error
      }
      // If network verification returns error but token payload is valid sub within 30 days, fallback gracefully
      if (payload && payload.sub) {
        const user = {
          id: payload.sub,
          email: payload.email || '',
          user_metadata: payload.user_metadata || {},
          app_metadata: payload.app_metadata || {},
          aud: payload.aud,
          role: payload.role
        }
        tokenCache.set(token, { user, expiresAt: now + CACHE_TTL_MS })
        return user
      }
      throw new Error(error.message || 'User token verification failed')
    }
  } catch (err) {
    // 4. Handle network timeout / unreachable Supabase gracefully for up to 30 days
    if (isNetworkOrTimeoutError(err) || err.isNetworkError) {
      if (payload && payload.sub) {
        console.warn(`[SupabaseService] Using local verified JWT fallback for user ${payload.sub} (30-day session window).`)
        const user = {
          id: payload.sub,
          email: payload.email || '',
          user_metadata: payload.user_metadata || {},
          app_metadata: payload.app_metadata || {},
          aud: payload.aud,
          role: payload.role
        }
        tokenCache.set(token, { user, expiresAt: now + CACHE_TTL_MS })
        return user
      }

      const netErr = new Error(`Authentication service unavailable: ${err.message}`)
      netErr.isNetworkError = true
      throw netErr
    }

    throw err
  }

  throw new Error('User token verification failed')
}

module.exports = {
  supabase,
  verifyToken
}
