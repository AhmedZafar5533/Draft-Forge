import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import * as memory from '../src/main/services/projectMemory.js'
import {
  executeContextTool,
  writingStyleContext
} from '../src/main/services/projectContextTools.js'
import {
  prepareIndex,
  saveVectors,
  semanticFor,
  readIndex
} from '../src/main/services/semanticIndex.js'
import { chapterSourceHash } from '../src/main/services/storyContextStatus.js'
import {
  selectWorkflow,
  startsNewChapter,
  parseOutline,
  compactionRange,
  rankRecords,
  packMemory
} from '../src/shared/aiContext.js'
import { refreshStoryContext } from '../src/renderer/src/utils/storyRefresh.js'
const require = createRequire(import.meta.url)
const ai = require('../server/src/services/aiService.js')
const chat = require('../server/src/controllers/chatController.js')
const loop = require('../server/src/services/contextLoop.js')
const workflow = require('../server/src/services/chapterWorkflow.js')
function temporary(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'zen-ai-context-'))
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }))
  return directory
}
test('project memory preserves sources and statuses without crossing projects', (t) => {
  const a = temporary(t),
    b = temporary(t)
  memory.applyExtractedMemory(
    a,
    [
      {
        kind: 'decision',
        status: 'approved',
        topic: 'Mira',
        text: 'Mira keeps the key.',
        quote: 'Mira keeps the key.'
      },
      { kind: 'fact', status: 'established', text: 'Mira died.', quote: 'Mira keeps the key.' },
      {
        kind: 'decision',
        status: 'approved',
        text: 'Invented decision',
        quote: 'Something never said'
      }
    ],
    {
      id: 'chat-a',
      messageHistory: [{ role: 'user', content: 'We decided: Mira keeps the key.' }]
    },
    0
  )
  const record = memory.readProjectMemory(a)
  assert.equal(record.entries.length, 1)
  assert.equal(record.entries[0].status, 'approved')
  assert.equal(record.entries[0].source.sessionId, 'chat-a')
  assert.equal(record.entries[0].source.turnIndex, 0)
  assert.equal(memory.readProjectMemory(b).entries.length, 0)
  assert.equal(memory.searchProjectMemory(a, 'Mira key')[0].text, 'Mira keeps the key.')
})
test('an explicit correction supersedes earlier plans, and rejected ideas stay out of recall', (t) => {
  const project = temporary(t)
  const old = memory.updateMemoryEntry(project, {
    kind: 'decision',
    status: 'approved',
    topic: 'Mira age',
    text: 'Mira is 28.'
  })
  memory.applyExtractedMemory(
    project,
    [
      {
        kind: 'decision',
        status: 'approved',
        topic: 'Mira age',
        text: 'Mira is 31.',
        quote: 'Actually Mira is 31.',
        supersedes: old.id
      }
    ],
    { id: 's', messageHistory: [{ role: 'user', content: 'Actually Mira is 31.' }] },
    0
  )
  memory.updateMemoryEntry(project, { kind: 'decision', status: 'rejected', text: 'Mira is 19.' })
  const matches = memory.searchProjectMemory(project, 'Mira age')
  assert.deepEqual(
    matches.map((e) => e.text),
    ['Mira is 31.']
  )
  assert.equal(
    memory.readProjectMemory(project).entries.find((e) => e.id === old.id).status,
    'superseded'
  )
})
test('outline approval binds to its version; edits and stale saves invalidate approval', (t) => {
  const project = temporary(t)
  const original = memory.saveOutline(project, {
    title: 'Arrival',
    text: 'Scene 1: enter harbor.',
    sessionId: 's'
  })
  const approved = memory.approveOutline(project, original.id, 1)
  assert.equal(approved.approvedVersion, 1)
  const edited = memory.saveOutline(project, { ...approved, text: 'Scene 1: enter ruins.' })
  assert.equal(edited.version, 2)
  assert.equal(edited.status, 'proposed')
  assert.equal(edited.approvedVersion, null)
  assert.throws(() => memory.approveOutline(project, original.id, 1), /changed/)
  assert.throws(() => memory.saveOutline(project, { ...original, text: 'Stale edit' }), /changed/)
  assert.throws(() => workflow.instructions({ stage: 'write', outline: edited }), /approve/)
})
test('cross-chat search keeps quoted discussion separate from canon and excludes disabled chats', () => {
  const sessions = {
    a: {
      id: 'a',
      title: 'Mira plan',
      messages: [
        { id: 'u', role: 'user', content: 'Could Mira betray Tomas?', timestamp: 1 },
        { id: 'a', role: 'assistant', content: 'Mira could steal the key.', timestamp: 2 }
      ]
    },
    b: {
      id: 'b',
      useCrossChatMemory: false,
      messages: [{ id: 'u', role: 'user', content: 'Mira is secretly a queen.' }]
    }
  }
  const results = memory.searchChats(sessions, 'Mira key')
  assert.ok(results.length > 0)
  assert.ok(results.every((r) => r.sessionId === 'a'))
  assert.match(results[0].note, /not established/)
  assert.deepEqual(memory.searchChats(sessions, 'Mira', { excludeSessionId: 'a' }), [])
})
test('semantic search supplements exact terms, ignores changed sources and removes forgotten vectors', (t) => {
  const project = temporary(t)
  const entry = memory.updateMemoryEntry(project, {
    kind: 'decision',
    status: 'approved',
    text: 'A vessel leaves the harbor.'
  })
  const [missing] = prepareIndex(project, [entry], 'embedding-test')
  saveVectors(project, 'embedding-test', [{ ...missing, vector: [1, 0] }])
  const semantic = semanticFor(project, [entry], [1, 0], 'embedding-test')
  assert.equal(rankRecords([entry], 'ship departure', 6, semantic).length, 1)
  assert.equal(
    Object.keys(
      semanticFor(project, [{ ...entry, text: 'Changed' }], [1, 0], 'embedding-test').vectors
    ).length,
    0
  )
  memory.forgetMemory(project, entry.id)
  assert.equal(Object.keys(readIndex(project).entries).length, 0)
})
test('deleting a conversation removes its derived memories, outlines and search vectors', (t) => {
  const project = temporary(t)
  const entry = memory.updateMemoryEntry(project, {
    kind: 'decision',
    status: 'approved',
    text: 'Mira keeps key',
    source: { sessionId: 's' }
  })
  memory.saveOutline(project, { text: 'Mira enters harbor.', sessionId: 's' })
  const records = [{ id: 'chat:s:u:0', text: 'Mira key' }, entry]
  const missing = prepareIndex(project, records, 'e')
  saveVectors(
    project,
    'e',
    missing.map((e) => ({ ...e, vector: [1, 0] }))
  )
  memory.removeSessionMemory(project, 's')
  assert.equal(memory.readProjectMemory(project).entries.length, 0)
  assert.equal(memory.readProjectMemory(project).outlines.length, 0)
  assert.equal(Object.keys(readIndex(project).entries).length, 0)
})
const tree = {
  root: { id: 'root', type: 'folder', children: ['a', 'b'] },
  a: { id: 'a', name: 'Arrival', type: 'file' },
  b: { id: 'b', name: 'Betrayal', type: 'file' }
}
test('conversation previews retain correct offsets and can expand the exact original message', async (t) => {
  const project = temporary(t)
  const text = 'x'.repeat(1750) + 'Mira keeps the brass key. ' + 'More discussion. '.repeat(200)
  const sessions = {
    original: {
      id: 'original',
      title: 'Mira key',
      messages: [{ id: 42, role: 'user', content: text }]
    },
    excluded: {
      id: 'excluded',
      useCrossChatMemory: false,
      messages: [{ id: 43, role: 'user', content: 'Private conversation.' }]
    }
  }
  const execute = (tool) =>
    executeContextTool({
      project,
      tree,
      sessions,
      readFile: async () => ({ success: true, content: '' }),
      tool,
      scope: { useCrossChatMemory: true }
    })
  const search = await execute({ name: 'search_previous_chats', arguments: { query: 'brass key' } })
  const source = search.matches.find((match) => match.text.includes('Mira keeps the brass key.'))
  assert.ok(source)
  assert.equal(source.text, text.slice(source.start, source.start + source.text.length))
  assert.ok(source.text.length <= 700)
  const expanded = await execute({
    name: 'search_previous_chats',
    arguments: {
      query: '',
      sessionId: source.sessionId,
      messageId: source.messageId,
      start: source.start
    }
  })
  assert.equal(expanded.text, text.slice(source.start, source.start + 2200))
  assert.ok(expanded.text.includes('Mira keeps the brass key.'))
  const privateSource = await execute({
    name: 'search_previous_chats',
    arguments: { query: '', sessionId: 'excluded', messageId: '43' }
  })
  assert.ok(privateSource.unavailable)
})
test('manuscript tools honor chapter boundaries, return source revisions and reject path-like IDs', async (t) => {
  const project = temporary(t)
  const read = async (file) => ({
    success: true,
    content: file.id === 'a' ? 'Mira keeps the brass key.' : 'Tomas betrays Mira.'
  })
  const execute = (tool) =>
    executeContextTool({
      project,
      tree,
      sessions: {},
      readFile: read,
      tool,
      scope: { chapterIndex: 0, useNarrativeSummaries: true }
    })
  const search = await execute({ name: 'search_manuscript', arguments: { query: 'Mira' } })
  assert.ok(search.matches.length > 0)
  assert.ok(search.matches.every((m) => m.fileId === 'a'))
  assert.equal(search.matches[0].sourceRevision, chapterSourceHash('Mira keeps the brass key.'))
  assert.deepEqual(search.coverage, {
    permittedChapters: 1,
    searchedChapters: 1,
    unavailableChapters: 0,
    rawChaptersSearched: 1,
    freshnessChaptersChecked: 0,
    summariesSearched: 0,
    arcsSearched: 0,
    stateRecordsSearched: 0,
    stateUnavailable: null,
    rawSearchComplete: true
  })
  const expanded = await execute({
    name: 'read_manuscript_passage',
    arguments: { fileId: search.matches[0].fileId, start: search.matches[0].start }
  })
  assert.equal(expanded.chapter, 1)
  assert.equal(expanded.sourceRevision, search.matches[0].sourceRevision)
  assert.ok(expanded.text.includes(search.matches[0].text))
  assert.ok(
    (await execute({ name: 'read_manuscript_passage', arguments: { fileId: 'b' } })).unavailable
  )
  assert.ok(
    (await execute({ name: 'read_manuscript_passage', arguments: { fileId: '../private' } }))
      .unavailable
  )
})
test('manuscript searches disclose unreadable chapters and disabled session access', async (t) => {
  const project = temporary(t)
  const execute = (scope) =>
    executeContextTool({
      project,
      tree,
      sessions: {},
      readFile: async (file) =>
        file.id === 'a'
          ? { success: true, content: 'Mira keeps the brass key.' }
          : { success: false, error: 'Unreadable chapter' },
      tool: { name: 'search_manuscript', arguments: { query: 'Mira' } },
      scope
    })
  const result = await execute({ useNarrativeSummaries: true })
  assert.equal(result.coverage.permittedChapters, 2)
  assert.equal(result.coverage.searchedChapters, 1)
  assert.equal(result.coverage.unavailableChapters, 1)
  assert.ok(result.matches.every((match) => match.fileId === 'a'))
  assert.match(result.note, /Unavailable chapters were not searched/)
  assert.ok((await execute({ useNarrativeSummaries: false, useStoryFacts: false })).unavailable)
})
test('outlining gets brief style; writing gets live examples; edited sources invalidate inferred style', async (t) => {
  const project = temporary(t)
  let current = 'Mira whispered, then waited.'
  memory.saveStyle(project, {
    guidance: 'Understated dialogue.',
    planning: 'Close third person.',
    sources: [{ fileId: 'a', revision: chapterSourceHash(current) }]
  })
  const options = {
    project,
    tree,
    readFile: async () => ({ success: true, content: current }),
    chapterIndex: 0
  }
  const plan = await writingStyleContext(options)
  assert.equal(plan.guidance, 'Close third person.')
  assert.equal(plan.examples.length, 0)
  const writing = await writingStyleContext({ ...options, writing: true })
  assert.equal(writing.guidance, 'Understated dialogue.')
  assert.equal(writing.examples.length, 1)
  current = 'A changed narrative voice.'
  const updated = await writingStyleContext({ ...options, writing: true })
  assert.equal(updated.stale, true)
  assert.equal(updated.guidance, '')
  assert.equal(updated.examples[0].opening, current)
})
test('workflow selection keeps simple chat lightweight and supports explicit drafting and revisions', () => {
  assert.equal(selectWorkflow('Write the next chapter'), 'outline')
  assert.equal(selectWorkflow('Write a chapter without an outline'), 'write')
  assert.equal(selectWorkflow('write it', { status: 'proposed' }), 'write')
  assert.equal(selectWorkflow('What is a metaphor?'), 'chat')
  assert.equal(selectWorkflow('Revise the chapter draft'), 'write')
  assert.equal(selectWorkflow('Adjust scene 2', { status: 'proposed' }), 'outline')
  assert.equal(startsNewChapter('Write the next chapter'), true)
  assert.equal(startsNewChapter('Rewrite this chapter'), false)
  assert.equal(parseOutline('Which POV should we use?'), null)
  assert.equal(
    parseOutline('### Chapter Outline: Arrival\nScene 1: enter harbor.').title,
    'Arrival'
  )
  assert.equal(
    parseOutline('### Chapter Outline: Arrival\n<manuscript_chapter>Draft</manuscript_chapter>'),
    null
  )
})
test('initial memory packing keeps whole entries and reports omissions', () => {
  const entries = Array.from({ length: 10 }, (_, id) => ({
    id,
    kind: 'preference',
    status: 'approved',
    text: 'x'.repeat(2000)
  }))
  const packet = packMemory(entries)
  assert.ok(JSON.stringify(packet.entries).length <= 8500)
  assert.ok(packet.omitted > 0)
  assert.ok(packet.entries.every((entry) => entry.text.length === 2000))
})
test('forgotten memories cannot be restored by an in-flight semantic indexing batch', (t) => {
  const project = temporary(t)
  const entry = memory.updateMemoryEntry(project, {
    kind: 'preference',
    status: 'approved',
    text: 'Prefer past tense.'
  })
  const [pending] = prepareIndex(project, [entry], 'e')
  memory.forgetMemory(project, entry.id)
  saveVectors(project, 'e', [{ ...pending, vector: [1, 0] }])
  assert.equal(Object.keys(readIndex(project).entries).length, 0)
})
test('compaction responds to token pressure and does not recompact already summarized turns', () => {
  const history = Array.from({ length: 8 }, (_, i) => ({
    role: i % 2 ? 'assistant' : 'user',
    content: i < 4 ? 'x'.repeat(14000) : 'short'
  }))
  assert.deepEqual(compactionRange(history), [1, 2])
  assert.equal(compactionRange(history, [{ turns_covered: [1, 2] }]), null)
})
function streamingResponse() {
  return {
    statusCode: 200,
    headersSent: false,
    chunks: [],
    setHeader() {},
    write(value) {
      this.headersSent = true
      this.chunks.push(value)
    },
    end() {
      this.ended = true
    },
    status(code) {
      this.statusCode = code
      return this
    },
    json(body) {
      this.body = body
      return this
    }
  }
}
test('a retrieval continuation reuses intent and keeps the system prefix unchanged', async (t) => {
  let routerCalls = 0
  let mainCalls = 0
  let prefix = ''
  t.mock.method(ai, 'getChatCompletion', async (_messages, task) => {
    assert.equal(task, 'router')
    routerCalls++
    return {
      content: JSON.stringify({
        intent: 'discuss key choice',
        entities: ['Mira'],
        commitDetection: { isCommit: false, confidence: 0, extractedIdea: null }
      })
    }
  })
  t.mock.method(ai, 'getChatStream', async (messages) => {
    mainCalls++
    if (mainCalls === 1) {
      prefix = messages[0].content
      return (async function* () {
        yield {
          choices: [
            {
              delta: {
                tool_calls: [
                  {
                    index: 0,
                    id: 'recall-key',
                    function: { name: 'search_project_memory', arguments: '{"query":"Mira key"}' }
                  }
                ]
              }
            }
          ]
        }
        yield { choices: [{ delta: {}, finish_reason: 'tool_calls' }] }
      })()
    }
    assert.equal(messages[0].content, prefix)
    return (async function* () {
      yield { choices: [{ delta: { content: 'Mira can keep the key.' } }] }
      yield { choices: [{ delta: {}, finish_reason: 'stop' }] }
    })()
  })
  const body = {
    project_id: 'single-routing-test',
    userMessage: "Let's go with that key choice.",
    mode: 'brainstormer',
    title: 'Key choice',
    turnCount: 1,
    contextTools: true,
    useCrossChatMemory: true,
    includeStoryFacts: false,
    includeNarrativeSummaries: false
  }
  const initial = streamingResponse()
  await chat.handleChat({ body, user: { id: 'owner-a' } }, initial)
  const checkpoint = initial.chunks
    .map((chunk) => JSON.parse(chunk.slice(6)))
    .find((packet) => packet.type === 'context_request')
  assert.ok(checkpoint)
  const completed = streamingResponse()
  await chat.handleChat(
    {
      body: {
        ...body,
        contextContinuation: {
          id: checkpoint.id,
          results: [{ id: 'recall-key', result: { text: 'Mira keeps the key.' } }]
        }
      },
      user: { id: 'owner-a' }
    },
    completed
  )
  assert.equal(routerCalls, 1)
  assert.equal(mainCalls, 2)
  assert.equal(completed.chunks.at(-1), 'data: [DONE]\n\n')
})
test('streaming context requests resume once, bind to owner/request and deliver one final response', async (t) => {
  let calls = 0
  t.mock.method(ai, 'getChatStream', async (messages, _task, options) => {
    calls++
    if (calls === 1) {
      assert.ok(options.tools.length > 0)
      return (async function* () {
        yield {
          choices: [
            {
              delta: {
                tool_calls: [
                  {
                    index: 0,
                    id: 'call-1',
                    function: { name: 'search_previous_chats', arguments: '{"query":"Mira key"}' }
                  }
                ]
              }
            }
          ]
        }
        yield { choices: [{ finish_reason: 'tool_calls', delta: {} }] }
      })()
    }
    assert.equal(messages.at(-1).role, 'tool')
    assert.match(messages.at(-1).content, /Mira keeps the key/)
    return (async function* () {
      yield { choices: [{ delta: { content: 'We decided Mira keeps the key.' } }] }
      yield { choices: [{ finish_reason: 'stop', delta: {} }] }
    })()
  })
  const body = {
    project_id: 'memory-workflow-test',
    userMessage: 'What did we decide about Mira?',
    title: 'Mira',
    turnCount: 1,
    contextTools: true,
    useCrossChatMemory: true,
    includeStoryFacts: false,
    includeNarrativeSummaries: false
  }
  const first = streamingResponse()
  await chat.handleChat({ body, user: { id: 'owner-a' } }, first)
  const checkpoint = first.chunks
    .map((c) => JSON.parse(c.slice(6)))
    .find((p) => p.type === 'context_request')
  assert.ok(checkpoint)
  assert.ok(!first.chunks.includes('data: [DONE]\n\n'))
  const continuation = {
    id: checkpoint.id,
    results: [{ id: 'call-1', result: { text: 'Mira keeps the key' } }]
  }
  assert.throws(
    () =>
      loop.begin(
        { body: { ...body, contextContinuation: continuation }, user: { id: 'owner-b' } },
        []
      ),
    /does not belong/
  )
  assert.throws(
    () =>
      loop.begin(
        {
          body: { ...body, userMessage: 'Changed', contextContinuation: continuation },
          user: { id: 'owner-a' }
        },
        []
      ),
    /does not belong/
  )
  const second = streamingResponse()
  await chat.handleChat(
    { body: { ...body, contextContinuation: continuation }, user: { id: 'owner-a' } },
    second
  )
  assert.ok(second.chunks.some((c) => c.includes('We decided Mira keeps')))
  assert.equal(second.chunks.at(-1), 'data: [DONE]\n\n')
  assert.equal(calls, 2)
  assert.throws(
    () =>
      loop.begin(
        { body: { ...body, contextContinuation: continuation }, user: { id: 'owner-a' } },
        []
      ),
    /expired/
  )
})
test('text-encoded manuscript lookup executes locally and resumes with the source instead of displaying DSML', async (t) => {
  const project = temporary(t)
  fs.mkdirSync(path.join(project, 'manuscript'), { recursive: true })
  const source = 'x'.repeat(14800) + 'Mira laid the oathstone beside the ashes.'
  fs.writeFileSync(
    path.join(project, 'manuscript/chapter3.json'),
    JSON.stringify({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: source }] }]
    })
  )
  const manifest = {
    root: { id: 'root', type: 'folder', children: ['file-cv8ilgpxd'] },
    'file-cv8ilgpxd': {
      id: 'file-cv8ilgpxd',
      type: 'file',
      name: 'The Oath and the Ash',
      path: 'manuscript/chapter3.json'
    }
  }
  let calls = 0
  t.mock.method(ai, 'getChatStream', async (messages) => {
    calls++
    if (calls === 1) {
      return (async function* () {
        const output = `Let me see how it ends.\n<｜｜DSML｜｜ calls>
<｜｜DSML｜｜ invoke name="read_manuscript_passage">
<｜｜DSML｜｜ parameter name="fileId" string="true">file-cv8ilgpxd</｜｜DSML｜｜ parameter>
<｜｜DSML｜｜ parameter name="start" string="false">14800</｜｜DSML｜｜ parameter>
</｜｜DSML｜｜ invoke>
</｜｜DSML｜｜ calls>`
        for (const content of output) yield { choices: [{ delta: { content } }] }
        yield { choices: [{ finish_reason: 'stop', delta: {} }] }
      })()
    }
    assert.equal(messages.at(-2).tool_calls[0].function.name, 'read_manuscript_passage')
    assert.doesNotMatch(messages.at(-2).content, /DSML/)
    assert.equal(messages.at(-1).role, 'tool')
    assert.match(messages.at(-1).content, /Mira laid the oathstone beside the ashes/)
    return (async function* () {
      yield {
        choices: [
          {
            delta: {
              content: 'Chapter 4 can pick up after Mira leaves the oathstone beside the ashes.'
            }
          }
        ]
      }
      yield { choices: [{ finish_reason: 'stop', delta: {} }] }
    })()
  })
  const body = {
    project_id: 'dsml-workflow-test',
    userMessage: 'Where should Chapter 4 begin?',
    title: 'Chapter 4',
    turnCount: 1,
    contextTools: true,
    useCrossChatMemory: false,
    includeStoryFacts: false,
    includeNarrativeSummaries: true
  }
  const first = streamingResponse()
  await chat.handleChat({ body, user: { id: 'owner-a' } }, first)
  assert.ok(!first.chunks.some((chunk) => chunk.includes('DSML')))
  const checkpoint = first.chunks
    .map((chunk) => JSON.parse(chunk.slice(6)))
    .find((packet) => packet.type === 'context_request')
  assert.ok(checkpoint)
  assert.equal(checkpoint.resetContent, true)
  const result = await executeContextTool({
    project,
    tree: manifest,
    sessions: {},
    readFile: async (file) => ({
      success: true,
      content: fs.readFileSync(path.join(project, file.path), 'utf8')
    }),
    tool: checkpoint.calls[0],
    scope: { chapterIndex: 0, useNarrativeSummaries: true }
  })
  const second = streamingResponse()
  await chat.handleChat(
    {
      body: {
        ...body,
        contextContinuation: {
          id: checkpoint.id,
          results: [{ id: checkpoint.calls[0].id, result }]
        }
      },
      user: { id: 'owner-a' }
    },
    second
  )
  assert.ok(second.chunks.some((chunk) => chunk.includes('Chapter 4 can pick up')))
  assert.equal(second.chunks.at(-1), 'data: [DONE]\n\n')
  assert.equal(calls, 2)
})
test('fallback tools obey the enabled-tool whitelist, argument schema and retrieval budget', () => {
  const req = {
    body: { contextTools: true, includeNarrativeSummaries: true },
    user: { id: 'owner-a' }
  }
  const state = loop.begin(req, [])
  const call = (name, args) => ({
    id: 'test-call',
    type: 'function',
    function: { name, arguments: JSON.stringify(args) }
  })
  for (const args of [
    null,
    [],
    {},
    { fileId: 12 },
    { fileId: 'chapter', start: -1 },
    { fileId: 'chapter', start: '14800' },
    { fileId: 'chapter', path: '../other-book' }
  ]) {
    assert.throws(
      () => loop.pause(state, [call('read_manuscript_passage', args)], ''),
      /Invalid context tool arguments/
    )
  }
  assert.throws(
    () => loop.pause(state, [call('run_command', { command: 'echo injected' })], ''),
    /Unknown context tool/
  )
  assert.throws(
    () => loop.pause(state, [call('search_previous_chats', { query: 'secret' })], ''),
    /Unknown context tool/
  )
  assert.throws(
    () =>
      loop.pause(
        { ...state, rounds: 2 },
        [call('read_manuscript_passage', { fileId: 'chapter' })],
        ''
      ),
    /limit reached/
  )
})
test('malformed text tool requests fail without showing protocol or reporting a completed answer', async (t) => {
  t.mock.method(console, 'error', () => {})
  t.mock.method(ai, 'getChatStream', async () =>
    (async function* () {
      yield {
        choices: [
          {
            delta: {
              content:
                'Checking the ending.\n<｜｜DSML｜｜ calls><｜｜DSML｜｜ invoke name="read_manuscript_passage">'
            }
          }
        ]
      }
      yield { choices: [{ finish_reason: 'stop', delta: {} }] }
    })()
  )
  const response = streamingResponse()
  await chat.handleChat(
    {
      body: {
        project_id: 'malformed-dsml-test',
        userMessage: 'Read the chapter ending.',
        title: 'Chapter ending',
        turnCount: 1,
        contextTools: true,
        includeNarrativeSummaries: true
      },
      user: { id: 'owner-a' }
    },
    response
  )
  const packets = response.chunks
    .filter((chunk) => !chunk.includes('[DONE]'))
    .map((chunk) => JSON.parse(chunk.slice(6)))
  assert.ok(!response.chunks.some((chunk) => chunk.includes('DSML')))
  assert.ok(packets.some((packet) => /invalid context request/.test(packet.error || '')))
  assert.ok(
    !packets.some(
      (packet) =>
        packet.type === 'context_request' || packet.type === 'metadata' || packet.status === 'done'
    )
  )
})
test('review findings require an exact draft passage and supporting source', async (t) => {
  t.mock.method(ai, 'getChatCompletion', async (messages, task) => {
    if (task === 'chapter-review-verification') {
      const { candidates } = JSON.parse(messages[1].content)
      assert.equal(candidates.length, 1)
      return {
        content: JSON.stringify({
          verifications: [
            require('./fixtures/continuity-verification.cjs').verificationFor(
              candidates[0].finding,
              0,
              { sourceId: candidates[0].sourceId }
            )
          ]
        })
      }
    }
    return {
      content: JSON.stringify({
        findings: [
          {
            category: 'continuity',
            relation: 'incompatible',
            certainty: 'supported',
            authorDecision: 'none',
            sourceId: 'source-1',
            passage: 'Mira drew her knife.',
            source: 'Mira has no weapons.',
            explanation: 'Inventory contradiction.',
            suggestedFix: 'Use her hands.'
          },
          {
            category: 'continuity',
            relation: 'incompatible',
            certainty: 'supported',
            authorDecision: 'none',
            sourceId: 'source-1',
            passage: 'Mira drew her knife.',
            source: 'Invented evidence.',
            explanation: 'Unsupported.',
            suggestedFix: 'Delete.'
          }
        ]
      })
    }
  })
  const findings = await workflow.review('Mira drew her knife.', null, [
    { sourceType: 'manuscript', sourceId: 'chapter-1', text: 'Mira has no weapons.' }
  ])
  assert.equal(findings.length, 1)
})
test('chapter review uses selected evidence instead of reloading the entire open manuscript', async (t) => {
  let reviews = 0
  t.mock.method(ai, 'getChatStream', async (messages) => {
    assert.ok(!messages.some((message) => message.content.includes('UNNECESSARY_SOURCE_BLOCK')))
    return (async function* () {
      yield {
        choices: [
          {
            delta: {
              content:
                '<manuscript_chapter title="Ash">Mira set down the oathstone.</manuscript_chapter>'
            }
          }
        ]
      }
      yield { choices: [{ delta: {}, finish_reason: 'stop' }] }
    })()
  })
  t.mock.method(ai, 'getChatCompletion', async (messages, task) => {
    assert.equal(task, 'chapter-review')
    reviews++
    assert.ok(!messages.some((message) => message.content.includes('UNNECESSARY_SOURCE_BLOCK')))
    assert.match(messages[1].content, /Close third person/)
    return { content: '{"findings":[]}' }
  })
  const response = streamingResponse()
  await chat.handleChat(
    {
      body: {
        project_id: 'efficient-chapter-review',
        userMessage: 'Write the chapter directly without an outline.',
        title: 'Ash',
        turnCount: 1,
        contextTools: true,
        includeStoryFacts: true,
        workflow: { stage: 'write' },
        writingStyle: { guidance: 'Close third person.', examples: [] },
        activeDocument: {
          id: 'chapter-3',
          name: 'The Oath and the Ash',
          content: 'UNNECESSARY_SOURCE_BLOCK '.repeat(1000)
        }
      },
      user: { id: 'owner-a' }
    },
    response
  )
  assert.equal(reviews, 1)
  assert.equal(response.chunks.at(-1), 'data: [DONE]\n\n')
})
test('failed background refresh retains previous context and saves resumable progress', async () => {
  const finished = []
  let saved = 0
  const api = {
    consistency: {
      readSummaries: async () => ({ coverage: { firstInvalidIndex: 0 }, all_chapters: [] }),
      beginAnalysis: async () => ({ id: 'job', path: 'stage', startIndex: 0 }),
      readState: async () => ({}),
      writeState: async () => {
        saved++
      },
      writeSummaries: async () => {},
      finishAnalysis: async (id, commit, options) => finished.push({ id, commit, options })
    },
    file: { read: async () => ({ success: true, content: 'Mira keeps key.', sourceHash: 'hash' }) }
  }
  let calls = 0
  const request = async () => ({
    ok: ++calls === 1,
    json: async () => (calls === 1 ? { chapterSummaries: {} } : { error: 'Provider unavailable' })
  })
  await assert.rejects(
    refreshStoryContext({
      projectPath: 'project',
      files: [tree.a, tree.b],
      api,
      request,
      signal: new AbortController().signal
    }),
    /Provider unavailable/
  )
  assert.equal(saved, 1)
  assert.deepEqual(finished, [{ id: 'job', commit: false, options: { keepProgress: true } }])
})
test('excluded chats keep their private working outline but cannot expose it through recall', async (t) => {
  const project = temporary(t)
  const outline = memory.saveOutline(project, { sessionId: 's', text: 'Mira arrives at harbor.' })
  memory.approveOutline(project, outline.id, outline.version)
  memory.excludeSessionMemory(project, 's')
  assert.equal(memory.readProjectMemory(project).outlines.length, 1)
  const result = await executeContextTool({
    project,
    tree,
    sessions: {},
    tool: { name: 'load_approved_outline', arguments: { id: outline.id } },
    scope: { useCrossChatMemory: true }
  })
  assert.equal(result.outlines.length, 0)
})
