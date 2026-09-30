const express = require('express')
const router = express.Router()
const { withAIRequest } = require('../services/aiRequestContext')

const chatController = require('../controllers/chatController')
const biblePatchController = require('../controllers/biblePatchController')
const summarizeController = require('../controllers/summarizeController')
const critiqueController = require('../controllers/critiqueController')
const snapshotController = require('../controllers/snapshotController')
const consistencyController = require('../controllers/consistencyController')

// ── Chat ───────────────────────────────────────────────────────────────────────
router.post('/chat', withAIRequest(chatController.handleChat.bind(chatController)))
router.post('/snapshot', withAIRequest(snapshotController.handleSnapshot.bind(snapshotController)))

// ── Consistency Checker ───────────────────────────────────────────────────────
router.post(
  '/consistency/extract',
  withAIRequest(consistencyController.handleExtract.bind(consistencyController))
)
router.post(
  '/consistency/consolidate',
  withAIRequest(consistencyController.handleConsolidate.bind(consistencyController))
)

// ── Bible ──────────────────────────────────────────────────────────────────────
router.post('/bible/patch', biblePatchController.handlePatch.bind(biblePatchController))
router.get('/bible', biblePatchController.handleGet.bind(biblePatchController))
router.post('/bible', biblePatchController.handleSave.bind(biblePatchController))

// ── Session Summary ────────────────────────────────────────────────────────────
router.post(
  '/summarize',
  withAIRequest(summarizeController.handleSummarize.bind(summarizeController))
)

// ── Critique ───────────────────────────────────────────────────────────────────
router.post('/critique', withAIRequest(critiqueController.handleCritique.bind(critiqueController)))

module.exports = router
