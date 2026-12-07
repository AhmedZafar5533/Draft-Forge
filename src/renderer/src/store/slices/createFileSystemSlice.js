import { persistDocument, isDocumentLocked, flushPendingSaves } from '../../utils/pendingSaves.js'
import { serializeManuscript } from '../../../../shared/manuscriptContent.js'
import { assertMove } from '../../../../shared/projectTree.js'
/**
 * File System Slice - Manages file tree structure
 * Now integrated with project system for persistence
 */
// Helper to merge new manifest with existing items (preserving content)
const mergeManifest = (currentItems, newItems) => {
  const merged = { ...newItems }
  Object.keys(merged).forEach((id) => {
    // If item exists in both, preserve local content
    if (currentItems[id]?.content !== undefined) {
      merged[id] = { ...merged[id], content: currentItems[id].content }
    }
  })
  return merged
}

export const createFileSystemSlice = (set, get) => ({
  // File Tree Structure - starts empty, loaded from project manifest
  items: {},
  fileSystemProjectId: null,
  unsavedDocuments: {},

  // Folder Expansion State
  expandedFolders: { root: true },
  toggleFolder: (id) =>
    set((state) => ({
      expandedFolders: { ...state.expandedFolders, [id]: !state.expandedFolders[id] }
    })),
  setFolderExpanded: (id, isExpanded) =>
    set((state) => ({
      expandedFolders: { ...state.expandedFolders, [id]: isExpanded }
    })),

  selectedItemId: null,
  lastActiveDocumentId: null,

  // Tab Actions
  setActiveTabId: (id) =>
    set((state) => ({
      activeTabId: id,
      lastActiveDocumentId:
        id && id !== 'ai-chat' && state.items[id]?.type === 'file' ? id : state.lastActiveDocumentId
    })),
  addOpenTab: (id) =>
    set((state) => ({
      openTabs: state.openTabs.includes(id) ? state.openTabs : [...state.openTabs, id],
      activeTabId: id,
      selectedItemId: id, // Sync selection too
      lastActiveDocumentId:
        id && id !== 'ai-chat' && state.items[id]?.type === 'file' ? id : state.lastActiveDocumentId
    })),

  // Inline Creation State
  creationState: {
    parentId: null,
    type: null
  },

  setCreationState: (parentId, type) => set({ creationState: { parentId, type } }),
  cancelCreation: () => set({ creationState: { parentId: null, type: null } }),

  // Load items from project manifest
  loadItemsFromManifest: (manifest) =>
    set((state) => {
      const newItems =
        state.fileSystemProjectId === manifest?.id
          ? mergeManifest(state.items, manifest?.tree || {})
          : manifest?.tree || {}
      // Preserve selection and tabs if they still exist in the new tree
      const newSelectedId =
        newItems[state.selectedItemId] || state.selectedItemId === 'ai-chat'
          ? state.selectedItemId
          : null
      const newOpenTabs = state.openTabs.filter((id) => newItems[id] || id === 'ai-chat')
      const newActiveTab =
        newItems[state.activeTabId] || state.activeTabId === 'ai-chat' ? state.activeTabId : null

      // AUTO-SYNC: Populate openNotes based on the active tab (Context Awareness)
      let newOpenNotes = state.openNotes || []

      // If we have an active file, ensure its notes are shown
      if (newActiveTab && newItems[newActiveTab] && newItems[newActiveTab].children) {
        const childNotes = newItems[newActiveTab].children.filter(
          (childId) => newItems[childId] && newItems[childId].type === 'note'
        )
        if (childNotes.length > 0) {
          newOpenNotes = childNotes
        }
      }

      return {
        items: newItems,
        fileSystemProjectId: manifest?.id || null,
        selectedItemId: newSelectedId,
        openTabs: newOpenTabs,
        activeTabId: newActiveTab,
        openNotes: newOpenNotes
      }
    }),

  // Clear items (when closing project)
  clearItems: () =>
    set({
      items: {},
      fileSystemProjectId: null,
      unsavedDocuments: {},
      selectedItemId: null,
      lastActiveDocumentId: null,
      openTabs: [],
      activeTabId: null,
      openNotes: [],
      documentContents: {},
      expandedFolders: { root: true }
    }),

  // Actions

  selectItem: (id) => {
    const state = get()
    const item = state.items[id]
    const updates = { selectedItemId: id }

    if (item && item.type === 'file' && id !== 'ai-chat') {
      updates.lastActiveDocumentId = id
    }

    // Auto-open Story Bible if a Note is selected
    if (item && item.type === 'note') {
      updates.isBibleOpen = true
    }

    set(updates)
  },

  // Update item content (with IPC persistence)
  updateItemContent: async (id, content) => {
    if (isDocumentLocked(id))
      return { success: false, error: 'This chapter is being updated. Please try again.' }
    const projectId = get().fileSystemProjectId
    if (!projectId || !get().items[id])
      return { success: false, error: 'Document is no longer in the current project' }
    // Update decoupled document content store and global items map
    set((state) => ({
      unsavedDocuments: { ...state.unsavedDocuments, [id]: true },
      documentContents: {
        ...state.documentContents,
        [id]: content
      },
      items: state.items[id]
        ? {
            ...state.items,
            [id]: { ...state.items[id], content }
          }
        : state.items
    }))

    // Persist to file system via IPC (pass jsonOnly: true for fast auto-save without heavy DOCX compilation)
    try {
      const result = await persistDocument(id, async () => {
        const saved = await window.api.file.write(id, content, {
          jsonOnly: true,
          allowEmpty: true,
          projectId
        })
        if (
          saved?.success &&
          get().fileSystemProjectId === projectId &&
          serializeManuscript(get().documentContents[id]) === serializeManuscript(content)
        ) {
          set((state) => ({ unsavedDocuments: { ...state.unsavedDocuments, [id]: false } }))
        }
        return saved
      })
      if (!result.success) {
        console.error('Failed to save content:', result.error)
        get().addNotification(
          'error',
          `Save failed: ${result.error}. Please close the file if it is open in Word/another app.`
        )
      }
      return result
    } catch (error) {
      console.error('Failed to save content:', error)
      get().addNotification('error', `Failed to save content: ${error.message}`)
      return { success: false, error: error.message }
    }
  },

  // AI drafts become visible only after a revision-checked disk write succeeds.
  replaceItemContent: async (id, content, source) => {
    const result = await persistDocument(id, () => window.api.file.replace(id, content, source), {
      retryOnFlush: false
    })
    if (!result?.success) return result
    if (get().fileSystemProjectId !== source.projectId)
      return { success: false, code: 'PROJECT_CHANGED', error: 'Project changed after saving' }
    get().setItemContentInMemory(id, content)
    set((state) => ({ unsavedDocuments: { ...state.unsavedDocuments, [id]: false } }))
    return result
  },

  // Update item content in memory ONLY (no IPC disk write, used during load/hydration)
  setItemContentInMemory: (id, content) => {
    set((state) => ({
      documentContents: {
        ...state.documentContents,
        [id]: content
      },
      items: state.items[id]
        ? {
            ...state.items,
            [id]: { ...state.items[id], content }
          }
        : state.items
    }))
  },

  // Add item with IPC persistence
  addItem: async (parentId, type, name, icon) => {
    try {
      const items = get().items || {}
      const parent = items[parentId]
      const trimmedName = (name || '').trim()
      if (parent && parent.children && trimmedName) {
        const isDuplicate = parent.children.some((childId) => {
          const child = items[childId]
          return (
            child && child.name && child.name.trim().toLowerCase() === trimmedName.toLowerCase()
          )
        })
        if (isDuplicate) {
          get().addNotification(
            'error',
            `An item named "${trimmedName}" already exists in this folder.`
          )
          return {
            success: false,
            error: `An item named "${trimmedName}" already exists in this folder.`
          }
        }
      }

      let result

      if (type === 'file') {
        result = await window.api.file.create(parentId, name)
      } else if (type === 'note') {
        result = await window.api.note.create(parentId, name, 'low')
      } else if (type === 'folder') {
        const iconToUse = icon || 'folder'
        // console.log('[Slice] creating folder with icon:', iconToUse)
        result = await window.api.folder.create(parentId, name, iconToUse)
      }

      if (result?.success) {
        // Sync manifest from main process
        const manifestResult = await window.api.project.getManifest()
        if (manifestResult.success) {
          set((state) => {
            // Logic to auto-open file/note
            let newOpenTabs = state.openTabs
            let newActiveTabId = state.activeTabId
            let newOpenNotes = state.openNotes || []

            if (type === 'file') {
              if (!state.openTabs.includes(result.id)) {
                newOpenTabs = [...state.openTabs, result.id]
              }
              newActiveTabId = result.id
            } else if (type === 'note') {
              if (!newOpenNotes.includes(result.id)) {
                newOpenNotes = [...newOpenNotes, result.id]
              }
            }

            return {
              items: mergeManifest(state.items, manifestResult.manifest.tree),
              selectedItemId: result.id,
              creationState: { parentId: null, type: null },
              openTabs: newOpenTabs,
              activeTabId: newActiveTabId,
              openNotes: type === 'file' ? [] : newOpenNotes, // Clear notes if new file
              isBibleOpen: type === 'note' ? true : state.isBibleOpen // Auto-open Bible for notes
            }
          })
        }
        return result
      } else {
        console.error('Failed to create item:', result?.error)
        get().addNotification('error', result?.error || 'Failed to create item')
        return result
      }
    } catch (error) {
      console.error('Failed to add item:', error)
      get().addNotification('error', `Failed to create item: ${error.message}`)
      return { success: false, error: error.message }
    }
  },

  // Rename
  renamingId: null,
  setRenamingId: (id) => set({ renamingId: id }),

  renameItem: async (id, newName) => {
    try {
      const items = get().items || {}
      const trimmedName = (newName || '').trim()
      const currentItem = items[id]
      if (currentItem && trimmedName) {
        // Find parent
        const parentId = Object.keys(items).find(
          (key) => items[key]?.children && items[key].children.includes(id)
        )
        if (parentId && items[parentId]?.children) {
          const isDuplicate = items[parentId].children.some((childId) => {
            if (childId === id) return false
            const sibling = items[childId]
            return (
              sibling &&
              sibling.name &&
              sibling.name.trim().toLowerCase() === trimmedName.toLowerCase()
            )
          })
          if (isDuplicate) {
            get().addNotification(
              'error',
              `An item named "${trimmedName}" already exists in this folder.`
            )
            set({ renamingId: null })
            return {
              success: false,
              error: `An item named "${trimmedName}" already exists in this folder.`
            }
          }
        }
      }

      const result = await window.api.item.rename(id, newName)

      if (result?.success) {
        // Sync manifest from main process
        const manifestResult = await window.api.project.getManifest()
        if (manifestResult.success) {
          set((state) => ({
            items: mergeManifest(state.items, manifestResult.manifest.tree),
            renamingId: null
          }))
        }
      } else if (result?.error) {
        get().addNotification('error', result.error)
        set({ renamingId: null })
      }
      return result
    } catch (error) {
      console.error('Failed to rename item:', error)
      get().addNotification('error', `Failed to rename item: ${error.message}`)
      set({ renamingId: null })
      return { success: false, error: error.message }
    }
  },

  // Delete
  itemToDeleteId: null,
  setItemToDelete: (id) => set({ itemToDeleteId: id }),

  deleteItem: async (id) => {
    if (id === 'root') return { success: false, error: 'Cannot delete root' }

    try {
      await flushPendingSaves()
      const result = await window.api.item.delete(id)

      if (result?.success) {
        // Sync manifest from main process
        const manifestResult = await window.api.project.getManifest()
        if (manifestResult.success) {
          const state = get()
          const remaining = manifestResult.manifest.tree
          const openTabs = state.openTabs.filter((tab) => tab === 'ai-chat' || remaining[tab])
          const newSelectedId = remaining[state.selectedItemId] ? state.selectedItemId : null

          set({
            items: mergeManifest(state.items, manifestResult.manifest.tree),
            selectedItemId: newSelectedId,
            itemToDeleteId: null,
            // Remove from open tabs
            openTabs,
            openNotes: (state.openNotes || []).filter((note) => remaining[note]),
            splitTabs: {
              left: remaining[state.splitTabs?.left] ? state.splitTabs.left : openTabs[0] || null,
              right: remaining[state.splitTabs?.right] ? state.splitTabs.right : null
            },
            isSplitView: !!(
              state.isSplitView &&
              remaining[state.splitTabs?.left] &&
              remaining[state.splitTabs?.right]
            ),
            lastActiveDocumentId: remaining[state.lastActiveDocumentId]
              ? state.lastActiveDocumentId
              : null,
            activeTabId: openTabs.includes(state.activeTabId)
              ? state.activeTabId
              : openTabs[0] || null
          })
        }
        if (result.warning) get().addNotification('warning', result.warning)
      } else {
        get().addNotification('error', result?.error || 'Deletion could not be saved')
      }
      return result
    } catch (error) {
      console.error('Failed to delete item:', error)
      get().addNotification('error', `Failed to delete item: ${error.message}`)
      return { success: false, error: error.message }
    }
  },

  // Move item with IPC persistence
  moveItem: async (itemId, newParentId, newIndex) => {
    if (itemId === newParentId || itemId === 'root') {
      return { success: false, error: 'Invalid move' }
    }

    try {
      assertMove(get().items, itemId, newParentId)
      const result = await window.api.item.move(itemId, newParentId, newIndex)

      if (result?.success) {
        // Sync manifest from main process
        const manifestResult = await window.api.project.getManifest()
        if (manifestResult.success) {
          set((state) => ({ items: mergeManifest(state.items, manifestResult.manifest.tree) }))
        }
      } else {
        get().addNotification('error', result?.error || 'Move could not be saved')
      }
      return result
    } catch (error) {
      console.error('Failed to move item:', error)
      get().addNotification('error', `Failed to move item: ${error.message}`)
      return { success: false, error: error.message }
    }
  },

  // Update item priority
  updateItemPriority: async (itemId, priority) => {
    try {
      // console.log(`[Store] Updating priority for ${itemId} to ${priority}`)
      const result = await window.api.item.updatePriority(itemId, priority)
      // console.log(`[Store] Update priority result:`, result)

      if (result?.success) {
        // Sync manifest to confirm persistence
        const manifestResult = await window.api.project.getManifest()
        if (manifestResult.success) {
          set((state) => ({
            items: mergeManifest(state.items, manifestResult.manifest.tree)
          }))
        }
      } else {
        console.error('Failed to update priority:', result?.error)
        get().addNotification('error', `Failed to update priority: ${result?.error}`)
      }
      return result
    } catch (error) {
      console.error('Failed to update priority:', error)
      get().addNotification('error', `Failed to update priority: ${error.message}`)
      return { success: false, error: error.message }
    }
  },

  // Load note content
  loadNoteContent: async (noteId) => {
    try {
      const result = await window.api.file.read(noteId)
      if (result?.success) {
        set((state) => ({
          items: {
            ...state.items,
            [noteId]: { ...state.items[noteId], content: result.content }
          }
        }))
      }
    } catch (error) {
      console.error('Failed to load note content:', error)
    }
  }
})
