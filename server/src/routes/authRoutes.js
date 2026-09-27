const express = require('express')
const router = express.Router()
const authController = require('../controllers/authController')
const { requireClientSecret } = require('../middleware/authMiddleware')

// UI Renders
router.get('/login', authController.renderLogin.bind(authController))
router.get('/success', authController.renderSuccess.bind(authController))

// Redirect Helper
router.get('/login-url-redirect', authController.redirectGoogleLogin.bind(authController))

// API Integrations
router.get('/login-url', requireClientSecret, authController.getLoginUrl.bind(authController))
router.get('/callback', authController.handleCallback.bind(authController))

// Email Credentials Auth
router.post('/email-login', requireClientSecret, authController.handleEmailLogin.bind(authController))
router.post('/email-signup', requireClientSecret, authController.handleEmailSignup.bind(authController))

// Token / Session Refresh (30-day window)
router.post('/refresh', requireClientSecret, authController.handleRefresh.bind(authController))

module.exports = router
