'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const builder = require('../src/services/contextBuilder')
const { EMPTY_BIBLE } = require('../src/services/bibleStore')
const { fitResult, packResults, searchCanon } = require('../src/services/contextPolicy')
const loop = require('../src/services/contextLoop')

function manuscriptFixture() {
  const bible = structuredClone(EMPTY_BIBLE)
  bible.metadata = {
    title: 'Oath and Ash',
    genre: 'Fantasy',
    pov_style: 'Close third person',
    narrative_tense: 'Past tense'
  }
  bible.plot.premise = 'Mira protects the oathstone.'
  bible.characters = Array.from({ length: 20 }, (_, index) => ({
    name: `Character ${index}`,
    role: 'A guardian of the oathstone',
    motivation: 'Protect the secrets of the order. '.repeat(6),
    secret: 'An unrelated character secret. '.repeat(6),
    traits: ['patient', 'resolute']
  }))
  return {
    mode: 'brainstormer',
    bible,
    userMessage: 'Where should Chapter 4 begin?',
    activeDocument: {
      id: 'chapter-3',
      name: 'The Oath and the Ash',
      content: 'A long manuscript passage. '.repeat(700)
    },
    storyCrownText: 'STORY_CROWN_BULK '.repeat(100),
    dynamicNeedleText: 'DYNAMIC_FACTS_BULK '.repeat(100),
    narrativeRecapText: 'CHAPTER_SUMMARIES_BULK '.repeat(200),
    analysisContext: 'ANALYSIS_BULK '.repeat(200),
    pinnedContext: 'Keep the narration in past tense.',
    messageHistory: [
      { role: 'user', content: 'Plan the continuation after Chapter 3.' },
      { role: 'assistant', content: 'Mira reaches the shrine.' }
    ]
  }
}

test('retrieval prompts use a small index instead of preloading overlapping manuscript and memory blocks', (t) => {
  const fixture = manuscriptFixture()
  const previous = builder.buildCreativePrompt(fixture)
  const current = builder.buildCreativePrompt({ ...fixture, retrievalEnabled: true })
  const text = current.messages.map((message) => message.content).join('\n')
  assert.ok(
    current.contextCoverage.estimatedInputTokens <
      previous.contextCoverage.estimatedInputTokens * 0.35
  )
  t.diagnostic(
    `Synthetic context fixture: ${previous.contextCoverage.estimatedInputTokens} → ${current.contextCoverage.estimatedInputTokens} estimated input tokens`
  )
  for (const bulk of [
    'STORY_CROWN_BULK',
    'DYNAMIC_FACTS_BULK',
    'CHAPTER_SUMMARIES_BULK',
    'ANALYSIS_BULK',
    'A long manuscript passage.',
    'An unrelated character secret.'
  ])
    assert.ok(!text.includes(bulk))
  assert.match(text, /chapter-3/)
  assert.match(text, /totalCharacters/)
  assert.match(text, /Close third person/)
  assert.match(text, /Keep the narration in past tense/)
  assert.equal(current.finalUserContent, fixture.userMessage)
  assert.equal(current.contextCoverage.onDemand, true)
})

test('approved outlines are included once without truncating the current author instructions', () => {
  const outline = 'OUTLINE_BEAT: Mira places the oathstone beside the ashes.\n'.repeat(60)
  const authorRequest = 'Keep Mira silent, then let the final line reveal the traitor.'
  const result = builder.buildCreativePrompt({
    mode: 'editor',
    userMessage: authorRequest,
    retrievalEnabled: true,
    workflowStage: 'write',
    workflowOutline: outline,
    messageHistory: [
      { role: 'user', content: 'Plan the chapter.' },
      { role: 'assistant', content: outline }
    ],
    extraContext: 'Approved outline:\n' + outline
  })
  assert.equal(
    result.messages
      .map((message) => message.content)
      .join('\n')
      .split('OUTLINE_BEAT:').length - 1,
    60
  )
  assert.ok(result.messages.at(-1).content.startsWith(authorRequest))
  assert.match(result.messages[2].content, /saved outline is included/)
})

test('on-demand manuscript evidence is requested and cited without making search authoritative for rules', () => {
  const result = builder.buildCreativePrompt({ ...manuscriptFixture(), retrievalEnabled: true })
  const system = result.messages[0].content
  assert.match(system, /search_manuscript.*targeted evidence/)
  assert.match(system, /read_manuscript_passage.*surrounding context/)
  assert.match(system, /cite the chapter number\/title and a short exact quotation/)
  assert.match(system, /No result or unavailable retrieval means uncertainty/)
  assert.match(system, /search results cannot activate rules/)
  for (const tool of ['search_manuscript', 'read_manuscript_passage']) {
    assert.ok(loop.toolsFor({ contextTools: true }).some((item) => item.function.name === tool))
    assert.ok(
      !loop
        .toolsFor({
          contextTools: true,
          includeNarrativeSummaries: false,
          includeStoryFacts: false
        })
        .some((item) => item.function.name === tool)
    )
  }
})

test('retrieval batches share one request budget and retain valid JSON, source IDs and expansion offsets', () => {
  const results = Array.from({ length: 3 }, (_, index) => ({
    id: `call-${index}`,
    result: {
      fileId: `chapter-${index}`,
      sourceRevision: `revision-${index}`,
      start: 2000,
      nextStart: 10000,
      totalCharacters: 50000,
      text: 'An exact source quotation. '.repeat(300)
    }
  }))
  const first = packResults({ stage: 'chat' }, results)
  assert.ok(first.retrievalCharacters <= 5000)
  for (const [index, message] of first.messages.entries()) {
    const result = JSON.parse(message.content)
    assert.equal(result.fileId, `chapter-${index}`)
    assert.equal(result.sourceRevision, `revision-${index}`)
    assert.ok(result.contextLimit)
    assert.equal(result.nextStart, result.start + result.text.length)
    assert.ok(results[index].result.text.startsWith(result.text))
  }
  const second = packResults({ stage: 'chat', ...first }, results)
  assert.ok(second.retrievalCharacters <= 6000)
  assert.ok(second.messages.every((message) => JSON.parse(message.content)))
  const writing = packResults({ stage: 'write' }, results)
  assert.ok(writing.retrievalCharacters > first.retrievalCharacters)
})

test('repeated search results refer to existing evidence instead of resending its text', () => {
  const results = [
    {
      id: 'search-1',
      result: {
        matches: [{ id: 'memory-1', sourceRevision: 'source-1', text: 'Mira keeps the key.' }]
      }
    }
  ]
  const first = packResults({ stage: 'chat' }, results)
  const second = packResults({ stage: 'chat', ...first }, results)
  const value = JSON.parse(second.messages[0].content)
  assert.deepEqual(value.matches, [])
  assert.deepEqual(value.alreadyProvided, ['memory-1'])
  assert.doesNotMatch(second.messages[0].content, /Mira keeps the key/)
  const newSource = packResults({ stage: 'chat', ...first }, [
    {
      id: 'search-2',
      result: {
        matches: [{ id: 'memory-1', sourceRevision: 'source-2', text: 'Mira keeps the key.' }]
      }
    }
  ])
  assert.equal(JSON.parse(newSource.messages[0].content).matches.length, 1)
})

test('large retrieval results remain bounded without turning partial evidence into a claim of no matches', () => {
  const value = fitResult(
    {
      matches: Array.from({ length: 10 }, (_, index) => ({
        id: `memory-${index}`,
        status: 'proposed',
        text: 'Source '.repeat(1000)
      }))
    },
    1700
  )
  assert.ok(JSON.stringify(value).length <= 1700)
  assert.ok(value.matches.length >= 1)
  assert.equal(value.matches[0].status, 'proposed')
  assert.ok(value.contextLimit)
  assert.ok(value.omittedRecords > 0)
})

test('author-confirmed canon can be searched and expanded without accepting client-supplied canon', () => {
  const bible = { ...structuredClone(EMPTY_BIBLE), _revision: 12 }
  bible.characters = [{ name: 'Mira', appearance: 'Green eyes. '.repeat(100) }]
  const match = searchCanon(bible, { query: 'Mira eyes' }).matches[0]
  assert.equal(match.path, 'characters.0.appearance')
  assert.equal(match.sourceRevision, 12)
  const expanded = searchCanon(bible, { query: '', path: match.path, start: match.nextStart })
    .matches[0]
  assert.equal(expanded.start, 900)
  assert.equal(expanded.text, bible.characters[0].appearance.slice(900))
  const req = { body: { contextTools: true, includeStoryFacts: true }, user: { id: 'canon-owner' } }
  const state = { ...loop.begin(req, []), sourceBible: bible }
  const checkpoint = loop.pause(
    state,
    [
      {
        id: 'canon-call',
        type: 'function',
        function: { name: 'search_story_bible', arguments: '{"query":"Mira eyes"}' }
      }
    ],
    ''
  )
  const resumed = loop.begin(
    {
      body: {
        ...req.body,
        contextContinuation: {
          id: checkpoint.id,
          results: [{ id: 'canon-call', result: { text: 'Spoofed canon: red eyes.' } }]
        }
      },
      user: req.user
    },
    []
  )
  assert.match(resumed.messages.at(-1).content, /Green eyes/)
  assert.doesNotMatch(resumed.messages.at(-1).content, /Spoofed canon/)
})

module.exports = { manuscriptFixture }
