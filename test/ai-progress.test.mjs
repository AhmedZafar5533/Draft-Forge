import { test } from 'node:test'
import assert from 'node:assert/strict'
import { advanceProgress, finishProgress, statusStep, toolStep } from '../src/shared/aiProgress.js'
import { chapterContextIndex } from '../src/renderer/src/utils/contextIndex.js'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire, Module } from 'node:module'
const require = createRequire(import.meta.url)

test('progress preserves completed steps across parallel retrieval and response streaming', () => {
  let steps = advanceProgress([], statusStep('reasoning'), 100)
  const memory = toolStep({ id: 'memory', name: 'search_project_memory' }, 0)
  const passage = toolStep(
    { id: 'passage', name: 'read_manuscript_passage', arguments: { fileId: 'chapter-3' } },
    0,
    { 'chapter-3': { name: 'The Oath and the Ash' } }
  )
  steps = advanceProgress(steps, memory, 200)
  steps = advanceProgress(steps, { ...passage, parallel: true }, 201)
  assert.equal(steps[0].status, 'complete')
  assert.equal(steps.filter((step) => step.status === 'active').length, 2)
  assert.equal(steps.at(-1).label, 'Reading The Oath and the Ash')
  steps = advanceProgress(steps, { ...memory, status: 'complete', parallel: true }, 300)
  assert.equal(steps.filter((step) => step.status === 'active').length, 1)
  steps = advanceProgress(steps, statusStep('reasoning', 1), 400)
  steps = advanceProgress(steps, statusStep('streaming', 1), 500)
  assert.equal(steps.filter((step) => step.status === 'active').length, 1)
  assert.equal(steps.at(-1).label, 'Writing response')
  assert.equal(steps[1].startedAt, 200)
  assert.equal(steps[1].completedAt, 300)
  assert.ok(finishProgress(steps, 'complete', 600).every((step) => step.status === 'complete'))
})

test('cancellation closes active steps while preserving finished and unavailable lookups', () => {
  let steps = advanceProgress(
    [],
    { id: 'memory', label: 'Reading memory', status: 'complete' },
    100
  )
  steps = advanceProgress(
    steps,
    { id: 'source', label: 'Reading source', status: 'unavailable' },
    200
  )
  steps = advanceProgress(steps, statusStep('reasoning'), 300)
  const finished = finishProgress(steps, 'cancelled', 400)
  assert.deepEqual(
    finished.map((step) => step.status),
    ['complete', 'unavailable', 'cancelled']
  )
})

test('the chapter index stays small and respects the selected story boundary', () => {
  const files = Array.from({ length: 100 }, (_, index) => ({
    id: `chapter-${index}`,
    name: `Chapter ${index + 1}`
  }))
  const result = chapterContextIndex(files, 'Compare Chapter 3 and Chapter 8.', 20)
  assert.equal(result.totalChapters, 21)
  assert.ok(result.catalog.length <= 6)
  assert.ok(result.catalog.some((entry) => entry.chapter === 3))
  assert.ok(result.catalog.some((entry) => entry.chapter === 8))
  assert.ok(result.catalog.every((entry) => entry.chapter <= 21))
  assert.ok(!JSON.stringify(result).includes('content'))
})

test('the process disclosure shows real steps before answering and collapses for streaming and review', async () => {
  const { build } = require('esbuild')
  const React = require('react')
  const { renderToStaticMarkup } = require('react-dom/server')
  const entry = fileURLToPath(
    new URL('../src/renderer/src/components/ui/ResponseProgress.jsx', import.meta.url)
  )
  const compiled = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'cjs',
    jsx: 'automatic',
    packages: 'external',
    logLevel: 'silent'
  })
  const filename = path.join(path.dirname(fileURLToPath(import.meta.url)), 'progress-preview.cjs')
  const output = new Module(filename)
  output.paths = Module._nodeModulePaths(path.dirname(filename))
  output._compile(compiled.outputFiles[0].text, filename)
  const Progress = output.exports.default
  const steps = [
    { id: 'memory', label: 'Reading memory', status: 'complete' },
    { id: 'manuscript', label: 'Searching manuscript', status: 'active' }
  ]
  const render = (msg, hasContent = false, isGenerating = true) =>
    renderToStaticMarkup(React.createElement(Progress, { msg, hasContent, isGenerating }))
  const preparing = render({ processSteps: steps })
  assert.match(preparing, /aria-expanded="true"/)
  assert.match(preparing, /Reading memory/)
  assert.match(preparing, /Searching manuscript/)
  const streaming = render(
    {
      processSteps: [
        ...steps.slice(0, 1),
        { id: 'response', label: 'Writing response', status: 'active' }
      ],
      responseStarted: true
    },
    true
  )
  assert.match(streaming, /aria-expanded="false"/)
  assert.match(streaming, /Writing response/)
  assert.doesNotMatch(streaming, /Reading memory/)
  const review = render(
    {
      processSteps: [{ id: 'review', label: 'Reviewing chapter continuity', status: 'active' }],
      responseStarted: true
    },
    true
  )
  assert.match(review, /aria-expanded="false"/)
  assert.match(review, /Reviewing chapter continuity/)
  assert.match(
    render({ processSteps: steps, status: 'cancelled' }, false, false),
    /Response stopped/
  )
})
