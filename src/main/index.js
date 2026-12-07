import { searchProjectFiles } from './services/projectSearch.js'
import { externalWordCopy, acknowledgeWordCopy } from './services/wordCopies.js'
import { docxToHtml } from './services/docxService.js'
import { createProjectAITasks } from './services/projectAITasks.js'
import { applyEditedRule } from './services/editedRule.js'
import { collectExport } from './services/manuscriptExport.js'
import { writeAtomicFile } from '../shared/atomicFile.js'
import rulePolicy from '../shared/storyRules.cjs'
import { validateProjectAISettings } from '../shared/projectAISettings.js'
import { backupChangeSucceeded } from './services/backupChanges.js'
import * as storyRules from './services/storyRuleStore.js'
import R2SyncService from './services/R2SyncService.js'
import { createHash } from 'node:crypto'
import { randomUUID } from 'node:crypto'
import { beginAnalysisJob, finishAnalysisJob } from './services/analysisJobs.js'
import {
  inspectStoryContext,
  analysisBasis,
  chapterSourceHash,
  manuscriptStorageBasis
} from './services/storyContextStatus.js'
import { loadStoryEvidence, collectContinuityEvidence } from './services/storyRetrieval.js'
import sourcePolicy from '../shared/contextSources.cjs'
import { extractPlainText, getOrderedManuscriptFiles } from '../renderer/src/utils/textUtils.js'
import { assertTrustedSender } from './services/ipcSecurity.js'
import { pruneAnalysisBackups } from './services/analysisRetention.js'
import { resolveWithin } from './services/projectPaths.js'
import { pathToFileURL } from 'url'
// Force Rebuild 3
import 'dotenv/config'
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
  closeDatabase,
  getCharactersWithMentions,
  saveChatSession,
  getChatSessions,
  deleteChatSession,
  saveSnapshot,
  getSnapshots,
  runRawQuery,
  saveDatabaseSync,
  getAuthorPreferences,
  saveAuthorPreference,
  forgetAuthorPreference
} from './services/database.js'
import * as fileManager from './services/fileManager.js'
import { createManuscriptWriter } from './services/manuscriptWriter.js'
import { startWatcher, stopWatcher } from './services/watcherService.js'
import snapshotManager from './services/snapshotManager.js'
import { createProjectTransitionQueue } from '../shared/projectTransitions.js'
import { exportFilesToDocx } from './services/docxService.js'
import { writeFileSync, existsSync, mkdirSync, readFileSync } from 'fs'
import nspell from 'nspell'
import dictionary from 'dictionary-en-us'
import SyncManager from './services/SyncManager.js'
import { importScrivenerProject } from './services/scrivenerImporter.js'
import { saveSessionState, getSessionState } from './sessionStore.js'
import {
  recordDailyStats,
  incrementSessionCount,
  getWritingStats,
  clearWritingStats
} from './writingStatsStore.js'
import { processChapterMentions } from './services/characterExtractor.js'
import StoryBrainManager from './services/StoryBrainManager.js'
import { importProjectChats } from './services/projectAIMetadata.js'
import * as projectMemory from './services/projectMemory.js'
import {
  executeContextTool,
  writingStyleContext,
  searchDocuments
} from './services/projectContextTools.js'
import { prepareIndex, saveVectors } from './services/semanticIndex.js'

// Store current project path in memory
let currentProjectPath = null
let currentManifest = null
const manuscriptWriter = createManuscriptWriter({
  getProject: () => ({ path: currentProjectPath, manifest: currentManifest }),
  readFile: fileManager.readFile,
  writeFile: fileManager.writeFile,
  createSnapshot: snapshotManager.createSnapshot
})
const analysisJobs = new Map()
function assertProject(projectId) {
  if (
    !currentProjectPath ||
    (projectId !== currentProjectPath &&
      ![...analysisJobs.values()].some(
        (job) => job.stage === projectId && job.project === currentProjectPath
      ))
  )
    throw new Error('Project is no longer active')
}
async function currentRuleSources(project) {
  assertProject(project)
  const manifestId = currentManifest.id
  const files = getOrderedManuscriptFiles(currentManifest.tree || {})
  const sources = []
  for (let offset = 0; offset < files.length; offset += 4) {
    sources.push(
      ...(await Promise.all(
        files.slice(offset, offset + 4).map(async (file, relativeIndex) => {
          const data = await fileManager.readFile(project, file)
          if (!data.success) throw new Error(data.error || 'Cannot read chapter')
          return {
            id: file.id,
            hash: chapterSourceHash(data.content),
            index: offset + relativeIndex
          }
        })
      ))
    )
  }
  assertProject(project)
  if (currentManifest.id !== manifestId) throw new Error('Project changed')
  return sources
}
async function currentCanon(project, options = {}) {
  assertProject(project)
  const id = currentManifest.id
  const result = await R2SyncService._apiRequest(
    'GET',
    `/api/bible?project_id=${encodeURIComponent(id)}`,
    null,
    options
  )
  assertProject(project)
  if (currentManifest.id !== id) throw new Error('Project changed')
  if (!result?.bible || !Number.isSafeInteger(result.bible._revision) || result.bible._revision < 0)
    throw new Error(
      'The story service returned an incompatible Story Bible. Update the backend and retry.'
    )
  return { ...result.bible, _analysisPolicy: result.analysisPolicy }
}
async function currentAnalysisBasis(project) {
  const registry = storyRules.readRules(project, currentManifest.id)
  const bible = await currentCanon(project)
  return {
    registry: { ...registry, canonRevision: bible._revision },
    canonRevision: bible._revision,
    policies: bible._analysisPolicy
  }
}
let ruleRegistryLock = Promise.resolve()

async function currentRuleRegistry(project, { canon } = {}) {
  const release = ruleRegistryLock
  let nextResolve
  ruleRegistryLock = new Promise((resolve) => {
    nextResolve = resolve
  })
  try {
    await release
    assertProject(project)
    let registry = storyRules.readRules(project, currentManifest.id)
    if (!registry.enabled) return registry

    const sources = await currentRuleSources(project)
    assertProject(project)

    try {
      registry = storyRules.refreshRuleSources(project, sources, currentManifest.id)
    } catch (err) {
      if (err.message?.includes('Story rules changed')) {
        registry = storyRules.readRules(project, currentManifest.id)
      } else {
        throw err
      }
    }

    let bible
    try {
      bible = canon || (await currentCanon(project))
    } catch (error) {
      assertProject(project)
      return { ...registry, canonRevision: null, canonUnavailable: true, canonError: error.message }
    }
    assertProject(project)

    if (registry.canonRevision !== bible._revision) {
      try {
        const latest = storyRules.readRules(project, currentManifest.id)
        registry = storyRules.saveRules(
          project,
          { ...latest, canonRevision: bible._revision, coverage: {} },
          latest.revision
        )
      } catch (err) {
        if (err.message?.includes('Story rules changed')) {
          registry = storyRules.readRules(project, currentManifest.id)
        } else {
          throw err
        }
      }
    }
    return registry
  } finally {
    nextResolve?.()
  }
}
const projectAITasks = createProjectAITasks()
let isQuitting = false
const emergencyFlushAll = () => {
  try {
    console.log('[Main] Emergency crash flush triggered...')
    saveDatabaseSync()
    if (currentProjectPath && currentManifest) {
      const result = fileManager.saveProject(currentProjectPath, currentManifest)
      if (!result.success) throw new Error(result.error || 'Project could not be saved')
    }
    return true
  } catch (e) {
    console.error('[Main] Emergency flush failed:', e)
    return false
  }
}

// Electron Main Process Error Guardrails
process.on('uncaughtException', (err) => {
  console.error('[Main Process Uncaught Exception]:', err.stack || err)
  emergencyFlushAll()
})
process.on('unhandledRejection', (reason, promise) => {
  console.error('[Main Process Unhandled Rejection]: at:', promise, 'reason:', reason)
  emergencyFlushAll()
})
app.on('before-quit', () => {
  isQuitting = true
  console.log('[Main] App before-quit: flushing all pending database and session changes...')
  emergencyFlushAll()
})

// SINGLE INSTANCE LOCK
console.log('[Main] Requesting single instance lock...')
const gotTheLock = app.requestSingleInstanceLock()
console.log('[Main] Lock obtained:', gotTheLock)
if (!gotTheLock) {
  console.log('[Main] Quitting because lock was not obtained.')
  app.quit()
  process.exit(0) // Force exit if app.quit() is too slow
} else {
  app.on('second-instance', (_event, _commandLine, _workingDirectory) => {
    console.log('[Main] Second instance detected. Focusing window.')
    // Someone tried to run a second instance, we should focus our window.
    const windows = BrowserWindow.getAllWindows()
    if (windows.length > 0) {
      const mainWindow = windows[0]
      mainWindow.webContents.on('render-process-gone', () => {
        console.log('Renderer crashed — reloading')
        mainWindow.reload()
      })
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })
}

// Spell checker dictionary (loaded once at startup)
let spellDictionary = null
// Custom word list (words added by user via "Add to Dictionary")
let customWords = new Set()
const customWordsFileName = 'custom-dictionary.txt'

// Load custom words from project directory
async function loadCustomWords() {
  customWords = new Set()
  if (!currentProjectPath) return
  try {
    const { readFile } = await import('fs/promises')
    const filePath = join(currentProjectPath, customWordsFileName)
    const content = await readFile(filePath, 'utf-8')
    customWords = new Set(
      content
        .split('\n')
        .map((w) => w.trim().toLowerCase())
        .filter(Boolean)
    )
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

// Regex patterns to skip checking
const IGNORE_PATTERNS = [
  /^\d+$/,
  // Numbers
  /^[\w.-]+@[\w.-]+\.[a-z]{2,}$/i,
  // Emails
  /^https?:\/\/.+$/i // URLs
]
function shouldIgnoreWord(word) {
  return IGNORE_PATTERNS.some((regex) => regex.test(word))
}

// Initialize spell checker dictionary using advanced en-US dictionary and nspell
function initSpellChecker() {
  dictionary((err, dict) => {
    if (err) {
      console.error('[Spell] Failed to load advanced dictionary:', err)
      return
    }
    try {
      spellDictionary = nspell(dict)
      console.log('[Spell] Advanced dictionary loaded successfully via nspell')
    } catch (nspellErr) {
      console.error('[Spell] Failed to initialize nspell:', nspellErr)
    }
  })
}
function createWindow() {
  console.log('[Main] createWindow called')

  // Create the browser window.
  // We keep a reference to it so we can close/focus it.
  // On Windows: use titleBarStyle:'hidden' to keep native frame (and snap/Aero zones)
  // while hiding the default caption buttons so our React titlebar takes over visually.
  // On macOS/Linux: frame:false is correct.
  const isWindows = process.platform === 'win32'
  const mainWindow = new BrowserWindow({
    width: 900,
    height: 670,
    show: false,
    autoHideMenuBar: true,
    frame: false,
    titleBarStyle: 'hidden',
    // On Windows this reserves our 32px title bar area and makes the overlay transparent
    // so our React component's background/border colours show through unobstructed.
    titleBarOverlay: isWindows
      ? {
          height: 32,
          color: '#00000000',
          symbolColor: '#00000000'
        }
      : false,
    icon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      spellcheck: false
    }
  })

  // Forward renderer console logs to main process terminal
  mainWindow.webContents.on('console-message', (event, level, message, _line, _sourceId) => {
    console.log(`[Renderer] ${message}`)
  })
  mainWindow.webContents.on('render-process-gone', (event, details) => {
    console.error('[Main] Renderer process gone (crashed):', details)
    emergencyFlushAll()
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.reload()
    }
  })
  mainWindow.webContents.on('unresponsive', () => {
    console.warn('[Main] Window unresponsive: triggering emergency flush...')
    emergencyFlushAll()
  })

  // Emit maximize event
  mainWindow.on('maximize', () => mainWindow.webContents.send('window:maximized', true))
  mainWindow.on('unmaximize', () => mainWindow.webContents.send('window:maximized', false))

  // Native spellcheck disabled — our custom SpellCheckService handles it via Web Worker
  // mainWindow.webContents.session.setSpellCheckerLanguages(['en-US'])

  mainWindow.on('ready-to-show', () => {
    mainWindow.maximize()
    mainWindow.show()
  })
  mainWindow.webContents.setWindowOpenHandler((details) => {
    if (/^https?:/.test(details.url)) shell.openExternal(details.url)
    return {
      action: 'deny'
    }
  })
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault())
  let closeApproved = false
  mainWindow.on('close', (event) => {
    if (!closeApproved) {
      event.preventDefault()
      mainWindow.webContents.send('app:beforeClose')
    }
  })
  const ready = (event, success) => {
    assertTrustedSender(event)
    if (event.sender !== mainWindow.webContents || !success) return
    if (!emergencyFlushAll()) {
      dialog.showErrorBox(
        'Could not save',
        'The app will stay open because pending data could not be saved.'
      )
      return
    }
    closeApproved = true
    if (isQuitting) app.quit()
    else mainWindow.close()
  }
  ipcMain.on('app:closeReady', ready)
  mainWindow.on('closed', () => ipcMain.removeListener('app:closeReady', ready))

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
  return mainWindow
}

// Helper to notify renderer
const broadcastUpdate = (channel, data) => {
  const windows = BrowserWindow.getAllWindows()
  windows.forEach((w) => w.webContents.send(channel, data))
}

// Handle Watcher Updates
const onWatcherUpdate = ({ type, filePath, projectPath, error }) => {
  if (type === 'error') {
    if (currentProjectPath === projectPath)
      broadcastUpdate('project:watchError', { projectPath, error })
    return
  }
  if (currentManifest && currentProjectPath === projectPath) {
    if (
      type === 'change' ||
      (type === 'add' &&
        Object.values(currentManifest.tree).some(
          (item) => item.filePath && resolveWithin(projectPath, item.filePath) === filePath
        ))
    ) {
      const item = Object.values(currentManifest.tree).find(
        (item) => item.filePath && resolveWithin(projectPath, item.filePath) === filePath
      )
      if (item?.filePath.endsWith('.docx')) {
        try {
          const externalWord = externalWordCopy(projectPath, item)
          if (externalWord)
            broadcastUpdate('project:externalWord', {
              fileId: item.id,
              projectPath,
              ...externalWord
            })
        } catch (error) {
          console.error('Could not inspect changed Word copy:', error.message)
        }
      }
      SyncManager.markDirty(projectPath)
      return
    }
    const result = fileManager.handleExternalChange(
      currentProjectPath,
      currentManifest,
      type,
      filePath
    )
    if (result.success && !result.noop) {
      SyncManager.markDirty(projectPath)
      // Notify renderer to reload manifest
      broadcastUpdate('project:updated', currentManifest.tree)
    }
  }
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.

// SINGLE INSTANCE LOCK

if (!gotTheLock) {
  app.quit()
} else {
  app.on('second-instance', (_event, _commandLine, _workingDirectory) => {
    // Someone tried to run a second instance, we should focus our window.
    const windows = BrowserWindow.getAllWindows()
    if (windows.length > 0) {
      const mainWindow = windows[0]
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })
}

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.

// Register IPC handlers
function registerIPCHandlers() {
  const runProjectTransition = createProjectTransitionQueue()
  const projectTransitionChannels = new Set(['project:create', 'project:open', 'project:close'])
  const safeHandle = (channel, handler) => {
    try {
      ipcMain.removeHandler(channel)
    } catch {
      // Ignore
    }
    ipcMain.handle(channel, async (event, ...args) => {
      try {
        assertTrustedSender(event)
        const project = currentProjectPath
        const execute = () => handler(event, ...args)
        const result = await (projectTransitionChannels.has(channel)
          ? runProjectTransition(execute)
          : execute())
        if (project && backupChangeSucceeded(channel, result)) SyncManager.markDirty(project)
        if (result?.committed && project === currentProjectPath)
          broadcastUpdate('project:updated', currentManifest.tree)
        return result
      } catch (err) {
        console.error(
          `[Main Process IPC Error] Error in handler for channel "${channel}":`,
          err.stack || err
        )
        throw err
      }
    })
  }

  // ============================================
  // PROJECT HANDLERS
  // ============================================

  // Get recent projects
  safeHandle('project:getRecent', async () => {
    return getRecentProjects()
  })

  // Session Handlers
  safeHandle('session:save', async (event, { data, projectPath }) => {
    if (projectPath && projectPath !== currentProjectPath) return false
    if (!currentProjectPath) return false
    return await saveSessionState(currentProjectPath, data)
  })
  safeHandle('session:get', async (_event, { projectPath } = {}) => {
    if (projectPath && projectPath !== currentProjectPath) return null
    if (!currentProjectPath) return null
    return await getSessionState(currentProjectPath)
  })

  // Writing Stats Handlers
  safeHandle('stats:record', async (event, { wordsDelta, minutesDelta, fileId, fileName }) => {
    if (!currentProjectPath) return false
    return await recordDailyStats(currentProjectPath, wordsDelta, minutesDelta, fileId, fileName)
  })
  safeHandle('stats:get', async () => {
    if (!currentProjectPath) return null
    return await getWritingStats(currentProjectPath)
  })
  safeHandle('stats:incrementSession', async () => {
    if (!currentProjectPath) return
    return await incrementSessionCount(currentProjectPath)
  })
  safeHandle('stats:clear', async () => {
    if (!currentProjectPath) return
    return await clearWritingStats(currentProjectPath)
  })

  // Create new project
  safeHandle('project:create', async (event, { path, name }) => {
    const result = fileManager.createProject(path, name)
    if (result.success) {
      if (currentProjectPath) {
        projectAITasks.cancel(currentProjectPath)
        StoryBrainManager.close(currentProjectPath)
      }
      currentProjectPath = result.path
      currentManifest = result.manifest
      addRecentProject(result.manifest.name, result.path)
      if (!startWatcher(result.path, onWatcherUpdate))
        result.warning = [
          result.warning,
          'External file monitoring could not start. Reopen this project to retry.'
        ]
          .filter(Boolean)
          .join(' ')
      await loadCustomWords() // Load custom dictionary for this project
      SyncManager.setCurrentProject(result.path)
    }
    return result
  })

  // Open existing project
  safeHandle('project:open', async (event, { path }) => {
    const result = fileManager.openProject(path)
    if (result.success) {
      if (currentProjectPath) {
        projectAITasks.cancel(currentProjectPath)
        StoryBrainManager.close(currentProjectPath)
      }
      storyRules.recoverRuleCommit(path)
      currentProjectPath = path
      currentManifest = result.manifest
      try {
        importProjectChats(path, result.manifest.id)
      } catch (error) {
        console.error('[Project] Conversation restore failed:', error.message)
      }
      addRecentProject(result.manifest.name, path)
      if (!startWatcher(path, onWatcherUpdate))
        result.warning = [
          result.warning,
          'External file monitoring could not start. Reopen this project to retry.'
        ]
          .filter(Boolean)
          .join(' ')
      await loadCustomWords() // Load custom dictionary for this project
      SyncManager.setCurrentProject(path)
    }
    return result
  })

  // Save project manifest
  safeHandle('project:updateAISettings', async (_event, { projectId, settings }) => {
    if (!currentProjectPath || !currentManifest || currentManifest.id !== projectId)
      throw new Error('Project changed; reopen its AI settings')
    const updated = { ...currentManifest, aiSettings: validateProjectAISettings(settings) }
    const result = await fileManager.saveProject(currentProjectPath, updated)
    if (result.success) {
      currentManifest = updated
      if (updated.aiSettings.paused) projectAITasks.cancel(currentProjectPath)
    }
    return { ...result, settings: result.success ? updated.aiSettings : undefined }
  })

  safeHandle('project:save', async () => {
    if (!currentProjectPath || !currentManifest) {
      return {
        success: false,
        error: 'No project loaded'
      }
    }
    return fileManager.saveProject(currentProjectPath, currentManifest)
  })

  // Close project
  safeHandle('project:close', async () => {
    if (currentProjectPath) {
      projectAITasks.cancel(currentProjectPath)
      StoryBrainManager.close(currentProjectPath)
    }
    currentProjectPath = null
    currentManifest = null
    stopWatcher()
    SyncManager.setCurrentProject(null)
    try {
      await snapshotManager.clearCache()
    } catch (e) {
      console.error('[Main] Failed to clear snapshot cache on close:', e)
    }
    if (global.gc) {
      try {
        global.gc()
      } catch {
        /* Optional operation; failure leaves the current state unchanged. */
      }
    }
    return {
      success: true
    }
  })

  // Show folder picker dialog
  safeHandle('dialog:showOpenFolder', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory', 'createDirectory']
    })
    return result.canceled ? null : result.filePaths[0]
  })

  // Show save folder dialog (for new project)
  safeHandle('dialog:showSaveFolder', async (event, { defaultName }) => {
    const result = await dialog.showOpenDialog({
      title: `Select Location for Project "${defaultName || 'My Project'}"`,
      buttonLabel: 'Select Folder',
      properties: ['openDirectory', 'createDirectory']
    })
    return result.canceled || !result.filePaths || result.filePaths.length === 0
      ? null
      : result.filePaths[0]
  })

  // Remove from recent projects
  safeHandle('project:removeRecent', async (event, { path }) => {
    return removeRecentProject(path)
  })

  // Search Project
  safeHandle('project:search', async (_event, { query, projectPath, withCoverage = false }) => {
    const active = currentProjectPath
    if (!active || (projectPath && projectPath !== active))
      return withCoverage
        ? {
            results: [],
            coverage: {
              complete: false,
              searched: 0,
              unavailable: [],
              error: 'Project changed; retry the search.'
            }
          }
        : []
    const response = await searchProjectFiles({
      projectPath: active,
      tree: currentManifest?.tree,
      query,
      read: fileManager.readFile
    })
    return withCoverage ? response : response.results
  })

  // ============================================
  // FILE HANDLERS
  // ============================================

  // Create file
  safeHandle('file:create', async (event, { parentId, name }) => {
    if (!currentProjectPath || !currentManifest) {
      return {
        success: false,
        error: 'No project loaded'
      }
    }
    return fileManager.createFile(currentProjectPath, currentManifest, parentId, name)
  })

  // Create note
  safeHandle('note:create', async (event, { parentId, name, priority }) => {
    if (!currentProjectPath || !currentManifest) {
      return {
        success: false,
        error: 'No project loaded'
      }
    }
    return fileManager.createNote(currentProjectPath, currentManifest, parentId, name, priority)
  })

  // Create folder
  safeHandle('folder:create', async (event, { parentId, name, icon }) => {
    if (!currentProjectPath || !currentManifest) {
      return {
        success: false,
        error: 'No project loaded'
      }
    }
    return fileManager.createFolder(currentProjectPath, currentManifest, parentId, name, icon)
  })

  // Read file content
  safeHandle('file:read', async (event, { itemId, projectId }) => {
    if (!currentProjectPath || !currentManifest) {
      return {
        success: false,
        error: 'No project loaded'
      }
    }
    const item = currentManifest.tree[itemId]
    if (!item) {
      return {
        success: false,
        error: 'Item not found'
      }
    }
    const result = await manuscriptWriter.read(itemId, projectId)
    return result.success
      ? {
          ...result,
          plainText: extractPlainText(result.content).trim(),
          sourceHash: chapterSourceHash(result.content)
        }
      : result
  })

  // Write file content
  safeHandle('file:write', async (event, { fileId, content, options }) => {
    if (!currentProjectPath || !currentManifest) {
      return {
        success: false,
        error: 'No project loaded'
      }
    }
    const item = currentManifest.tree[fileId]
    if (!item)
      return {
        success: false,
        error: 'File item not found'
      }
    return manuscriptWriter.write(fileId, content, options)
  })

  safeHandle('file:replace', async (_event, { fileId, content, options }) =>
    manuscriptWriter.replace(fileId, content, options)
  )

  // Get file stats (word counts)
  safeHandle('file:keepWord', async (_event, { fileId, hash }) => {
    const item = currentManifest?.tree[fileId]
    if (!item || !item.filePath?.endsWith('.docx'))
      throw new Error('Select an existing Word chapter')
    acknowledgeWordCopy(currentProjectPath, item, hash)
    return { success: true }
  })
  safeHandle('file:importWord', async (_event, { fileId, hash }) => {
    const project = currentProjectPath,
      manifest = currentManifest,
      item = manifest?.tree[fileId]
    if (!item || !item.filePath?.endsWith('.docx'))
      throw new Error('Select an existing Word chapter')
    const content = readFileSync(resolveWithin(project, item.filePath))
    if (createHash('sha256').update(content).digest('hex') !== hash)
      throw new Error('The Word copy changed again. Reload it before importing.')
    const html = await docxToHtml(content)
    if (currentProjectPath !== project || currentManifest !== manifest)
      throw new Error('Project changed during Word import')
    let name = `${item.name} (Word import)`,
      suffix = 1
    const parent = fileManager.getParentId(manifest, fileId)
    while (fileManager.hasSiblingWithName(manifest, parent, name))
      name = `${item.name} (Word import ${++suffix})`
    const result = await fileManager.createFile(project, manifest, parent, name, {
      content: html,
      guard: () => {
        if (currentProjectPath !== project || currentManifest !== manifest)
          throw new Error('Project changed during Word import')
      }
    })
    if (result.success) {
      try {
        acknowledgeWordCopy(project, item, hash)
      } catch (error) {
        result.warning = `Word chapter imported. The original still needs review: ${error.message}`
      }
    }
    return result
  })
  safeHandle('file:getStats', async (event, { fileIds }) => {
    console.log(fileIds)
    if (!currentProjectPath || !currentManifest) {
      return {
        success: false,
        error: 'No project loaded'
      }
    }
    return fileManager.getFileStats(currentProjectPath, currentManifest, fileIds)
  })

  // Delete item
  safeHandle('item:delete', async (event, { itemId }) => {
    if (!currentProjectPath || !currentManifest) {
      return {
        success: false,
        error: 'No project loaded'
      }
    }
    const result = await fileManager.deleteItem(currentProjectPath, currentManifest, itemId)
    if (result.success) {
      try {
        await snapshotManager.clearCache(itemId)
      } catch {
        /* Optional operation; failure leaves the current state unchanged. */
      }
    }
    return result
  })

  // Rename item
  safeHandle('item:rename', async (event, { itemId, newName }) => {
    if (!currentProjectPath || !currentManifest) {
      return {
        success: false,
        error: 'No project loaded'
      }
    }
    return fileManager.renameItem(currentProjectPath, currentManifest, itemId, newName)
  })

  // Move item
  safeHandle('item:move', async (event, { itemId, newParentId, newIndex }) => {
    if (!currentProjectPath || !currentManifest) {
      return {
        success: false,
        error: 'No project loaded'
      }
    }
    return fileManager.moveItem(currentProjectPath, currentManifest, itemId, newParentId, newIndex)
  })

  // Update item priority
  safeHandle('item:updatePriority', async (event, { itemId, priority }) => {
    if (!currentProjectPath || !currentManifest) {
      return {
        success: false,
        error: 'No project loaded'
      }
    }
    return fileManager.updateItemPriority(currentProjectPath, currentManifest, itemId, priority)
  })

  // Get current manifest (for syncing)
  safeHandle('project:getManifest', async () => {
    return {
      success: !!currentManifest,
      manifest: currentManifest,
      path: currentProjectPath
    }
  })

  // Update manifest tree from renderer
  safeHandle('project:updateTree', async (event, { tree }) => {
    if (!currentProjectPath || !currentManifest) {
      return {
        success: false,
        error: 'No project loaded'
      }
    }
    return fileManager.updateTree(currentProjectPath, currentManifest, tree)
  })

  // ============================================
  // SNAPSHOT HANDLERS
  // ============================================

  // Note: snapshotManager imported at top level

  safeHandle('snapshot:saveDiff', async (event, { fileId, content }) => {
    if (typeof fileId !== 'string' || !currentManifest?.tree?.[fileId] || /[\\/\0]/.test(fileId))
      throw new Error('Invalid document identifier')
    if (!currentProjectPath)
      return {
        success: false,
        error: 'No project'
      }
    return snapshotManager.saveDiff(currentProjectPath, fileId, content)
  })
  safeHandle('snapshot:list', async (event, { fileId }) => {
    if (typeof fileId !== 'string' || !currentManifest?.tree?.[fileId] || /[\\/\0]/.test(fileId))
      throw new Error('Invalid document identifier')
    if (!currentProjectPath) return []
    return snapshotManager.getSnapshots(currentProjectPath, fileId)
  })
  safeHandle('snapshot:create', async (event, { fileId, content, label, isManual }) => {
    if (typeof fileId !== 'string' || !currentManifest?.tree?.[fileId] || /[\\/\0]/.test(fileId))
      throw new Error('Invalid document identifier')
    if (!currentProjectPath)
      return {
        success: false,
        error: 'No project loaded'
      }
    return snapshotManager.createSnapshot(
      currentProjectPath,
      fileId,
      content,
      label,
      isManual || false
    )
  })
  safeHandle('snapshot:get', async (event, { fileId, snapshotId }) => {
    if (typeof fileId !== 'string' || !currentManifest?.tree?.[fileId] || /[\\/\0]/.test(fileId))
      throw new Error('Invalid document identifier')
    if (!currentProjectPath)
      return {
        success: false,
        error: 'No project loaded'
      }
    return snapshotManager.getSnapshotContent(currentProjectPath, fileId, snapshotId)
  })
  safeHandle('snapshot:prune', async (event, { fileId }) => {
    if (typeof fileId !== 'string' || !currentManifest?.tree?.[fileId] || /[\\/\0]/.test(fileId))
      throw new Error('Invalid document identifier')
    if (!currentProjectPath)
      return {
        success: false,
        error: 'No project loaded'
      }
    return snapshotManager.pruneDuplicates(currentProjectPath, fileId)
  })

  // ============================================
  // SPELLCHECK HANDLERS
  // ============================================
  safeHandle('spellcheck:replace', (event, { word }) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (win) {
      win.webContents.replaceMisspelling(word)
    }
  })
  safeHandle('spellcheck:add', (event, { word }) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (win) {
      win.webContents.session.addWordToSpellCheckerDictionary(word)
    }
  })
  safeHandle('spellcheck:getCustomWords', async (event) => {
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
  safeHandle('spell:checkParagraph', async (event, { text }) => {
    if (!spellDictionary || !text) return []
    return new Promise((resolve) => {
      const errors = []
      // Match words (including contractions like "don't")
      const wordRegex = /[a-zA-Z]+(?:['’][a-zA-Z]+)?/g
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
          const normalizedWord = word.replace(/’/g, "'")
          if (shouldIgnoreWord(normalizedWord)) continue
          // Skip words in custom dictionary
          if (customWords.has(normalizedWord.toLowerCase())) continue

          // Check if misspelled
          if (!spellDictionary.correct(normalizedWord)) {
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

  // Batch check list of unique words (non-blocking, chunked)
  // Returns: string[] (list of misspelled words)
  safeHandle('spell:checkWords', async (event, { words }) => {
    if (!spellDictionary || !words || words.length === 0) return []
    return new Promise((resolve) => {
      const misspelled = []
      let index = 0
      const processChunk = () => {
        const startTime = Date.now()
        // Process for max 8ms then yield to keep Electron responsive
        while (index < words.length) {
          const word = words[index++]
          if (word.length < 2) continue
          if (word === word.toUpperCase() && word.length <= 4) continue
          const normalizedWord = word.replace(/’/g, "'")
          if (shouldIgnoreWord(normalizedWord)) continue
          if (customWords.has(normalizedWord.toLowerCase())) continue
          if (!spellDictionary.correct(normalizedWord)) {
            misspelled.push(word)
          }
          if (Date.now() - startTime > 8) {
            setImmediate(processChunk)
            return
          }
        }
        resolve(misspelled)
      }
      processChunk()
    })
  })

  // Get suggestions for a single word (lazy-loaded on click)
  safeHandle('spell:getSuggestions', async (event, { word }) => {
    if (!spellDictionary || !word) return []
    const normalizedWord = word.replace(/’/g, "'")
    return spellDictionary.suggest(normalizedWord).slice(0, 5)
  })

  // Add word to custom dictionary
  safeHandle('spell:addWord', async (event, { word }) => {
    if (!word)
      return {
        success: false,
        error: 'No word provided'
      }
    try {
      // Add to our custom word list and persist
      customWords.add(word.toLowerCase())
      await saveCustomWords()

      // Also add to Electron's session dictionary for good measure
      const win = BrowserWindow.fromWebContents(event.sender)
      if (win) {
        win.webContents.session.addWordToSpellCheckerDictionary(word)
      }
      return {
        success: true
      }
    } catch (err) {
      console.error('[Spell] Failed to add word:', err)
      return {
        success: false,
        error: err.message
      }
    }
  })
  safeHandle('debug:log', (event, message) => {
    console.log(message)
  })

  // AI Chat Handlers
  safeHandle('bible:readBackup', async () => {
    if (!currentProjectPath) return null
    const file = join(currentProjectPath, '.ai', 'bible.json')
    if (!existsSync(file)) return null
    const backup = JSON.parse(readFileSync(file, 'utf8'))
    if (
      backup.projectId !== currentManifest.id ||
      backup.ownerId !== SyncManager.userParams?.userId
    )
      return null
    return backup.bible
  })
  safeHandle('chat:saveSession', async (event, { session }) => {
    if (!session) return false
    if (!currentProjectPath || (session.project_id && session.project_id !== currentProjectPath)) {
      console.warn('[Main] chat:saveSession: Project is no longer active, skipping save')
      return false
    }
    if (session.useCrossChatMemory === false)
      projectMemory.excludeSessionMemory(session.project_id, session.id)
    return saveChatSession(session)
  })
  safeHandle('chat:getSessions', async (event, { projectId } = {}) => {
    return getChatSessions(projectId)
  })
  safeHandle('chat:deleteSession', async (event, { sessionId }) => {
    assertProject(currentProjectPath)
    if (!getChatSessions(currentProjectPath)[sessionId])
      throw new Error('Conversation does not belong to the active project')
    projectMemory.removeSessionMemory(currentProjectPath, sessionId)
    return deleteChatSession(sessionId)
  })
  safeHandle('memory:read', async (_event, { projectId }) => {
    assertProject(projectId)
    return {
      ...projectMemory.readProjectMemory(projectId),
      authorPreferences: getAuthorPreferences(SyncManager.userParams?.userId)
    }
  })
  safeHandle('memory:update', async (_event, { projectId, entry }) => {
    assertProject(projectId)
    if (entry.global) {
      if (
        !['preference', 'style'].includes(entry.kind) ||
        typeof entry.text !== 'string' ||
        !entry.text.trim() ||
        entry.text.length > 4000
      )
        throw new Error('Only writing preferences can apply across books')
      return saveAuthorPreference(SyncManager.userParams?.userId, {
        id: entry.id || 'author:' + randomUUID(),
        kind: entry.kind,
        text: entry.text.trim(),
        status: 'approved',
        global: true,
        source: { type: 'author' },
        updatedAt: Date.now()
      })
    }
    return projectMemory.updateMemoryEntry(projectId, entry)
  })
  safeHandle('memory:forget', async (_event, { projectId, id }) => {
    assertProject(projectId)
    if (id.startsWith('author:')) return forgetAuthorPreference(SyncManager.userParams?.userId, id)
    projectMemory.forgetMemory(projectId, id)
  })
  safeHandle('memory:extract', async (_event, { projectId, sessionId, turnIndex, entries }) => {
    assertProject(projectId)
    const session = getChatSessions(projectId)[sessionId]
    if (!session || session.useCrossChatMemory === false) return []
    return projectMemory.applyExtractedMemory(projectId, entries, session, turnIndex)
  })
  safeHandle('memory:outline', async (_event, { projectId, outline, approve }) => {
    assertProject(projectId)
    return approve
      ? projectMemory.approveOutline(projectId, outline.id, outline.version)
      : projectMemory.saveOutline(projectId, outline)
  })
  safeHandle('memory:style', async (_event, { projectId, style }) => {
    assertProject(projectId)
    return projectMemory.saveStyle(projectId, style)
  })
  safeHandle(
    'memory:writingContext',
    async (_event, { projectId, chapterIndex, writing, scope }) => {
      assertProject(projectId)
      return writingStyleContext({
        project: projectId,
        tree: currentManifest.tree,
        readFile: (file) => fileManager.readFile(projectId, file),
        chapterIndex,
        writing,
        scope
      })
    }
  )
  safeHandle('memory:tool', async (_event, { projectId, tool, scope }) => {
    assertProject(projectId)
    if (!sourcePolicy.toolAllowed(tool.name, sourcePolicy.permissions(scope)))
      return { unavailable: 'This context source is disabled by the session settings.' }
    if (tool.name === 'search_story_rules') {
      const bible = await currentCanon(projectId)
      const registry = storyRules.readRules(projectId, currentManifest.id)
      if (registry.enabled && registry.canonRevision !== bible._revision)
        storyRules.saveRules(
          projectId,
          { ...registry, canonRevision: bible._revision, coverage: {} },
          registry.revision
        )
    }
    const manifestId = currentManifest.id
    const retrievalFiles = [
      'search_manuscript',
      'read_manuscript_passage',
      'read_context_source',
      'get_story_state'
    ].includes(tool.name)
      ? getOrderedManuscriptFiles(currentManifest.tree).filter(
          (_, index) => scope?.chapterIndex == null || index <= scope.chapterIndex
        )
      : null
    const retrievalBasis = retrievalFiles ? manuscriptStorageBasis(projectId, retrievalFiles) : null
    const result = await executeContextTool({
      project: projectId,
      tree: currentManifest.tree,
      sessions: sourcePolicy.permissions(scope).previousChats ? getChatSessions(projectId) : {},
      readFile: (file) => fileManager.readFile(projectId, file),
      brain: StoryBrainManager,
      tool,
      scope,
      projectId: manifestId,
      getAnalysisBasis: async () => {
        const basis = await currentAnalysisBasis(projectId)
        if (
          scope?.expectedCanonRevision != null &&
          scope.expectedCanonRevision !== basis.canonRevision
        )
          throw new Error(
            'Canon changed during this AI request. Retry with current approved context.'
          )
        return basis
      },
      authorPreferences: sourcePolicy.permissions(scope).projectMemory
        ? getAuthorPreferences(SyncManager.userParams?.userId)
        : []
    })
    assertProject(projectId)
    if (currentManifest.id !== manifestId)
      throw new Error('Project changed during context retrieval')
    if (
      retrievalBasis &&
      retrievalBasis !==
        manuscriptStorageBasis(
          projectId,
          getOrderedManuscriptFiles(currentManifest.tree).filter(
            (_, index) => scope?.chapterIndex == null || index <= scope.chapterIndex
          )
        )
    )
      return {
        unavailable: 'Manuscript changed during retrieval. Retry to inspect the current sources.',
        freshness: { status: 'stale' }
      }
    return result
  })
  safeHandle('memory:prepareIndex', async (_event, { projectId, model }) => {
    assertProject(projectId)
    const records = await searchDocuments({
      project: projectId,
      tree: currentManifest.tree,
      sessions: getChatSessions(projectId),
      readFile: (file) => fileManager.readFile(projectId, file)
    })
    return prepareIndex(projectId, records, model)
  })
  safeHandle('memory:saveVectors', async (_event, { projectId, model, entries }) => {
    assertProject(projectId)
    saveVectors(projectId, model, entries)
  })
  safeHandle(
    'chat:saveSnapshot',
    async (event, { sessionId, chunkIndex, turnsCovered, snapshot }) => {
      return saveSnapshot(sessionId, chunkIndex, turnsCovered, snapshot)
    }
  )
  safeHandle('chat:getSnapshots', async (event, { sessionId }) => {
    return getSnapshots(sessionId)
  })
  safeHandle('rules:read', async (_event, { projectId }) => {
    assertProject(projectId)
    const staged = [...analysisJobs.values()].some((job) => job.stage === projectId)
    if (staged) return storyRules.readRules(projectId, currentManifest.id)
    return currentRuleRegistry(projectId)
  })
  safeHandle('rules:index', async (_event, { projectId, chapterIndex }) => {
    if (projectId !== currentProjectPath) throw new Error('Use the active project')
    const registry = await currentRuleRegistry(projectId)
    const rules = registry.enabled
      ? rulePolicy.activeRules(registry, Number.isInteger(chapterIndex) ? chapterIndex : Infinity)
      : []
    return {
      enabled: registry.enabled,
      count: rules.length,
      pendingCount: registry.enabled
        ? registry.proposals.filter((proposal) =>
            ['pending', 'unevaluated', 'invalid'].includes(proposal.status)
          ).length
        : 0,
      revision: registry.revision,
      setupComplete: registry.setupComplete,
      canonRevision: registry.canonRevision,
      previews: rules.slice(0, 8).map((rule) => ({
        id: rule.id,
        category: rule.category,
        preview: rule.statement.slice(0, 100)
      })),
      note: 'Partial index of accepted constraints. Retrieve complete statements and conditions with search_story_rules before drafting or checking continuity.'
    }
  })
  safeHandle('rules:decide', async (_event, { projectId, expectedRevision, action }) => {
    if (projectId !== currentProjectPath)
      throw new Error('Rule decisions require the active project')
    assertProject(projectId)
    if (action.type === 'settings' && action.enabled === true) {
      const before = storyRules.readRules(projectId, currentManifest.id)
      if (before.revision !== expectedRevision)
        throw new Error('Rules changed. Reload before saving.')
      const state = await StoryBrainManager.getState(projectId)
      assertProject(projectId)
      const migrated = storyRules.migrateLegacyRules(
        projectId,
        state.masterFile,
        currentManifest.id
      )
      expectedRevision = migrated.revision
    }
    if (action.type === 'recover') {
      return storyRules.restoreRuleSnapshot(projectId, currentManifest.id)
    }
    if (action.type === 'approve') {
      const bible = await currentCanon(projectId)
      const registry = storyRules.refreshRuleSources(
        projectId,
        await currentRuleSources(projectId),
        currentManifest.id
      )
      if (registry.revision !== expectedRevision)
        throw new Error(
          'Rules or manuscript sources changed. Reload and re-evaluate before approving.'
        )
      const proposal = registry.proposals.find((p) => p.id === action.proposalId)
      if (proposal?.evaluatedCanonRevision !== bible._revision)
        throw new Error(
          'Canon changed or this proposal has not been compared. Re-evaluate before approving.'
        )
      if (proposal.evidence.some((e) => registry.sources[e.chapterId]?.hash !== e.sourceHash))
        throw new Error('A supporting passage changed. Re-evaluate this proposal before approving.')
    }
    return storyRules.decideRule(projectId, expectedRevision, action)
  })
  safeHandle('project:aiTasks', async (_event, { projectId }) => {
    assertProject(projectId)
    return projectAITasks.list(projectId)
  })
  safeHandle('rules:cancel', async (_event, { projectId, requestId }) => {
    assertProject(projectId)
    projectAITasks.cancelRequest(projectId, requestId)
    return { success: true }
  })
  safeHandle(
    'rules:propose',
    async (_event, { projectId, expectedRevision, candidate, requestId, replaces }) => {
      assertProject(projectId)
      if (projectId !== currentProjectPath) throw new Error('Use the active project')
      const task = projectAITasks.begin(projectId, currentManifest, requestId)
      try {
        const current = storyRules.readRules(projectId, currentManifest.id)
        if (current.revision !== expectedRevision)
          throw new Error('Rules changed. Reload before saving.')
        const bible = await currentCanon(projectId)
        const state = await StoryBrainManager.getState(projectId)
        task.signal.throwIfAborted()
        const response = await R2SyncService._apiRequest(
          'POST',
          '/api/rules/evaluate',
          {
            project_id: currentManifest.id,
            expectedCanonRevision: bible._revision,
            registry: { ...current, history: [], operations: [], coverage: {}, canonRules: [] },
            candidates: [candidate],
            observations: [{ ...state.masterFile, lore_rules: undefined, power_systems: undefined }]
          },
          { signal: task.signal, timeoutMs: 300000, requestId: task.id }
        )
        task.signal.throwIfAborted()
        assertProject(projectId)
        if (currentManifest.aiSettings?.paused) throw new Error('Project AI is paused')
        const next = applyEditedRule(current, response.evaluation, candidate, replaces)
        return storyRules.saveRules(projectId, next, expectedRevision)
      } finally {
        task.finish()
      }
    }
  )
  safeHandle('rules:cache', async (_event, { projectId, chapterId, sourceHash, cache }) => {
    const job = [...analysisJobs.values()].find((job) => job.stage === projectId)
    if (!job || job.project !== currentProjectPath) throw new Error('Unknown analysis stage')
    const file = getOrderedManuscriptFiles(currentManifest.tree).find(
      (file) => file.id === chapterId
    )
    if (!file) throw new Error('Unknown manuscript chapter')
    const result = await fileManager.readFile(job.project, file)
    if (!result.success || chapterSourceHash(result.content) !== sourceHash)
      throw new Error('Chapter changed during analysis')
    assertProject(projectId)
    if (cache) storyRules.saveExtractionCache(job.project, chapterId, sourceHash, cache)
    return storyRules.readExtractionCache(job.project, chapterId, sourceHash)
  })
  safeHandle('rules:stage', async (_event, { projectId, evaluation, chapterId }) => {
    const job = [...analysisJobs.values()].find((job) => job.stage === projectId)
    if (!job || job.project !== currentProjectPath) throw new Error('Unknown analysis stage')
    const chapters = getOrderedManuscriptFiles(currentManifest.tree || {})
    const index = chapters.findIndex((file) => file.id === chapterId)
    if (index < 0) throw new Error('Chapter no longer exists')
    const data = await fileManager.readFile(job.project, chapters[index])
    if (!data.success) throw new Error(data.error || 'Cannot read chapter')
    assertProject(projectId)
    if (job.canonRevision !== (await currentCanon(job.project))._revision)
      throw new Error('Canon changed during analysis')
    const source = {
      chapterId,
      chapterIndex: index,
      text: extractPlainText(data.content).trim(),
      sourceHash: chapterSourceHash(data.content)
    }
    if (evaluation.sourceHash !== source.sourceHash)
      throw new Error('Chapter changed during rule evaluation')
    const registry = storyRules.readRules(projectId, currentManifest.id)
    const response = await R2SyncService._apiRequest('POST', '/api/rules/verify', {
      project_id: currentManifest.id,
      expectedCanonRevision: job.canonRevision,
      registry: { ...registry, history: [], operations: [], coverage: {}, canonRules: [] },
      evaluation,
      source
    })
    assertProject(projectId)
    if (response.evaluation.sourceHash !== source.sourceHash)
      throw new Error('Chapter changed during rule evaluation')
    return storyRules.stageRuleEvaluation(projectId, response.evaluation, source)
  })
  safeHandle(
    'consistency:beginAnalysis',
    async (event, { projectId, startIndex = 0, resume = false, setupCount = 0, requestId }) => {
      assertProject(projectId)
      if (typeof resume !== 'boolean') throw new Error('Invalid resume option')
      if (!Number.isInteger(setupCount) || setupCount < 0 || setupCount > 20)
        throw new Error('Invalid opening chapter range')
      const task = projectAITasks.begin(
        projectId,
        currentManifest,
        requestId,
        'Preparing consistency analysis'
      )
      try {
        // Read canon once. A second independent read used to fail startup even
        // after rule refresh succeeded, before extraction could generate proposals.
        const bible = await currentCanon(projectId, { signal: task.signal, requestId: task.id })
        let ruleRegistry = await currentRuleRegistry(projectId, { canon: bible })
        if (!ruleRegistry?.enabled) ruleRegistry = null
        let replayFrom = startIndex
        let resumeKey = null
        if (projectId === currentProjectPath) {
          const summaries = await StoryBrainManager.getChapterSummaries(projectId)
          const chapters = getOrderedManuscriptFiles(currentManifest?.tree || {})
          const inspected = await inspectStoryContext(
            summaries,
            chapters,
            (file) => fileManager.readFile(projectId, file),
            {
              expectedBasis: (index) =>
                analysisBasis(ruleRegistry, bible._revision, index, bible._analysisPolicy)
            }
          )
          if (inspected.coverage.firstInvalidIndex !== null)
            replayFrom = Math.min(startIndex, inspected.coverage.firstInvalidIndex)
          if (ruleRegistry) {
            const coverage = storyRules.ruleCoverage(ruleRegistry, chapters, bible._revision)
            if (coverage.firstInvalidIndex !== null)
              replayFrom = Math.min(replayFrom, coverage.firstInvalidIndex)
          }
        }
        if (resume) {
          if (projectId !== currentProjectPath)
            throw new Error('Context builds require the current project')
          const sources = []
          for (const file of getOrderedManuscriptFiles(currentManifest?.tree || {})) {
            const result = await fileManager.readFile(projectId, file)
            if (!result.success) throw new Error(result.error || 'Unreadable chapter')
            sources.push([file.id, file.name, chapterSourceHash(result.content)])
          }
          resumeKey = createHash('sha256')
            .update(
              JSON.stringify([
                rulePolicy.EXTRACTION_VERSION,
                bible._analysisPolicy,
                currentManifest.id,
                sources
              ])
            )
            .digest('hex')
        }
        task.signal.throwIfAborted()
        const job = await beginAnalysisJob(
          analysisJobs,
          StoryBrainManager,
          projectId,
          setupCount ? 0 : replayFrom,
          { resumeKey, ruleRegistry, setupCount, canonRevision: bible._revision }
        )
        if (task.signal.aborted) {
          await finishAnalysisJob(
            analysisJobs,
            StoryBrainManager,
            job.id,
            false,
            assertProject,
            pruneAnalysisBackups
          )
          task.signal.throwIfAborted()
        }
        return { ...job, manifestId: currentManifest.id }
      } finally {
        task.finish()
      }
    }
  )
  safeHandle(
    'consistency:finishAnalysis',
    async (event, { jobId, commit, keepProgress = false }) => {
      if (typeof commit !== 'boolean' || typeof keepProgress !== 'boolean')
        throw new Error('Invalid analysis commit option')
      let publicationBasis = null
      if (commit) {
        const job = analysisJobs.get(jobId)
        if (!job) throw new Error('Unknown analysis job')
        assertProject(job.project)
        publicationBasis = manuscriptStorageBasis(
          job.project,
          getOrderedManuscriptFiles(currentManifest.tree).slice(0, job.setupCount || undefined)
        )
        const checked = await inspectStoryContext(
          await StoryBrainManager.getChapterSummaries(job.stage),
          getOrderedManuscriptFiles(currentManifest.tree).slice(0, job.setupCount || undefined),
          (file) => fileManager.readFile(job.project, file)
        )
        const bible = await currentCanon(job.project)
        if (bible._revision !== job.canonRevision)
          throw new Error('Canon changed during analysis. Retry with the current Story Bible.')
        if (!checked.coverage.complete)
          throw new Error(
            'Manuscript changed during context refresh. The previous context is preserved; retry to refresh current chapters.'
          )
      }
      const finishing = analysisJobs.get(jobId)
      const verifyPublication = (project) => {
        assertProject(project)
        if (
          publicationBasis &&
          publicationBasis !==
            manuscriptStorageBasis(
              project,
              getOrderedManuscriptFiles(currentManifest.tree).slice(
                0,
                finishing?.setupCount || undefined
              )
            )
        )
          throw new Error(
            'Manuscript changed before publication. The previous analysis is preserved; retry.'
          )
      }
      if (commit && finishing?.setupCount) {
        verifyPublication(finishing.project)
        const registry = storyRules.readRules(finishing.stage)
        storyRules.saveRules(finishing.project, registry, finishing.ruleRevision)
        await finishAnalysisJob(
          analysisJobs,
          StoryBrainManager,
          jobId,
          false,
          assertProject,
          pruneAnalysisBackups
        )
        return { success: true, rules: true }
      }
      return finishAnalysisJob(
        analysisJobs,
        StoryBrainManager,
        jobId,
        commit,
        verifyPublication,
        pruneAnalysisBackups,
        { keepProgress }
      )
    }
  )

  // Consistency SQLite Story Brain Handlers
  safeHandle('consistency:wipe', async (event, { projectId }) => {
    assertProject(projectId)
    return await StoryBrainManager.wipe(projectId)
  })
  safeHandle('consistency:readState', async (event, { projectId, chapterIndex }) => {
    assertProject(projectId)
    let state
    if (projectId === currentProjectPath) {
      const files = getOrderedManuscriptFiles(currentManifest.tree)
      const requested = Number.isInteger(chapterIndex) ? chapterIndex : files.length - 1
      if (requested < 0 || requested >= files.length)
        return {
          masterFile: null,
          entityLedger: {},
          contradictionsLog: [],
          unavailable: 'Chapter boundary is unavailable.'
        }
      const evidence = await loadStoryEvidence({
        project: projectId,
        files: files.slice(0, requested + 1),
        brain: StoryBrainManager,
        readFile: (file) => fileManager.readFile(projectId, file),
        getAnalysisBasis: () => currentAnalysisBasis(projectId),
        chapterIndex: requested
      })
      state = evidence.state || {
        masterFile: null,
        entityLedger: {},
        contradictionsLog: [],
        unavailable: evidence.stateUnavailable
      }
    } else state = await StoryBrainManager.getState(projectId, chapterIndex)
    if (!state.masterFile) return state
    const registry =
      projectId === currentProjectPath
        ? await currentRuleRegistry(projectId)
        : storyRules.readRules(projectId, currentManifest.id)
    if (registry.enabled) {
      state.masterFile.lore_rules = rulePolicy.projection(registry, chapterIndex ?? Infinity)
      delete state.masterFile.power_systems
      state.entityLedger = Object.fromEntries(
        Object.entries(state.entityLedger).filter(([, e]) => e.type !== 'lore_rules')
      )
      state.contradictionsLog = storyRules.currentRuleFindings(
        registry,
        state.contradictionsLog,
        chapterIndex ?? Infinity
      )
    }
    return state
  })
  safeHandle(
    'consistency:readEvidence',
    async (_event, { projectId, chapterIndex, draft = '' }) => {
      assertProject(projectId)
      if (!Number.isSafeInteger(chapterIndex) || chapterIndex < 0)
        throw new Error('Invalid evidence boundary')
      if (typeof draft !== 'string' || draft.length > 100000)
        throw new Error('Invalid continuity draft')
      const files = getOrderedManuscriptFiles(currentManifest.tree).slice(0, chapterIndex + 1)
      if (files.length !== chapterIndex + 1)
        return { sources: [], status: 'unavailable', complete: false }
      const job = [...analysisJobs.values()].find((item) => item.stage === projectId)
      const sourceProject = job?.project || projectId
      const manifestId = currentManifest.id
      const sourceBasis = manuscriptStorageBasis(sourceProject, files)
      const result = await collectContinuityEvidence({
        project: projectId,
        files,
        chapterIndex,
        draft,
        brain: StoryBrainManager,
        readFile: (file) => fileManager.readFile(sourceProject, file),
        getAnalysisBasis: () => currentAnalysisBasis(projectId)
      })
      assertProject(projectId)
      if (
        currentManifest.id !== manifestId ||
        manuscriptStorageBasis(sourceProject, files) !== sourceBasis
      )
        return {
          sources: [],
          status: 'unavailable',
          complete: false,
          reason: 'Manuscript changed during evidence lookup.'
        }
      return result
    }
  )
  safeHandle('consistency:writeState', async (event, { projectId, state }) => {
    assertProject(projectId)
    const registry = storyRules.readRules(projectId, currentManifest.id)
    if (registry.enabled) {
      state.masterFile.lore_rules = rulePolicy.projection(
        registry,
        state.chapterInfo?.chapterIndex ?? Infinity
      )
      delete state.masterFile.power_systems
      state.entityLedger = Object.fromEntries(
        Object.entries(state.entityLedger || {}).filter(([, e]) => e.type !== 'lore_rules')
      )
    }
    return await StoryBrainManager.commitState(projectId, state)
  })
  safeHandle('consistency:queryHistory', async (event, { projectId, entityId }) => {
    assertProject(projectId)
    return await StoryBrainManager.queryHistory(projectId, entityId)
  })
  safeHandle('consistency:queryNeedle', async (event, { projectId, entityNames }) => {
    assertProject(projectId)
    const result = await StoryBrainManager.queryDynamicNeedle(projectId, entityNames)
    if (storyRules.readRules(projectId).enabled)
      result.entities = result.entities.filter((e) => e.type !== 'lore_rules')
    return result
  })
  safeHandle('consistency:writeExtraction', async (event, { projectId, filename, content }) => {
    assertProject(projectId)
    const dir = join(projectId, '.consistency', 'extractions')
    if (
      typeof filename !== 'string' ||
      basename(filename) !== filename ||
      !filename.endsWith('.json')
    )
      throw new Error('Invalid extraction filename')
    if (!existsSync(dir)) {
      mkdirSync(dir, {
        recursive: true
      })
    }
    writeFileSync(join(dir, filename), content, 'utf-8')
    return {
      success: true
    }
  })
  safeHandle('consistency:writeReport', async (event, { projectId, report }) => {
    assertProject(projectId)
    const dir = join(projectId, '.consistency')
    if (!existsSync(dir)) {
      mkdirSync(dir, {
        recursive: true
      })
    }
    writeFileSync(join(dir, 'consistency_report.md'), report, 'utf-8')
    return {
      success: true
    }
  })
  safeHandle('consistency:readSummaries', async (event, { projectId }) => {
    assertProject(projectId)
    const summaries = await StoryBrainManager.getChapterSummaries(projectId)
    if (projectId !== currentProjectPath) return summaries
    const chapters = getOrderedManuscriptFiles(currentManifest?.tree || {})
    const manifestId = currentManifest.id
    const registry = storyRules.readRules(projectId, manifestId)
    let current = registry
    if (registry.enabled) {
      current = storyRules.refreshRuleSources(
        projectId,
        await currentRuleSources(projectId),
        manifestId
      )
    }
    // Summaries are local. A failed cloud canon read makes freshness unknown;
    // it must not turn a local read into a failed IPC call or erase saved data.
    let bible
    let dependency
    try {
      bible = await currentCanon(projectId)
    } catch (error) {
      assertProject(projectId)
      if (currentManifest.id !== manifestId) throw new Error('Project changed')
      dependency = { unavailable: error.message }
    }
    if (bible) {
      if (current.enabled && current.canonRevision !== bible._revision) {
        current = storyRules.saveRules(
          projectId,
          { ...current, canonRevision: bible._revision, coverage: {} },
          current.revision
        )
      }
      // Use the same canon snapshot for rule coverage and chapter freshness.
      dependency = {
        registry: current,
        canonRevision: bible._revision,
        policies: bible._analysisPolicy
      }
    }
    const checked = await inspectStoryContext(
      summaries,
      chapters,
      (file) => fileManager.readFile(projectId, file),
      {
        expectedBasis: (index) =>
          dependency.unavailable
            ? null
            : analysisBasis(
                dependency.registry,
                dependency.canonRevision,
                index,
                dependency.policies
              )
      }
    )
    assertProject(projectId)
    if (currentManifest.id !== manifestId) throw new Error('Project changed')
    const ruleCoverage = storyRules.ruleCoverage(current, chapters, current.canonRevision)
    return {
      ...checked,
      ...(dependency.unavailable
        ? {
            coverage: {
              ...checked.coverage,
              unavailable: true,
              basisVerified: false,
              complete: false
            }
          }
        : {}),
      ruleCoverage: dependency.unavailable
        ? { ...ruleCoverage, unavailable: true, complete: false }
        : ruleCoverage
    }
  })
  safeHandle('consistency:writeSummaries', async (event, { projectId, summaries }) => {
    assertProject(projectId)
    return await StoryBrainManager.saveChapterSummaries(projectId, summaries)
  })

  // Export Handler
  safeHandle('export:saveDocx', async (event, { fileIds, options }) => {
    try {
      if (!currentProjectPath || !currentManifest) {
        return {
          success: false,
          error: 'No project open'
        }
      }
      const exported = await collectExport({
        fileIds,
        getProject: () => ({ path: currentProjectPath, manifest: currentManifest }),
        read: manuscriptWriter.read
      })
      const filesData = exported.files

      // Generate Buffer
      const buffer = await exportFilesToDocx(filesData, options, exported.projectPath)

      // Default Filename
      const now = new Date()
      const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
      const defaultName = `${exported.projectName}_Export_${dateStr}.docx`

      // Save Dialog
      const { filePath, canceled } = await dialog.showSaveDialog({
        title: 'Export to Word',
        defaultPath: defaultName,
        filters: [
          {
            name: 'Word Document',
            extensions: ['docx']
          }
        ]
      })
      if (canceled || !filePath)
        return {
          success: false,
          canceled: true
        }

      // Write File
      writeAtomicFile(filePath, buffer)
      return {
        success: true,
        filePath
      }
    } catch (error) {
      console.error('Export failed:', error)
      return {
        success: false,
        error: error.message
      }
    }
  })

  // Export Handler (PDF)
  safeHandle('export:savePdf', async (event, { fileIds, options }) => {
    try {
      if (!currentProjectPath || !currentManifest) {
        return {
          success: false,
          error: 'No project open'
        }
      }
      const exported = await collectExport({
        fileIds,
        getProject: () => ({ path: currentProjectPath, manifest: currentManifest }),
        read: manuscriptWriter.read
      })
      const filesData = exported.files

      // Determine default filename
      let baseName = exported.projectName
      if (filesData.length === 1 && filesData[0].title) {
        baseName = filesData[0].title
      } else {
        baseName = `${exported.projectName}_Export`
      }

      // Simple sanitize for filename (remove invalid chars)
      const safeName = baseName.replace(/[<>:"/\\|?*]/g, '_')
      const now = new Date()
      const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
      const defaultName = filesData.length === 1 ? `${safeName}.pdf` : `${safeName}_${dateStr}.pdf`

      // 1. Show Save Dialog FIRST to get the user's chosen filename
      const { filePath, canceled } = await dialog.showSaveDialog({
        title: 'Export to PDF',
        defaultPath: defaultName,
        filters: [
          {
            name: 'PDF Document',
            extensions: ['pdf']
          }
        ]
      })
      if (canceled || !filePath)
        return {
          success: false,
          canceled: true
        }

      // 2. Derive Page Title from the chosen filename
      // removing usage of extension for the title
      const chosenFileName = basename(filePath, '.pdf')
      const pdfOptions = {
        ...options,
        pageTitle: chosenFileName
      }

      // 3. Generate PDF with the correct title
      const { generatePdf } = await import('./services/pdfService.js')
      const buffer = await generatePdf(filesData, pdfOptions, exported.projectPath)

      // 4. Write File
      writeAtomicFile(filePath, buffer)
      return {
        success: true,
        filePath
      }
    } catch (error) {
      console.error('PDF Export failed:', error)
      return {
        success: false,
        error: error.message
      }
    }
  })

  // ============================================
  // SCRIVENER IMPORT HANDLER
  // ============================================
  safeHandle('import:scrivener', async (event) => {
    try {
      // macOS treats .scriv as a package. Windows/Linux also allow selecting the
      // .scrivx file within it, including projects with renamed bundle folders.
      const scrivResult = await dialog.showOpenDialog({
        title: 'Select Scrivener Project (.scriv folder or .scrivx file)',
        // Windows/Linux cannot combine file and directory selection in one
        // native dialog. There users choose the .scrivx inside the project.
        properties:
          process.platform === 'darwin'
            ? ['openFile', 'openDirectory', 'treatPackageAsDirectory']
            : ['openFile'],
        filters: [{ name: 'Scrivener Project', extensions: ['scrivx', 'scriv'] }]
      })
      if (scrivResult.canceled || !scrivResult.filePaths[0]) {
        return {
          success: false,
          canceled: true
        }
      }
      const scrivPath = scrivResult.filePaths[0]

      const folderName = basename(scrivPath)

      // 2. Pick destination folder
      const projectName = folderName.replace(/\.scrivx?$/i, '')
      const destResult = await dialog.showSaveDialog({
        title: 'Choose where to save the imported project',
        defaultPath: projectName,
        properties: ['createDirectory']
      })
      if (destResult.canceled || !destResult.filePath) {
        return {
          success: false,
          canceled: true
        }
      }
      const destPath = destResult.filePath

      // 3. Run import with progress
      const win = BrowserWindow.fromWebContents(event.sender)
      const onProgress = (data) => {
        if (win && !win.isDestroyed()) {
          win.webContents.send('import:scrivener:progress', data)
        }
      }
      const result = await importScrivenerProject(scrivPath, destPath, onProgress)
      // The renderer opens this through its regular project store so the main
      // process and the visible workspace are hydrated together.
      return result
    } catch (error) {
      console.error('[IPC] Scrivener import error:', error)
      return {
        success: false,
        error: error.message
      }
    }
  })

  // ============================================
  // CHARACTER TRACKER HANDLERS
  // ============================================

  safeHandle('characters:extract', async (event, { text, docId, projectId }) => {
    try {
      if (!text || !docId || !projectId)
        return {
          success: false,
          error: 'Missing params'
        }
      const result = await processChapterMentions(text, docId, projectId)
      return {
        success: true,
        ...result
      }
    } catch (err) {
      console.error('[IPC] characters:extract error:', err)
      return {
        success: false,
        error: err.message
      }
    }
  })
  safeHandle('characters:getForProject', async (event, { projectId }) => {
    try {
      if (!projectId) return []
      return getCharactersWithMentions(projectId)
    } catch (err) {
      console.error('[IPC] characters:getForProject error:', err)
      return []
    }
  })

  // Development Database Query Runner
  safeHandle('debug:dbQuery', async (event, { sql }) => {
    if (!is.dev) throw new Error('Database debugging is disabled in production')
    try {
      return runRawQuery(sql)
    } catch (err) {
      console.error('[IPC] debug:dbQuery error:', err)
      return {
        success: false,
        error: err.message
      }
    }
  })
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
    icon,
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
  electronApp.setAppUserModelId('com.example.myzenapp')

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
        return new Response('Forbidden', {
          status: 403
        })
      }

      // Resolve absolute path
      // currentProjectPath is the anchor. decodedPath is "assets/foo.png"
      const absolutePath = resolveWithin(currentProjectPath, decodedPath)
      const fileUrl = pathToFileURL(absolutePath).href
      return net.fetch(fileUrl)
    } catch (error) {
      console.error('[Main] Media protocol error:', error)
      return new Response('Not Found', {
        status: 404
      })
    }
  })

  // 2. Run Heavy Initializations
  try {
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.webContents.send('status', 'Initializing database...')
    }
    if (!(await initDatabase())) {
      throw new Error(
        'The local database could not be opened. Existing database files have been preserved. Check the application logs before attempting recovery.'
      )
    }
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.webContents.send('status', 'Loading dictionaries...')
    }
    // Initialize spell checker dictionary (non-blocking but we trigger it)
    initSpellChecker()

    // 3. Register IPC Handlers
    registerIPCHandlers()
    console.log('[Main] Initializing SyncManager...')
    try {
      SyncManager.init()
      console.log('[Main] SyncManager initialization started')
    } catch (err) {
      console.error('[Main] SyncManager synchronous initialization failed:', err)
    }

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
    const mainWindow = windows.find((w) => w !== splashWindow)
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
    if (splashWindow && !splashWindow.isDestroyed()) splashWindow.close()
    dialog.showErrorBox('Unable to start My Zen App', error.message)
    app.quit()
    return
  }
  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })

  // Window Controls IPC
  ipcMain.on('window:minimize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (win) win.minimize()
  })
  ipcMain.on('window:maximize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (win) {
      if (win.isMaximized()) {
        win.unmaximize()
      } else {
        win.maximize()
      }
    }
  })
  ipcMain.on('window:close', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (win) win.close()
  })
})
