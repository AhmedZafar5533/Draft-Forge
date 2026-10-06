import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import policy from '../src/shared/storyRules.cjs'
import {
  readRules,
  saveRules,
  decideRule,
  seedStageRules,
  commitRuleAnalysis,
  recoverRuleCommit,
  refreshRuleSources,
  migrateLegacyRules,
  ruleCoverage,
  restoreRuleSnapshot,
  verifyRuleBackupSnapshot,
  currentRuleFindings
} from '../src/main/services/storyRuleStore.js'
import {
  runStoryAnalysis,
  runReviewedStoryAnalysis
} from '../src/renderer/src/utils/storyAnalysis.js'
const require = createRequire(import.meta.url)
const { evaluateRules } = require('../server/src/services/storyRuleEvaluator')
const { extractChapter } = require('../server/src/services/chapterExtraction')
const { mergeMasterFile, updateEntityLedger } = require('../server/src/services/continuityState')
const { EMPTY_BIBLE } = require('../server/src/services/bibleStore')
const bible = { ...structuredClone(EMPTY_BIBLE), _revision: 0 }
const source = {
  chapterId: 'chapter-1',
  chapterIndex: 0,
  text: 'Healing requires physical contact. Mira touches Jon to heal him.',
  sourceHash: policy.hash('Healing requires physical contact. Mira touches Jon to heal him.')
}
const raw = {
  statement: 'Healing requires physical contact.',
  scope: 'all healing magic',
  conditions: '',
  category: 'magic',
  operation: 'add',
  evidence: [{ quote: 'Healing requires physical contact.', start: 0, kind: 'narration' }]
}
function registry(setup = true) {
  return {
    ...policy.emptyRegistry('project-1'),
    enabled: true,
    setupComplete: setup,
    canonRevision: 0,
    sources: { [source.chapterId]: { hash: source.sourceHash, index: 0 } }
  }
}
function assessment(p, extra = {}) {
  return {
    id: p.id,
    complete: true,
    relationship: 'compatible',
    constraintChange: 'none',
    conflicts: [],
    evidenceSufficient: true,
    reliable: true,
    scopeSupported: true,
    evidenceBasis: 'explicit',
    preservesConstraint: true,
    reason: 'An explicit establishing statement',
    ...extra
  }
}
function apply(r, proposals = [raw], assessments, src = source, extra = {}) {
  const candidates = proposals.map((p) => policy.candidate(p, src))
  return policy.applyEvaluations(r, {
    candidates: proposals,
    assessments: assessments || candidates.map((p) => assessment(p)),
    source: src,
    canonRevision: 0,
    comparedBasis: policy.basis(r, src.chapterIndex),
    complete: true,
    ...extra
  })
}
function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'story-rules-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('foundation requires author review; subsequent explicit compatible rules are automatic', () => {
  let r = apply(registry(false))
  assert.equal(r.rules.length, 0)
  assert.equal(r.proposals[0].status, 'pending')
  r = policy.authorDecision(r, { type: 'approve', proposalId: r.proposals[0].id })
  assert.equal(r.rules[0].origin, 'author_approved')
  r = policy.authorDecision(r, { type: 'completeSetup' })
  assert.equal(r.setupComplete, true)
  assert.equal(apply(registry()).rules[0].origin, 'auto_accepted')
})
test('conflicts take precedence over high confidence and survive later compatible assessments', () => {
  const p = policy.candidate(raw, source)
  let r = apply(
    registry(),
    [raw],
    [assessment(p, { relationship: 'conflict', conflicts: ['canon:touch'], confidence: 1 })]
  )
  assert.equal(r.rules.length, 0)
  r = apply(r)
  assert.equal(r.rules.length, 0)
  assert.deepEqual(r.proposals[0].conflicts, ['canon:touch'])
  assert.throws(() => policy.authorDecision(r, { type: 'approve', proposalId: p.id }), /resolve/)
})
test('a known conflict is not hidden by an incomplete initial review', () => {
  const p = policy.candidate(raw, source)
  const r = apply(
    registry(false),
    [raw],
    [assessment(p, { relationship: 'conflict', conflicts: ['canon:touch'] })]
  )
  assert.deepEqual(r.proposals[0].conflicts, ['canon:touch'])
})
test('fabricated quotes, single failures, inferred styles and incomplete comparisons cannot auto-accept', () => {
  const fabricated = {
    ...raw,
    evidence: [{ quote: 'Nobody can heal without contact.', kind: 'narration' }]
  }
  assert.equal(apply(registry(), [fabricated]).rules.length, 0)
  const p = policy.candidate(raw, source)
  assert.equal(
    apply(registry(), [raw], [assessment(p, { evidenceSufficient: false })]).rules.length,
    0
  )
  assert.equal(apply(registry(), [raw], undefined, source, { complete: false }).rules.length, 0)
  assert.equal(apply(registry(), [{ ...raw, category: 'style' }]).rules.length, 0)
  assert.equal(apply(registry(), [{ ...raw, category: 'STYLE' }]).rules.length, 0)
  assert.equal(apply(registry(), [{ ...raw, category: 'genre' }]).rules.length, 0)
})
test('independent demonstrations cannot be faked by duplicating an event', () => {
  const p = {
    ...raw,
    evidence: [
      { quote: source.text, kind: 'demonstration', group: 'one-scene' },
      { quote: 'Mira touches Jon to heal him.', kind: 'demonstration', group: 'one-scene' }
    ]
  }
  const c = policy.candidate(p, source)
  assert.equal(
    apply(registry(), [p], [assessment(c, { evidenceBasis: 'independent_demonstrations' })]).rules
      .length,
    0
  )
})
test('evidence validates Unicode offsets, rejects ambiguous repeated quotes and injected scene labels', () => {
  const src = { ...source, text: '😀 touch. touch.' }
  assert.equal(policy.validateEvidence({ quote: 'touch.' }, src), null)
  assert.equal(policy.validateEvidence({ quote: 'touch.', start: 3 }, src).end, 9)
  assert.equal(policy.validateEvidence({ quote: '[SCENE 1]' }, src), null)
})
test('rejected proposals stay rejected on replay but can be explicitly reconsidered by the author', () => {
  let r = apply(registry(false))
  r = policy.authorDecision(r, { type: 'reject', proposalId: r.proposals[0].id })
  assert.equal(apply(r).proposals[0].status, 'rejected')
  const manual = { ...raw, manual: true }
  r = policy.applyEvaluations(r, {
    candidates: [manual],
    assessments: [assessment(policy.candidate(raw, source))],
    source: null,
    canonRevision: 0,
    comparedBasis: policy.basis(r)
  })
  assert.equal(r.proposals[0].status, 'pending')
})
test('clarifications preserve the core rule and support undo without deleting the rule', () => {
  let r = apply(registry())
  const target = r.rules[0]
  const explanation = {
    ...raw,
    statement: 'Contact includes touching skin.',
    operation: 'explain',
    targetId: target.id,
    targetVersion: target.version
  }
  const p = policy.candidate(explanation, source)
  r = apply(r, [explanation], [assessment(p, { relationship: 'explanation' })])
  assert.equal(r.rules[0].statement, raw.statement)
  assert.equal(r.rules[0].explanations.length, 1)
  r = policy.authorDecision(r, {
    type: 'undo',
    ruleId: target.id,
    ruleVersion: 2,
    explanationId: p.id
  })
  assert.equal(r.rules[0].status, 'active')
  assert.equal(r.rules[0].explanations.length, 0)
  assert.equal(r.proposals.find((x) => x.id === p.id).status, 'rejected')
})
test('replacement never activates automatically and author resolution supersedes explicitly selected rules', () => {
  let r = apply(registry())
  const target = r.rules[0]
  const proposal = {
    ...raw,
    statement: 'Experienced healers can heal remotely.',
    operation: 'replace',
    targetId: target.id,
    targetVersion: target.version
  }
  r = apply(r, [proposal])
  assert.equal(r.rules.length, 1)
  const p = r.proposals.at(-1)
  assert.throws(() => policy.authorDecision(r, { type: 'approve', proposalId: p.id }), /resolve/)
  r = policy.authorDecision(r, { type: 'approve', proposalId: p.id, resolveIds: [target.id] })
  assert.equal(r.rules[0].status, 'superseded')
  assert.equal(r.rules[1].origin, 'author_approved')
})
test('changed sources suspend automatic rules but preserve author decisions and historical boundaries', () => {
  let r = apply(registry())
  r.sources[source.chapterId].hash = 'changed'
  assert.equal(policy.activeRules(r).length, 0)
  r.rules[0].origin = 'author_approved'
  assert.equal(policy.activeRules(r).length, 1)
  r.rules[0].introducedAt = 3
  r.sources[source.chapterId].index = 3
  assert.equal(policy.activeRules(r, 2).length, 0)
  r.rules[0].global = true
  assert.equal(policy.activeRules(r, 2).length, 1)
})

test('an unidentified conflict persists across compatible retries and requires explicit author resolution', () => {
  const p = policy.candidate(raw, source)
  let r = apply(
    registry(),
    [raw],
    [assessment(p, { relationship: 'conflict', unidentifiedConflict: true })]
  )
  r = apply(r)
  assert.equal(r.rules.length, 0)
  assert.equal(r.proposals[0].unidentifiedConflict, true)
  assert.throws(
    () => policy.authorDecision(r, { type: 'approve', proposalId: p.id }),
    /Identify or resolve/
  )
})
test('reported narrowing overrides compatibility flags and explanation confidence', () => {
  let r = apply(registry())
  const target = r.rules[0]
  const explanation = {
    ...raw,
    statement: 'Contact must be bare skin.',
    operation: 'explain',
    targetId: target.id,
    targetVersion: 1
  }
  const p = policy.candidate(explanation, source)
  r = apply(
    r,
    [explanation],
    [
      assessment(p, {
        relationship: 'explanation',
        constraintChange: 'none',
        reason: 'This narrows but remains compatible with the original rule.'
      })
    ]
  )
  assert.equal(r.rules[0].explanations.length, 0)
  assert.ok(r.proposals.at(-1).conflicts.includes(target.id))
})
test('a later detected conflict suspends an automatic rule and does not silently clear on retry', () => {
  let r = apply(registry())
  r = apply(
    r,
    [raw],
    [
      assessment(policy.candidate(raw, source), {
        relationship: 'conflict',
        conflicts: ['canon:touch']
      })
    ]
  )
  assert.equal(policy.activeRules(r).length, 0)
  assert.equal(r.rules[0].status, 'suspended')
  assert.equal(policy.activeRules(apply(r)).length, 0)
})
test('rule and explanation availability follows stable chapter IDs after reorder', () => {
  let r = apply(registry())
  r.sources[source.chapterId].index = 4
  assert.equal(policy.activeRules(r, 3).length, 0)
  assert.equal(policy.activeRules(r, 4).length, 1)
  r.rules[0].origin = 'author_approved'
  r.rules[0].global = true
  r.rules[0].explanations.push({
    statement: 'A later clarification.',
    origin: 'author_approved',
    introducedAt: 0,
    evidence: [policy.validateEvidence(raw.evidence[0], source)]
  })
  assert.equal(policy.activeRules(r, 3)[0].explanations.length, 0)
})
test('shadow evaluation cannot automatically activate a compatible candidate', () => {
  const r = apply({ ...registry(), shadow: true })
  assert.equal(r.rules.length, 0)
  assert.match(r.proposals[0].reason, /Shadow/)
})
test('scoped exceptions preserve the original constraint and record explicit version changes', () => {
  let r = apply(registry())
  const target = r.rules[0]
  const exception = {
    ...raw,
    statement: 'Linked partners may heal remotely.',
    scope: 'partners linked by the bond ritual',
    operation: 'exception',
    targetId: target.id,
    targetVersion: target.version
  }
  r = apply(r, [exception])
  r = policy.authorDecision(r, {
    type: 'approve',
    proposalId: r.proposals.at(-1).id,
    resolveIds: [target.id]
  })
  assert.equal(r.rules[0].status, 'active')
  assert.equal(r.rules[0].statement, raw.statement)
  assert.match(r.rules[0].conditions, /bond ritual/)
  assert.equal(r.rules[0].version, 2)
  assert.ok(
    r.history.some((entry) => entry.action === 'scope_exception' && entry.before && entry.after)
  )
  r = policy.authorDecision(r, { type: 'undo', ruleId: r.rules[1].id, ruleVersion: 1 })
  assert.equal(r.rules[0].conditions, '')
  assert.equal(r.rules[0].status, 'active')
  assert.equal(r.rules[0].version, 3)
})
test('supporting evidence does not delay introduction or suspend a rule with a current establishing source', () => {
  let r = apply(registry())
  const later = { ...source, chapterId: 'later', chapterIndex: 5 }
  r = apply(r, [raw], undefined, later)
  assert.equal(policy.activeRules(r, 0).length, 1)
  r.sources.later.hash = 'changed'
  assert.equal(policy.activeRules(r, 0).length, 1)
  r.sources[source.chapterId].hash = 'changed'
  assert.equal(policy.activeRules(r).length, 0)
})
test('old policy versions suspend automatic rules until re-evaluated while preserving author canon', (t) => {
  const dir = temp(t)
  const old = apply(registry())
  old.policyVersion = 'story-rules-v1'
  delete old.rules[0].policyVersion
  assert.equal(policy.activeRules(old).length, 0)
  fs.mkdirSync(path.join(dir, '.ai'))
  fs.writeFileSync(path.join(dir, '.ai/story-rules.json'), JSON.stringify(old))
  const loaded = readRules(dir)
  saveRules(dir, loaded, loaded.revision)
  assert.equal(policy.activeRules(readRules(dir)).length, 0)
  assert.equal(policy.activeRules(apply(readRules(dir))).length, 1)
})
test('coverage detects source changes, reorder, Bible revision changes and policy upgrades', () => {
  const r = apply(registry())
  const files = [{ id: source.chapterId }]
  assert.equal(ruleCoverage(r, files, 0).complete, true)
  assert.equal(ruleCoverage(r, files, 1).complete, false)
  assert.equal(
    ruleCoverage({ ...r, sources: { [source.chapterId]: { hash: 'changed', index: 0 } } }, files, 0)
      .complete,
    false
  )
  assert.equal(
    ruleCoverage(
      { ...r, sources: { [source.chapterId]: { hash: source.sourceHash, index: 2 } } },
      files,
      0
    ).complete,
    false
  )
  r.coverage[source.chapterId].policyVersion = 'old'
  assert.equal(ruleCoverage(r, files, 0).complete, false)
})
test('signed evaluation verification reuses assessment without a model call and rejects tampering, ownership and stale revisions', () => {
  const {
    signEvaluation,
    verifyEvaluation
  } = require('../server/src/services/ruleEvaluationReceipt')
  const r = registry()
  const evaluation = {
    candidates: [raw],
    assessments: [assessment(policy.candidate(raw, source))],
    complete: true,
    canonRevision: 0,
    comparedBasis: policy.basis(r, 0)
  }
  const context = { owner: 'owner-1', projectId: r.projectId, registry: r, source }
  const signed = signEvaluation(evaluation, context)
  assert.deepEqual(verifyEvaluation(JSON.parse(JSON.stringify(signed)), context), evaluation)
  assert.throws(() => verifyEvaluation({ ...signed, complete: false }, context), /changed/)
  assert.throws(
    () => verifyEvaluation(signed, { ...context, owner: 'other-owner' }),
    /another project/
  )
  assert.throws(
    () => verifyEvaluation(signed, { ...context, registry: { ...r, revision: 1 } }),
    /stale/
  )
  assert.throws(
    () => verifyEvaluation(signed, { ...context, source: { ...source, chapterIndex: 2 } }),
    /stale/
  )
})
test('malformed conflict IDs fail closed rather than becoming compatible', async () => {
  const ai = {
    async getChatCompletion(messages) {
      const { candidates } = JSON.parse(messages[1].content)
      return {
        content: JSON.stringify({
          assessments: candidates.map((p) =>
            assessment(p, { relationship: 'conflict', conflicts: ['invented-id'] })
          )
        })
      }
    }
  }
  const r = registry()
  const evaluation = await evaluateRules({
    registry: r,
    candidates: [raw],
    source,
    bible,
    ai,
    modelVersion: 'malformed-conflict'
  })
  const next = policy.applyEvaluations(r, { ...evaluation, source })
  assert.equal(next.rules.length, 0)
  assert.equal(next.proposals[0].unidentifiedConflict, true)
})
test('unchanged rejected and empty chapters require zero semantic calls even with a large rule collection', async () => {
  let r = apply(registry(false))
  r = policy.authorDecision(r, { type: 'reject', proposalId: r.proposals[0].id })
  const ai = {
    async getChatCompletion() {
      throw new Error('Unnecessary AI call')
    }
  }
  const evaluation = await evaluateRules({ registry: r, candidates: [raw], source, bible, ai })
  assert.equal(evaluation.complete, true)
  assert.equal(evaluation.metadata.calls, 0)
  const largeBible = { ...bible, world: { lore: ['x'.repeat(30000)] } }
  assert.equal(
    (await evaluateRules({ registry: r, candidates: [], source, bible: largeBible, ai })).complete,
    true
  )
})
test('comparison batching requires every batch and accumulates conflict failures', async () => {
  let calls = 0
  const largeBible = { ...bible, world: { lore: ['a'.repeat(15000), 'b'.repeat(15000)] } }
  const ai = {
    async getChatCompletion(messages) {
      calls++
      if (calls === 2) throw new Error('provider failure')
      const { candidates } = JSON.parse(messages[1].content)
      return { content: JSON.stringify({ assessments: candidates.map((p) => assessment(p)) }) }
    }
  }
  const r = registry()
  const evaluation = await evaluateRules({
    registry: r,
    candidates: [raw],
    source,
    bible: largeBible,
    ai,
    modelVersion: 'batch-failure'
  })
  assert.equal(calls, 2)
  assert.equal(evaluation.complete, false)
  assert.equal(policy.applyEvaluations(r, { ...evaluation, source }).rules.length, 0)
})
test('output groups preserve conflicts between candidates assessed in different calls', async () => {
  const candidates = Array.from({ length: 13 }, (_, index) => ({
    ...raw,
    statement: `Rule ${index}.`
  }))
  const first = policy.candidate(candidates[0], source).id
  const last = policy.candidate(candidates[12], source).id
  let calls = 0
  const ai = {
    async getChatCompletion(messages) {
      calls++
      const input = JSON.parse(messages[1].content)
      assert.equal(input.candidates.length + input.otherCandidates.length, 13)
      return {
        content: JSON.stringify({
          assessments: input.candidates.map((p) =>
            assessment(p, p.id === first ? { relationship: 'conflict', conflicts: [last] } : {})
          )
        })
      }
    }
  }
  const r = registry()
  const evaluation = await evaluateRules({
    registry: r,
    candidates,
    source,
    bible,
    ai,
    modelVersion: 'cross-output-group'
  })
  assert.equal(calls, 2)
  const next = policy.applyEvaluations(r, { ...evaluation, source })
  assert.equal(next.proposals.find((p) => p.id === first).status, 'pending')
  assert.equal(next.proposals.find((p) => p.id === last).status, 'pending')
  assert.equal(next.rules.length, 11)
})
test('semantic paraphrases of rejected proposals cannot evade an unchanged author decision', () => {
  let r = apply(registry())
  const first = r.proposals[0]
  r = policy.authorDecision(r, { type: 'undo', ruleId: r.rules[0].id, ruleVersion: 1 })
  const paraphrase = { ...raw, statement: 'Physical touch is required for healing magic.' }
  const p = policy.candidate(paraphrase, source)
  r = apply(r, [paraphrase], [assessment(p, { relationship: 'duplicate', targetId: first.id })])
  assert.equal(r.proposals.at(-1).status, 'rejected')
  assert.equal(policy.activeRules(r).length, 0)
})
test('current equivalent evidence can revalidate a suspended source and undo suppresses every accepted paraphrase', () => {
  let r = apply(registry())
  const target = r.rules[0]
  r.sources[source.chapterId].hash = 'edited'
  const later = { ...source, chapterId: 'chapter-2', chapterIndex: 1 }
  const paraphrase = { ...raw, statement: 'Physical touch is required for healing magic.' }
  const p = policy.candidate(paraphrase, later)
  r = apply(
    r,
    [paraphrase],
    [assessment(p, { relationship: 'duplicate', targetId: target.id })],
    later
  )
  assert.equal(policy.activeRules(r).length, 1)
  assert.equal(r.rules[0].version, 2)
  r = policy.authorDecision(r, { type: 'undo', ruleId: target.id, ruleVersion: 2 })
  assert.ok(r.proposals.every((proposal) => proposal.status === 'rejected'))
  assert.equal(apply(r, [paraphrase], undefined, later).proposals.at(-1).status, 'rejected')
  assert.equal(policy.activeRules(r).length, 0)
})
test('recovering a last valid snapshot preserves corrupt bytes and rejects cross-project snapshots', (t) => {
  const dir = temp(t)
  saveRules(dir, registry(), 0)
  saveRules(dir, apply(readRules(dir)), 1)
  fs.writeFileSync(path.join(dir, '.ai/story-rules.json'), '{broken')
  assert.throws(() => restoreRuleSnapshot(dir, 'other-project'), /different project/)
  const restored = restoreRuleSnapshot(dir, 'project-1')
  assert.ok(restored.revision > 2)
  assert.ok(fs.readdirSync(path.join(dir, '.ai')).some((name) => name.endsWith('.corrupt')))
  assert.equal(restored.setupComplete, true)
})
test('backup verifies rule and brain bytes together before publishing', (t) => {
  const dir = temp(t)
  saveRules(dir, registry(), 0)
  fs.mkdirSync(path.join(dir, '.consistency'))
  fs.writeFileSync(path.join(dir, '.consistency/state.json'), '{}')
  const index = Object.fromEntries(
    ['.ai/story-rules.json', '.consistency/state.json'].map((name) => [
      name,
      { hash: policy.hash(fs.readFileSync(path.join(dir, name), 'utf8')) }
    ])
  )
  assert.equal(verifyRuleBackupSnapshot(dir, index).projectId, 'project-1')
  fs.writeFileSync(path.join(dir, '.consistency/state.json'), '{"new":true}')
  assert.throws(() => verifyRuleBackupSnapshot(dir, index), /changed during backup/)
})
test('restores preserve durable decisions and reject cross-project registries and incomplete commits', async (t) => {
  const { restoreProject } = await import('../src/main/services/restoreProject.js')
  const dir = temp(t)
  for (const mode of ['valid', 'wrong-project', 'journal']) {
    const records = {
      'manifest.json': JSON.stringify({ name: mode, id: 'project-1', tree: {} }),
      '.ai/story-rules.json': JSON.stringify({
        ...apply(registry()),
        projectId: mode === 'wrong-project' ? 'project-2' : 'project-1'
      }),
      ...(mode === 'journal' ? { '.rule-analysis-commit.json': '{}' } : {})
    }
    const result = await restoreProject({
      projectName: mode,
      destPath: dir,
      remoteFiles: new Map(Object.keys(records).map((name) => [name, {}])),
      download: async (remote, local) => {
        fs.mkdirSync(path.dirname(local), { recursive: true })
        fs.writeFileSync(local, records[remote.slice(mode.length + 1)])
      }
    })
    assert.equal(result.success, mode === 'valid')
    if (result.success)
      assert.equal(readRules(result.path, 'project-1').rules[0].origin, 'auto_accepted')
  }
})
test('stale basis and duplicate operation IDs cannot overwrite decisions', () => {
  const r = apply(registry(), [raw], undefined, source, { operationId: 'same' })
  assert.deepEqual(policy.applyEvaluations(r, { operationId: 'same' }), r)
  assert.throws(() => policy.applyEvaluations(r, { comparedBasis: 'old' }), /changed/)
})
test('durable rules survive extraction wipe, revisions reject stale writers, and corruption is preserved', async (t) => {
  const dir = temp(t)
  const saved = saveRules(dir, registry(), 0)
  assert.throws(() => saveRules(dir, registry(), 0), /changed/)
  assert.equal(readRules(dir).revision, saved.revision)
  fs.mkdirSync(path.join(dir, '.consistency'))
  const { wipe } = await import('../src/main/services/StoryBrainManager.js')
  await wipe(dir)
  assert.equal(readRules(dir).setupComplete, true)
  const file = path.join(dir, '.ai/story-rules.json')
  fs.writeFileSync(file, '{corrupt')
  assert.throws(() => readRules(dir))
  assert.equal(fs.readFileSync(file, 'utf8'), '{corrupt')
})
test('legacy migration is idempotent and never marks extracted lore author approved', (t) => {
  const dir = temp(t)
  let r = migrateLegacyRules(dir, { lore_rules: { healing: { rule: raw.statement } } }, 'project-1')
  assert.equal(r.rules.length, 0)
  assert.equal(r.proposals[0].legacy, true)
  r = migrateLegacyRules(dir, { lore_rules: { healing: { rule: raw.statement } } }, 'project-1')
  assert.equal(r.proposals.length, 1)
})
for (const point of ['prepared', 'backedUp', 'brainInstalled', 'rulesInstalled', 'completed']) {
  test(`analysis commit recovers a crash at ${point}`, (t) => {
    const dir = temp(t),
      stage = path.join(dir, 'stage')
    fs.mkdirSync(path.join(dir, '.consistency'), { recursive: true })
    fs.writeFileSync(path.join(dir, '.consistency/value'), 'old')
    fs.mkdirSync(path.join(stage, '.consistency'), { recursive: true })
    fs.writeFileSync(path.join(stage, '.consistency/value'), 'new')
    const old = saveRules(dir, registry(), 0)
    const next = apply(old)
    seedStageRules(stage, next)
    assert.throws(
      () =>
        commitRuleAnalysis(dir, stage, old.revision, {
          fault: (p) => {
            if (p === point) throw new Error('crash')
          }
        }),
      /crash/
    )
    recoverRuleCommit(dir)
    const complete = point === 'completed'
    assert.equal(
      fs.readFileSync(path.join(dir, '.consistency/value'), 'utf8'),
      complete ? 'new' : 'old'
    )
    assert.equal(readRules(dir).rules.length, complete ? 1 : 0)
    recoverRuleCommit(dir)
  })
}
test('evaluation batches complete constraints and reuses duplicate evidence without a second model call', async () => {
  let calls = 0
  const ai = {
    async getChatCompletion(messages) {
      calls++
      const input = JSON.parse(messages[1].content)
      assert.equal(input.candidates.length, 1)
      return {
        content: JSON.stringify({ assessments: input.candidates.map((p) => assessment(p)) })
      }
    }
  }
  const r = registry()
  const evaluation = await evaluateRules({
    registry: r,
    candidates: [raw, raw],
    source,
    bible,
    ai,
    modelVersion: 'test-dedup'
  })
  assert.equal(evaluation.complete, true)
  assert.equal(calls, 1)
  const accepted = policy.applyEvaluations(r, { ...evaluation, source })
  await evaluateRules({
    registry: accepted,
    candidates: [raw],
    source,
    bible,
    ai,
    modelVersion: 'test-dedup'
  })
  assert.equal(calls, 1)
})
test('failure or partial model assessments cannot authorize automatic rules', async () => {
  const ai = {
    async getChatCompletion() {
      return { content: '{"assessments":[]}' }
    }
  }
  const r = registry()
  const evaluation = await evaluateRules({
    registry: r,
    candidates: [raw],
    source,
    bible,
    ai,
    modelVersion: 'test-partial'
  })
  assert.equal(evaluation.complete, false)
  assert.equal(policy.applyEvaluations(r, { ...evaluation, source }).rules.length, 0)
})
test('cross-candidate conflicts are made symmetric even when the model flags only one direction', async () => {
  const other = { ...raw, statement: 'Healing works without physical contact.' }
  const ai = {
    async getChatCompletion(messages) {
      const { candidates } = JSON.parse(messages[1].content)
      return {
        content: JSON.stringify({
          assessments: candidates.map((p, i) =>
            assessment(p, i ? {} : { relationship: 'conflict', conflicts: [candidates[1].id] })
          )
        })
      }
    }
  }
  const r = registry()
  const evaluation = await evaluateRules({
    registry: r,
    candidates: [raw, other],
    source,
    bible,
    ai,
    modelVersion: 'test-conflict'
  })
  const result = policy.applyEvaluations(r, { ...evaluation, source })
  assert.equal(result.rules.length, 0)
  assert.ok(result.proposals.every((p) => p.conflicts.length))
})
test('rule merge gates protect both the master and alias ledger', () => {
  const extraction = {
    new_entities: { lore_rules: { Bad: { rule: 'New rule' } } },
    entity_updates: { lore_rules: { Good: { rule: 'Changed rule' } } }
  }
  const result = mergeMasterFile({ lore_rules: { Good: { rule: 'Existing rule' } } }, extraction, {
    protectRules: true
  })
  assert.deepEqual(result.lore_rules, { Good: { rule: 'Existing rule' } })
  assert.deepEqual(updateEntityLedger({}, extraction, { protectRules: true }), {})
})
test('partial character updates preserve vitality and inventory; inventory values remain flat', async () => {
  const { validateExtraction } = require('../server/src/services/chapterExtraction')
  const update = validateExtraction({
    chapter_summary: { summary: '' },
    contradictions: [],
    timeline_events: [],
    new_entities: {},
    entity_updates: { characters: { Mira: { phys: 'A scar' } } }
  })
  const previous = {
    characters: {
      Mira: { status: 'injured', inventory: ['knife'], inventory_and_weapons: ['knife'] }
    }
  }
  let result = mergeMasterFile(previous, update)
  assert.equal(result.characters.Mira.status, 'injured')
  assert.deepEqual(result.characters.Mira.inventory, ['knife'])
  update.entity_updates.characters.Mira.inventory_and_weapons = ['staff']
  result = mergeMasterFile(previous, update)
  assert.deepEqual(result.characters.Mira.inventory, ['staff'])
  update.entity_updates.characters.Mira.inventory_and_weapons = [['staff'], ['knife']]
  result = mergeMasterFile(previous, update)
  assert.deepEqual(result.characters.Mira.inventory_and_weapons, ['staff', 'knife'])
  assert.deepEqual(result.characters.Mira.inventory, ['staff', 'knife'])
})
test('shared analysis runner stages decisions before facts and closes failed jobs', async () => {
  const order = []
  const api = {
    file: {
      read: async () => ({ success: true, content: source.text, sourceHash: source.sourceHash })
    },
    rules: { read: async () => registry(), stage: async () => order.push('rules') },
    consistency: {
      beginAnalysis: async () => ({
        id: 'job',
        path: 'stage',
        startIndex: 0,
        manifestId: 'project-1',
        canonRevision: 0
      }),
      readState: async () => ({}),
      readSummaries: async () => ({}),
      writeState: async () => order.push('facts'),
      writeSummaries: async () => {},
      finishAnalysis: async (_id, commit) => order.push(commit ? 'commit' : 'cancel')
    }
  }
  await runStoryAnalysis({
    projectPath: '/project',
    files: [{ id: source.chapterId, name: 'Opening' }],
    api,
    request: async (_url, options) => {
      const body = JSON.parse(options.body)
      assert.equal(body.project_id, 'project-1')
      return {
        ok: true,
        json: async () => ({ ruleEvaluation: {}, result: '{}', chapterSummaries: {} })
      }
    }
  })
  assert.deepEqual(order, ['rules', 'facts', 'commit'])
  order.length = 0
  await assert.rejects(
    runStoryAnalysis({
      projectPath: '/project',
      files: [{ id: source.chapterId }],
      api,
      request: async () => {
        throw new Error('offline')
      }
    }),
    /offline/
  )
  assert.deepEqual(order, ['cancel'])
})

function reviewedAnalysisFixture() {
  let live = policy.emptyRegistry('project-1')
  let staged = null
  let job = null
  const events = []
  const cache = new Map()
  const files = [1, 2, 3].map((index) => ({ id: `chapter-${index}`, name: `Chapter ${index}` }))
  const passage = (file) =>
    file.id === 'chapter-3' ? 'Only a copper shield blocks lightning.' : source.text
  const api = {
    file: {
      read: async (id) => {
        const text = passage(files.find((file) => file.id === id))
        return { success: true, plainText: text, content: text, sourceHash: policy.hash(text) }
      }
    },
    rules: {
      read: async (path) => structuredClone(path === '/stage' ? staged : live),
      decide: async (_path, revision, action) => {
        assert.equal(revision, live.revision)
        live = { ...policy.authorDecision(live, action), revision: revision + 1, canonRevision: 0 }
        events.push(action.type)
        return structuredClone(live)
      },
      cache: async (_path, id, _hash, value) => {
        if (value) cache.set(id, value)
        return cache.get(id) || null
      },
      stage: async (_path, evaluation, id) => {
        const index = files.findIndex((file) => file.id === id)
        const text = passage(files[index])
        staged = policy.applyEvaluations(staged, {
          ...evaluation,
          source: { chapterId: id, chapterIndex: index, text, sourceHash: policy.hash(text) }
        })
      }
    },
    consistency: {
      beginAnalysis: async (_path, _start, options) => {
        assert.equal(job, null, 'no job may stay open during author review')
        staged = structuredClone(live)
        staged.sources = Object.fromEntries(
          files.map((file, index) => [file.id, { hash: policy.hash(passage(file)), index }])
        )
        job = {
          id: 'job',
          path: '/stage',
          startIndex: 0,
          manifestId: 'project-1',
          canonRevision: 0,
          ...options
        }
        events.push(options.setupCount ? 'begin-opening' : 'begin-full')
        return job
      },
      readState: async () => ({}),
      readSummaries: async () => ({}),
      writeState: async () => {},
      writeSummaries: async () => {},
      writeReport: async () => events.push('report'),
      finishAnalysis: async (_id, commit) => {
        events.push(commit ? (job.setupCount ? 'commit-opening' : 'commit-full') : 'cancel')
        if (commit) live = { ...staged, revision: live.revision + 1 }
        job = null
        return { success: true }
      }
    }
  }
  const request = async (_url, options) => {
    const body = JSON.parse(options.body)
    events.push(`${body.cachedExtraction ? 'cached' : 'extract'}-${body.chapterId}`)
    const src = {
      chapterId: body.chapterId,
      chapterIndex: body.chapterIndex,
      text: body.chapterContent,
      sourceHash: body.chapterSourceHash
    }
    const proposal =
      body.chapterId === 'chapter-3'
        ? {
            ...raw,
            statement: src.text,
            evidence: [{ quote: src.text, kind: 'narration', start: 0 }]
          }
        : raw
    const evaluation = {
      candidates: [proposal],
      assessments: [assessment(policy.candidate(proposal, src))],
      canonRevision: 0,
      comparedBasis: policy.basis(staged, src.chapterIndex),
      complete: true
    }
    return {
      ok: true,
      json: async () => ({
        ruleEvaluation: evaluation,
        extractionCache: { chapterId: src.chapterId },
        result: {},
        chapterSummaries: {},
        ...(!body.buildContext && body.isLast ? { report: 'Final findings' } : {})
      })
    }
  }
  return {
    api,
    files,
    request,
    events,
    live: () => live,
    job: () => job,
    options: { projectPath: '/project', api, files, request, buildContext: false }
  }
}

test('a new novel reviews opening rules before full analysis and reuses opening extraction', async () => {
  const fixture = reviewedAnalysisFixture()
  const finished = await runReviewedStoryAnalysis({
    ...fixture.options,
    reviewInitialRules: async ({ registry }) => {
      assert.equal(registry.enabled, true)
      assert.equal(registry.setupComplete, false)
      assert.ok(!fixture.events.includes('begin-full'))
      await runStoryAnalysis({ ...fixture.options, setupCount: 2 })
      assert.equal(fixture.job(), null)
      let current = await fixture.api.rules.read('/project')
      assert.equal(current.rules.length, 0)
      assert.ok(current.proposals.some((proposal) => proposal.status === 'pending'))
      current = await fixture.api.rules.decide('/project', current.revision, {
        type: 'approve',
        proposalId: current.proposals[0].id
      })
      await fixture.api.rules.decide('/project', current.revision, { type: 'completeSetup' })
    }
  })
  assert.equal(finished.report, 'Final findings')
  assert.equal(fixture.live().rules[0].origin, 'author_approved')
  assert.equal(fixture.live().rules[1].origin, 'auto_accepted')
  assert.ok(fixture.events.indexOf('completeSetup') < fixture.events.indexOf('begin-full'))
  assert.ok(fixture.events.includes('cached-chapter-1'))
  assert.ok(fixture.events.includes('cached-chapter-2'))
  assert.equal(fixture.job(), null)
  await runReviewedStoryAnalysis({
    ...fixture.options,
    reviewInitialRules: () => assert.fail('completed setup must not ask again')
  })
})

test('cancelling foundation review preserves discovered proposals without a full report', async () => {
  const fixture = reviewedAnalysisFixture()
  const controller = new AbortController()
  await assert.rejects(
    runReviewedStoryAnalysis({
      ...fixture.options,
      signal: controller.signal,
      reviewInitialRules: async () => {
        await runStoryAnalysis({ ...fixture.options, setupCount: 1 })
        controller.abort()
      }
    }),
    /Analysis stopped/
  )
  assert.equal(fixture.live().setupComplete, false)
  assert.ok(fixture.live().proposals.length)
  assert.equal(fixture.job(), null)
  assert.ok(!fixture.events.includes('begin-full'))
})

test('explicitly disabled rules stay disabled and unfinished review cannot publish findings', async () => {
  const fixture = reviewedAnalysisFixture()
  await assert.rejects(
    runReviewedStoryAnalysis({ ...fixture.options, reviewInitialRules: async () => {} }),
    /Finish initial rule review/
  )
  assert.ok(!fixture.events.includes('begin-full'))
  let current = await fixture.api.rules.read('/project')
  await fixture.api.rules.decide('/project', current.revision, { type: 'settings', enabled: false })
  await runReviewedStoryAnalysis({
    ...fixture.options,
    reviewInitialRules: () => assert.fail('explicit disable must be respected')
  })
  assert.equal(fixture.live().enabled, false)
  const setting = fixture.live().history.findLast((entry) => entry.action === 'settings')
  assert.equal(setting.after.enabled, false)
})

test('authors can explicitly finish an empty foundation and no rule activates during initial review', async () => {
  const fixture = reviewedAnalysisFixture()
  await runReviewedStoryAnalysis({
    ...fixture.options,
    reviewInitialRules: async () => {
      const current = await fixture.api.rules.read('/project')
      assert.equal(current.rules.length, 0)
      await fixture.api.rules.decide('/project', current.revision, { type: 'completeSetup' })
    }
  })
  assert.equal(fixture.live().setupComplete, true)
  assert.ok(fixture.events.indexOf('completeSetup') < fixture.events.indexOf('begin-full'))
})

test('evaluation HTTP contract accepts the same bounded chapter batch as extraction', async (t) => {
  const ai = require('../server/src/services/aiService')
  const previous = ai.getChatCompletion
  t.after(() => {
    ai.getChatCompletion = previous
  })
  let calls = 0
  ai.getChatCompletion = async (messages) => {
    calls++
    const { candidates } = JSON.parse(messages[1].content)
    return { content: JSON.stringify({ assessments: candidates.map((p) => assessment(p)) }) }
  }
  const controller = require('../server/src/controllers/storyRulesController')
  let status = 200,
    result
  const res = {
    status(value) {
      status = value
      return this
    },
    json(value) {
      result = value
    }
  }
  const candidates = Array.from({ length: 30 }, (_, index) => ({
    ...raw,
    statement: `Constraint ${index}.`
  }))
  await controller.evaluate(
    {
      user: { id: 'rule-contract-test' },
      body: { project_id: 'project-1', registry: registry(), candidates, source }
    },
    res
  )
  assert.equal(status, 200, result?.error)
  assert.equal(result.evaluation.candidates.length, 30)
  assert.ok(result.evaluation.candidates.every((p) => !p.manual))
  assert.equal(calls, 3)
  await controller.evaluate(
    {
      user: { id: 'rule-contract-test' },
      body: {
        project_id: 'project-1',
        registry: registry(),
        candidates: Array(81).fill(raw),
        source
      }
    },
    res
  )
  assert.equal(status, 400)
})
test('findings are invalidated by source hashes, retired rules and approved canon revisions', () => {
  let r = apply(registry())
  const finding = {
    chapter_id: source.chapterId,
    source_hash: source.sourceHash,
    rule_id: r.rules[0].id,
    rule_version: 1,
    canon_revision: 0
  }
  assert.equal(currentRuleFindings(r, [finding]).length, 1)
  assert.equal(currentRuleFindings({ ...r, canonRevision: 2 }, [finding]).length, 0)
  r = policy.authorDecision(r, { type: 'undo', ruleId: r.rules[0].id, ruleVersion: 1 })
  assert.equal(currentRuleFindings(r, [finding]).length, 0)
})
test('the publication fence detects edits, cache changes, deletion and reorder during asynchronous checks', async (t) => {
  const { manuscriptStorageBasis } = await import('../src/main/services/storyContextStatus.js')
  const dir = temp(t)
  const files = [
    { id: 'a', name: 'A', filePath: 'a.docx' },
    { id: 'b', name: 'B', filePath: 'b.html' }
  ]
  fs.writeFileSync(path.join(dir, 'a.docx'), 'docx-bytes')
  fs.writeFileSync(path.join(dir, 'a.json'), '{"content":"first"}')
  fs.writeFileSync(path.join(dir, 'b.html'), 'second')
  const initial = manuscriptStorageBasis(dir, files)
  assert.equal(initial, manuscriptStorageBasis(dir, files))
  assert.notEqual(initial, manuscriptStorageBasis(dir, [...files].reverse()))
  fs.writeFileSync(path.join(dir, 'a.json'), '{"content":"edited"}')
  assert.notEqual(initial, manuscriptStorageBasis(dir, files))
  const edited = manuscriptStorageBasis(dir, files)
  fs.unlinkSync(path.join(dir, 'b.html'))
  assert.notEqual(edited, manuscriptStorageBasis(dir, files))
})
test('concurrent author decisions invalidate a staged commit without changing the live brain', (t) => {
  const dir = temp(t),
    stage = path.join(dir, 'stage')
  fs.mkdirSync(path.join(dir, '.consistency'), { recursive: true })
  fs.writeFileSync(path.join(dir, '.consistency/value'), 'old')
  fs.mkdirSync(path.join(stage, '.consistency'), { recursive: true })
  fs.writeFileSync(path.join(stage, '.consistency/value'), 'new')
  const saved = saveRules(dir, registry(), 0)
  seedStageRules(stage, apply(saved))
  decideRule(dir, saved.revision, { type: 'settings', automatic: false })
  assert.throws(() => commitRuleAnalysis(dir, stage, saved.revision), /Rules changed/)
  assert.equal(readRules(dir).automatic, false)
  assert.equal(fs.readFileSync(path.join(dir, '.consistency/value'), 'utf8'), 'old')
})
test('rule coverage freshness triggers refresh even when narrative summaries are current', async () => {
  const { refreshStoryContext } = await import('../src/renderer/src/utils/storyRefresh.js')
  let starts = 0
  const api = {
    consistency: {
      readSummaries: async () => ({
        coverage: { complete: true },
        ruleCoverage: { complete: false, firstInvalidIndex: 0 }
      }),
      beginAnalysis: async () => {
        starts++
        throw new Error('refresh started')
      }
    }
  }
  await assert.rejects(
    refreshStoryContext({ projectPath: '/project', files: [], api }),
    /refresh started/
  )
  assert.equal(starts, 1)
})
test('cached extraction anchors repeated quotes in their original sections', async () => {
  const repeated = 'Healing requires physical contact.'
  const content = `${'a'.repeat(11920)}\n${repeated}\n${'b'.repeat(500)}\n${repeated}`
  const r = registry()
  const { splitChapter } = require('../server/src/services/chapterExtraction')
  const sections = splitChapter(content)
  const result = await extractChapter({
    text: content,
    chapterIndex: 0,
    chapterName: 'Two scenes',
    masterFile: {},
    ledger: {},
    ruleContext: { activeRules: [] },
    promptFor: (_name, text) => [{ role: 'user', content: text }],
    ai: {
      async getChatCompletion(messages, task) {
        if (task.includes('narrative-summary')) return { content: '{"summary":"A story."}' }
        return {
          content: JSON.stringify({
            chapter_summary: { summary: 'A scene.' },
            new_entities: {},
            entity_updates: {},
            timeline_events: [],
            contradictions: [],
            rule_candidates: [{ ...raw, evidence: [{ quote: repeated, kind: 'narration' }] }]
          })
        }
      }
    }
  })
  assert.equal(sections.length, 2)
  const anchored = result.ruleCandidates.map((raw) =>
    policy.candidate(raw, { ...source, text: content, sourceHash: policy.hash(content) })
  )
  assert.equal(anchored.length, 2)
  assert.ok(anchored.every((p) => p.evidence.length === 1))
  assert.notEqual(anchored[0].evidence[0].start, anchored[1].evidence[0].start)
  assert.equal(r.rules.length, 0)
})
