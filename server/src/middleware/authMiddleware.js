const { verifyToken } = require('../services/supabaseService')
const { syncUserToMongo } = require('../services/mongoSyncService')

const mirrorSyncs = new Map()
const CLIENT_APP_SECRET = (process.env.CLIENT_APP_SECRET || '').trim()

/**
 * Soft token verification: tries to decode the Supabase JWT but doesn't throw 401 if missing.
 */
async function authMiddleware(req, res, next) {
  try {
    const authHeader = req.headers.authorization
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1]
      const user = await verifyToken(token)
      req.user = user

      // Self-healing: Sync user to MongoDB in background
      if (user && user.id && (mirrorSyncs.get(user.id) || 0) < Date.now()) {
        if (mirrorSyncs.size >= 1000) mirrorSyncs.delete(mirrorSyncs.keys().next().value)
        mirrorSyncs.set(user.id, Date.now() + 300000)
        syncUserToMongo(user).catch((syncErr) => {
          mirrorSyncs.set(user.id, Date.now() + 30000)
          console.error('[AuthMiddleware] MongoDB user sync failed:', syncErr.message)
        })
      }
    }
    next()
  } catch (err) {
    console.error('[AuthMiddleware] Token verification failed:', err.message)
    if (err.isNetworkError) {
      return res
        .status(503)
        .json({ error: 'Authentication service temporarily unreachable: ' + err.message })
    }
    // If a token is provided but is invalid, we return 401 immediately
    return res.status(401).json({ error: 'Unauthorized: ' + err.message })
  }
}

/**
 * Strict client-secret middleware: ensures the request carries the correct app-level header.
 */
function requireClientSecret(req, res, next) {
  const clientSecret = req.headers['x-client-secret']

  if (!CLIENT_APP_SECRET) {
    return next()
  }

  if (!clientSecret || clientSecret.trim() !== CLIENT_APP_SECRET) {
    return res.status(403).json({ error: 'Forbidden: invalid or unauthorized client application' })
  }

  next()
}

/**
 * Strict authentication middleware: ensures the request is fully authenticated with a user token.
 */
function requireAuth(req, res, next) {
  if (!req.user || !req.user.id) {
    return res.status(401).json({ error: 'Unauthorized: authentication required' })
  }
  next()
}

module.exports = {
  authMiddleware,
  requireClientSecret,
  requireAuth
}
