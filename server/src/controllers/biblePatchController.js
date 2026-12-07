'use strict'

/**
 * biblePatchController.js
 * Applies a confirmed bible diff patch to the project's story bible.
 * Called when the user clicks "Confirm & Update" in the BibleDiffModal.
 *
 * POST /api/bible/patch
 * Body: { project_id, patch: { adding[], modifying[], removing[], consequences[] }, extractedIdea }
 * Response: { success, updatedBible, changeLog }
 */
const { applyBiblePatch, getChangeLog, getStoryBible } = require('../services/bibleStore')
class BiblePatchController {
  async handlePatch(req, res) {
    try {
      const { project_id, patch } = req.body
      if (!project_id) {
        return res.status(400).json({
          error: 'project_id is required'
        })
      }
      if (!patch || typeof patch !== 'object') {
        return res.status(400).json({
          error: 'patch object is required'
        })
      }

      // Apply the patch and get the updated bible
      const updatedBible = applyBiblePatch(
        project_id,
        patch,
        req.user.id,
        req.body.expectedRevision
      )

      // Return last 5 change log entries for the BibleUpdateSummary display
      const changeLog = getChangeLog(project_id, 5, req.user.id)
      console.log(`[BiblePatch] Applied patch for project: ${project_id}`)
      console.log(
        `  Adding: ${patch.adding?.length || 0} | Modifying: ${patch.modifying?.length || 0}`
      )
      return res.json({
        success: true,
        updatedBible,
        changeLog,
        appliedPatch: patch
      })
    } catch (error) {
      console.error('[BiblePatchController] Error:', error)
      return res.status(error.status || 500).json({
        error: error.status ? error.message : 'Failed to apply bible patch'
      })
    }
  }
  async handleGet(req, res) {
    try {
      const { project_id } = req.query
      if (!project_id)
        return res.status(400).json({
          error: 'project_id is required'
        })
      const bible = getStoryBible(project_id, req.user.id)
      const changeLog = getChangeLog(project_id, 5, req.user.id)
      return res.json({
        bible,
        analysisPolicy: require('../shared/aiPolicies.cjs'),
        changeLog
      })
    } catch (error) {
      console.error('[BiblePatchController] handleGet error:', error)
      return res.status(500).json({
        error: 'Failed to fetch bible'
      })
    }
  }
  async handleSave(req, res) {
    try {
      const { project_id, bible } = req.body
      if (!project_id)
        return res.status(400).json({
          error: 'project_id is required'
        })
      if (!bible || typeof bible !== 'object')
        return res.status(400).json({
          error: 'bible is required'
        })
      const { saveStoryBible } = require('../services/bibleStore')
      const success = saveStoryBible(project_id, bible, req.user.id, req.body.expectedRevision)
      if (!success) throw new Error('Failed to save bible file')
      return res.json({
        success: true,
        bible: success
      })
    } catch (error) {
      console.error('[BiblePatchController] handleSave error:', error)
      return res.status(error.status || 500).json({
        error: error.status ? error.message : 'Failed to save bible'
      })
    }
  }
}
module.exports = new BiblePatchController()
