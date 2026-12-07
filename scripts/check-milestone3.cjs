// Isolated real renderer/IPC checkpoint; provider streams are synthetic.
// Run: node_modules/.bin/electron scripts/check-milestone3.cjs /tmp/m3-result.json
const { app, ipcMain, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { pathToFileURL } = require('node:url')
const assert = require('node:assert/strict')
const root = path.resolve(__dirname, '..')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'writing-m3-desktop-'))
app.setPath('userData', path.join(temp, 'profile'))
app.setName('Writing Execution Check')
process.chdir(root)
process.env.CHOKIDAR_USEPOLLING = '1'
let server
const checks = []
const verifySources = process.argv.includes('--sources')
const timeout = setTimeout(() => finish(new Error('AI execution checkpoint timed out')), 120000)
function record(name) {
  checks.push({ name, status: 'passed' })
  console.log('[M3 desktop] PASS:', name)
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
      'Real Electron, preload IPC, React chat, authentication refresh, partial-stream states, filesystem and SQLite; synthetic provider/auth responses; isolated profile; no paid model calls.'
  }
  fs.writeFileSync(
    process.argv[2] || path.join(temp, 'result.json'),
    JSON.stringify(result, null, 2) + '\n'
  )
  console.log('[M3 desktop] Result:', JSON.stringify(result))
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
  let refreshes = 0
  ipcMain.removeHandler('auth:refreshSession')
  ipcMain.handle('auth:refreshSession', async () => {
    refreshes++
    await new Promise((resolve) => setTimeout(resolve, 20))
    return { success: true, token: 'checkpoint-renewed' }
  })
  await evaluate(`
    window.checkStore = (await import('/src/store/store.js')).useStore
    window.checkProject = (await import('/src/store/projectStore.js')).useProjectStore
    window.checkAI = (await import('/src/store/aiStore.js')).useAIStore
    window.checkRequest = (await import('/src/utils/aiRequest.js')).aiRequest
    const created = await window.api.project.create(${JSON.stringify(path.join(temp, 'project'))}, 'Execution checkpoint')
    if (!created.success) throw new Error(created.error)
    window.checkProject.setState({ currentProject: { name: created.manifest.name, path: created.path, manifest: created.manifest }, isProjectLoaded: true })
    window.checkStore.getState().clearItems()
    window.checkStore.getState().loadItemsFromManifest(created.manifest)
    window.checkProjectPath = created.path
    const file = await window.api.file.create('root', 'The key')
    if (!file.success) throw new Error(file.error)
    window.checkFileId = file.id
    const document = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Mira finds the key. ' + 'She walks. '.repeat(1500) + 'Mira destroys the key.' }] }] }
    const saved = await window.api.file.write(file.id, document, { jsonOnly: true, allowEmpty: true, projectId: created.manifest.id })
    if (!saved.success) throw new Error(saved.error)
    const manifest = await window.api.project.getManifest()
    window.checkStore.getState().loadItemsFromManifest(manifest.manifest)
    window.checkProject.setState({ currentProject: { ...window.checkProject.getState().currentProject, manifest: manifest.manifest } })
    window.checkStore.getState().openTab(file.id)
    window.checkStore.getState().openAISidebar()
    window.checkAI.setState({ scheduleStoryRefresh: () => {} })
    window.authRequests = []
    window.checkStore.getState().setToken('checkpoint-expired')
    window.fetch = async (url, options) => {
      const headers = new Headers(options.headers)
      window.authRequests.push({ auth: headers.get('Authorization'), id: headers.get('X-Request-ID') })
      return headers.get('Authorization') === 'Bearer checkpoint-renewed'
        ? new Response('{}') : new Response('{}', { status: 401, headers: { 'X-Auth-Rejected': 'before-execution' } })
    }
    await Promise.all([window.checkRequest('/checkpoint-auth', { token: 'checkpoint-expired', headers: { Authorization: 'Bearer caller-old' } }), window.checkRequest('/checkpoint-auth', { token: 'checkpoint-expired' })])
  `)
  assert.equal(refreshes, 1)
  const auth = await evaluate(
    'return { requests: window.authRequests, token: window.checkStore.getState().token }'
  )
  assert.equal(auth.token, 'checkpoint-renewed')
  assert.equal(
    auth.requests.filter((request) => request.auth === 'Bearer checkpoint-renewed').length,
    2
  )
  assert.equal(auth.requests[0].id, auth.requests[2].id)
  record('Expired caller headers are replaced after one shared refresh over real preload IPC')
  await evaluate(`
    window.streamKind = 'complete'
    window.fetch = async (url, options = {}) => {
      const pathname = new URL(String(url), location.href).pathname
      if (pathname.endsWith('/embeddings/config')) return new Response(JSON.stringify({ enabled: false }), { headers: { 'Content-Type': 'application/json' } })
      if (!pathname.endsWith('/chat')) throw new Error('Unexpected request: ' + pathname)
      const data = payload => 'data: ' + JSON.stringify(payload) + '\\n\\n'
      const partial = data({ content: 'Mira found the key. Useful partial prose.' })
      if (window.streamKind === 'cancelled') {
        return new Response(new ReadableStream({ start(controller) {
          controller.enqueue(new TextEncoder().encode(partial))
          options.signal.addEventListener('abort', () => controller.error(new DOMException('Stopped', 'AbortError')), { once: true })
          setTimeout(() => window.checkAI.getState().cancelGeneration(), 50)
        } }), { headers: { 'Content-Type': 'text/event-stream' } })
      }
      let ending = ''
      if (window.streamKind === 'truncated') ending = data({ error: 'Output limit reached', responseStatus: 'truncated' })
      if (window.streamKind === 'failed') return new Response(data({ error: 'Provider unavailable', responseStatus: 'failed' }), { headers: { 'Content-Type': 'text/event-stream' } })
      if (window.streamKind === 'complete') ending = ${verifySources ? "data({ type: 'metadata', evidenceSources: [{ sourceId: 'manuscript:source-check', sourceType: 'manuscript', title: 'Original consulted chapter', chapter: 1, start: 12, sourceRevision: 'snapshot', text: 'The original source says the map belongs to Zuri.' }] }) +" : ''} data({ type: 'completion', responseStatus: 'complete' }) + 'data: [DONE]\\n\\n'
      return new Response(partial + ending, { headers: { 'Content-Type': 'text/event-stream' } })
    }
  `)
  for (const kind of ['complete', 'interrupted', 'truncated', 'cancelled', 'failed']) {
    const outcome = await evaluate(`
      window.streamKind = ${JSON.stringify(kind)}
      const id = window.checkAI.getState().initNewChatSession()
      window.checkAI.setState(state => ({ chatSessions: { ...state.chatSessions, [id]: { ...state.chatSessions[id], useStoryFacts: false, useNarrativeSummaries: false, useCrossChatMemory: false, attachActiveDocument: false } } }))
      window.checkAI.getState().addChatMessage({ id: Date.now(), role: 'user', content: 'Explain the key.', timestamp: Date.now() }, id)
      try { await window.checkAI.getState().sendMessage(id, 'Explain the key.', 'brainstormer') } catch { /* expected failures */ }
      await window.checkAI.getState().flushChatSessions()
      const message = window.checkAI.getState().chatSessions[id].messages.at(-1)
      return { status: message.status, partial: message.partialContent, content: message.content, history: window.checkAI.getState().chatSessions[id].messageHistory.length, sources: message.evidenceSources, id }
    `)
    assert.equal(outcome.status, kind)
    assert.equal(outcome.history, kind === 'complete' ? 2 : 0)
    if (verifySources && kind === 'complete') {
      assert.equal(outcome.sources[0].text, 'The original source says the map belongs to Zuri.')
      await wait("document.body.textContent.includes('Sources consulted')")
      const sourcesVisible = await evaluate('return document.body.textContent')
      assert.match(sourcesVisible, /Original consulted chapter/)
      assert.match(sourcesVisible, /The original source says the map belongs to Zuri/)
      record(
        'Real SSE metadata persists and displays original source excerpts separately from generated prose'
      )
    }
    if (kind !== 'complete' && kind !== 'failed')
      assert.match(outcome.partial, /Useful partial prose/)
    if (kind !== 'complete')
      await wait("document.body.innerText.includes('Continue in a new response')")
    record(
      'Renderer preserves and labels ' +
        kind +
        ' responses; only completed output enters model history'
    )
  }
  await evaluate('window.checkStore.setState({ isAuth: true })')
  await wait(
    "[...document.querySelectorAll('button')].some(item => item.innerText === 'Continue in a new response' && !item.disabled)"
  )
  await evaluate(`
    window.streamKind = 'complete'
    const button = [...document.querySelectorAll('button')].find(item => item.innerText === 'Continue in a new response')
    if (!button) throw new Error('Continuation control is missing')
    button.click()
  `)
  await wait(
    "!window.checkAI.getState().isGenerating && window.checkAI.getState().chatSessions[window.checkAI.getState().activeChatId]?.messages.at(-1)?.status === 'complete'"
  )
  const continued = await evaluate(`
    const session = window.checkAI.getState().chatSessions[window.checkAI.getState().activeChatId]
    return { statuses: session.messages.filter(message => message.role === 'assistant').map(message => message.status), history: session.messageHistory.length }
  `)
  assert.deepEqual(continued.statuses, ['failed', 'complete'])
  assert.equal(continued.history, 2)
  record('Continuation button starts a new response and retains the original failed response')
  await evaluate(`
    const id = window.checkAI.getState().activeChatId
    window.checkAI.setState(state => ({ chatSessions: { ...state.chatSessions, [id]: { ...state.chatSessions[id], messages: state.chatSessions[id].messages.map((message, index) => index === state.chatSessions[id].messages.length - 1 ? {
      ...message,
      reviewCoverage: { reviewStatus: 'partial', checked: ['outline'], missing: [], unavailable: [], disabled: [], voiceStatus: 'no_representative_sample', rejected: [{}, {}], outlineCoverage: [{ unitId: 'outline-1', text: 'Destroy the key physically.', status: 'uncertain', passage: '', explanation: 'The approved outcome needs author assessment.' }] },
      chapterReview: [{ category: 'approval', sourceType: 'outline', source: 'Destroy the key physically.', passage: 'The key dissolved into smoke.', explanation: 'The draft introduces an unapproved magical mechanism.', suggestedFix: 'Use the established physical means or ask for approval.' }]
    } : message) } } }))
  `)
  await wait(
    "document.body.textContent.includes('The draft introduces an unapproved magical mechanism.')"
  )
  const qualityVisible = await evaluate(`return document.body.textContent`)
  assert.match(qualityVisible, /2 unsupported findings withheld/)
  assert.match(qualityVisible, /uncertain: Destroy the key physically/)
  assert.match(qualityVisible, /No representative writing sample supplied/)
  assert.match(qualityVisible, /Evidence \(outline\)/)
  record(
    'Review UI exposes source quotes, uncertain outline requirements, withheld findings and unmeasured voice'
  )
  const { extractChapter } = require('../server/src/services/chapterExtraction')
  let extractionCalls = 0,
    summaryCalls = 0
  const options = {
    text: 'Mira finds the key. ' + 'She walks. '.repeat(1500) + 'Mira destroys the key.',
    chapterIndex: 0,
    chapterName: 'The key',
    promptFor: (_name, text) => [{ role: 'user', content: text }],
    ai: {
      getChatCompletion: async (_messages, task) => {
        if (task.endsWith('narrative-summary')) {
          summaryCalls++
          if (summaryCalls === 1) throw new Error('Synthetic synthesis outage')
          return {
            content: JSON.stringify({
              title: 'The key',
              summary: 'Mira finds the key, then destroys it.',
              key_events: ['Key destroyed']
            })
          }
        }
        extractionCalls++
        return {
          content: JSON.stringify({
            chapter_summary: {
              title: 'The key',
              summary: extractionCalls === 1 ? 'Mira finds the key.' : 'Mira destroys the key.',
              key_events: []
            },
            new_entities: {},
            entity_updates: {},
            contradictions: [],
            timeline_events: []
          })
        }
      }
    }
  }
  const first = await extractChapter(options)
  assert.match(first.summary.summary, /finds/)
  assert.match(first.summary.summary, /destroys/)
  await evaluate(`
    await window.api.consistency.writeSummaries(window.checkProjectPath, { all_chapters: [{ chapter_index: 0, chapter_id: window.checkFileId, chapter_name: 'The key', summary: ${JSON.stringify(first.summary.summary)}, summary_coverage: ${JSON.stringify(first.coverage)} }], consolidated_arcs: [] })
  `)
  const before = await evaluate(
    'return (await window.api.consistency.readSummaries(window.checkProjectPath)).all_chapters[0]'
  )
  assert.equal(before.summary_coverage.synthesisStatus, 'fallback')
  assert.match(before.summary, /destroys/)
  const second = await extractChapter({ ...options, cachedExtraction: first.cache })
  assert.equal(extractionCalls, 2)
  assert.equal(summaryCalls, 2)
  assert.equal(second.coverage.synthesisStatus, 'complete')
  record(
    'Multi-section synthesis failure retains the ending in real SQLite and retries synthesis only'
  )
  if (process.argv.includes('--q5')) {
    const boundaries = await evaluate(`
      const result = await window.api.consistency.readEvidence(window.checkProjectPath, 99)
      let invalidRejected = false
      try { await window.api.consistency.readEvidence(window.checkProjectPath, -1) } catch { invalidRejected = true }
      return { result, invalidRejected }
    `)
    assert.equal(boundaries.result.sources.length, 0)
    assert.equal(boundaries.result.complete, false)
    assert.equal(boundaries.invalidRejected, true)
    record('Q5 actual preload/main IPC rejects unavailable and invalid evidence boundaries')
  }
  await evaluate(
    'await window.checkAI.getState().flushChatSessions(); await window.checkProject.getState().closeProject()'
  )
  const reviewWin = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
  })
  try {
    await reviewWin.loadFile(path.join(root, 'docs/milestones/M3_AUTHOR_REVIEW.html'))
    const reviewPage = await reviewWin.webContents.executeJavaScript(`(() => {
      document.getElementById('save').click()
      const initialStatus = document.getElementById('status').textContent
      document.getElementById('reviewer').value = 'Checkpoint test'
      document.getElementById('confirmed').checked = true
      document.getElementById('save').click()
      return { cases: document.querySelectorAll('#cases article').length, initialStatus, incompleteStatus: document.getElementById('status').textContent, voiceText: document.getElementById('voices').textContent }
    })()`)
    assert.equal(reviewPage.cases, 32)
    assert.match(reviewPage.initialStatus, /Name the reviewer/)
    assert.match(reviewPage.incompleteStatus, /Please complete/)
    assert.match(reviewPage.voiceText, /Author voice is pending/)
    record(
      'Local human review page loads all 32 cases, requires explicit answers and keeps author voice pending'
    )
  } finally {
    reviewWin.close()
  }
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
