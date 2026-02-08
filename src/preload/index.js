import { contextBridge, ipcRenderer, webFrame } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'
import nspell from 'nspell'
import dictionaryEnUs from 'dictionary-en-us'

// DIAGNOSTIC: Check native capability on load
// DIAGNOSTIC: Check native capability on load
// setTimeout(() => {
//   try {
//     console.log("[Preload DIAGNOSTIC] Starting...")
//     const testWord = 'heldd'
//     const isMisspelled = webFrame.isWordMisspelled(testWord)
//     const suggestions = webFrame.getWordSuggestions(testWord)
//     console.log(`[Preload DIAGNOSTIC] Testing '${testWord}':`)
//     console.log(`- webFrame.isWordMisspelled: ${isMisspelled}`)
//     console.log(`- webFrame.getWordSuggestions: ${JSON.stringify(suggestions)}`)
//   } catch (e) {
//     console.error('[Preload DIAGNOSTIC] Error:', e)
//   }
// }, 2000)

// Load dictionary
let spellCheckerPromise = new Promise((resolve) => {
  Promise.all([
    new Promise((resolveDict) => {
      dictionaryEnUs((err, dict) => {
        if (err) {
          console.error('[Preload] Failed to load dictionary', err)
          resolveDict(null)
        } else {
          // console.log('[Preload] Dictionary loaded successfully')
          resolveDict(nspell(dict))
        }
      })
    }),
    ipcRenderer.invoke('spellcheck:getCustomWords').catch(err => {
      console.warn('[Preload] Failed to get custom words', err)
      return []
    })
  ]).then(([spell, customWords]) => {
    if (spell && customWords && Array.isArray(customWords)) {
      customWords.forEach(word => spell.add(word))
    }
    resolve(spell)
  })
})

// Custom APIs for renderer - Project and File Management
const api = {
  // Project operations
  project: {
    getRecent: () => ipcRenderer.invoke('project:getRecent'),
    create: (path, name) => ipcRenderer.invoke('project:create', { path, name }),
    open: (path) => ipcRenderer.invoke('project:open', { path }),
    save: () => ipcRenderer.invoke('project:save'),
    close: () => ipcRenderer.invoke('project:close'),
    removeRecent: (path) => ipcRenderer.invoke('project:removeRecent', { path }),
    getManifest: () => ipcRenderer.invoke('project:getManifest'),
    updateTree: (tree) => ipcRenderer.invoke('project:updateTree', { tree })
  },

  // Dialog operations
  dialog: {
    showOpenFolder: () => ipcRenderer.invoke('dialog:showOpenFolder'),
    showSaveFolder: (defaultName) => ipcRenderer.invoke('dialog:showSaveFolder', { defaultName })
  },

  // File operations
  file: {
    create: (parentId, name) => ipcRenderer.invoke('file:create', { parentId, name }),
    read: (itemId) => ipcRenderer.invoke('file:read', { itemId }),
    write: (fileId, content, options) =>
      ipcRenderer.invoke('file:write', { fileId, content, options }),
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

  // Spellcheck operations
  spellcheck: {
    onShow: (callback) => ipcRenderer.on('spellcheck:show', (event, data) => callback(data)),
    replace: (word) => ipcRenderer.invoke('spellcheck:replace', { word }),
    // Add custom word to session dictionary (in memory)
    add: (word) => {
      // Native add for context menu consistency
      ipcRenderer.invoke('spellcheck:add', { word })

      // Also add to nspell for this session sidebar consistency
      spellCheckerPromise.then(spell => {
        if (spell) spell.add(word)
      })
    },
    checkSpelling: async (text) => {
      // console.log('[Preload] checkSpelling (nspell) called. Text length:', text ? text.length : 0)
      if (!text) return []

      const spell = await spellCheckerPromise
      if (!spell) {
        console.warn('[Preload] Dictionary not ready')
        return []
      }

      const results = []
      const regex = /\b[\w']+\b/g
      let match

      while ((match = regex.exec(text)) !== null) {
        const word = match[0]

        // Skip pure numbers or mixed
        if (/^[\d\W]+$/.test(word)) continue

        // nspell correct() returns true if correct, false if misspelled
        const isCorrect = spell.correct(word)

        if (!isCorrect) {
          // Use native suggestions for better quality, fallback to nspell if empty
          let suggestions = webFrame.getWordSuggestions(word)
          const nativeCount = suggestions ? suggestions.length : 0

          if (!suggestions || suggestions.length === 0) {
            suggestions = spell.suggest(word).slice(0, 5) // Limit to top 5 to avoid junk
            // ipcRenderer.invoke('debug:log', `[Preload] '${word}': Native 0, Fallback Nspell ${suggestions.length}`)
          } else {
            // ipcRenderer.invoke('debug:log', `[Preload] '${word}': Native ${nativeCount}`)
          }

          results.push({
            word,
            index: match.index,
            length: word.length,
            suggestions: suggestions || []
          })
        }
      }
      return results
    }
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
