'use strict'
// Replay actual retrieved results. No controller answer generation or semantic grading.
const fs = require('node:fs'),
  path = require('node:path')
const { packResults } = require('../server/src/services/contextPolicy')
const { evidencePlan } = require('../server/src/shared/evidencePlan.cjs')
const { hash } = require('./manuscript-provider-ledger.cjs')
function replay(directory) {
  const rows = [],
    inputHashes = {}
  for (const suite of ['REGRESSION', 'FRESH']) {
    const file = `docs/milestones/M3_AI_QUALITY/Q5_RUN_4/books/${suite}_EVALUATION.json`
    inputHashes[file] = hash(fs.readFileSync(file))
    for (const row of JSON.parse(fs.readFileSync(file)).qa) {
      let state = {
        stage: 'chat',
        evidencePlan: evidencePlan(row.question, { chapterIndex: row.boundary })
      }
      const original = JSON.stringify(row.result.tools)
      for (const round of [...new Set(row.result.tools.map((tool) => tool.round))].sort(
        (a, b) => a - b
      ))
        state = {
          ...state,
          ...packResults(
            state,
            row.result.tools
              .filter((tool) => tool.round === round)
              .map((tool) => ({ id: tool.id, result: tool.result }))
          )
        }
      if (state.retrievalCharacters > 6000) throw Error('Offline replay exceeded the chat budget')
      if (JSON.stringify(row.result.tools) !== original)
        throw Error('Packing changed retained retrieval')
      const raw = []
      const visit = (value) => {
        if (!value || typeof value !== 'object') return
        if (value.sourceId && typeof value.text === 'string') raw.push(value)
        for (const item of Object.values(value)) if (item && typeof item === 'object') visit(item)
      }
      visit(row.result.tools.map((tool) => tool.result))
      for (const source of state.deliveryEvidence || []) {
        if (
          !raw.some(
            (item) =>
              item.sourceId === source.sourceId &&
              item.sourceRevision === source.sourceRevision &&
              item.start === source.start &&
              item.text.startsWith(source.text)
          )
        )
          throw Error('Packed text or provenance is not an original retrieved prefix')
        if (Number.isInteger(source.chapter) && source.chapter > state.evidencePlan.boundary + 1)
          throw Error('Packed manuscript crossed the requested boundary')
      }
      const annotations = row.requirements.flatMap(
        (requirement) => requirement.decisiveEvidence || []
      )
      const present = (sources, quote) =>
        sources.some(
          (source) =>
            source.chapter === Number(quote.sourceId.slice(3)) && source.text?.includes(quote.quote)
        )
      rows.push({
        suite,
        id: row.id,
        toolRounds: new Set(row.result.tools.map((tool) => tool.round)).size,
        retrievalCharactersBefore: row.result.metadata.contextCoverage.retrievalCharacters,
        retrievalCharactersAfter: state.retrievalCharacters || 0,
        deliveredRecords: (state.deliveryEvidence || []).length,
        provisionalLocators: annotations.length,
        locatorsInRaw: annotations.filter((quote) => present(raw, quote)).length,
        locatorsDeliveredBefore: annotations.filter((quote) =>
          present(row.result.metadata.synthesisEvidence || [], quote)
        ).length,
        locatorsDeliveredAfter: annotations.filter((quote) =>
          present(state.deliveryEvidence || [], quote)
        ).length,
        noInputMutation: true,
        noFabricatedPackedText: true,
        within6000CharacterLimit: true
      })
    }
  }
  const report = {
    version: 'q5-offline-book-packing-v1',
    providerCalls: 0,
    inputHashes,
    sourceHash: hash(fs.readFileSync('server/src/services/contextPolicy.js')),
    rows,
    scope:
      'Exact saved tool calls/results with current packing only. Answers and grader scores unchanged; no new retrieval, accuracy measurement or certified decisive-evidence labels.',
    totals: {
      questions: rows.length,
      locators: rows.reduce((sum, row) => sum + row.provisionalLocators, 0),
      inRaw: rows.reduce((sum, row) => sum + row.locatorsInRaw, 0),
      deliveredBefore: rows.reduce((sum, row) => sum + row.locatorsDeliveredBefore, 0),
      deliveredAfter: rows.reduce((sum, row) => sum + row.locatorsDeliveredAfter, 0)
    }
  }
  fs.mkdirSync(directory, { recursive: true })
  fs.writeFileSync(
    path.join(directory, 'OFFLINE_PACKING.json'),
    JSON.stringify(report, null, 2) + '\n',
    { flag: 'wx' }
  )
  return report
}
if (require.main === module) console.log(JSON.stringify(replay(process.argv[2]).totals))
module.exports = { replay }
