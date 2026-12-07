'use strict'
// Structural checks are independent of a model's opinion about meaning.
const exact = (text, quote) =>
  typeof quote === 'string' && quote.length >= 4 && text.includes(quote)
function validateAnswerJudgement(row, answer, sources, expectedFactIds = ['fact-1']) {
  if (
    !row ||
    !Array.isArray(row.facts) ||
    row.facts.length !== expectedFactIds.length ||
    new Set(row.facts.map((fact) => fact.id)).size !== expectedFactIds.length ||
    !Array.isArray(row.unsupportedClaims)
  )
    throw Error('Invalid answer judgement')
  const facts = row.facts.map((fact) => {
    if (
      !expectedFactIds.includes(fact.id) ||
      !['answered', 'partial', 'missing', 'unknown'].includes(fact.status) ||
      typeof fact.explanation !== 'string' ||
      !Array.isArray(fact.evidence)
    )
      throw Error('Invalid fact judgement')
    const valid =
      fact.status === 'answered' &&
      exact(answer, fact.answerQuote) &&
      fact.evidence.length > 0 &&
      fact.evidence.every((evidence) =>
        sources.some(
          (source) => source.id === evidence.sourceId && exact(source.text, evidence.quote)
        )
      ) &&
      !/<\/?[|｜]{1,2}DSML[|｜]{1,2}/.test(fact.answerQuote)
    return {
      ...fact,
      credited: valid,
      warning: fact.status === 'answered' && !valid ? 'unanchored_answer_or_source' : null
    }
  })
  for (const claim of row.unsupportedClaims)
    if (!exact(answer, claim.quote) || typeof claim.explanation !== 'string')
      throw Error('Invalid unsupported-claim judgement')
  return {
    facts,
    recalledFacts: facts.filter((fact) => fact.credited).length,
    expectedFacts: expectedFactIds.length,
    unsupportedClaims: row.unsupportedClaims.length,
    warnings: facts.filter((fact) => fact.warning).map((fact) => fact.warning),
    assessment:
      'same-model semantic judgement with independent literal checks; human confirmation pending'
  }
}
function validateReviewJudgement(row, findings, targets) {
  if (
    !row ||
    !Array.isArray(row.matches) ||
    row.matches.length !== findings.length ||
    new Set(row.matches.map((match) => match.index)).size !== findings.length
  )
    throw Error('Invalid review judgement')
  for (const match of row.matches) {
    const finding = findings[match.index]
    if (
      !Number.isInteger(match.index) ||
      !finding ||
      typeof match.supported !== 'boolean' ||
      typeof match.explanation !== 'string' ||
      (match.targetId !== null && !targets.some((target) => target.id === match.targetId)) ||
      match.draftQuote !== finding.passage ||
      match.sourceQuote !== finding.source
    )
      throw Error('Invalid review match')
  }
  return {
    matchedTargets: [
      ...new Set(
        row.matches
          .filter((match) => match.supported && match.targetId !== null)
          .map((match) => match.targetId)
      )
    ],
    unannotatedWarnings: row.matches.filter((match) => match.targetId === null),
    assessment: 'target recall is provisional; unannotated warnings require human review'
  }
}
module.exports = { validateAnswerJudgement, validateReviewJudgement }
