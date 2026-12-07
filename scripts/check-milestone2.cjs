// Isolated real renderer/IPC checkpoint; provider streams are synthetic.
// Run: node_modules/.bin/electron scripts/check-milestone2.cjs /tmp/m2-result.json
const { app } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { pathToFileURL } = require('node:url')
const assert = require('node:assert/strict')
const root = path.resolve(__dirname, '..')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'writing-m2-desktop-'))
app.setPath('userData', path.join(temp, 'profile'))
app.setName('Writing Retrieval Check')
process.chdir(root)
process.env.CHOKIDAR_USEPOLLING = '1'
let server
const checks = []
const timeout = setTimeout(() => finish(new Error('Retrieval checkpoint timed out')), 120000)
function record(name) {
  checks.push({ name, status: 'passed' })
  console.log('[M2 desktop] PASS:', name)
}
async function finish(error) {
  clearTimeout(timeout)
  if (server) await server.close()
  const result = {
    generatedAt: new Date().toISOString(),
    passed: !error,
    checks,
    error: error?.message || null,
    scope:
      'Real Electron, preload IPC, React chat, AI-store context continuation, filesystem and SQLite; synthetic provider responses; isolated unsigned desktop; no paid model calls.'
  }
  fs.writeFileSync(
    process.argv[2] || path.join(temp, 'result.json'),
    JSON.stringify(result, null, 2) + '\n'
  )
  console.log('[M2 desktop] Result:', JSON.stringify(result))
  app.exit(error ? 1 : 0)
}
async function run(win) {
  const evaluate = (code) => win.webContents.executeJavaScript(`(async () => { ${code} })()`)
  const wait = async (code) => {
    const until = Date.now() + 20000
    while (Date.now() < until) {
      if (await evaluate(`return !!(${code})`)) return
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    throw new Error('Timed out waiting for ' + code)
  }
  await wait('window.api && document.querySelector("#root")?.childElementCount')
  await evaluate(`
    window.checkStore = (await import('/src/store/store.js')).useStore
    window.checkProject = (await import('/src/store/projectStore.js')).useProjectStore
    window.checkAI = (await import('/src/store/aiStore.js')).useAIStore
    window.checkFlush = (await import('/src/utils/pendingSaves.js')).flushPendingSaves
    const result = await window.api.project.create(${JSON.stringify(path.join(temp, 'project'))}, 'Retrieval checkpoint')
    if (!result.success) throw new Error(result.error)
    window.checkProject.setState({ currentProject: { name: result.manifest.name, path: result.path, manifest: result.manifest }, isProjectLoaded: true })
    window.checkStore.getState().clearItems()
    window.checkStore.getState().loadItemsFromManifest(result.manifest)
    window.checkProjectPath = result.path
  `)
  await new Promise((resolve) => setTimeout(resolve, 500))
  await evaluate(`
    window.checkIds = []
    window.checkOriginal = ['Mira carries the brass key.', 'Mira enters the tower.', 'Mira hides the brass key at the shrine.', 'Mira returns to the shrine.', 'MACHINE_REVEAL_SECRET is discovered in the final chapter.']
    const summaries = { all_chapters: [], consolidated_arcs: [{ start_chapter: 1, end_chapter: 5, title: 'The revelation', summary: 'MACHINE_REVEAL_SECRET.' }] }
    for (let index = 0; index < 5; index++) {
      const file = await window.api.file.create('root', 'Chapter ' + (index + 1))
      if (!file.success) throw new Error(file.error)
      window.checkIds.push(file.id)
      const document = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: window.checkOriginal[index] }] }] }
      const saved = await window.api.file.write(file.id, document, {
        jsonOnly: true, allowEmpty: true, projectId: window.checkProject.getState().currentProject.manifest.id
      })
      if (!saved.success) throw new Error(saved.error)
      const source = await window.api.file.read(file.id)
      summaries.all_chapters.push({ chapter_index: index, chapter_id: file.id, chapter_name: 'Chapter ' + (index + 1), summary: window.checkOriginal[index], source_hash: source.sourceHash })
      await window.api.consistency.writeState(window.checkProjectPath, {
        masterFile: { story_framework: {}, characters: { Mira: { inventory: ['OBSIDIAN_DAGGER_SENTINEL'] } },
          locations: {}, lore_rules: {}, key_items: {}, plot_architecture: {}, timeline: [] },
        entityLedger: {}, contradictionsLog: [], chapterInfo: { chapterIndex: index, chapterId: file.id, sourceHash: source.sourceHash }
      })
    }
    await window.api.consistency.writeSummaries(window.checkProjectPath, summaries)
    const manifest = await window.api.project.getManifest()
    window.checkStore.getState().loadItemsFromManifest(manifest.manifest)
    window.checkProject.setState({ currentProject: { ...window.checkProject.getState().currentProject, manifest: manifest.manifest } })
    window.checkAI.setState({ refreshAcceptedStyle: async () => {}, scheduleStoryRefresh: () => {} })
    window.checkStore.getState().openAISidebar()
    window.fetch = async (url, options = {}) => {
      const pathname = new URL(String(url), location.href).pathname
      if (pathname.endsWith('/embeddings/config')) return new Response(JSON.stringify({ enabled: false }), { headers: { 'Content-Type': 'application/json' } })
      if (!pathname.endsWith('/chat')) throw new Error('Unexpected provider request in synthetic checkpoint: ' + pathname)
      const body = JSON.parse(options.body)
      if (!body.contextContinuation) {
        return new Response('data: ' + JSON.stringify({ type: 'context_request',
          id: 'synthetic-checkpoint', calls: [{ id: 'source-lookup', ...window.requestedLookup }]
        }) + '\\n\\n', { headers: { 'Content-Type': 'text/event-stream' } })
      }
      window.latestLookupResult = body.contextContinuation.results[0].result
      const result = window.latestLookupResult
      const answer = result.unavailable ? 'Source unavailable: ' + result.unavailable :
        result.text || result.matches?.map(match => match.text).join(' ') || 'No permitted evidence was found.'
      return new Response('data: ' + JSON.stringify({ content: answer }) + '\\n\\n' +
        'data: ' + JSON.stringify({ type: 'metadata', topic: 'Retrieval checkpoint', finalUserContent: body.userMessage }) + '\\n\\n' +
        'data: ' + JSON.stringify({ type: 'completion', responseStatus: 'complete' }) + '\\n\\n' +
        'data: [DONE]\\n\\n', { headers: { 'Content-Type': 'text/event-stream' } })
    }
  `)
  const ask = async (chapter, tool, settings = {}) =>
    evaluate(`
    await window.checkFlush()
    window.checkStore.getState().openTab(window.checkIds[${chapter}])
    const id = window.checkAI.getState().initNewChatSession()
    window.checkAI.setState(state => ({ chatSessions: { ...state.chatSessions, [id]: {
      ...state.chatSessions[id], useStoryFacts: ${settings.facts !== false},
      useNarrativeSummaries: ${settings.narrative !== false}, useCrossChatMemory: false
    } } }))
    window.requestedLookup = ${JSON.stringify(tool)}
    const question = 'Find evidence for ' + (window.requestedLookup.arguments.query || 'the referenced passage')
    window.checkAI.getState().addChatMessage({ id: Date.now(), role: 'user', content: question, timestamp: Date.now() }, id)
    await window.checkAI.getState().sendMessage(id, question, 'brainstormer')
    if (window.checkAI.getState().error) throw new Error(window.checkAI.getState().error)
    return { result: window.latestLookupResult, answer: window.checkAI.getState().chatSessions[id].messages.at(-1).content }
  `)
  await evaluate(`
    const document = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Mira hides the silver key at the shrine.' }] }] }
    const saved = await window.checkStore.getState().updateItemContent(window.checkIds[2], document)
    if (!saved.success) throw new Error(saved.error)
  `)
  let outcome = await ask(4, { name: 'search_manuscript', arguments: { query: 'silver key' } })
  assert.match(outcome.answer, /silver key/)
  assert.ok(
    outcome.result.matches.some(
      (match) => match.sourceType === 'manuscript' && match.text.includes('silver key')
    )
  )
  record('Renderer chat retrieves current chapter 3 prose after an earlier analysis')
  outcome = await ask(0, {
    name: 'search_manuscript',
    arguments: { query: 'MACHINE_REVEAL_SECRET' }
  })
  assert.equal(outcome.result.coverage.permittedChapters, 1)
  assert.equal(outcome.result.matches.length, 0)
  assert.ok(!outcome.answer.includes('MACHINE_REVEAL_SECRET'))
  record('Chapter 1 context excludes the chapter 5 reveal and its 1–5 arc')
  outcome = await ask(
    4,
    { name: 'search_manuscript', arguments: { query: 'OBSIDIAN_DAGGER_SENTINEL' } },
    { facts: false }
  )
  assert.equal(outcome.result.coverage.stateRecordsSearched, 0)
  assert.ok(!outcome.answer.includes('OBSIDIAN_DAGGER_SENTINEL'))
  record('Facts-disabled chat cannot retrieve extracted inventory through manuscript search')
  const fileId = await evaluate('return window.checkIds[2]')
  outcome = await ask(4, {
    name: 'search_manuscript',
    arguments: { query: 'silver key', tier: 'raw', fileId }
  })
  assert.equal(outcome.result.coverage.rawChaptersSearched, 1)
  const match = outcome.result.matches[0]
  assert.equal(match.coordinateSpace, 'manuscript_characters')
  const expanded = await ask(4, {
    name: match.expansion.tool,
    arguments: match.expansion.arguments
  })
  assert.match(expanded.answer, /silver key/)
  assert.equal(expanded.result.sourceRevision, match.sourceRevision)
  record('Explicit raw search and source-revision expansion round-trip through chat and IPC')
  outcome = await ask(
    4,
    { name: 'read_manuscript_passage', arguments: { fileId } },
    { narrative: false }
  )
  assert.ok(outcome.result.unavailable)
  record('Narrative-disabled retrieval rejects raw passage access')
  await evaluate('await window.checkFlush(); await window.checkProject.getState().closeProject()')
  await finish()
}
async function start() {
  const config = (await import(pathToFileURL(path.join(root, 'electron.vite.config.mjs')).href))
    .default
  const renderer = config({ mode: 'development', command: 'serve' }).renderer
  const { createServer } = await import(
    pathToFileURL(path.join(root, 'node_modules/vite/dist/node/index.js')).href
  )
  server = await createServer({
    ...renderer,
    configFile: false,
    root: path.join(root, 'src/renderer'),
    server: { host: '127.0.0.1', port: 0, fs: { allow: [root] }, watch: null }
  })
  await server.listen()
  process.env.ELECTRON_RENDERER_URL = server.resolvedUrls.local[0]
  let started = false
  app.on('browser-window-created', (_event, win) => {
    win.webContents.on('did-finish-load', () => {
      if (!started && win.webContents.getURL().startsWith(process.env.ELECTRON_RENDERER_URL)) {
        started = true
        run(win).catch(finish)
      }
    })
  })
  require(path.join(root, 'out/main/index.js'))
}
start().catch(finish)
