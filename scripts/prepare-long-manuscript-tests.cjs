'use strict'
// Bind controlled errors to real generated prose BEFORE evaluating the app.
// Generation input and original text are never rewritten to fit the tests.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const root = path.resolve(__dirname, '..')
const { assemble, wordCount } = require('./test-long-manuscript.cjs')
const plan = require('../test/fixtures/long-manuscript-plan.cjs')
const hash = (value) => createHash('sha256').update(value).digest('hex')
function validateAnnotations(chapters, annotations) {
  if (!Array.isArray(annotations.seeds) || annotations.seeds.length !== plan.seeds.length)
    throw new Error('Keep all six planned controlled error categories')
  if (new Set(annotations.seeds.map((seed) => seed.id)).size !== plan.seeds.length)
    throw new Error('Duplicate controlled error category')
  for (const seed of annotations.seeds) {
    const original = plan.seeds.find((item) => item.id === seed.id)
    if (
      !original ||
      original.chapter !== seed.chapter ||
      original.basisChapter !== seed.basisChapter ||
      original.meaning !== seed.meaning
    )
      throw new Error(
        'Actual quote annotations cannot change the planned error category or placement'
      )
    if (
      !seed.before ||
      !seed.after ||
      seed.before === seed.after ||
      !seed.basis ||
      chapters[seed.chapter].text.split(seed.before).length !== 2 ||
      !chapters[seed.basisChapter].text.includes(seed.basis)
    )
      throw new Error(
        `Annotation ${seed.id} must quote a unique real passage and a real prior basis`
      )
  }
  for (const override of annotations.factOverrides || []) {
    const query = plan.queries.find((item) => item.id === override.id)
    if (
      !query ||
      !override.actualFact?.trim() ||
      !override.proof ||
      !Number.isInteger(override.proof.chapter) ||
      override.proof.chapter > query.boundary ||
      !chapters[override.proof.chapter]?.text.includes(override.proof.quote)
    )
      throw new Error(
        'Actual fact overrides require source evidence within the original query boundary'
      )
  }
  return annotations
}
function main() {
  const directory = path.resolve(
    process.argv[2] || path.join(root, 'docs/milestones/M3_LONG_MANUSCRIPT')
  )
  const input = process.argv[3]
  if (!input) throw new Error('Use DIRECTORY ACTUAL_ANNOTATIONS.json')
  const generated = JSON.parse(fs.readFileSync(path.join(directory, 'GENERATION.json')))
  if (
    generated.status !== 'complete' ||
    generated.chapters.reduce((sum, chapter) => sum + wordCount(chapter.text), 0) <
      plan.minimumWords
  )
    throw new Error('A complete 20,000+ word manuscript is required')
  if (
    fs.existsSync(path.join(directory, 'EVALUATION.json')) ||
    fs.existsSync(path.join(directory, 'EXTRACTION.json'))
  )
    throw new Error('Annotations must be fixed before any extraction or evaluation outputs')
  const annotations = validateAnnotations(generated.chapters, JSON.parse(fs.readFileSync(input)))
  const { frozenPaths } = require('./test-long-manuscript.cjs')
  if (!frozenPaths) throw new Error('Evaluation runner must expose its freeze configuration')
  require('../server/node_modules/dotenv').config({
    path: path.join(root, 'server/.env'),
    quiet: true
  })
  const originalProtocol = JSON.parse(fs.readFileSync(path.join(directory, 'PROTOCOL.json')))
  const generatorArchive = path.join(directory, 'GENERATOR_SOURCE.txt')
  if (
    hash(fs.readFileSync(generatorArchive)) !==
    originalProtocol.hashes['scripts/test-long-manuscript.cjs']
  )
    throw new Error('Original generator archive must match the generation freeze')
  const files = frozenPaths()
  const changed = Object.entries(originalProtocol.hashes)
    .filter(([file, digest]) => files[file] !== digest)
    .map(([file]) => file)
  if (changed.some((file) => file !== 'scripts/test-long-manuscript.cjs'))
    throw new Error('Production app or planned cases changed during manuscript preparation')
  const currentProtocol = {
    ...originalProtocol,
    version: 'long-manuscript-actual-text-test-freeze-v1',
    frozenAt: new Date().toISOString(),
    hashes: files,
    preparationScriptHash: hash(fs.readFileSync(__filename)),
    annotationsHash: hash(JSON.stringify(annotations)),
    generationProtocolHash: hash(fs.readFileSync(path.join(directory, 'PROTOCOL.json'))),
    adaptation:
      'The generator paraphrased planned literal anchors. Actual quotes were annotated before testing without rewriting original prose or changing cases. Only the harness gained actual-quote input and a separate test freeze; production prompts and scoring stayed fixed.'
  }
  fs.writeFileSync(
    path.join(directory, 'ACTUAL_ANNOTATIONS.json'),
    JSON.stringify(annotations, null, 2) + '\n',
    { flag: 'wx' }
  )
  const seeded = generated.chapters.map((chapter) => ({ ...chapter }))
  for (const seed of annotations.seeds)
    seeded[seed.chapter].text = seeded[seed.chapter].text.replace(seed.before, seed.after)
  fs.writeFileSync(path.join(directory, 'MANUSCRIPT_WITH_SEEDED_ERRORS.md'), assemble(seeded), {
    flag: 'wx'
  })
  fs.writeFileSync(
    path.join(directory, 'SEEDED_ERRORS.json'),
    JSON.stringify(
      {
        cleanWords: generated.words,
        seededWords: seeded.reduce((sum, chapter) => sum + wordCount(chapter.text), 0),
        cleanHash: hash(assemble(generated.chapters)),
        seededHash: hash(assemble(seeded)),
        changes: annotations.seeds
      },
      null,
      2
    ) + '\n',
    { flag: 'wx' }
  )
  fs.writeFileSync(
    path.join(directory, 'TEST_PROTOCOL.json'),
    JSON.stringify(currentProtocol, null, 2) + '\n',
    { flag: 'wx' }
  )
  console.log(
    JSON.stringify({
      directory,
      manuscriptWords: generated.words,
      controlledErrors: annotations.seeds.length,
      status: 'actual_text_annotations_frozen_before_testing',
      changedHarnessOnly: changed
    })
  )
}
if (require.main === module) main()
module.exports = { validateAnnotations }
