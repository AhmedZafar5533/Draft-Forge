'use strict'
const { createHmac, randomBytes, timingSafeEqual } = require('node:crypto')
const policy = require('../shared/storyRules.cjs')
const { fail } = require('./validation')
// Configure the same private secret on every worker. The process-local fallback
// safely invalidates old receipts on restart in single-worker development.
const secret = process.env.RULE_EVALUATION_SECRET || randomBytes(32)
const signature = (value) =>
  createHmac('sha256', secret).update(JSON.stringify(value)).digest('hex')
function signEvaluation(evaluation, { owner, projectId, registry, source }) {
  const receipt = {
    owner,
    projectId,
    registryRevision: registry.revision,
    basis: policy.basis(registry, source?.chapterIndex ?? Infinity),
    chapterId: source?.chapterId || null,
    chapterIndex: source?.chapterIndex ?? null,
    sourceHash: source?.sourceHash || null,
    expires: Date.now() + 30 * 60 * 1000
  }
  const value = { ...evaluation, receipt }
  return { ...value, signature: signature(value) }
}
function verifyEvaluation(signed, { owner, projectId, registry, source }) {
  if (!signed || typeof signed.signature !== 'string' || !/^[a-f0-9]{64}$/.test(signed.signature))
    fail('Rule evaluation is not authenticated; retry analysis', 409)
  const { signature: supplied, ...value } = signed
  if (!timingSafeEqual(Buffer.from(supplied, 'hex'), Buffer.from(signature(value), 'hex')))
    fail('Rule evaluation changed; retry analysis', 409)
  const receipt = value.receipt
  if (
    !receipt ||
    receipt.owner !== owner ||
    receipt.projectId !== projectId ||
    receipt.expires < Date.now() ||
    receipt.registryRevision !== registry.revision ||
    receipt.basis !== policy.basis(registry, source?.chapterIndex ?? Infinity) ||
    receipt.chapterId !== (source?.chapterId || null) ||
    receipt.chapterIndex !== (source?.chapterIndex ?? null) ||
    receipt.sourceHash !== (source?.sourceHash || null)
  )
    fail('Rule evaluation is stale or belongs to another project', 409)
  const evaluation = { ...value }
  delete evaluation.receipt
  return evaluation
}
module.exports = { signEvaluation, verifyEvaluation }
