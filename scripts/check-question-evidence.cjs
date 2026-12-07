'use strict'
// Local retrieval/packing checks only. No provider calls or semantic answer grading.
const fs = require('node:fs')
const { createHash } = require('node:crypto')
const { pathToFileURL } = require('node:url')
const path = require('node:path')
const { evidencePlan } = require('../server/src/shared/evidencePlan.cjs')
const { packResults } = require('../server/src/services/contextPolicy')
const { decisiveCoverage } = require('./manuscript-evidence-coverage.cjs')
async function main() {
  const { executeContextTool } = await import(
    pathToFileURL(path.resolve('src/main/services/projectContextTools.js'))
  )
  const cases = [
    {
      id: 'final-outcome',
      question: 'Who ultimately holds the copper atlas?',
      boundary: 3,
      query: 'copper atlas',
      chapters: [
        'Ari holds the copper atlas.',
        'Ari passed the copper atlas to Jo.',
        'Jo passed the copper atlas to Li.',
        'The unrelated lantern failed.'
      ],
      references: [2]
    },
    {
      id: 'earlier-boundary',
      question: 'Who holds the copper atlas now?',
      boundary: 0,
      query: 'copper atlas',
      chapters: ['Ari holds the copper atlas.', 'Jo passed the copper atlas to Li.'],
      references: [0]
    },
    {
      id: 'explicit-boundary',
      question: 'Who holds the copper atlas through chapter 1?',
      boundary: 1,
      query: 'copper atlas',
      chapters: ['Ari holds the copper atlas.', 'Jo passed the copper atlas to Li.'],
      references: [0]
    },
    {
      id: 'history',
      question: 'Trace all transfers of the copper atlas.',
      boundary: 2,
      query: 'copper atlas',
      chapters: [
        'Ari holds the copper atlas.',
        'Ari passed the copper atlas to Jo.',
        'Jo passed the copper atlas to Li.'
      ],
      references: [0, 1, 2]
    },
    {
      id: 'causal-resolution',
      question: 'What caused the Unit A failure?',
      boundary: 2,
      query: 'Unit failure',
      chapters: [
        'Unit A failed. Neri suspected sabotage.',
        'Unit A failed because maintenance fitted a reversed gasket.',
        'Unit B failed because its filter was blocked.'
      ],
      references: [1]
    }
  ]
  const rows = []
  for (const scenario of cases) {
    const tree = Object.fromEntries(
      scenario.chapters.map((_text, index) => [
        `ch-${index + 1}`,
        { id: `ch-${index + 1}`, type: 'file', name: `Scene ${index + 1}` }
      ])
    )
    // Required quotes are declared before retrieval. They never enter tool scope or arguments.
    const requirements = scenario.references.map((index, i) => ({
      id: `fact-${i + 1}`,
      referenceIds: [`ch-${index + 1}`],
      decisiveEvidence: [{ sourceId: `ch-${index + 1}`, quote: scenario.chapters[index] }]
    }))
    const sources = scenario.chapters
      .map((text, index) => ({ id: `ch-${index + 1}`, text, chapterIndex: index }))
      .filter((source) => source.chapterIndex <= scenario.boundary)
    const scope = {
      userMessage: scenario.question,
      chapterIndex: scenario.boundary,
      useNarrativeSummaries: true
    }
    const result = await executeContextTool({
      project: 'q3-local-check',
      tree,
      sessions: {},
      scope,
      readFile: async (file) => ({
        success: true,
        content: scenario.chapters[Number(file.id.slice(3)) - 1]
      }),
      tool: { name: 'search_manuscript', arguments: { query: scenario.query } }
    })
    const packed = packResults(
      { stage: 'chat', evidencePlan: evidencePlan(scenario.question, scope) },
      [{ id: scenario.id, result }]
    )
    const coverage = decisiveCoverage({
      requirements,
      sources,
      boundary: scenario.boundary,
      result: { tools: [{ result }], metadata: { synthesisEvidence: packed.deliveryEvidence } }
    })
    rows.push({
      id: scenario.id,
      question: scenario.question,
      plan: evidencePlan(scenario.question, scope),
      retrievalCharacters: packed.retrievalCharacters,
      sources: packed.deliveryEvidence,
      coverage,
      passed:
        coverage.rows.every((row) => row.retrieved && row.reachedSynthesis) &&
        packed.retrievalCharacters <= 6000
    })
  }
  const files = [
    'server/src/shared/evidencePlan.cjs',
    'src/shared/aiContext.js',
    'src/main/services/projectContextTools.js',
    'server/src/services/contextPolicy.js',
    'scripts/manuscript-evidence-coverage.cjs',
    'scripts/check-question-evidence.cjs'
  ]
  const report = {
    version: 'question-evidence-check-v1',
    checkScope: 'deterministic local retrieval and actual packing; not live model accuracy',
    providerCalls: 0,
    semanticAnswerAccuracy: 'not_measured',
    rows,
    passed: rows.every((row) => row.passed),
    sourceHashes: Object.fromEntries(
      files.map((file) => [file, createHash('sha256').update(fs.readFileSync(file)).digest('hex')])
    )
  }
  if (process.argv[2])
    fs.writeFileSync(process.argv[2], JSON.stringify(report, null, 2) + '\n', { flag: 'wx' })
  else process.stdout.write(JSON.stringify(report, null, 2) + '\n')
  if (!report.passed) process.exitCode = 1
}
main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
