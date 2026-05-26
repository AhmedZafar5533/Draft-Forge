const express = require('express')
const router = express.Router()

const chatController = require('../controllers/chatController')
const biblePatchController = require('../controllers/biblePatchController')
const summarizeController = require('../controllers/summarizeController')
const critiqueController = require('../controllers/critiqueController')
const snapshotController = require('../controllers/snapshotController')
const consistencyController = require('../controllers/consistencyController')

// ── Chat ───────────────────────────────────────────────────────────────────────
router.post('/chat', chatController.handleChat.bind(chatController))
router.post('/snapshot', snapshotController.handleSnapshot.bind(snapshotController))

// ── Consistency Checker ───────────────────────────────────────────────────────
router.post('/consistency/extract', consistencyController.handleExtract.bind(consistencyController))

// ── Bible ──────────────────────────────────────────────────────────────────────
router.post('/bible/patch', biblePatchController.handlePatch.bind(biblePatchController))
router.get('/bible', biblePatchController.handleGet.bind(biblePatchController))
router.post('/bible', biblePatchController.handleSave.bind(biblePatchController))

// ── Session Summary ────────────────────────────────────────────────────────────
router.post('/summarize', summarizeController.handleSummarize.bind(summarizeController))

// ── Critique ───────────────────────────────────────────────────────────────────
router.post('/critique', critiqueController.handleCritique.bind(critiqueController))

module.exports = router
