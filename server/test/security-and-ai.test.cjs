const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createTokenVerifier } = require('../src/services/tokenVerifier')
const { createBibleStore } = require('../src/services/bibleStore')
const { parseModelJson } = require('../src/services/validation')
const { mergeMasterFile, deepMergeEntity } = require('../src/services/continuityState')
const context = require('../src/services/contextBuilder')
const { classifyIntent } = require('../src/services/routerAgent')
const critique = require('../src/controllers/critiqueController')
const ai = require('../src/services/aiService')
const { migrateBible } = require('../scripts/migrate-bible.cjs')
const token = (payload) =>
  `header.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.signature`

test('provider rejection cannot fall back to an unverified JWT', async () => {
  const verify = createTokenVerifier(
    { auth: { getUser: async () => ({ error: { message: 'fetch failed' } }) } },
    { now: () => 1000 }
  )
  await assert.rejects(verify(token({ sub: 'victim', exp: 30 })), /Invalid or revoked/)
})
test('verified cache expires at JWT expiration, with bounded provider caching', async () => {
  let time = 1000,
    calls = 0
  const verify = createTokenVerifier(
    {
      auth: {
        getUser: async () => {
          calls++
          return { data: { user: { id: 'alice' } } }
        }
      }
    },
    { now: () => time }
  )
  const jwt = token({ sub: 'alice', exp: 2 })
  await verify(jwt)
  await verify(jwt)
  assert.equal(calls, 1)
  time = 2001
  await assert.rejects(verify(jwt), /expired/)
})
test('missing expiry, premature tokens and provider identity mismatch are rejected', async () => {
  const verify = createTokenVerifier(
    { auth: { getUser: async () => ({ data: { user: { id: 'bob' } } }) } },
    { now: () => 1000 }
  )
  for (const payload of [{ sub: 'a' }, { sub: 'a', exp: 10, nbf: 3 }, { sub: 'a', exp: 10 }])
    await assert.rejects(verify(token(payload)))
})
test('bibles are scoped to owner and project; typed patches survive persistence', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bible-test-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const store = createBibleStore(dir)
  const result = store.applyBiblePatch(
    'project',
    {
      adding: [
        { field: 'characters.Ada', value: { age: 28, traits: ['brave'] } },
        { field: 'metadata.themes', value: ['trust', 'loss'] }
      ]
    },
    'alice',
    0
  )
  assert.equal(result.characters[0].age, 28)
  assert.deepEqual(result.metadata.themes, ['trust', 'loss'])
  assert.equal(createBibleStore(dir).getStoryBible('project', 'alice')._revision, 1)
  assert.equal(store.getStoryBible('project', 'bob').characters.length, 0)
  assert.equal(store.getStoryBible('other', 'alice').characters.length, 0)
  assert.equal(store.getChangeLog('project', 5, 'alice').length, 1)
})
test('stale bible writes and unsafe patch paths never mutate saved canon', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bible-test-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const store = createBibleStore(dir)
  store.applyBiblePatch('p', { adding: [{ field: 'world.setting', value: 'Harbor' }] }, 'a', 0)
  assert.throws(
    () =>
      store.applyBiblePatch('p', { adding: [{ field: 'world.setting', value: 'Ruins' }] }, 'a', 0),
    { status: 409 }
  )
  for (const field of ['__proto__.polluted', 'metadata.constructor', 'world.unknown'])
    assert.throws(() => store.applyBiblePatch('p', { adding: [{ field, value: 'bad' }] }, 'a', 1))
  assert.equal(store.getStoryBible('p', 'a').world.setting, 'Harbor')
  assert.equal({}.polluted, undefined)
})
test('structured output rejects truncated, scalar and prototype-bearing JSON', () => {
  for (const value of ['{"a":', '[]', 'null', '{"__proto__":{"polluted":true}}'])
    assert.throws(() => parseModelJson(value), { status: 502 })
  assert.deepEqual(parseModelJson('```json\n{"a":1}\n```'), { a: 1 })
})
test('legacy canon migration preserves its source and cannot overwrite owned canon', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bible-migration-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const source = path.join(dir, 'legacy.json')
  const original = JSON.stringify({ metadata: { title: 'Legacy manuscript' }, characters: [] })
  fs.writeFileSync(source, original)
  const store = createBibleStore(path.join(dir, 'owned'))
  const args = { source, owner: 'alice', project: 'uuid', store }
  assert.equal(migrateBible(args).metadata.title, 'Legacy manuscript')
  assert.equal(fs.readFileSync(source, 'utf8'), original)
  assert.throws(() => migrateBible(args), { status: 409 })
  assert.equal(store.getStoryBible('uuid', 'bob')._revision, 0)
})
test('invalid commit detection fails safely and visibly instead of opening a canon patch', async (t) => {
  const original = ai.getChatCompletion
  t.after(() => {
    ai.getChatCompletion = original
  })
  ai.getChatCompletion = async () => ({
    content: JSON.stringify({
      intent: 'commit idea',
      entities: [],
      commitDetection: { isCommit: 'false', confidence: 1, extractedIdea: { unsafe: true } }
    })
  })
  const result = await classifyIntent('Add this to the story bible', 'brainstormer')
  assert.equal(result.commitDetection.action, 'none')
  assert.equal(result.warnings.length, 1)
})
test('inventory clears, injuries heal, aliases persist, confirmed deaths apply', () => {
  const old = {
    name: 'Ada',
    aliases: ['Captain'],
    inventory: ['knife'],
    active_injuries: ['burn', { type: 'cut', location: 'arm' }],
    status: 'alive'
  }
  const update = { inventory: [], aliases: ['A'], healed_injuries: ['burn', 'arm'], status: 'dead' }
  const result = deepMergeEntity(old, update)
  assert.deepEqual(result.inventory, [])
  assert.deepEqual(result.active_injuries, [])
  assert.deepEqual(result.aliases, ['Captain', 'A'])
  assert.equal(result.status, 'alive')
  assert.equal(update.status, 'dead', 'merger must not mutate AI response')
  assert.equal(deepMergeEntity(old, { status: 'dead', death_confirmed: true }).status, 'dead')
})
test('resolved threads leave active list, and changed lore is merged', () => {
  const state = mergeMasterFile(
    {
      plot_architecture: { active_plot_threads: ['Find Key'] },
      lore_rules: { Fire: { limitation: 'one spell' } }
    },
    {
      plot_architecture: { resolved_plot_threads: ['find key'] },
      entity_updates: { lore_rules: { Fire: { limitation: 'two spells' } } }
    }
  )
  assert.deepEqual(state.plot_architecture.active_plot_threads, [])
  assert.equal(state.lore_rules.Fire.limitation, 'two spells')
})
test('auto intent selects editor, critique and character mode without a provider call', async () => {
  assert.equal((await classifyIntent('Rewrite this paragraph', 'auto')).resolvedMode, 'editor')
  assert.equal((await classifyIntent('Critique my chapter', 'auto')).resolvedMode, 'critique')
  assert.equal(
    (await classifyIntent('Develop a character', 'auto')).resolvedMode,
    'character-drafting'
  )
  await assert.rejects(classifyIntent('hi', 'bad'), { status: 400 })
})
const history = (count) =>
  Array.from({ length: count }, (_, i) => [
    { role: 'user', content: `USER_${i + 1}` },
    { role: 'assistant', content: `REPLY_${i + 1}` }
  ]).flat()
test('snapshots preserve uncovered history gaps on every request', () => {
  const result = context.buildCreativePrompt({
    mode: 'brainstormer',
    userMessage: 'CURRENT',
    messageHistory: history(20),
    isReturningSession: false,
    snapshots: [
      { turns_covered: [1, 5], snapshot: { summary: 'FIRST' } },
      { turns_covered: [11, 15], snapshot: { summary: 'THIRD' } }
    ]
  })
  const text = result.messages.map((m) => m.content).join('\n')
  assert.match(text, /FIRST/)
  assert.match(text, /THIRD/)
  for (const turn of [6, 7, 8, 9, 10, 16, 17, 18, 19, 20])
    assert.match(text, new RegExp(`USER_${turn}\\b`))
  assert.doesNotMatch(text, /USER_1\b/)
})
test('long history stays bounded and explicitly reports omitted turns', () => {
  const result = context.buildCreativePrompt({
    mode: 'brainstormer',
    userMessage: 'CURRENT',
    messageHistory: history(200).map((m) => ({ ...m, content: m.content + 'x'.repeat(2000) }))
  })
  assert.ok(result.messages.reduce((sum, m) => sum + m.content.length, 0) <= 101000)
  assert.equal(result.contextCoverage.omitted, true)
  assert.match(result.messages[0].content, /outside the context budget/)
  assert.equal(result.messages.at(-1).content, 'CURRENT')
})
test('current message is never silently truncated', () => {
  const text = 'x'.repeat(30000) + 'IMPORTANT_END'
  const result = context.buildCreativePrompt({ mode: 'brainstormer', userMessage: text })
  assert.match(result.messages.at(-1).content, /IMPORTANT_END$/)
})
test('pronoun followups retrieve characters from recent conversation', () => {
  const result = context.extractDynamicNeedle(
    { characters: { Ada: { physical_traits: 'green eyes', status: 'alive' } } },
    'What about her eyes?',
    [],
    'Tell me about Ada'
  )
  assert.match(result, /Ada/)
  assert.match(result, /green eyes/)
})
test('critique segments cover the complete chapter, including its ending', () => {
  const text = 'x'.repeat(40002) + 'END_EVENT'
  const chunks = critique.splitChapters([{ num: 1, title: 'One', text }])
  assert.equal(chunks.map((c) => c.text).join(''), text)
  assert.equal(chunks.at(-1).end, text.length)
  assert.throws(() => critique.splitChapters([{ text: '' }]))
})
test('a failed critique segment cannot produce a success or synthesis report', async (t) => {
  const original = ai.getChatCompletion
  let calls = 0
  ai.getChatCompletion = async () => {
    calls++
    if (calls === 2) throw new Error('provider failed')
    return {
      content: JSON.stringify({
        strengths: [],
        weaknesses: [],
        continuity_issues: [],
        character_observations: [],
        pacing_notes: ''
      })
    }
  }
  t.after(() => {
    ai.getChatCompletion = original
  })
  let response, status
  const res = {
    status(value) {
      status = value
      return this
    },
    json(value) {
      response = value
      return this
    }
  }
  await critique.handleCritique(
    {
      user: { id: 'test-owner' },
      body: { chapters: [{ num: 1, text: 'x'.repeat(20001) }], project_id: 'test-project' }
    },
    res
  )
  assert.equal(status, 502)
  assert.equal(response.complete, undefined)
  assert.equal(calls, 2)
})

test('entity matching uses word boundaries, including Unicode names', () => {
  const master = { characters: { Ann: { status: 'alive' }, Élodie: { status: 'alive' } } }
  assert.doesNotMatch(context.extractDynamicNeedle(master, 'The banner is blue'), /Ann/)
  assert.match(context.extractDynamicNeedle(master, 'Where is Élodie?'), /Élodie/)
})

test('omitted injuries cannot erase a persistent wound without healing evidence', () => {
  assert.deepEqual(
    deepMergeEntity({ active_injuries: ['burn'] }, { active_injuries: [] }).active_injuries,
    ['burn']
  )
  assert.deepEqual(
    deepMergeEntity({ active_injuries: ['burn'] }, { healed_injuries: ['burn'] }).active_injuries,
    []
  )
})
