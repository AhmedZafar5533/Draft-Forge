'use strict'
// Offline structural audit only. Never replace raw outputs or make model calls.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const quality = require('../server/src/services/qualityEvaluation')
const { summarize } = require('./evaluate-ai-execution.cjs')
const hash = (text) => createHash('sha256').update(text).digest('hex')
function auditReport(report) {
  if (report.suiteName !== 'holdout' || !report.freeze || !report.suiteFixtures)
    throw new Error('Audit requires a recorded, frozen first-pass report')
  const audited = {
    ...report,
    sourceReport: 'recorded_first_pass',
    generatedProviderCalls: 0,
    rows: report.rows.map((row) => {
      if (!row.answer || !row.judgement) return row
      const fixture = report.suiteFixtures.find((item) => item.id === row.id)
      if (!fixture) throw new Error(`Missing frozen fixture: ${row.id}`)
      return { ...row, semanticScores: quality.semanticScore(fixture, row.answer, row.judgement) }
    })
  }
  summarize(audited, report.suiteFixtures)
  const warnings = audited.rows.flatMap((row) =>
    (row.semanticScores?.adjudicationWarnings || []).map((warning) => ({ id: row.id, warning }))
  )
  const productionUnits = report.rows.flatMap((row) =>
    (row.productionReview?.outlineCoverage || []).map((unit) => ({ caseId: row.id, ...unit }))
  )
  return {
    generatedAt: new Date().toISOString(),
    assessment: 'offline_structural_audit_of_unchanged_first_pass_outputs',
    generatedProviderCalls: 0,
    rawMetrics: report.metrics,
    auditedMetrics: audited.metrics,
    counts: audited.counts,
    warnings,
    productionReview: {
      units: productionUnits.length,
      covered: productionUnits.filter((unit) => unit.status === 'covered').length,
      missing: productionUnits.filter((unit) => unit.status === 'missing').length,
      uncertain: productionUnits.filter((unit) => unit.status === 'uncertain'),
      findings: report.rows.flatMap((row) =>
        (row.productionReview?.findings || []).map((finding) => ({ caseId: row.id, ...finding }))
      ),
      withheldFindings: report.rows.flatMap((row) =>
        (row.productionReview?.rejected || []).map((finding) => ({ caseId: row.id, ...finding }))
      )
    },
    automatedGatesAfterStructuralAudit: audited.automatedGates,
    modelJudgementsHumanVerified: false,
    releaseReady: false,
    limitation:
      'The audit fixes an impossible recall credit; all remaining semantic judgements still come from the writer’s model. This is not a fresh holdout or a human review.'
  }
}
if (require.main === module) {
  const input = process.argv[2],
    output = process.argv[3]
  if (!input || !output || path.resolve(input) === path.resolve(output))
    throw new Error('Use INPUT OUTPUT with a separate, new audit file')
  const source = fs.readFileSync(input, 'utf8')
  const audit = auditReport(JSON.parse(source))
  audit.sourceReport = input
  audit.sourceReportHash = hash(source)
  audit.auditedEvaluatorHash = hash(
    fs.readFileSync(path.resolve(__dirname, '../server/src/services/qualityEvaluation.js'))
  )
  fs.writeFileSync(output, JSON.stringify(audit, null, 2) + '\n', { flag: 'wx' })
  console.log(JSON.stringify({ output, warnings: audit.warnings, metrics: audit.auditedMetrics }))
}
module.exports = { auditReport }
