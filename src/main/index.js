// Force Rebuild 2
import { app, shell, BrowserWindow, ipcMain, dialog, protocol, net } from 'electron'
import { join, basename } from 'path'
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
import { exportFilesToDocx } from './services/docxService.js'
import { writeFileSync } from 'fs'
import SpellChecker from 'simple-spellchecker'

// Store current project path in memory
let currentProjectPath = null
let currentManifest = null

// Spell checker dictionary (loaded once at startup)
let spellDictionary = null
// Custom word list (words added by user via "Add to Dictionary")
let customWords = new Set()
const customWordsFileName = 'custom-dictionary.txt'

// Load custom words from project directory
async function loadCustomWords() {
  if (!currentProjectPath) return
  try {
    const { readFile } = await import('fs/promises')
    const filePath = join(currentProjectPath, customWordsFileName)
    const content = await readFile(filePath, 'utf-8')
    customWords = new Set(content.split('\n').map(w => w.trim().toLowerCase()).filter(Boolean))
    console.log('[Spell] Loaded', customWords.size, 'custom words')
  } catch (err) {
    // File doesn't exist yet, that's fine
    if (err.code !== 'ENOENT') {
      console.error('[Spell] Failed to load custom words:', err)
    }
  }
}

// Save custom words to project directory
async function saveCustomWords() {
  if (!currentProjectPath) return
  try {
    const { writeFile } = await import('fs/promises')
    const filePath = join(currentProjectPath, customWordsFileName)
    await writeFile(filePath, Array.from(customWords).join('\n'), 'utf-8')
    console.log('[Spell] Saved', customWords.size, 'custom words')
  } catch (err) {
    console.error('[Spell] Failed to save custom words:', err)
  }
}

// Initialize spell checker dictionary
function initSpellChecker() {
  const dictPath = join(__dirname, '../../node_modules/simple-spellchecker/dict')
  SpellChecker.getDictionary('en-US', dictPath, (err, dictionary) => {
    if (err) {
      console.error('[Spell] Failed to load dictionary:', err)
      return
    }
    spellDictionary = dictionary
    // Add common regex patterns to avoid false positives
    spellDictionary.addRegex(/^\d+$/) // Numbers
    spellDictionary.addRegex(/^[\w.-]+@[\w.-]+\.[a-z]{2,}$/i) // Emails
    spellDictionary.addRegex(/^https?:\/\/.+$/i) // URLs
    console.log('[Spell] Dictionary loaded successfully')
  })
}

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
      await loadCustomWords() // Load custom dictionary for this project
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
      await loadCustomWords() // Load custom dictionary for this project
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

  // Get file stats (word counts)
  ipcMain.handle('file:getStats', async (event, { fileIds }) => {
    console.log(fileIds)
    if (!currentProjectPath || !currentManifest) {
      return { success: false, error: 'No project loaded' }
    }
    return fileManager.getFileStats(currentProjectPath, currentManifest, fileIds)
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

  // ============================================
  // PARAGRAPH-LEVEL SPELL CHECK HANDLERS
  // ============================================

  // Check a single paragraph for spelling errors
  // Returns: { word, localIndex, length }[]
  ipcMain.handle('spell:checkParagraph', async (event, { text }) => {
    if (!spellDictionary || !text) return []

    return new Promise((resolve) => {
      const errors = []
      // Match words (including contractions like "don't")
      const wordRegex = /[a-zA-Z]+(?:'[a-zA-Z]+)?/g
      let match

      const processChunk = () => {
        const startTime = Date.now()
        // Process for max 8ms to maintain high frame rate (60fps target is ~16ms)
        while ((match = wordRegex.exec(text)) !== null) {
          const word = match[0]
          const localIndex = match.index

          // Skip very short words and all-caps (likely acronyms)
          if (word.length < 2) continue
          if (word === word.toUpperCase() && word.length <= 4) continue

          // Skip words in custom dictionary
          if (customWords.has(word.toLowerCase())) continue

          // Check if misspelled
          if (spellDictionary.isMisspelled(word)) {
            errors.push({
              word,
              localIndex,
              length: word.length
            })
          }

          // Yield to event loop if taking too long
          if (Date.now() - startTime > 8) {
            setImmediate(processChunk)
            return
          }
        }
        resolve(errors)
      }

      processChunk()
    })
  })

  // Get suggestions for a single word (lazy-loaded on click)
  ipcMain.handle('spell:getSuggestions', async (event, { word }) => {
    if (!spellDictionary || !word) return []
    return spellDictionary.getSuggestions(word, 5, 2)
  })

  // Add word to custom dictionary
  ipcMain.handle('spell:addWord', async (event, { word }) => {
    if (!word) return { success: false, error: 'No word provided' }

    try {
      // Add to our custom word list and persist
      customWords.add(word.toLowerCase())
      await saveCustomWords()

      // Also add to Electron's session dictionary for good measure
      const win = BrowserWindow.fromWebContents(event.sender)
      if (win) {
        win.webContents.session.addWordToSpellCheckerDictionary(word)
      }

      return { success: true }
    } catch (err) {
      console.error('[Spell] Failed to add word:', err)
      return { success: false, error: err.message }
    }
  })

  ipcMain.handle('debug:log', (event, message) => {
    console.log(message)
  })

  // Export Handler
  ipcMain.handle('export:saveDocx', async (event, { fileIds, options }) => {
    try {
      if (!currentProjectPath || !currentManifest) {
        return { success: false, error: 'No project open' }
      }

      const filesData = []
      for (const id of fileIds) {
        const item = currentManifest.tree[id]
        if (item) {
          // fileManager.readFile handles legacy .json/.html and new canonical .docx
          // It returns { success: true, content: ... }
          // content might be Tiptap JSON object or String
          const result = await fileManager.readFile(currentProjectPath, item)

          if (result.success) {
            let content = result.content
            if (typeof content === 'string') {
              try {
                // If it looks like JSON, parse it
                if (content.trim().startsWith('{')) {
                  content = JSON.parse(content)
                  // If wrapped in { content: ... } or { body: ... }, normalize?
                  // Tiptap JSON usually starts with { type: 'doc' ... }
                }
              } catch (e) {
                // If parse fails, it might be HTML string (legacy)
                // docxService needs Tiptap JSON.
                // If we have HTML, we might need to convert HTML -> Tiptap JSON?
                // Or docxService handles HTML fallback?
                // For now, assume Tiptap JSON is present (as per fileManager logic).
              }
            }
            filesData.push({ title: item.name, content })
          }
        }
      }

      if (filesData.length === 0) {
        return { success: false, error: 'No files to export' }
      }

      // Generate Buffer
      const buffer = await exportFilesToDocx(filesData, options, currentProjectPath)

      // Default Filename
      const now = new Date()
      const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
      const defaultName = `${currentManifest.name}_Export_${dateStr}.docx`

      // Save Dialog
      const { filePath, canceled } = await dialog.showSaveDialog({
        title: 'Export to Word',
        defaultPath: defaultName,
        filters: [{ name: 'Word Document', extensions: ['docx'] }]
      })

      if (canceled || !filePath) return { success: false, canceled: true }

      // Write File
      writeFileSync(filePath, buffer)
      return { success: true, filePath }

    } catch (error) {
      console.error('Export failed:', error)
      return { success: false, error: error.message }
    }

  })

  // Export Handler (PDF)
  ipcMain.handle('export:savePdf', async (event, { fileIds, options }) => {
    try {
      if (!currentProjectPath || !currentManifest) {
        return { success: false, error: 'No project open' }
      }

      const filesData = []
      // Re-use logic for file reading (duplicate for now to avoid refactor risk)
      for (const id of fileIds) {
        const item = currentManifest.tree[id]
        if (item) {
          const result = await fileManager.readFile(currentProjectPath, item)
          if (result.success) {
            let content = result.content
            if (typeof content === 'string') {
              try {
                if (content.trim().startsWith('{')) content = JSON.parse(content)
              } catch (e) { }
            }
            filesData.push({ title: item.name, content })
          }
        }
      }

      if (filesData.length === 0) return { success: false, error: 'No files to export' }

      // Determine default filename
      let baseName = currentManifest.name
      if (filesData.length === 1 && filesData[0].title) {
        baseName = filesData[0].title
      } else {
        baseName = `${currentManifest.name}_Export`
      }

      // Simple sanitize for filename (remove invalid chars)
      const safeName = baseName.replace(/[<>:"/\\|?*]/g, '_')

      const now = new Date()
      const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`

      const defaultName = filesData.length === 1
        ? `${safeName}.pdf`
        : `${safeName}_${dateStr}.pdf`

      // 1. Show Save Dialog FIRST to get the user's chosen filename
      const { filePath, canceled } = await dialog.showSaveDialog({
        title: 'Export to PDF',
        defaultPath: defaultName,
        filters: [{ name: 'PDF Document', extensions: ['pdf'] }]
      })

      if (canceled || !filePath) return { success: false, canceled: true }

      // 2. Derive Page Title from the chosen filename
      // removing usage of extension for the title
      const chosenFileName = basename(filePath, '.pdf')
      const pdfOptions = { ...options, pageTitle: chosenFileName }

      // 3. Generate PDF with the correct title
      const { generatePdf } = await import('./services/pdfService.js')
      const buffer = await generatePdf(filesData, pdfOptions, currentProjectPath)

      // 4. Write File
      writeFileSync(filePath, buffer)
      return { success: true, filePath }

    } catch (error) {
      console.error('PDF Export failed:', error)
      return { success: false, error: error.message }
    }
  })



  // console.log('[IPC] All handlers registered')
}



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

let splashWindow = null

function createSplashWindow() {
  splashWindow = new BrowserWindow({
    width: 500,
    height: 300,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    resizable: false,
    movable: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false // For simple slash screen script
    }
  })

  const splashPath = join(__dirname, '../../resources/splash.html')
  splashWindow.loadFile(splashPath)

  splashWindow.center()
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
app.whenReady().then(async () => {
  // Set app user model id for windows
  electronApp.setAppUserModelId('com.electron')

  // 1. Show Splash Screen Immediately
  createSplashWindow()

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

  // 2. Run Heavy Initializations
  try {
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.webContents.send('status', 'Initializing database...')
    }
    await initDatabase()

    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.webContents.send('status', 'Loading dictionaries...')
    }
    // Initialize spell checker dictionary (non-blocking but we trigger it)
    initSpellChecker()

    // 3. Register IPC Handlers
    registerIPCHandlers()

    // Default open or close DevTools by F12 in development
    app.on('browser-window-created', (_, window) => {
      optimizer.watchWindowShortcuts(window)
    })

    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.webContents.send('status', 'Starting editor...')
    }

    // 4. Create Main Window
    createWindow()

    // Note: createWindow manages showing itself via 'ready-to-show'
    // We need to modify createWindow to close splash when main is ready
    const windows = BrowserWindow.getAllWindows()
    const mainWindow = windows.find(w => w !== splashWindow)

    if (mainWindow) {
      mainWindow.once('ready-to-show', () => {
        // Close splash when main is ready
        if (splashWindow && !splashWindow.isDestroyed()) {
          splashWindow.close()
        }
        mainWindow.maximize()
        mainWindow.show()
      })
    }

  } catch (error) {
    console.error('Startup failed:', error)
    // If startup fails, close splash maybe? Or show error?
  }

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})
