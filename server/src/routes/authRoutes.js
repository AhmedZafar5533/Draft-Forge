const express = require('express')
const router = express.Router()
const authController = require('../controllers/authController')

// UI Renders
router.get('/login', authController.renderLogin.bind(authController))
router.get('/success', authController.renderSuccess.bind(authController))

// Redirect Helper
router.get('/login-url-redirect', authController.redirectGoogleLogin.bind(authController))

// API Integrations
router.get('/login-url', authController.getLoginUrl.bind(authController))
router.get('/callback', authController.handleCallback.bind(authController))
router.post('/refresh-google', authController.refreshGoogleToken.bind(authController))

// Email Credentials Auth
router.post('/email-login', authController.handleEmailLogin.bind(authController))
router.post('/email-signup', authController.handleEmailSignup.bind(authController))

module.exports = router
