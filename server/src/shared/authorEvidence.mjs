// Legacy chat messages embed files inline. Quarantining those blocks prevents
// a quote from manuscript dialogue from satisfying an author-memory anchor.
function authorEvidence(content) {
  if (typeof content !== 'string') return ''
  return content
    .replace(/\[Attached File:[^\]]+\][\s\S]*?"""[\s\S]*?"""/gi, '')
    .replace(/\[Attached File:[^\]]+\][\s\S]*/gi, '')
    .replace(/```[\s\S]*?(?:```|$)/g, '')
    .replace(/^\s*>.*$/gm, '')
    .trim()
}
export { authorEvidence }
