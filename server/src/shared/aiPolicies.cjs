'use strict'
const policies = {
  promptVersion: 'continuity-prompt-v8',
  summaryVersion: 'chapter-summary-v2',
  reviewVersion: 'review-metadata-v1',
  candidateVersion: 'continuity-candidates-v8',
  constraintVersion: 'source-constraints-v3',
  continuityRetrievalVersion: 'draft-relevant-originals-v2',
  verificationVersion: 'continuity-verification-v14',
  model: process.env.AI_MODEL || 'deepseek-v4-flash'
}
module.exports = policies
