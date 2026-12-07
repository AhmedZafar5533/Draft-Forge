import fs from 'node:fs'
import os from 'node:os'
import { performance } from 'node:perf_hooks'
import { extractPlainText, getOrderedManuscriptFiles } from '../src/renderer/src/utils/textUtils.js'
import { createEditorProjection } from '../src/renderer/src/utils/editorProjection.js'
import {
  projectWorkload,
  longChatWorkload,
  multiSectionChapterWorkload
} from '../test/fixtures/project-workloads.mjs'

const items = projectWorkload()
const chat = longChatWorkload()
const multiSection = multiSectionChapterWorkload()
function measure(name, operation) {
  operation()
  const timings = []
  for (let i = 0; i < 7; i++) {
    const start = performance.now()
    operation()
    timings.push(performance.now() - start)
  }
  timings.sort((a, b) => a - b)
  return { name, medianMs: Number(timings[3].toFixed(2)), maxMs: Number(timings[6].toFixed(2)) }
}
const characters = Object.values(items).reduce(
  (sum, item) => sum + extractPlainText(item.content).length,
  0
)
let projections = 0
const editor = { state: { doc: items['chapter-0'].content } }
const projection = createEditorProjection(editor, (doc) => {
  projections++
  return extractPlainText(doc)
})
const measurements = [
  measure('Traverse 50 ordered chapters', () => getOrderedManuscriptFiles(items)),
  measure('Extract all manuscript text', () =>
    getOrderedManuscriptFiles(items).map((file) => extractPlainText(file.content))
  ),
  measure('Serialize one chapter for save', () => JSON.stringify(items['chapter-0'].content)),
  measure('Serialize 500 chat messages', () => JSON.stringify(chat)),
  measure('Extract multi-section chapter text', () => extractPlainText(multiSection)),
  measure('Read cached editor projection 10000 times', () => {
    for (let i = 0; i < 10000; i++) projection.getSnapshot()
  })
]
if (projections !== 1) throw new Error('Unchanged editor documents must reuse the projection')
const report = {
  generatedAt: new Date().toISOString(),
  node: process.version,
  platform: `${process.platform}/${process.arch}`,
  cpu: os.cpus()[0]?.model,
  chapters: 50,
  characters,
  chatMessages: chat.length,
  multiSectionCharacters: extractPlainText(multiSection).length,
  measurements,
  limits:
    'Synthetic data-path timings only; excludes editor rendering, disk, network and AI latency. No universal latency threshold is asserted.'
}
const output = process.argv[2] || new URL('../docs/performance-baseline.json', import.meta.url)
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify(report, null, 2))
