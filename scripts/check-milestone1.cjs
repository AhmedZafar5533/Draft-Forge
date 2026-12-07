// Runs the real desktop UI with isolated storage and synthetic manuscript data.
// Invoke with: node_modules/.bin/electron scripts/check-milestone1.cjs
const { app } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { pathToFileURL } = require('node:url')
const assert = require('node:assert/strict')
const root = path.resolve(__dirname, '..')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'writing-m1-desktop-'))
app.setPath('userData', path.join(temp, 'profile'))
app.setName('Writing Milestone Check')
process.chdir(root)
let server
let denyDocumentWrites = false
let jsonPath
const rename = fs.renameSync
fs.renameSync = function (from, to) {
  if (denyDocumentWrites && to === jsonPath) {
    const error = new Error('Milestone test: disk write denied')
    error.code = 'EACCES'
    throw error
  }
  return rename.call(this, from, to)
}
const checks = []
function record(name) {
  checks.push({ name, status: 'passed' })
  console.log('[M1 desktop] PASS:', name)
}
const timeout = setTimeout(() => finish(new Error('Desktop checkpoint timed out')), 120000)
async function finish(error) {
  clearTimeout(timeout)
  denyDocumentWrites = false
  fs.renameSync = rename
  if (server) await server.close()
  const result = {
    generatedAt: new Date().toISOString(),
    passed: !error,
    checks,
    error: error?.message || null,
    scope:
      'Real Electron, preload IPC, React dialog, Tiptap typing, filesystem and snapshot worker; synthetic draft, isolated profile; no paid provider calls.'
  }
  fs.writeFileSync(
    process.argv[2] || path.join(temp, 'result.json'),
    JSON.stringify(result, null, 2) + '\n'
  )
  console.log('[M1 desktop] Result:', JSON.stringify(result))
  app.exit(error ? 1 : 0)
}
async function run(win) {
  const evaluate = (code) => win.webContents.executeJavaScript(`(async () => { ${code} })()`)
  const wait = async (code) => {
    const until = Date.now() + 15000
    while (Date.now() < until) {
      if (await evaluate(`return !!(${code})`)) return
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    throw new Error('Timed out waiting for ' + code)
  }
  const click = async (label) => {
    await wait(
      `Array.from(document.querySelectorAll('button')).some(b => b.textContent.includes(${JSON.stringify(label)}) && !b.disabled)`
    )
    await evaluate(
      `Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes(${JSON.stringify(label)}) && !b.disabled).click()`
    )
  }
  await wait('window.api && document.querySelector("#root")?.childElementCount')
  await evaluate(`
    window.checkStore = (await import('/src/store/store.js')).useStore
    window.checkProject = (await import('/src/store/projectStore.js')).useProjectStore
    window.checkAI = (await import('/src/store/aiStore.js')).useAIStore
    window.checkFlush = (await import('/src/utils/pendingSaves.js')).flushPendingSaves
    const result = await window.api.project.create(${JSON.stringify(path.join(temp, 'project'))}, 'Milestone checkpoint')
    if (!result.success) throw new Error(result.error)
    window.checkProject.setState({ currentProject: { name: result.manifest.name, path: result.path, manifest: result.manifest }, isProjectLoaded: true })
    window.checkStore.getState().clearItems()
    window.checkStore.getState().loadItemsFromManifest(result.manifest)
  `)
  await new Promise((resolve) => setTimeout(resolve, 500))
  const identity = await evaluate(`
    const result = await window.checkStore.getState().addItem('root', 'file', 'Checkpoint chapter')
    if (!result.success) throw new Error(result.error)
    window.checkChapterId = result.id
    return { project: window.checkProject.getState().currentProject, fileId: result.id, file: window.checkStore.getState().items[result.id] }
  `)
  jsonPath = path.join(identity.project.path, identity.file.filePath.replace('.docx', '.json'))
  await wait('document.querySelector(".ProseMirror[contenteditable=true]")')
  const type = async (text) => {
    await evaluate(`
      const element = document.querySelector('.ProseMirror[contenteditable=true]')
      element.focus()
      const range = document.createRange()
      range.selectNodeContents(element)
      range.collapse(false)
      const selection = window.getSelection()
      selection.removeAllRanges()
      selection.addRange(range)
    `)
    win.webContents.insertText(text)
    await wait(
      `document.querySelector('.ProseMirror').textContent.includes(${JSON.stringify(text)})`
    )
  }
  await type('Original manuscript.')
  await evaluate(
    'await window.checkFlush(); window.checkSource = await window.api.file.read(window.checkChapterId)'
  )
  await type(' Immediate author edit.')
  await evaluate(`
    const project = window.checkProject.getState().currentProject
    window.checkAI.setState({
      refreshAcceptedStyle: async () => {}, scheduleStoryRefresh: () => {},
      activeChatId: 'desktop-check',
      chatSessions: { 'desktop-check': { id: 'desktop-check', title: 'Desktop check', project_id: project.path, project_uuid: project.manifest.id, messages: [], messageHistory: [], turnCount: 0 } }
    })
    window.checkStore.getState().openAISidebar()
    window.checkAI.getState().openManuscriptDraftModal({
      action: 'rewrite', sessionId: 'desktop-check', title: 'Checkpoint chapter', content: 'The verified replacement.',
      wordCount: 3, manuscriptSource: { projectId: project.manifest.id, fileId: window.checkChapterId, expectedRevision: window.checkSource.revision }
    })
  `)
  await wait('document.body.textContent.includes("changed after generation")')
  record('Real dialog detects typing made after draft generation')
  await click('I reviewed the current chapter')
  await wait(
    'Array.from(document.querySelectorAll("button")).some(b => b.textContent.includes("Apply Rewrite to Document") && !b.disabled)'
  )
  denyDocumentWrites = true
  await click('Apply Rewrite to Document')
  await wait('document.body.textContent.includes("disk write denied")')
  assert.equal(await evaluate('return !!window.checkAI.getState().pendingManuscriptDraft'), true)
  assert.equal(
    await evaluate(
      'return window.checkStore.getState().notifications.some(n => n.type === "success" && n.message.includes("Rewrote"))'
    ),
    false
  )
  assert.match(fs.readFileSync(jsonPath, 'utf8'), /Immediate author edit/)
  record('Denied disk write retains the modal, original manuscript and retry path')
  denyDocumentWrites = false
  await click('Apply Rewrite to Document')
  await wait('window.checkAI.getState().pendingManuscriptDraft === null')
  await wait('document.querySelector(".ProseMirror")?.textContent.includes("verified replacement")')
  assert.match(fs.readFileSync(jsonPath, 'utf8'), /verified replacement/)
  const snapshotText = await evaluate(`
    const list = await window.api.snapshot.list(window.checkChapterId)
    const saved = await window.api.snapshot.get(window.checkChapterId, list[list.length - 1].id)
    return JSON.stringify(saved.content)
  `)
  assert.match(snapshotText, /Immediate author edit/)
  record('Successful retry updates the real editor and snapshots immediate prior typing')
  await type(' Unsaved close protection.')
  denyDocumentWrites = true
  const closeFailed = await evaluate('return await window.checkProject.getState().closeProject()')
  assert.equal(closeFailed.success, false)
  assert.equal(await evaluate('return window.checkProject.getState().isProjectLoaded'), true)
  record('Failed autosave blocks real project close')
  denyDocumentWrites = false
  const closed = await evaluate('return await window.checkProject.getState().closeProject()')
  assert.equal(closed.success, true)
  const reopened = await evaluate(
    `return await window.checkProject.getState().openProject(${JSON.stringify(identity.project.path)})`
  )
  assert.equal(reopened.success, true)
  const restored = await evaluate('return await window.api.file.read(window.checkChapterId)')
  assert.match(JSON.stringify(restored.content), /Unsaved close protection/)
  record('Successful close and reopen preserve the last typed manuscript')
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
