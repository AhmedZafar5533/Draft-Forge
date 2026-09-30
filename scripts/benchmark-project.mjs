import fs from 'node:fs'
import os from 'node:os'
import { performance } from 'node:perf_hooks'
import { extractPlainText, getOrderedManuscriptFiles } from '../src/renderer/src/utils/textUtils.js'
import { createEditorProjection } from '../src/renderer/src/utils/editorProjection.js'

const chapter = (id) => ({
  id,
  name: id,
  type: 'file',
  content: {
    type: 'doc',
    content: Array.from({ length: 100 }, () => ({
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: 'The writer returned to the quiet room to review the manuscript. '.repeat(16)
        }
      ]
    }))
  }
})
const items = { root: { id: 'root', type: 'folder', children: [] } }
for (let i = 0; i < 50; i++) {
  const id = `chapter-${i}`
  items[id] = chapter(id)
  items.root.children.push(id)
}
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
  measurements,
  limits:
    'Synthetic data-path timings only; excludes editor rendering, disk, network and AI latency. No universal latency threshold is asserted.'
}
const output = new URL('../docs/performance-baseline.json', import.meta.url)
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify(report, null, 2))
