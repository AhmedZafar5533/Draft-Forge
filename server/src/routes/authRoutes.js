const express = require('express')
const router = express.Router()
const authController = require('../controllers/authController')
const { requireClientSecret, requireAuth } = require('../middleware/authMiddleware')

router.get('/me', requireAuth, (req, res) =>
  res.json({
    user: {
      id: req.user.id,
      email: req.user.email,
      name:
        req.user.user_metadata?.full_name ||
        req.user.user_metadata?.name ||
        req.user.email?.split('@')[0] ||
        'User'
    }
  })
)

// UI Renders
router.get('/login', authController.renderLogin.bind(authController))
router.get('/success', authController.renderSuccess.bind(authController))

// Redirect Helper
router.get('/login-url-redirect', authController.redirectGoogleLogin.bind(authController))

// API Integrations
router.get('/login-url', requireClientSecret, authController.getLoginUrl.bind(authController))
router.get('/callback', authController.handleCallback.bind(authController))

// Email Credentials Auth
router.post(
  '/email-login',
  requireClientSecret,
  authController.handleEmailLogin.bind(authController)
)
router.post(
  '/email-signup',
  requireClientSecret,
  authController.handleEmailSignup.bind(authController)
)

// Token / Session Refresh (30-day window)
router.post('/refresh', requireClientSecret, authController.handleRefresh.bind(authController))

module.exports = router
