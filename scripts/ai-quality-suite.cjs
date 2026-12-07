'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const root = path.resolve(__dirname, '..')
const suites = {
  development: 'test/fixtures/ai-execution-quality.cjs',
  holdout: 'test/fixtures/ai-generalization-holdout.cjs'
}
const digest = (value) => createHash('sha256').update(value).digest('hex')
function loadSuite(name = 'development') {
  if (!suites[name]) throw new Error(`Unknown quality suite: ${name}`)
  return require(path.join(root, suites[name]))
}
function freezeFiles(suiteName) {
  const files = [
    suites[suiteName],
    'test/fixtures/ai-quality-calibration.cjs',
    'scripts/ai-quality-suite.cjs',
    'scripts/evaluate-ai-execution.cjs',
    'scripts/review-ai-quality.cjs'
  ]
  for (const directory of ['server/src/services', 'server/src/shared'])
    for (const file of fs.readdirSync(path.join(root, directory)))
      if (/\.(c?js|mjs)$/.test(file)) files.push(`${directory}/${file}`)
  return Object.fromEntries(
    files.sort().map((file) => [file, digest(fs.readFileSync(path.join(root, file)))])
  )
}
function createFreeze(suiteName = 'holdout') {
  const fixtures = loadSuite(suiteName)
  const manifest = {
    version: 'ai-generalization-freeze-v1',
    createdAt: new Date().toISOString(),
    suiteName,
    policies: { ...require('../server/src/shared/aiPolicies.cjs') },
    thresholds: { ...require('../server/src/services/qualityEvaluation').thresholds },
    caseIds: fixtures.map((fixture) => fixture.id),
    files: freezeFiles(suiteName),
    protocol: {
      selection: 'All cases, one generation each; no regeneration, retained answers or tuning.',
      review: 'Separate-call same-model scoring is provisional; blind human review required.',
      scope:
        'First-use synthetic suite authored in this workspace; not an external or representative-manuscript holdout.',
      onFailure:
        'Preserve the failed first run. Changes require a new version and fresh unseen cases; this suite then becomes development data.'
    }
  }
  return { ...manifest, manifestHash: digest(JSON.stringify(manifest)) }
}
function verifyFreeze(manifest, suiteName = 'holdout') {
  const { manifestHash, ...content } = manifest
  if (digest(JSON.stringify(content)) !== manifestHash || manifest.suiteName !== suiteName)
    throw new Error('Evaluation freeze identity or content changed')
  if (JSON.stringify(freezeFiles(suiteName)) !== JSON.stringify(manifest.files))
    throw new Error('Frozen prompts, evaluator or corpus changed; this run cannot be a holdout')
  if (
    JSON.stringify(manifest.policies) !==
    JSON.stringify(require('../server/src/shared/aiPolicies.cjs'))
  )
    throw new Error('Frozen model or policy configuration changed')
  return manifest
}
function assertFirstPassOptions(options) {
  if (
    options.ids ||
    options.recorded ||
    options.existing ||
    options.reviewOnly ||
    options.regenerate
  )
    throw new Error(
      'Holdout requires all cases once; selecting, rescoring or regenerating is forbidden'
    )
}
function claimFirstRun(manifestPath, output, manifest) {
  if (fs.existsSync(output)) throw new Error('Preserve first-pass output: report already exists')
  fs.writeFileSync(
    `${manifestPath}.run.json`,
    JSON.stringify(
      { startedAt: new Date().toISOString(), output, manifestHash: manifest.manifestHash },
      null,
      2
    ) + '\n',
    { flag: 'wx' }
  )
}
if (require.main === module) {
  require('../server/node_modules/dotenv').config({
    path: path.join(root, 'server/.env'),
    quiet: true
  })
  const output = process.argv[process.argv.indexOf('--freeze') + 1]
  if (!process.argv.includes('--freeze') || !output || output.startsWith('--'))
    throw new Error('Use --freeze PATH to seal the holdout protocol before any provider calls')
  fs.mkdirSync(path.dirname(output), { recursive: true })
  fs.writeFileSync(output, JSON.stringify(createFreeze(), null, 2) + '\n', { flag: 'wx' })
  console.log(JSON.stringify({ output, status: 'frozen_before_provider_calls' }))
}
module.exports = { loadSuite, createFreeze, verifyFreeze, assertFirstPassOptions, claimFirstRun }
