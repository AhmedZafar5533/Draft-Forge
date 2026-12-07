'use strict'
// Combine bounded evaluation phases without modifying their original records.
// Later rows replace earlier rows by case ID; provenance and superseded outputs
// remain explicit, including any changed generation/adjudication policies.
const fs = require('node:fs')
const { summarize } = require('./evaluate-ai-execution.cjs')
const fixtures = require('../test/fixtures/ai-execution-quality.cjs')
function mergeReports(reports, paths) {
  const byId = new Map(),
    superseded = []
  reports.forEach((report, index) => {
    for (const row of report.rows) {
      if (row.status !== 'complete' || !row.semanticScores) continue
      const earlier = byId.get(row.id)
      if (earlier) superseded.push({ id: row.id, report: earlier.sourceReport })
      byId.set(row.id, {
        ...row,
        sourceReport: paths[index],
        ...(row.semanticAssessmentFrom && earlier
          ? { totalMs: earlier.totalMs, reviewVerificationMs: row.totalMs }
          : {}),
        generationPolicies: row.generationPolicies || report.policies,
        adjudicationPolicies: row.adjudicationPolicies || report.policies
      })
    }
  })
  const latest = reports.at(-1)
  const merged = {
    generatedAt: new Date().toISOString(),
    mode: 'combined_bounded_evaluation_phases',
    sourceReport: paths,
    scope:
      'Composite of retained evidence/continuity cases and the completed writing follow-up. This is not a single uniform generation run. Original adverse outputs remain in the source reports. Semantic assessments are model judgements, with human/author review pending.',
    policies: latest.policies,
    thresholds: latest.thresholds,
    calibration: latest.calibration,
    humanReview: latest.humanReview,
    rows: fixtures.map((fixture) => byId.get(fixture.id)).filter(Boolean),
    superseded,
    providerCalls: reports.reduce((total, report) => total + report.providerCalls, 0),
    tokens: reports.reduce((total, report) => total + report.tokens, 0),
    estimatedExposure: reports.reduce((total, report) => total + report.estimatedExposure, 0),
    generatedProviderCalls: 0,
    runs: reports.map((report, index) => ({
      report: paths[index],
      policies: report.policies,
      providerCalls: report.providerCalls,
      tokens: report.tokens,
      estimatedExposure: report.estimatedExposure,
      budget: {
        maxProviderCalls: report.thresholds.maxProviderCalls,
        maxEstimatedTokens: report.thresholds.maxEstimatedTokens
      },
      stopReason: report.error || null
    }))
  }
  summarize(merged, fixtures)
  return merged
}
if (require.main === module) {
  const index = process.argv.indexOf('--output')
  const paths = process.argv.slice(2, index)
  const output = process.argv[index + 1]
  if (index < 0 || !output || paths.length < 2 || paths.includes(output))
    throw new Error('Use REPORT1 REPORT2 --output NEW_REPORT; original reports must be preserved')
  const merged = mergeReports(
    paths.map((file) => JSON.parse(fs.readFileSync(file, 'utf8'))),
    paths
  )
  fs.writeFileSync(output, JSON.stringify(merged, null, 2) + '\n')
  console.log(
    JSON.stringify({
      output,
      counts: merged.counts,
      metrics: merged.metrics,
      automatedQualityPassed: merged.automatedQualityPassed,
      runs: merged.runs
    })
  )
}
module.exports = { mergeReports }
