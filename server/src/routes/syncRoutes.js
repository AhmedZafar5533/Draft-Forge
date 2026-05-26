const express = require('express')
const {
  handleGetUrl,
  handleListFiles,
  handleDeleteFile,
  handleListProjects
} = require('../controllers/syncController')

const router = express.Router()

/**
 * POST /api/sync/url
 * Request a presigned upload or download URL.
 * Body: { operation: 'upload'|'download', relativePath: string, contentType?: string }
 */
router.post('/url', handleGetUrl)

/**
 * POST /api/sync/list
 * List all files under a user's project namespace.
 * Body: { projectName?: string }
 */
router.post('/list', handleListFiles)

/**
 * POST /api/sync/delete
 * Delete a specific file.
 * Body: { relativePath: string }
 */
router.post('/delete', handleDeleteFile)

/**
 * GET /api/sync/projects
 * List all project names for the authenticated user.
 */
router.get('/projects', handleListProjects)

module.exports = router
