export const getIssueKey = (issue) =>
  `${issue.ruleId || issue.source}-${issue.start}-${issue.end}-${issue.actual}`
export const getErrorKey = (error) => `${error.word}-${error.globalStart}`
export const MAX_SUGGESTIONS = 6

// Replace only the changed portion so surrounding words keep their marks.
export function proofreadingEdit(actual, replacement, pmFrom) {
  let prefix = 0
  while (
    prefix < actual.length &&
    prefix < replacement.length &&
    actual[prefix] === replacement[prefix]
  )
    prefix++
  // Never put an edit boundary in the middle of a surrogate pair.
  if (prefix > 0 && /[\uDC00-\uDFFF]/.test(actual[prefix] || replacement[prefix] || '')) prefix--
  let suffix = 0
  while (
    suffix < actual.length - prefix &&
    suffix < replacement.length - prefix &&
    actual[actual.length - 1 - suffix] === replacement[replacement.length - 1 - suffix]
  )
    suffix++
  if (
    suffix > 0 &&
    /[\uDC00-\uDFFF]/.test(
      actual[actual.length - suffix] || replacement[replacement.length - suffix] || ''
    )
  )
    suffix--
  return {
    from: pmFrom + prefix,
    to: pmFrom + actual.length - suffix,
    text: replacement.slice(prefix, replacement.length - suffix)
  }
}
