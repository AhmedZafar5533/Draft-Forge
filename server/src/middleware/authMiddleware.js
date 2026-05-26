const { verifyToken } = require('../services/supabaseService')

/**
 * Express middleware to authenticate Supabase JWT tokens.
 * Attaches the user object to req.user.
 */
async function authMiddleware(req, res, next) {
  try {
    const authHeader = req.headers.authorization
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      // Soft validation: let request pass without req.user if header is missing
      return next()
    }

    const token = authHeader.split(' ')[1]
    const user = await verifyToken(token)
    req.user = user
    next()
  } catch (err) {
    console.error('[AuthMiddleware] Token verification failed:', err.message)
    return res.status(401).json({ error: 'Unauthorized: ' + err.message })
  }
}

module.exports = authMiddleware
