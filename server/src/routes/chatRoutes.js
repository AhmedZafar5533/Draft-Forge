const express = require('express')
const router = express.Router()
const { withAIRequest } = require('../services/aiRequestContext')

const chatController = require('../controllers/chatController')
const biblePatchController = require('../controllers/biblePatchController')
const summarizeController = require('../controllers/summarizeController')
const critiqueController = require('../controllers/critiqueController')
const snapshotController = require('../controllers/snapshotController')
const consistencyController = require('../controllers/consistencyController')
const projectMemoryController = require('../controllers/projectMemoryController')
const embeddingController = require('../controllers/embeddingController')

// ── Chat ───────────────────────────────────────────────────────────────────────
router.post('/chat', withAIRequest(chatController.handleChat.bind(chatController)))
router.post('/snapshot', withAIRequest(snapshotController.handleSnapshot.bind(snapshotController)))
router.post('/memory/extract', withAIRequest(projectMemoryController.extract))
router.post('/memory/style', withAIRequest(projectMemoryController.style))
router.get('/memory/embedding-config', embeddingController.config)
router.post('/memory/embeddings', withAIRequest(embeddingController.embed))

// ── Consistency Checker ───────────────────────────────────────────────────────
router.post(
  '/consistency/extract',
  withAIRequest(consistencyController.handleExtract.bind(consistencyController))
)
router.post(
  '/consistency/consolidate',
  withAIRequest(consistencyController.handleConsolidate.bind(consistencyController))
)

router.post(
  '/rules/evaluate',
  withAIRequest(require('../controllers/storyRulesController').evaluate)
)
router.post('/rules/verify', require('../controllers/storyRulesController').verify)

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
