import policy from '../../shared/storyRules.cjs'

// Apply evaluation and replacement as one local registry publication. A stable
// fingerprint update must not reject the same proposal it just refreshed.
export function applyEditedRule(current, evaluation, candidate, replaces) {
  let next = policy.applyEvaluations(current, { ...evaluation, source: null })
  const identity = policy.candidate(candidate, { text: '' })?.id
  const replacement = next.proposals.find((proposal) => proposal.id === identity)
  if (!replacement)
    throw new Error('The edited proposal could not be evaluated. Its original was retained.')
  if (replaces && replaces !== identity) {
    const original = current.proposals.find((proposal) => proposal.id === replaces)
    if (!original || !['pending', 'deferred', 'unevaluated', 'invalid'].includes(original.status))
      throw new Error('The original proposal changed. Reload before editing.')
    if (
      !replacement.assessment?.complete ||
      replacement.status === 'unevaluated' ||
      replacement.status === 'invalid'
    )
      throw new Error('Comparison of the edit is incomplete. The original proposal was retained.')
    replacement.originProposalId = original.id
    replacement.originEvidence = structuredClone(original.evidence || [])
    next = policy.authorDecision(next, {
      type: 'reject',
      proposalId: replaces,
      reason: 'Replaced by an author-edited proposal'
    })
  }
  return next
}
