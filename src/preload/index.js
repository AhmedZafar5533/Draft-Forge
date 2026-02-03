import { contextBridge, ipcRenderer, webFrame } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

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
      ipcRenderer.invoke('file:write', { fileId, content, options })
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

  // Spellcheck operations
  spellcheck: {
    onShow: (callback) => ipcRenderer.on('spellcheck:show', (event, data) => callback(data)),
    replace: (word) => ipcRenderer.invoke('spellcheck:replace', { word }),
    add: (word) => ipcRenderer.invoke('spellcheck:add', { word }),
    checkSpelling: async (text) => {
      if (!text) return []
      const results = []
      // Regex to find words (handling apostrophes like "don't")
      const regex = /\b[\w']+\b/g
      let match

      while ((match = regex.exec(text)) !== null) {
        const word = match[0]
        if (webFrame.isWordMisspelled(word)) {
          const suggestions = await webFrame.getWordSuggestions(word)
          results.push({
            word,
            index: match.index,
            length: word.length,
            suggestions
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
