export function ruleDiscoverySummary(before, after) {
  const previousIds = new Set((before?.proposals || []).map((proposal) => proposal.id))
  const proposals = after.proposals || []
  const newCount = proposals.filter((proposal) => !previousIds.has(proposal.id)).length
  const pending = proposals.filter((proposal) =>
    ['pending', 'unevaluated', 'invalid'].includes(proposal.status)
  ).length
  const deferred = proposals.filter((proposal) => proposal.status === 'deferred').length
  const accepted = (after.rules || []).filter((rule) => rule.status === 'active').length
  const message =
    proposals.length || accepted
      ? `${newCount} new proposals. ${pending} awaiting review, ${accepted} accepted rules${deferred ? `, ${deferred} deferred proposals` : ''}.`
      : 'No rule candidates were discovered in the selected chapters. This does not establish that the manuscript contains no rules.'
  return { newCount, pending, deferred, accepted, message }
}

// Legacy proposals and imported lore do not prove opening discovery ran. A
// committed opening scan records the exact source hashes it actually read.
export function needsOpeningRuleDiscovery(registry, files, count = 2) {
  const opening = files.slice(0, count)
  const scanned = registry.openingSources || []
  return opening.some((file, index) => {
    const previous = scanned.find((source) => source.chapterId === file.id)
    const current = registry.sources[file.id]
    return !previous || !current || previous.hash !== current.hash || previous.index !== index
  })
}
