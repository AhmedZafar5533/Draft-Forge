import { app, shell, BrowserWindow, ipcMain, dialog, protocol, net } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'

// Import services
import {
  initDatabase,
  getRecentProjects,
  addRecentProject,
  removeRecentProject,
  closeDatabase
} from './services/database.js'
import * as fileManager from './services/fileManager.js'
import { startWatcher, stopWatcher } from './services/watcherService.js'
import snapshotManager from './services/snapshotManager.js'

// Store current project path in memory
let currentProjectPath = null
let currentManifest = null

function createWindow() {
  // Create the browser window.
  const mainWindow = new BrowserWindow({
    width: 900,
    height: 670,
    show: false,
    autoHideMenuBar: true,
    icon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      spellcheck: true
    }
  })

  // Configure spellcheck immediately
  mainWindow.webContents.session.setSpellCheckerLanguages(['en-US'])
  // console.log('[Main] Available Spellchecker Languages:', mainWindow.webContents.session.availableSpellCheckerLanguages)
  // console.log('[Main] Configured Spellchecker Languages:', mainWindow.webContents.session.getSpellCheckerLanguages())

  mainWindow.on('ready-to-show', () => {
    mainWindow.maximize()
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // Spellcheck Context Menu
  mainWindow.webContents.on('context-menu', (event, params) => {

    // DEBUG: Log everything UNCONDITIONALLY
    // console.log('!!! [Main] context-menu EVENT FIRED !!!')
    // console.log('Params:', {
    //   misspelled: params.misspelledWord,
    //   editable: params.isEditable,
    //   selection: params.selectionText,
    //   suggestions: params.dictionarySuggestions
    // })

    // Only send if there is a misspelling to correct
    if (params.misspelledWord && params.isEditable) {
      // console.log('[Main] Sending spellcheck:show to renderer')
      mainWindow.webContents.send('spellcheck:show', {
        x: params.x,
        y: params.y,
        misspelledWord: params.misspelledWord,
        suggestions: params.dictionarySuggestions
      })
    }
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// Helper to notify renderer
const broadcastUpdate = (channel, data) => {
  const windows = BrowserWindow.getAllWindows()
  windows.forEach((w) => w.webContents.send(channel, data))
}

// Handle Watcher Updates
const onWatcherUpdate = ({ type, filePath, projectPath }) => {
  if (currentManifest && currentProjectPath === projectPath) {
    const result = fileManager.handleExternalChange(
      currentProjectPath,
      currentManifest,
      type,
      filePath
    )
    if (result.success && !result.noop) {
      // Notify renderer to reload manifest
      broadcastUpdate('project:updated', currentManifest.tree)
    }
  }
}

// Register IPC handlers
function registerIPCHandlers() {
  // ============================================
  // PROJECT HANDLERS
  // ============================================

  // Get recent projects
  ipcMain.handle('project:getRecent', async () => {
    return getRecentProjects()
  })

  // Create new project
  ipcMain.handle('project:create', async (event, { path, name }) => {
    const result = fileManager.createProject(path, name)
    if (result.success) {
      currentProjectPath = path
      currentManifest = result.manifest
      addRecentProject(name, path)
      startWatcher(path, onWatcherUpdate)
    }
    return result
  })

  // Open existing project
  ipcMain.handle('project:open', async (event, { path }) => {
    const result = fileManager.openProject(path)
    if (result.success) {
      currentProjectPath = path
      currentManifest = result.manifest
      addRecentProject(result.manifest.name, path)
      startWatcher(path, onWatcherUpdate)
    }
    return result
  })

  // Save project manifest
  ipcMain.handle('project:save', async () => {
    if (!currentProjectPath || !currentManifest) {
      return { success: false, error: 'No project loaded' }
    }
    return fileManager.saveProject(currentProjectPath, currentManifest)
  })

  // Close project
  ipcMain.handle('project:close', async () => {
    currentProjectPath = null
    currentManifest = null
    stopWatcher()
    return { success: true }
  })

  // Show folder picker dialog
  ipcMain.handle('dialog:showOpenFolder', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory', 'createDirectory']
    })
    return result.canceled ? null : result.filePaths[0]
  })

  // Show save folder dialog (for new project)
  ipcMain.handle('dialog:showSaveFolder', async (event, { defaultName }) => {
    const result = await dialog.showSaveDialog({
      title: 'Create New Project',
      defaultPath: defaultName || 'My Project',
      properties: ['createDirectory']
    })
    return result.canceled ? null : result.filePath
  })

  // Remove from recent projects
  ipcMain.handle('project:removeRecent', async (event, { path }) => {
    return removeRecentProject(path)
  })

  // ============================================
  // FILE HANDLERS
  // ============================================

  // Create file
  ipcMain.handle('file:create', async (event, { parentId, name }) => {
    if (!currentProjectPath || !currentManifest) {
      return { success: false, error: 'No project loaded' }
    }
    return fileManager.createFile(currentProjectPath, currentManifest, parentId, name)
  })

  // Create note
  ipcMain.handle('note:create', async (event, { parentId, name, priority }) => {
    if (!currentProjectPath || !currentManifest) {
      return { success: false, error: 'No project loaded' }
    }
    return fileManager.createNote(currentProjectPath, currentManifest, parentId, name, priority)
  })

  // Create folder
  ipcMain.handle('folder:create', async (event, { parentId, name, icon }) => {
    if (!currentProjectPath || !currentManifest) {
      return { success: false, error: 'No project loaded' }
    }
    return fileManager.createFolder(currentProjectPath, currentManifest, parentId, name, icon)
  })

  // Read file content
  ipcMain.handle('file:read', async (event, { itemId }) => {
    if (!currentProjectPath || !currentManifest) {
      return { success: false, error: 'No project loaded' }
    }
    const item = currentManifest.tree[itemId]
    if (!item) {
      return { success: false, error: 'Item not found' }
    }
    return fileManager.readFile(currentProjectPath, item)
  })

  // Write file content
  ipcMain.handle('file:write', async (event, { fileId, content, options }) => {
    if (!currentProjectPath || !currentManifest) {
      return { success: false, error: 'No project loaded' }
    }
    const item = currentManifest.tree[fileId]
    if (!item) return { success: false, error: 'File item not found' }

    return fileManager.writeFile(currentProjectPath, item, content, options)
  })

  // Delete item
  ipcMain.handle('item:delete', async (event, { itemId }) => {
    if (!currentProjectPath || !currentManifest) {
      return { success: false, error: 'No project loaded' }
    }
    return fileManager.deleteItem(currentProjectPath, currentManifest, itemId)
  })

  // Rename item
  ipcMain.handle('item:rename', async (event, { itemId, newName }) => {
    if (!currentProjectPath || !currentManifest) {
      return { success: false, error: 'No project loaded' }
    }
    return fileManager.renameItem(currentProjectPath, currentManifest, itemId, newName)
  })

  // Move item
  ipcMain.handle('item:move', async (event, { itemId, newParentId, newIndex }) => {
    if (!currentProjectPath || !currentManifest) {
      return { success: false, error: 'No project loaded' }
    }
    return fileManager.moveItem(currentProjectPath, currentManifest, itemId, newParentId, newIndex)
  })

  // Update item priority
  ipcMain.handle('item:updatePriority', async (event, { itemId, priority }) => {
    if (!currentProjectPath || !currentManifest) {
      return { success: false, error: 'No project loaded' }
    }
    return fileManager.updateItemPriority(currentProjectPath, currentManifest, itemId, priority)
  })

  // Get current manifest (for syncing)
  ipcMain.handle('project:getManifest', async () => {
    return {
      success: !!currentManifest,
      manifest: currentManifest,
      path: currentProjectPath
    }
  })

  // Update manifest tree from renderer
  ipcMain.handle('project:updateTree', async (event, { tree }) => {
    if (!currentProjectPath || !currentManifest) {
      return { success: false, error: 'No project loaded' }
    }
    currentManifest.tree = tree
    return fileManager.saveProject(currentProjectPath, currentManifest)
  })

  // ============================================
  // SNAPSHOT HANDLERS
  // ============================================

  // Note: snapshotManager imported at top level

  ipcMain.handle('snapshot:saveDiff', async (event, { fileId, content }) => {
    if (!currentProjectPath) return { success: false, error: 'No project' }
    return snapshotManager.saveDiff(currentProjectPath, fileId, content)
  })

  ipcMain.handle('snapshot:list', async (event, { fileId }) => {
    if (!currentProjectPath) return []
    return snapshotManager.getSnapshots(currentProjectPath, fileId)
  })

  ipcMain.handle('snapshot:create', async (event, { fileId, content, label, isManual }) => {
    if (!currentProjectPath) return { success: false, error: 'No project loaded' }
    return snapshotManager.createSnapshot(
      currentProjectPath,
      fileId,
      content,
      label,
      isManual || false
    )
  })

  ipcMain.handle('snapshot:get', async (event, { fileId, snapshotId }) => {
    if (!currentProjectPath) return { success: false, error: 'No project loaded' }
    return snapshotManager.getSnapshotContent(currentProjectPath, fileId, snapshotId)
  })

  ipcMain.handle('snapshot:prune', async (event, { fileId }) => {
    if (!currentProjectPath) return { success: false, error: 'No project loaded' }
    return snapshotManager.pruneDuplicates(currentProjectPath, fileId)
  })

  // ============================================
  // SPELLCHECK HANDLERS
  // ============================================
  ipcMain.handle('spellcheck:replace', (event, { word }) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (win) {
      win.webContents.replaceMisspelling(word)
    }
  })

  ipcMain.handle('spellcheck:add', (event, { word }) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (win) {
      win.webContents.session.addWordToSpellCheckerDictionary(word)
    }
  })

  ipcMain.handle('spellcheck:getCustomWords', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (win) {
      return await win.webContents.session.listWordsInSpellCheckerDictionary()
    }
    return []
  })

  ipcMain.handle('debug:log', (event, message) => {
    console.log(message)
  })

  // ============================================
  // EXPORT HANDLERS
  // ============================================

  ipcMain.handle('export:saveDocx', async (event, { fileIds, options }) => {
    if (!currentProjectPath || !currentManifest) {
      return { success: false, error: 'No project loaded' }
    }

    try {
      // Show save dialog
      const saveResult = await dialog.showSaveDialog({
        title: 'Export Document',
        defaultPath: `${currentManifest.name || 'Exported'}.docx`,
        filters: [
          { name: 'Word Document', extensions: ['docx'] }
        ]
      })

      if (saveResult.canceled || !saveResult.filePath) {
        return { success: false, cancelled: true }
      }

      // Collect file data in the specified order
      const filesData = []
      for (const fileId of fileIds) {
        const item = currentManifest.tree[fileId]
        if (!item || item.type !== 'file') continue

        const readResult = await fileManager.readFile(currentProjectPath, item)
        if (readResult.success) {
          filesData.push({
            id: fileId,
            name: item.name || 'Untitled',
            content: readResult.content
          })
        }
      }

      if (filesData.length === 0) {
        return { success: false, error: 'No valid files to export' }
      }

      // Import combineToDocx from docxService
      const { combineToDocx } = await import('./services/docxService.js')

      // Generate combined DOCX
      const buffer = await combineToDocx(filesData, options, currentProjectPath)

      // Write to file
      const fs = await import('fs')
      fs.writeFileSync(saveResult.filePath, buffer)

      return { success: true, path: saveResult.filePath }
    } catch (error) {
      console.error('[Export] Failed to export:', error)
      return { success: false, error: error.message }
    }
  })



  // console.log('[IPC] All handlers registered')
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
app.whenReady().then(async () => {
  // Set app user model id for windows
  electronApp.setAppUserModelId('com.electron')

  // Register Custom Protocol for Media
  // Register Custom Protocol for Media
  protocol.handle('media', (request) => {
    try {
      // Decode URL (media://assets/images/foo.png)
      // request.url is the full URL, including protocol
      const url = request.url.replace(/^media:\/\//, '')
      const decodedPath = decodeURIComponent(url)

      // Ensure we have a loaded project
      if (!currentProjectPath) {
        return new Response('Forbidden', { status: 403 })
      }

      // Resolve absolute path
      // currentProjectPath is the anchor. decodedPath is "assets/foo.png"
      const absolutePath = join(currentProjectPath, decodedPath)

      // 🔐 Security check: prevent directory traversal
      if (!absolutePath.startsWith(currentProjectPath)) {
        console.error('[Main] Blocked access to:', absolutePath)
        return new Response('Forbidden', { status: 403 })
      }

      // Normalize for net.fetch (needs file:///)
      // absolutePath is D:\Projects\... on Windows
      const fileUrl = `file:///${absolutePath.replace(/\\/g, '/')}`

      return net.fetch(fileUrl)
    } catch (error) {
      console.error('[Main] Media protocol error:', error)
      return new Response('Not Found', { status: 404 })
    }
  })

  // Initialize database
  await initDatabase()

  // Register IPC handlers
  registerIPCHandlers()

  // Default open or close DevTools by F12 in development
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  createWindow()

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Quit when all windows are closed, except on macOS.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    closeDatabase()
    app.quit()
  }
})

// Cleanup on quit
app.on('will-quit', () => {
  closeDatabase()
})
