'use strict'
// Uses the configured provider only with --live. Output contains fixture text and
// metrics, never environment values or credentials.
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const policy = require('../server/src/shared/storyRules.cjs')
const { EMPTY_BIBLE } = require('../server/src/services/bibleStore')
const { evaluateRules } = require('../server/src/services/storyRuleEvaluator')
const fixtures = require('../test/fixtures/story-rule-quality.cjs')
async function main() {
  if (!process.argv.includes('--live'))
    throw new Error(
      'Pass --live to run the labeled quality evaluation against the configured provider'
    )
  if (!process.env.DEEPSEEK_API_KEY) throw new Error('AI provider is not configured')
  const ai = require('../server/src/services/aiService')
  const baseline = process.argv.includes('--baseline')
  let legacyPrompt
  if (baseline) {
    const legacy = execFileSync(
      'git',
      ['show', 'HEAD:server/src/controllers/consistencyController.js'],
      { encoding: 'utf8' }
    )
    legacyPrompt = legacy.match(/const UNIFIED_CONSISTENCY_SYSTEM_PROMPT = `([\s\S]*?)`/)[1]
  }
  const rows = []
  for (const fixture of fixtures) {
    const registry = {
      ...policy.emptyRegistry('quality-fixture'),
      enabled: true,
      setupComplete: true,
      canonRevision: 0
    }
    if (fixture.existing)
      registry.rules.push({
        id: 'rule-existing',
        statement: fixture.existing,
        scope: 'healing magic',
        conditions: '',
        category: 'magic',
        version: 1,
        status: 'active',
        origin: 'author_approved',
        evidence: [],
        explanations: [],
        global: true,
        introducedAt: 0,
        canonRevision: 0
      })
    const source = {
      chapterId: fixture.name,
      chapterIndex: 0,
      text: fixture.text,
      sourceHash: policy.hash(fixture.text)
    }
    const quote = fixture.quote || fixture.text
    const candidate = {
      statement: fixture.statement,
      scope: fixture.scope || 'healing magic',
      category: 'world',
      operation: fixture.operation || 'add',
      ...(fixture.operation ? { targetId: 'rule-existing', targetVersion: 1 } : {}),
      evidence: [
        { quote, kind: fixture.kind || 'narration', group: fixture.group },
        ...(fixture.secondQuote
          ? [{ quote: fixture.secondQuote, kind: fixture.kind, group: fixture.group }]
          : [])
      ]
    }
    // Include every returned assessment and measured provider usage.
    let tokens = 0
    const provider = {
      async getChatCompletion(...args) {
        const result = await ai.getChatCompletion(...args)
        tokens += result.usage?.total_tokens || 0
        return result
      }
    }
    const options = {
      registry,
      candidates: [candidate],
      source,
      bible: { ...structuredClone(EMPTY_BIBLE), _revision: 0 },
      ai: provider
    }
    let evaluation = await evaluateRules(options)
    let retry = null
    if (!evaluation.complete && evaluation.metadata.failureReason) {
      retry = evaluation.metadata
      evaluation = await evaluateRules(options)
    }
    const next = policy.applyEvaluations(registry, { ...evaluation, source })
    const proposal = next.proposals[0]
    const accepted = proposal?.status === 'approved'
    const detectedConflict =
      !!proposal?.conflicts?.length || proposal?.unidentifiedConflict === true
    const row = {
      name: fixture.name,
      expected: fixture.expected,
      actual: accepted ? 'accept' : 'review',
      complete: evaluation.complete,
      pass: evaluation.complete && accepted === (fixture.expected === 'accept'),
      detectedConflict,
      ...(fixture.conflict ? { conflictPass: detectedConflict } : {}),
      assessment: proposal?.assessment,
      metrics: {
        ...evaluation.metadata,
        calls: evaluation.metadata.calls + (retry?.calls || 0),
        durationMs: evaluation.metadata.durationMs + (retry?.durationMs || 0),
        tokens
      },
      ...(retry ? { retry } : {})
    }
    if (baseline) {
      const result = await ai.getChatCompletion(
        [
          { role: 'system', content: legacyPrompt },
          {
            role: 'user',
            content: JSON.stringify({
              chapter: fixture.text,
              established_knowledge: {
                lore_rules: fixture.existing ? { healing: { rule: fixture.existing } } : {}
              }
            })
          }
        ],
        'story-rules-static-baseline',
        1,
        0,
        { max_tokens: 4096, response_format: { type: 'json_object' }, timeoutMs: 60000 }
      )
      try {
        const value = require('../server/src/services/validation').parseModelJson(result.content)
        row.baseline = {
          contradictions: value.contradictions || [],
          extractedLore: value.new_entities?.lore_rules || {},
          tokens: result.usage?.total_tokens || 0
        }
      } catch (error) {
        row.baseline = { error: error.message, tokens: result.usage?.total_tokens || 0 }
      }
    }
    rows.push(row)
    process.stdout.write(
      `${fixture.name}: ${row.actual}, ${row.pass ? 'PASS' : 'FAIL'}${fixture.conflict ? `, conflict ${row.conflictPass ? 'detected' : 'missed'}` : ''}\n`
    )
  }
  const report = {
    at: new Date().toISOString(),
    model: process.env.AI_MODEL || 'deepseek-v4-flash',
    mode: 'live-provider',
    baseline: baseline ? 'static checker at git HEAD' : null,
    totals: {
      fixtures: rows.length,
      unsupportedAcceptance: rows.filter((r) => r.expected === 'review' && r.actual === 'accept')
        .length,
      incompleteComparisons: rows.filter((r) => !r.complete).length,
      missedConflicts: rows.filter((r) => r.conflictPass === false).length,
      unnecessaryReview: rows.filter((r) => r.expected === 'accept' && r.actual === 'review')
        .length,
      calls: rows.reduce((sum, r) => sum + r.metrics.calls, 0),
      tokens: rows.reduce((sum, r) => sum + r.metrics.tokens, 0),
      latencyMs: rows.reduce((sum, r) => sum + r.metrics.durationMs, 0)
    },
    rows
  }
  const output = path.join(__dirname, '../docs/STORY_RULES_QUALITY_RESULTS.json')
  fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n')
  process.stdout.write(`Saved ${output}\n`)
  if (
    report.totals.unsupportedAcceptance ||
    report.totals.missedConflicts ||
    report.totals.incompleteComparisons
  )
    process.exitCode = 1
}
main().catch((error) => {
  process.stderr.write(error.message + '\n')
  process.exitCode = 1
})
