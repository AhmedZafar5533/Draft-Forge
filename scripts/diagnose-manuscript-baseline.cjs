'use strict'
// Offline diagnosis of retained outputs. Never overwrites scores or calls a provider.
const fs = require('node:fs'),
  path = require('node:path')
const { hash } = require('./manuscript-provider-ledger.cjs')
const {
  VERSION,
  assessAnswerJudgement,
  diagnoseReviewOutput,
  reviewStageCounters
} = require('./manuscript-assessment.cjs')
function diagnose(directory) {
  const hashes = {}
  const read = (file) => {
    const bytes = fs.readFileSync(path.join(directory, file))
    hashes[file] = hash(bytes)
    return JSON.parse(bytes)
  }
  const protocol = read('TEST_PROTOCOL.json'),
    annotations = read('ANNOTATIONS.json'),
    ledger = read('PROVIDER_CALLS.json')
  if (hashes['ANNOTATIONS.json'] !== protocol.annotationsHash)
    throw Error('Historical annotations changed')
  const suites = []
  for (const suite of ['regression', 'fresh']) {
    const generated = read(`${suite.toUpperCase()}_GENERATION.json`)
    const report = read(`${suite.toUpperCase()}_EVALUATION.json`)
    const questions = report.qa.map((row) => {
      const query = annotations.suites[suite].queries.find((query) => query.id === row.id)
      const sources = generated.chapters.slice(0, query.boundary + 1).map((chapter, index) => ({
        id: `ch-${index + 1}`,
        chapterIndex: index,
        text: chapter.text
      }))
      // Diagnose the original one-row contract only. Do not retrofit atomic scores.
      const requirements = [
        {
          id: 'fact-1',
          proposition: query.fact,
          boundary: query.boundary,
          referenceIds: query.chapters.map((index) => `ch-${index + 1}`)
        }
      ]
      const assessment = assessAnswerJudgement(
        row.judgement,
        row.result?.answer || '',
        sources,
        requirements,
        query.boundary
      )
      return {
        id: row.id,
        historicalError: row.error || null,
        historicalCreditedCount: row.scores?.recalledFacts || 0,
        diagnosis: assessment.diagnostics,
        structurallyValidFactRows: assessment.assessedFacts,
        unsupportedClaimAssessment: assessment.unsupportedClaimAssessment,
        semanticReassessment: 'not_performed'
      }
    })
    const primary = ledger.calls
      .filter((call) => call.task.startsWith(`review-${suite}-`) && call.content)
      .filter((call) => !call.task.startsWith('judge-'))
      .map((call) => {
        const body = read(call.inputPath)
        if (hash(JSON.stringify(body)) !== call.inputHash)
          throw Error('Historical provider input changed')
        const request = JSON.parse(body.messages.find((message) => message.role === 'user').content)
        return {
          task: call.task,
          sequence: call.sequence,
          ...diagnoseReviewOutput(call.content, request, String(call.sequence))
        }
      })
    suites.push({
      suite,
      questions,
      historicalRejectedJudgements: questions.filter((row) => row.historicalError).length,
      diagnosedIssuesByReason: questions
        .flatMap((row) => row.diagnosis)
        .reduce((counts, issue) => {
          counts[issue.reason] = (counts[issue.reason] || 0) + 1
          return counts
        }, {}),
      primaryReviews: primary,
      rawPrimaryCandidates: primary.reduce((sum, row) => sum + row.candidates.length, 0),
      literalAnchoredMissingAuthorDecision: primary
        .flatMap((row) => row.candidates)
        .filter(
          (row) =>
            row.draftAnchored &&
            row.sourceAnchored &&
            row.diagnostics.includes('missing_or_invalid_authorDecision')
        ).length,
      reviewStages: report.reviews.map((row) => {
        const candidates = primary
          .filter((entry) => entry.task === `review-${suite}-${row.chapter}-${row.variant}`)
          .flatMap((entry) => entry.candidates)
        return {
          chapter: row.chapter,
          variant: row.variant,
          ...reviewStageCounters(row.result),
          primaryCandidates: candidates.length,
          primaryCandidateStatus: 'observed_from_retained_provider_outputs',
          repairedCandidates: 0,
          repairStatus: 'no_review_repair_in_historical_pipeline',
          validationDiagnosticCounts: candidates
            .flatMap((candidate) => candidate.diagnostics)
            .reduce((counts, reason) => {
              counts[reason] = (counts[reason] || 0) + 1
              return counts
            }, {}),
          publicationTrace: (row.result?.findings || []).map((finding) => ({
            passage: finding.passage,
            source: finding.source,
            sourceIdentity: finding.sourceIdentity,
            originalCandidateIds: candidates
              .filter(
                (candidate) =>
                  candidate.original.passage === finding.passage &&
                  candidate.original.source === finding.source &&
                  (!finding.sourceIdentity || candidate.sourceIdentity === finding.sourceIdentity)
              )
              .map((candidate) => candidate.id)
          }))
        }
      })
    })
  }
  for (const [file, digest] of Object.entries(hashes))
    if (hash(fs.readFileSync(path.join(directory, file))) !== digest)
      throw Error('Historical input changed during diagnosis')
  return {
    version: VERSION,
    scope:
      'offline structural diagnosis; original scores unchanged; no repaired or newly credited outputs',
    providerCalls: 0,
    humanReview: 'pending',
    voice: 'unmeasured',
    inputHashes: hashes,
    suites
  }
}
if (require.main === module) {
  const [directory, output] = process.argv.slice(2)
  if (!directory || !output || path.resolve(output).startsWith(path.resolve(directory) + path.sep))
    throw Error('Use INPUT_RUN NEW_OUTPUT_FILE outside the preserved input run')
  const result = diagnose(path.resolve(directory))
  fs.mkdirSync(path.dirname(path.resolve(output)), { recursive: true })
  fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' })
  console.log(
    JSON.stringify({
      output,
      providerCalls: 0,
      suites: result.suites.map(
        ({
          suite,
          historicalRejectedJudgements,
          rawPrimaryCandidates,
          literalAnchoredMissingAuthorDecision
        }) => ({
          suite,
          historicalRejectedJudgements,
          rawPrimaryCandidates,
          literalAnchoredMissingAuthorDecision
        })
      )
    })
  )
}
module.exports = { diagnose }
