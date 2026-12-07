import { contextBridge, ipcRenderer, webFrame } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

// DIAGNOSTIC: Check native capability on load
setTimeout(() => {
  try {
    console.log('[Preload DIAGNOSTIC] Starting...')
    const testWord = 'heldd'
    const isMisspelled = webFrame.isWordMisspelled(testWord)
    // const suggestions = webFrame.getWordSuggestions(testWord)
    console.log(`[Preload DIAGNOSTIC] Testing '${testWord}':`)
    console.log(`- webFrame.isWordMisspelled: ${isMisspelled}`)
    // console.log(`- webFrame.getWordSuggestions: ${JSON.stringify(suggestions)}`)
  } catch (e) {
    console.error('[Preload DIAGNOSTIC] Error:', e)
  }
}, 2000)

// Load dictionary
// Load dictionary

// Custom APIs for renderer - Project and File Management
const api = {
  // Project operations
  project: {
    getRecent: () => ipcRenderer.invoke('project:getRecent'),
    create: (path, name) => ipcRenderer.invoke('project:create', { path, name }),
    open: (path) => ipcRenderer.invoke('project:open', { path }),
    save: () => ipcRenderer.invoke('project:save'),
    aiTasks: (projectId) => ipcRenderer.invoke('project:aiTasks', { projectId }),
    updateAISettings: (projectId, settings) =>
      ipcRenderer.invoke('project:updateAISettings', { projectId, settings }),
    close: () => ipcRenderer.invoke('project:close'),
    removeRecent: (path) => ipcRenderer.invoke('project:removeRecent', { path }),
    getManifest: () => ipcRenderer.invoke('project:getManifest'),
    updateTree: (tree) => ipcRenderer.invoke('project:updateTree', { tree }),
    search: ({ query, projectPath, withCoverage = false }) =>
      ipcRenderer.invoke('project:search', { query, projectPath, withCoverage })
  },

  // Dialog operations
  dialog: {
    showOpenFolder: () => ipcRenderer.invoke('dialog:showOpenFolder'),
    showSaveFolder: (defaultName) => ipcRenderer.invoke('dialog:showSaveFolder', { defaultName })
  },

  // File operations
  file: {
    keepWord: (fileId, hash) => ipcRenderer.invoke('file:keepWord', { fileId, hash }),
    importWord: (fileId, hash) => ipcRenderer.invoke('file:importWord', { fileId, hash }),
    create: (parentId, name) => ipcRenderer.invoke('file:create', { parentId, name }),
    read: (itemId, projectId) => ipcRenderer.invoke('file:read', { itemId, projectId }),
    write: (fileId, content, options) =>
      ipcRenderer.invoke('file:write', { fileId, content, options }),
    replace: (fileId, content, options) =>
      ipcRenderer.invoke('file:replace', { fileId, content, options }),
    getStats: (fileIds) => ipcRenderer.invoke('file:getStats', { fileIds })
  },

  // Note operations
  note: {
    create: (parentId, name, priority) =>
      ipcRenderer.invoke('note:create', { parentId, name, priority })
  },

  // Folder operations
  folder: {
    create: (parentId, name, icon) => ipcRenderer.invoke('folder:create', { parentId, name, icon })
  },

  // Snapshot operations
  snapshot: {
    list: (fileId) => ipcRenderer.invoke('snapshot:list', { fileId }),
    create: (fileId, content, label, isManual) =>
      ipcRenderer.invoke('snapshot:create', { fileId, content, label, isManual }),
    saveDiff: (fileId, content) => ipcRenderer.invoke('snapshot:saveDiff', { fileId, content }),
    get: (fileId, snapshotId) => ipcRenderer.invoke('snapshot:get', { fileId, snapshotId }),
    prune: (fileId) => ipcRenderer.invoke('snapshot:prune', { fileId })
  },

  // Item operations (common to files, notes, folders)
  item: {
    delete: (itemId) => ipcRenderer.invoke('item:delete', { itemId }),
    rename: (itemId, newName) => ipcRenderer.invoke('item:rename', { itemId, newName }),
    move: (itemId, newParentId, newIndex) =>
      ipcRenderer.invoke('item:move', { itemId, newParentId, newIndex }),
    updatePriority: (itemId, priority) =>
      ipcRenderer.invoke('item:updatePriority', { itemId, priority })
  },

  // Export operations
  export: {
    saveDocx: (fileIds, options) => ipcRenderer.invoke('export:saveDocx', { fileIds, options }),
    savePdf: (fileIds, options) => ipcRenderer.invoke('export:savePdf', { fileIds, options })
  },

  // Spell check operations (paragraph-level, incremental)
  spell: {
    checkParagraph: (text) => ipcRenderer.invoke('spell:checkParagraph', { text }),
    checkWords: (words) => ipcRenderer.invoke('spell:checkWords', { words }),
    getSuggestions: (word) => ipcRenderer.invoke('spell:getSuggestions', { word }),
    addWord: (word) => ipcRenderer.invoke('spell:addWord', { word })
  },

  // Session Re-entry
  session: {
    save: (data, projectPath) => ipcRenderer.invoke('session:save', { data, projectPath }),
    get: (projectPath) => ipcRenderer.invoke('session:get', { projectPath })
  },

  // Writing Stats
  stats: {
    record: (data) => ipcRenderer.invoke('stats:record', data),
    get: () => ipcRenderer.invoke('stats:get'),
    incrementSession: () => ipcRenderer.invoke('stats:incrementSession'),
    clear: () => ipcRenderer.invoke('stats:clear')
  },

  // Cloud Sync
  auth: {
    google: () => ipcRenderer.invoke('auth:google'),
    status: () => ipcRenderer.invoke('auth:status'),
    logout: () => ipcRenderer.invoke('auth:logout'),
    getToken: () => ipcRenderer.invoke('auth:getToken'),
    saveSession: (sessionData) => ipcRenderer.invoke('auth:saveSession', sessionData),
    refreshSession: () => ipcRenderer.invoke('auth:refreshSession')
  },
  sync: {
    status: () => ipcRenderer.invoke('sync:status'),
    changed: (projectPath) => ipcRenderer.invoke('sync:changed', { projectPath }),
    onStatus: (callback) => {
      const handler = (_event, status) => callback(status)
      ipcRenderer.on('sync:status', handler)
      return () => ipcRenderer.removeListener('sync:status', handler)
    },
    exportRecoveryKey: () => ipcRenderer.invoke('sync:exportRecoveryKey'),
    importRecoveryKey: () => ipcRenderer.invoke('sync:importRecoveryKey'),
    now: () => ipcRenderer.invoke('sync:now'),
    listProjects: () => ipcRenderer.invoke('sync:listProjects'),
    importProject: (projectName, destPath) =>
      ipcRenderer.invoke('sync:importProject', { projectName, destPath }),
    onImportProgress: (callback) => {
      const handler = (_event, data) => callback(data)
      ipcRenderer.on('import:progress', handler)
      return handler
    },
    offImportProgress: (handler) => {
      ipcRenderer.removeListener('import:progress', handler)
    }
  },
  // Scrivener Import
  import: {
    scrivener: () => ipcRenderer.invoke('import:scrivener'),
    onScrivenerProgress: (callback) => {
      const handler = (_event, data) => callback(data)
      ipcRenderer.on('import:scrivener:progress', handler)
      return handler
    },
    offScrivenerProgress: (handler) => {
      ipcRenderer.removeListener('import:scrivener:progress', handler)
    }
  },
  // Character Tracker
  characters: {
    extract: (text, docId, projectId) =>
      ipcRenderer.invoke('characters:extract', { text, docId, projectId }),
    getForProject: (projectId) => ipcRenderer.invoke('characters:getForProject', { projectId })
  },

  bible: { readBackup: () => ipcRenderer.invoke('bible:readBackup') },

  // AI Chat Persistence
  memory: {
    prepareIndex: (projectId, model) =>
      ipcRenderer.invoke('memory:prepareIndex', { projectId, model }),
    saveVectors: (projectId, model, entries) =>
      ipcRenderer.invoke('memory:saveVectors', { projectId, model, entries }),
    read: (projectId) => ipcRenderer.invoke('memory:read', { projectId }),
    update: (projectId, entry) => ipcRenderer.invoke('memory:update', { projectId, entry }),
    forget: (projectId, id) => ipcRenderer.invoke('memory:forget', { projectId, id }),
    extract: (projectId, sessionId, turnIndex, entries) =>
      ipcRenderer.invoke('memory:extract', { projectId, sessionId, turnIndex, entries }),
    saveOutline: (projectId, outline) =>
      ipcRenderer.invoke('memory:outline', { projectId, outline }),
    approveOutline: (projectId, outline) =>
      ipcRenderer.invoke('memory:outline', { projectId, outline, approve: true }),
    saveStyle: (projectId, style) => ipcRenderer.invoke('memory:style', { projectId, style }),
    writingContext: (projectId, chapterIndex, writing, scope) =>
      ipcRenderer.invoke('memory:writingContext', { projectId, chapterIndex, writing, scope }),
    tool: (projectId, tool, scope) => ipcRenderer.invoke('memory:tool', { projectId, tool, scope })
  },
  chat: {
    saveSession: (session) => ipcRenderer.invoke('chat:saveSession', { session }),
    getSessions: (projectId) => ipcRenderer.invoke('chat:getSessions', { projectId }),
    deleteSession: (sessionId) => ipcRenderer.invoke('chat:deleteSession', { sessionId }),
    saveSnapshot: (sessionId, chunkIndex, turnsCovered, snapshot) =>
      ipcRenderer.invoke('chat:saveSnapshot', { sessionId, chunkIndex, turnsCovered, snapshot }),
    getSnapshots: (sessionId) => ipcRenderer.invoke('chat:getSnapshots', { sessionId })
  },

  rules: {
    read: (projectId) => ipcRenderer.invoke('rules:read', { projectId }),
    index: (projectId, chapterIndex) =>
      ipcRenderer.invoke('rules:index', { projectId, chapterIndex }),
    cache: (projectId, chapterId, sourceHash, cache) =>
      ipcRenderer.invoke('rules:cache', { projectId, chapterId, sourceHash, cache }),
    decide: (projectId, expectedRevision, action) =>
      ipcRenderer.invoke('rules:decide', { projectId, expectedRevision, action }),
    propose: (projectId, expectedRevision, candidate, options = {}) =>
      ipcRenderer.invoke('rules:propose', { projectId, expectedRevision, candidate, ...options }),
    cancel: (projectId, requestId) => ipcRenderer.invoke('rules:cancel', { projectId, requestId }),
    stage: (projectId, evaluation, chapterId) =>
      ipcRenderer.invoke('rules:stage', { projectId, evaluation, chapterId })
  },
  // Consistency Management
  consistency: {
    beginAnalysis: (projectId, startIndex = 0, options = {}) =>
      ipcRenderer.invoke('consistency:beginAnalysis', {
        projectId,
        startIndex,
        resume: options.resume === true,
        setupCount: options.setupCount || 0,
        requestId: options.requestId
      }),
    finishAnalysis: (jobId, commit, options = {}) =>
      ipcRenderer.invoke('consistency:finishAnalysis', {
        jobId,
        commit,
        keepProgress: options.keepProgress === true
      }),
    wipe: (projectId) => ipcRenderer.invoke('consistency:wipe', { projectId }),
    readEvidence: (projectId, chapterIndex, draft = '') =>
      ipcRenderer.invoke('consistency:readEvidence', { projectId, chapterIndex, draft }),
    readState: (projectId, chapterIndex = null) =>
      ipcRenderer.invoke('consistency:readState', { projectId, chapterIndex }),
    writeState: (projectId, state) =>
      ipcRenderer.invoke('consistency:writeState', { projectId, state }),
    queryHistory: (projectId, entityId) =>
      ipcRenderer.invoke('consistency:queryHistory', { projectId, entityId }),
    queryNeedle: (projectId, entityNames) =>
      ipcRenderer.invoke('consistency:queryNeedle', { projectId, entityNames }),
    writeExtraction: (projectId, filename, content) =>
      ipcRenderer.invoke('consistency:writeExtraction', { projectId, filename, content }),
    writeReport: (projectId, report) =>
      ipcRenderer.invoke('consistency:writeReport', { projectId, report }),
    readSummaries: (projectId) => ipcRenderer.invoke('consistency:readSummaries', { projectId }),
    writeSummaries: (projectId, summaries) =>
      ipcRenderer.invoke('consistency:writeSummaries', { projectId, summaries })
  },

  window: {
    minimize: () => ipcRenderer.send('window:minimize'),
    maximize: () => ipcRenderer.send('window:maximize'),
    close: () => ipcRenderer.send('window:close'),
    onMaximize: (callback) => {
      const handler = (_event, isMaximized) => callback(isMaximized)
      ipcRenderer.on('window:maximized', handler)
      return handler
    },
    offMaximize: (handler) => {
      ipcRenderer.removeListener('window:maximized', handler)
    }
  },
  // Debug operations
  debug: {
    log: (message) => ipcRenderer.invoke('debug:log', message),
    dbQuery: (sql) => ipcRenderer.invoke('debug:dbQuery', { sql })
  }
}

// Use `contextBridge` APIs to expose Electron APIs to
// renderer only if context isolation is enabled, otherwise
// just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  window.electron = electronAPI
  window.api = api
}
