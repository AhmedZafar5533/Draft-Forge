'use strict'
const { assertSafeJson, fail } = require('../services/validation')
const { evaluateRules, freshBible } = require('../services/storyRuleEvaluator')
const policy = require('../shared/storyRules.cjs')
const ai = require('../services/aiService')
const { verifyEvaluation } = require('../services/ruleEvaluationReceipt')
module.exports = {
  async evaluate(req, res) {
    try {
      assertSafeJson(req.body)
      const {
        project_id,
        registry,
        candidates,
        expectedCanonRevision,
        source,
        observations = []
      } = req.body
      policy.validateRegistry(registry)
      if (
        registry.projectId !== project_id ||
        !Array.isArray(candidates) ||
        candidates.length > policy.MAX_CANDIDATES
      )
        fail('Invalid rule proposal')
      if (!Array.isArray(observations) || observations.length > 300)
        fail('Invalid story observations')
      if (
        source &&
        (typeof source.text !== 'string' ||
          source.text.length > 100000 ||
          source.text.trim() !== source.text ||
          typeof source.chapterId !== 'string' ||
          !Number.isInteger(source.chapterIndex) ||
          source.chapterIndex < 0 ||
          !/^[a-f0-9]{64}$/.test(source.sourceHash || '') ||
          require('node:crypto').createHash('sha256').update(source.text).digest('hex') !==
            source.sourceHash)
      )
        fail('Invalid chapter evidence', 409)
      const bible = freshBible(project_id, req.user.id, expectedCanonRevision)
      const evaluation = await evaluateRules({
        registry,
        candidates: candidates.map((p) => ({ ...p, manual: !source })),
        source,
        observations,
        bible,
        ai
      })
      freshBible(project_id, req.user.id, bible._revision)
      res.json({ evaluation })
    } catch (error) {
      res.status(error.status || 500).json({ error: error.message })
    }
  },
  verify(req, res) {
    try {
      assertSafeJson(req.body)
      const { project_id, registry, source, evaluation } = req.body
      policy.validateRegistry(registry)
      if (registry.projectId !== project_id) fail('Rules belong to a different project')
      const verified = verifyEvaluation(evaluation, {
        owner: req.user.id,
        projectId: project_id,
        registry,
        source
      })
      freshBible(project_id, req.user.id, verified.canonRevision)
      res.json({ evaluation: verified })
    } catch (error) {
      res.status(error.status || 500).json({ error: error.message })
    }
  }
}
