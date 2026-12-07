'use strict'
const fs = require('node:fs')
const { hash, save } = require('./manuscript-provider-ledger.cjs')
function importAssessment(packet, submission) {
  const { packetHash, ...content } = packet
  if (
    hash(JSON.stringify(content)) !== packetHash ||
    submission.packetHash !== packetHash ||
    submission.confirmed !== true ||
    typeof submission.reviewer !== 'string' ||
    !submission.reviewer.trim()
  )
    throw Error('Manual review must confirm a named reviewer and the unchanged packet')
  if (
    !Array.isArray(submission.cases) ||
    submission.cases.length !== packet.cases.length ||
    new Set(submission.cases.map((row) => row.id)).size !== packet.cases.length
  )
    throw Error('Every case must be reviewed exactly once')
  const rows = packet.cases.map((row) => {
    const input = submission.cases.find((input) => input.id === row.id)?.responses
    if (!input || typeof input !== 'object') throw Error(`Missing manual case ${row.id}`)
    if (row.kind === 'answer') {
      const factKeys = row.requirements?.length
        ? row.requirements.map((requirement) => `fact-${requirement.id}`)
        : ['fact']
      if (
        factKeys.some((key) => !['yes', 'partial', 'no'].includes(input[key])) ||
        !['yes', 'no'].includes(input.unsupported)
      )
        throw Error(`Incomplete manual answer ${row.id}`)
    } else {
      for (let index = 0; index < row.findings.length; index++)
        if (!['yes', 'no', 'uncertain'].includes(input[`warning-${index}`]))
          throw Error(`Incomplete warning ${row.id}`)
      for (const target of row.targets)
        if (!['yes', 'no', 'uncertain'].includes(input[`target-${target.id}`]))
          throw Error(`Incomplete target ${row.id}`)
    }
    return { id: row.id, kind: row.kind, requirements: row.requirements, responses: input }
  })
  const answers = rows.filter((row) => row.kind === 'answer')
  const factRatings = answers.flatMap((row) =>
    row.requirements?.length
      ? row.requirements.map((requirement) => row.responses[`fact-${requirement.id}`])
      : [row.responses.fact]
  )
  return {
    version:
      packet.version === 'manuscript-human-review-v2'
        ? 'manuscript-manual-assessment-v2'
        : 'manuscript-manual-assessment-v1',
    packetHash,
    assessment: 'submitted_manual_assessment',
    reviewer: submission.reviewer.trim(),
    reviewedAt: new Date().toISOString(),
    rows,
    metrics: {
      questions: answers.length,
      expectedFacts: factRatings.length,
      correctFacts: factRatings.filter((rating) => rating === 'yes').length,
      partialFacts: factRatings.filter((rating) => rating === 'partial').length,
      answersWithUnsupportedClaims: answers.filter((row) => row.responses.unsupported === 'yes')
        .length
    },
    authorVoice: 'unmeasured',
    releaseReady: false
  }
}
if (require.main === module) {
  try {
    const [packetPath, submissionPath, output] = process.argv.slice(2)
    if (!packetPath || !submissionPath || !output)
      throw Error('Use PACKET.json SUBMISSION.json OUTPUT.json')
    save(
      output,
      importAssessment(
        JSON.parse(fs.readFileSync(packetPath)),
        JSON.parse(fs.readFileSync(submissionPath))
      )
    )
    console.log('Manual assessment imported; no provider calls')
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
module.exports = { importAssessment }
