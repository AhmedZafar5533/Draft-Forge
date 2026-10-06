import fs from 'node:fs'
import path from 'node:path'
import { randomUUID, createHash } from 'node:crypto'
import policy from '../../shared/storyRules.cjs'
import { writeAtomicFile } from '../../shared/atomicFile.js'
import { resolveWithin } from './projectPaths.js'

const location = (project) => resolveWithin(project, '.ai/story-rules.json')
export function readRules(project, projectId = '') {
  const file = location(project)
  if (!fs.existsSync(file)) {
    if (fs.existsSync(resolveWithin(project, '.ai/story-rules.json.bak')))
      throw new Error('Story rules are missing; restore the last valid snapshot from Story Rules.')
    return policy.emptyRegistry(projectId)
  }
  let value
  try {
    value = policy.validateRegistry(JSON.parse(fs.readFileSync(file, 'utf8')))
  } catch (error) {
    throw new Error(
      `Story rules could not be read. The original file is preserved; restore the last valid snapshot from Story Rules. ${error.message}`
    )
  }
  if (projectId && value.projectId !== projectId)
    throw new Error('Rules belong to a different project')
  for (const rule of value.rules) {
    rule.policyVersion ||= value.policyVersion
    for (const explanation of rule.explanations) explanation.policyVersion ||= value.policyVersion
  }
  return value
}
export function restoreRuleSnapshot(project, projectId) {
  const file = location(project)
  const backup = resolveWithin(project, '.ai/story-rules.json.bak')
  if (!fs.existsSync(backup)) throw new Error('No valid rule snapshot is available')
  const previous = policy.validateRegistry(JSON.parse(fs.readFileSync(backup, 'utf8')))
  if (previous.projectId !== projectId)
    throw new Error('Rule snapshot belongs to a different project')
  let revision = Math.max(previous.revision, Date.now())
  if (fs.existsSync(file)) {
    try {
      revision = Math.max(revision, readRules(project, projectId).revision)
    } catch {
      /* Preserve unreadable bytes for recovery. */
    }
    writeAtomicFile(file + '.' + randomUUID() + '.corrupt', fs.readFileSync(file))
  }
  const restored = {
    ...previous,
    revision: revision + 1,
    coverage: {},
    history: [
      ...previous.history,
      { action: 'restore_snapshot', actor: 'author', at: new Date().toISOString() }
    ]
  }
  writeAtomicFile(file, JSON.stringify(restored))
  return restored
}
export function saveRules(project, next, expectedRevision) {
  const current = readRules(project, next.projectId)
  if (current.revision !== expectedRevision)
    throw new Error('Story rules changed. Reload before saving.')
  policy.validateRegistry(next)
  const file = location(project)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  if (fs.existsSync(file)) writeAtomicFile(file + '.bak', fs.readFileSync(file), { mode: 0o600 })
  const saved = { ...next, policyVersion: policy.VERSION, revision: expectedRevision + 1 }
  writeAtomicFile(file, JSON.stringify(saved), { mode: 0o600 })
  return saved
}
export function decideRule(project, expectedRevision, action) {
  const current = readRules(project)
  if (current.revision !== expectedRevision)
    throw new Error('Story rules changed. Reload before saving.')
  return saveRules(project, policy.authorDecision(current, action), expectedRevision)
}
export function refreshRuleSources(project, sources, projectId = '') {
  const current = readRules(project, projectId)
  if (!current.enabled) return current
  const next = structuredClone(current)
  next.sources = Object.fromEntries(sources.map((s) => [s.id, { hash: s.hash, index: s.index }]))
  if (JSON.stringify(current.sources) === JSON.stringify(next.sources)) return current
  return saveRules(project, next, current.revision)
}
export function seedStageRules(stage, registry) {
  const file = location(stage)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  writeAtomicFile(file, JSON.stringify(registry), { mode: 0o600 })
}
export function stageRuleEvaluation(stage, evaluation, source) {
  const current = readRules(stage)
  const next = policy.applyEvaluations(current, { ...evaluation, source })
  if (JSON.stringify(current) === JSON.stringify(next)) return current
  return saveRules(stage, next, current.revision)
}
export function migrateLegacyRules(project, masterFile, projectId) {
  const current = readRules(project, projectId)
  if (current.legacyImported) return current
  for (const [name, value] of Object.entries(
    masterFile?.lore_rules || masterFile?.power_systems || {}
  )) {
    const p = policy.candidate(
      {
        statement: typeof value === 'string' ? value : value.rule || name,
        conditions: value?.limitation || value?.lim || '',
        scope: 'unspecified'
      },
      { text: '', chapterId: '', sourceHash: '', chapterIndex: 0 }
    )
    if (p && !current.proposals.some((old) => old.id === p.id))
      current.proposals.push({
        ...p,
        status: 'pending',
        conflicts: [],
        legacy: true,
        reason: 'Legacy extracted lore: verify or approve manually'
      })
  }
  current.legacyImported = true
  return saveRules(project, current, current.revision)
}
// Journal is outside both files being installed. Recovery rolls back incomplete
// commits; a durable completed marker retains the new pair. All steps are sync,
// so author IPC writes cannot interleave with the installation.
const journalFile = (project) => resolveWithin(project, '.rule-analysis-commit.json')
export function recoverRuleCommit(project) {
  const file = journalFile(project)
  if (!fs.existsSync(file)) return
  const j = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (j.version !== 1 || !/^\.rule-commit-[a-f0-9-]+$/.test(j.backup))
    throw new Error('Invalid rule recovery journal')
  const backup = resolveWithin(project, j.backup)
  const consistency = resolveWithin(project, '.consistency')
  if (!j.complete) {
    const oldBrain = path.join(backup, 'consistency')
    if (fs.existsSync(oldBrain)) {
      fs.rmSync(consistency, { recursive: true, force: true })
      fs.renameSync(oldBrain, consistency)
    } else if (!j.hadBrain) fs.rmSync(consistency, { recursive: true, force: true })
    const previousRules = path.join(backup, 'rules.json')
    if (j.hadRules && fs.existsSync(previousRules)) {
      fs.mkdirSync(path.dirname(location(project)), { recursive: true })
      writeAtomicFile(location(project), fs.readFileSync(previousRules), { mode: 0o600 })
    } else if (!j.hadRules) fs.rmSync(location(project), { force: true })
  }
  fs.rmSync(file)
  fs.rmSync(backup, { recursive: true, force: true })
}
export function commitRuleAnalysis(project, stage, expectedRevision, { fault = () => {} } = {}) {
  recoverRuleCommit(project)
  const next = readRules(stage)
  if (readRules(project, next.projectId).revision !== expectedRevision)
    throw new Error('Rules changed during analysis. Retry with the current rules.')
  const backupName = '.rule-commit-' + randomUUID()
  const backup = resolveWithin(project, backupName)
  fs.mkdirSync(backup)
  const current = resolveWithin(project, '.consistency')
  const j = {
    version: 1,
    backup: backupName,
    hadBrain: fs.existsSync(current),
    hadRules: fs.existsSync(location(project)),
    complete: false
  }
  if (j.hadRules) fs.copyFileSync(location(project), path.join(backup, 'rules.json'))
  writeAtomicFile(journalFile(project), JSON.stringify(j))
  fault('prepared')
  if (j.hadBrain) fs.renameSync(current, path.join(backup, 'consistency'))
  fault('backedUp')
  fs.renameSync(resolveWithin(stage, '.consistency'), current)
  fault('brainInstalled')
  seedStageRules(project, { ...next, revision: expectedRevision + 1 })
  fault('rulesInstalled')
  writeAtomicFile(journalFile(project), JSON.stringify({ ...j, complete: true }))
  fault('completed')
  recoverRuleCommit(project)
}
export function ruleCoverage(registry, files, canonRevision) {
  if (!registry.enabled) return { complete: true, firstInvalidIndex: null }
  const invalid = files.findIndex((file, index) => {
    const entry = registry.coverage[file.id]
    return (
      !entry?.complete ||
      registry.sources[file.id]?.index !== index ||
      entry.hash !== registry.sources[file.id]?.hash ||
      entry.canonRevision !== canonRevision ||
      entry.policyVersion !== policy.VERSION ||
      entry.extractionVersion !== policy.EXTRACTION_VERSION ||
      entry.normalizationVersion !== policy.TEXT_VERSION ||
      entry.basis !== policy.basis(registry, index)
    )
  })
  return { complete: invalid < 0, firstInvalidIndex: invalid < 0 ? null : invalid }
}
export function currentRuleFindings(registry, findings, chapterIndex = Infinity) {
  const accepted = new Map(
    policy.activeRules(registry, chapterIndex).map((rule) => [rule.id, rule.version])
  )
  return (findings || []).filter(
    (finding) =>
      (!finding.chapter_id || registry.sources[finding.chapter_id]?.hash === finding.source_hash) &&
      (!finding.rule_id || accepted.get(finding.rule_id) === finding.rule_version) &&
      (finding.canon_revision == null || finding.canon_revision === registry.canonRevision)
  )
}

// Sync uploads immutable blobs asynchronously. Revalidate the derived-state pair
// immediately before publishing the cloud manifest, so a concurrent analysis
// cannot publish half of one commit and half of another.
export function verifyRuleBackupSnapshot(project, index) {
  recoverRuleCommit(project)
  const rules = readRules(project)
  const files = []
  function walk(relative) {
    const directory = resolveWithin(project, relative)
    if (!fs.existsSync(directory)) return
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const name = `${relative}/${entry.name}`
      if (entry.isSymbolicLink()) throw new Error('Unsafe backup source')
      if (entry.isDirectory()) walk(name)
      else if (!/\.tmp(?:_|\.)|\.tmp$|\.bak$|\.corrupt$/.test(name)) files.push(name)
    }
  }
  walk('.consistency')
  walk('.ai')
  for (const name of files) {
    const actual = createHash('sha256')
      .update(fs.readFileSync(resolveWithin(project, name)))
      .digest('hex')
    if (index[name]?.hash !== actual)
      throw new Error('Story context changed during backup. Retry to publish a complete snapshot.')
  }
  if (
    Object.keys(index).some(
      (name) =>
        (name.startsWith('.consistency/') || name.startsWith('.ai/')) && !files.includes(name)
    )
  )
    throw new Error('Story context changed during backup. Retry to publish a complete snapshot.')
  return rules
}

export function readExtractionCache(project, chapterId, sourceHash) {
  const file = resolveWithin(project, `.ai/rule-extractions/${policy.hash(chapterId)}.json`)
  if (!fs.existsSync(file)) return null
  try {
    const entry = JSON.parse(fs.readFileSync(file, 'utf8'))
    return entry.sourceHash === sourceHash ? entry.cache : null
  } catch {
    return null
  }
}
export function saveExtractionCache(project, chapterId, sourceHash, cache) {
  if (
    !cache ||
    typeof cache.key !== 'string' ||
    !Array.isArray(cache.sections) ||
    JSON.stringify(cache).length > 2000000
  )
    throw new Error('Invalid extraction cache')
  const file = resolveWithin(project, `.ai/rule-extractions/${policy.hash(chapterId)}.json`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  writeAtomicFile(file, JSON.stringify({ sourceHash, cache }), { mode: 0o600 })
}
