import { contextBridge, ipcRenderer } from 'electron'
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
    updateTree: (tree) => ipcRenderer.invoke('project:updateTree', { tree }),
  },

  // Dialog operations
  dialog: {
    showOpenFolder: () => ipcRenderer.invoke('dialog:showOpenFolder'),
    showSaveFolder: (defaultName) => ipcRenderer.invoke('dialog:showSaveFolder', { defaultName }),
  },

  // File operations
  file: {
    create: (parentId, name) => ipcRenderer.invoke('file:create', { parentId, name }),
    read: (itemId) => ipcRenderer.invoke('file:read', { itemId }),
    write: (itemId, content) => ipcRenderer.invoke('file:write', { itemId, content }),
  },

  // Note operations
  note: {
    create: (parentId, name, priority) => ipcRenderer.invoke('note:create', { parentId, name, priority }),
  },

  // Folder operations
  folder: {
    create: (parentId, name) => ipcRenderer.invoke('folder:create', { parentId, name }),
  },

  // Item operations (common to files, notes, folders)
  item: {
    delete: (itemId) => ipcRenderer.invoke('item:delete', { itemId }),
    rename: (itemId, newName) => ipcRenderer.invoke('item:rename', { itemId, newName }),
    move: (itemId, newParentId, newIndex) => ipcRenderer.invoke('item:move', { itemId, newParentId, newIndex }),
    updatePriority: (itemId, priority) => ipcRenderer.invoke('item:updatePriority', { itemId, priority }),
  },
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
