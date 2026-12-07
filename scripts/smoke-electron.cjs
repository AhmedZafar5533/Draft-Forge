const { app, BrowserWindow, ipcMain, session } = require('electron')
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path')
const { pathToFileURL } = require('node:url')
const assert = require('node:assert/strict')
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'writing-electron-smoke-'))
app.setPath('userData', path.join(directory, 'profile'))
const root = path.resolve(__dirname, '..')
let window, snapshots
const deadline = setTimeout(() => {
  console.error('Electron smoke deadline exceeded')
  app.exit(1)
}, 30000)
app
  .whenReady()
  .then(async () => {
    // This smoke test uses real preload/renderer bundles and disk services. All
    // network access is disabled and IPC is restricted to its disposable project.
    session.defaultSession.webRequest.onBeforeRequest(
      { urls: ['http://*/*', 'https://*/*'] },
      (_details, callback) => callback({ cancel: true })
    )
    const files = await import(pathToFileURL(path.join(root, 'src/main/services/fileManager.js')))
    snapshots = (
      await import(pathToFileURL(path.join(root, 'src/main/services/snapshotManager.js')))
    ).default
    const { createManuscriptWriter } = await import(
      pathToFileURL(path.join(root, 'src/main/services/manuscriptWriter.js'))
    )
    const { collectExport } = await import(
      pathToFileURL(path.join(root, 'src/main/services/manuscriptExport.js'))
    )
    const { exportFilesToDocx, docxToHtml } = await import(
      pathToFileURL(path.join(root, 'src/main/services/docxService.js'))
    )
    let project
    const writer = createManuscriptWriter({
      getProject: () => project,
      readFile: files.readFile,
      writeFile: files.writeFile,
      createSnapshot: snapshots.createSnapshot
    })
    const handle = (name, fn) => ipcMain.handle(name, (_event, args) => fn(args))
    handle('project:getRecent', () => [])
    handle('auth:status', () => ({ isAuthenticated: false }))
    handle('sync:status', () => ({ projectPath: null, status: 'idle' }))
    handle('chat:getSessions', () => ({}))
    handle('project:getManifest', () => ({
      success: !!project,
      manifest: project?.manifest,
      path: project?.path
    }))
    handle('project:create', ({ name }) => {
      const result = files.createProject(path.join(directory, 'projects'), name)
      project = { path: result.path, manifest: result.manifest }
      return result
    })
    handle('file:create', ({ parentId, name }) =>
      files.createFile(project.path, project.manifest, parentId, name)
    )
    handle('file:write', ({ fileId, content, options }) => writer.write(fileId, content, options))
    handle('file:read', ({ itemId }) => writer.read(itemId))
    handle('snapshot:create', ({ fileId, content, label, isManual }) =>
      snapshots.createSnapshot(project.path, fileId, content, label, isManual)
    )
    handle('snapshot:list', ({ fileId }) => snapshots.getSnapshots(project.path, fileId))
    handle('export:saveDocx', async ({ fileIds, options }) => {
      const selected = await collectExport({
        fileIds,
        getProject: () => project,
        read: writer.read
      })
      const buffer = await exportFilesToDocx(selected.files, options, project.path)
      const target = path.join(directory, 'export.docx')
      fs.writeFileSync(target, buffer)
      return { success: true }
    })
    window = new BrowserWindow({
      show: false,
      webPreferences: {
        preload: path.join(root, 'out/preload/index.js'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false
      }
    })
    window.webContents.on('render-process-gone', (_event, details) => {
      throw new Error(`Renderer exited: ${details.reason}`)
    })
    await window.loadFile(path.join(root, 'out/renderer/index.html'))
    await new Promise((resolve) => setTimeout(resolve, 1200))
    const result = await window.webContents.executeJavaScript(`(async () => {
    const content = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Electron smoke manuscript' }] }] }
    const project = await window.api.project.create(null, 'Smoke Book')
    if (!project.success) throw new Error(project.error)
    const created = await window.api.file.create('root', 'Chapter one')
    if (!created.success) throw new Error(created.error)
    const saved = await window.api.file.write(created.id, content, { jsonOnly: true })
    if (!saved.success) throw new Error(saved.error)
    const read = await window.api.file.read(created.id)
    const version = await window.api.snapshot.create(created.id, content, 'Named version', true)
    const history = await window.api.snapshot.list(created.id)
    const exported = await window.api.export.saveDocx([created.id], { includeTitles: true })
    return { rendererMounted: document.body.textContent.length > 20, read, version, history, exported }
  })()`)
    assert.ok(result.rendererMounted)
    assert.equal(result.read.content.content[0].content[0].text, 'Electron smoke manuscript')
    assert.equal(result.version.success, true)
    assert.ok(result.history.some((entry) => entry.type === 'manual'))
    assert.equal(result.exported.success, true)
    assert.match(
      await docxToHtml(fs.readFileSync(path.join(directory, 'export.docx'))),
      /Electron smoke manuscript/
    )
    console.log(
      JSON.stringify({
        status: 'passed',
        checks: [
          'renderer mounted',
          'sandboxed preload',
          'project creation',
          'save/read on disk',
          'named snapshot',
          'complete Word export'
        ],
        network: 'disabled'
      })
    )
    clearTimeout(deadline)
    window.destroy()
    await snapshots.shutdown()
    fs.rmSync(directory, { recursive: true, force: true })
    app.exit(0)
  })
  .catch(async (error) => {
    console.error(error.stack || error)
    clearTimeout(deadline)
    window?.destroy()
    await snapshots?.shutdown()
    fs.rmSync(directory, { recursive: true, force: true })
    app.exit(1)
  })
