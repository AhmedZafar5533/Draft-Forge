'use strict'
const { randomUUID, createHash } = require('node:crypto')
const { assertSafeJson, fail } = require('./validation')
const { packResults, searchCanon } = require('./contextPolicy')
const pending = new Map()
const TTL = 5 * 60 * 1000

const definition = (name, description, properties, required = []) => ({
  type: 'function',
  function: {
    name,
    description,
    parameters: { type: 'object', properties, required, additionalProperties: false }
  }
})
const text = { type: 'string' }
const integer = { type: 'integer', minimum: 0 }
const ALL = [
  definition(
    'search_story_bible',
    'Search exact author-confirmed canon, including character details, world rules and author style instructions. Expand a returned record with path and start.',
    { query: text, path: text, start: integer },
    ['query']
  ),
  definition(
    'search_story_rules',
    'Retrieve accepted story rules and their scopes, conditions and origins. Use an id to expand evidence. Respect these constraints when checking or drafting; they do not establish character knowledge.',
    { query: text, id: text },
    ['query']
  ),
  definition(
    'search_project_memory',
    'Find project preferences and decisions across chats. Results are brief previews; use a returned id with query to read the original memory. Status distinguishes plans from established facts.',
    { query: text, id: text },
    ['query']
  ),
  definition(
    'search_previous_chats',
    'Find brief original conversation excerpts. Expand one result using its sessionId, messageId and start. Suggestions are not canon.',
    { query: text, sessionId: text, messageId: text, start: integer },
    ['query']
  ),
  definition(
    'search_manuscript',
    'Search story summaries, master file state, and manuscript passages by character, object, event or rule. Checks chapter summaries and story state first for fast, high-density context, falling back to raw chapter passages if needed. Cite chapter/title and an exact short quote or summary for factual claims. Expand previews to verify context. No match is not proof of absence.',
    { query: text },
    ['query']
  ),
  definition(
    'read_manuscript_passage',
    'Expand a manuscript result using its file ID and character offset. Use for evidence and surrounding scene context.',
    { fileId: text, start: integer },
    ['fileId']
  ),
  definition(
    'get_story_state',
    'Get character details, inventory, injuries, locations, lore rules and plot state at the permitted chapter boundary. Query or entity filters entities across the master file. Stale state is unavailable.',
    { entity: text, query: text, chapterIndex: integer }
  ),
  definition(
    'load_approved_outline',
    'Find an explicitly approved chapter outline from another chat. Return its ID and version.',
    { query: text, id: text }
  )
]
function toolsFor(body) {
  if (!body.contextTools) return []
  return ALL.filter((tool) => {
    const name = tool.function.name
    if (['search_project_memory', 'search_previous_chats', 'load_approved_outline'].includes(name))
      return body.useCrossChatMemory === true
    if (name === 'search_story_rules') return body.includeStoryFacts !== false
    if (name === 'get_story_state') return body.includeStoryFacts !== false
    if (name === 'search_story_bible') return body.includeStoryFacts !== false
    return body.includeNarrativeSummaries !== false
  })
}
function key(req) {
  const { contextContinuation, ...body } = req.body
  return createHash('sha256').update(JSON.stringify(body)).digest('hex')
}
function begin(req, messages) {
  for (const [id, state] of pending) if (state.expires < Date.now()) pending.delete(id)
  const continuation = req.body.contextContinuation
  const tools = toolsFor(req.body)
  if (!continuation)
    return {
      messages,
      tools,
      rounds: 0,
      key: key(req),
      owner: req.user.id,
      stage: req.body.workflow?.stage || 'chat',
      retrievalCharacters: 0,
      seenSources: []
    }
  const state = pending.get(continuation.id)
  if (!state || state.owner !== req.user.id || state.key !== key(req))
    fail('Context lookup expired or does not belong to this request. Retry the message.', 409)
  assertSafeJson(continuation)
  if (!Array.isArray(continuation.results) || continuation.results.length !== state.calls.length)
    fail('Invalid context results')
  const ids = new Set()
  const results = continuation.results.map((result) => {
    const call = state.calls.find((call) => call.id === result.id)
    if (!call || ids.has(result.id)) fail('Unexpected context result')
    ids.add(result.id)
    const content = JSON.stringify(result.result)
    if (!content || content.length > 35000) fail('Context result is too large', 413)
    return {
      id: result.id,
      result:
        call.name === 'search_story_bible'
          ? searchCanon(state.sourceBible || {}, call.arguments)
          : result.result
    }
  })
  if (results.reduce((sum, result) => sum + JSON.stringify(result.result).length, 0) > 50000)
    fail('Context batch is too large; request fewer sources', 413)
  const packed = packResults(state, results)
  pending.delete(continuation.id)
  return {
    ...state,
    ...packed,
    messages: [...state.messages, ...packed.messages],
    tools: state.rounds >= 2 ? [] : tools
  }
}
function pause(state, calls, content, reasoning = '') {
  if (state.rounds >= 2 || !calls.length || calls.length > 6)
    fail('Context lookup limit reached', 502)
  const validated = calls.map((call) => {
    const definition = state.tools.find((tool) => tool.function.name === call.function?.name)
    if (!call.id || !definition) fail('Unknown context tool', 502)
    let args
    try {
      args = JSON.parse(call.function.arguments || '{}')
    } catch {
      fail('Invalid context tool arguments', 502)
    }
    assertSafeJson(args)
    if (JSON.stringify(args).length > 2000) fail('Context query is too large', 502)
    const schema = definition.function.parameters
    if (
      !args ||
      typeof args !== 'object' ||
      Array.isArray(args) ||
      schema.required.some((key) => !Object.hasOwn(args, key)) ||
      Object.entries(args).some(([key, value]) => {
        const property = schema.properties[key]
        if (!property) return true
        if (property.type === 'string') return typeof value !== 'string'
        return !Number.isSafeInteger(value) || value < property.minimum
      })
    )
      fail('Invalid context tool arguments', 502)
    return { id: call.id, name: call.function.name, arguments: args }
  })
  if (pending.size >= 256) fail('Context search is busy. Retry shortly.', 429)
  const id = randomUUID()
  pending.set(id, {
    ...state,
    rounds: state.rounds + 1,
    calls: validated,
    expires: Date.now() + TTL,
    messages: [
      ...state.messages,
      {
        role: 'assistant',
        content: content || null,
        tool_calls: calls,
        ...(reasoning ? { reasoning_content: reasoning } : {})
      }
    ]
  })
  return { id, calls: validated }
}
function appendToolDeltas(target, deltas = []) {
  for (const delta of deltas) {
    const index = delta.index
    if (!Number.isInteger(index) || index < 0 || index >= 6) fail('Too many context tools', 502)
    target[index] ||= { id: '', type: 'function', function: { name: '', arguments: '' } }
    const call = target[index]
    if (delta.id) call.id += delta.id
    if (delta.function?.name) call.function.name += delta.function.name
    if (delta.function?.arguments) call.function.arguments += delta.function.arguments
    if (call.function.arguments.length > 2000) fail('Context query is too large', 502)
  }
}
module.exports = { begin, pause, appendToolDeltas, toolsFor }
