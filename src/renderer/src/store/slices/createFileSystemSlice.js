/**
 * File System Slice - Manages file tree structure
 * Now integrated with project system for persistence
 */
const mergeManifest = (currentItems, newItems) => {
  const merged = { ...newItems }
  Object.keys(merged).forEach((id) => {
    // If item exists in both, preserve local state
    if (currentItems[id]) {
      // Preserve content if defined
      if (currentItems[id].content !== undefined) {
        merged[id] = { ...merged[id], content: currentItems[id].content }
      }
      // Preserve title if defined
      if (currentItems[id].title !== undefined) {
        merged[id] = { ...merged[id], title: currentItems[id].title }
      }
      // Preserve scrollPosition if defined
      if (currentItems[id].scrollPosition !== undefined) {
        merged[id] = { ...merged[id], scrollPosition: currentItems[id].scrollPosition }
      }
    }
  })
  return merged
}

export const createFileSystemSlice = (set, get) => ({
  // File Tree Structure - starts empty, loaded from project manifest
  items: {},

  // Folder Expansion State
  expandedFolders: { 'root': true },
  toggleFolder: (id) => set((state) => ({
    expandedFolders: { ...state.expandedFolders, [id]: !state.expandedFolders[id] }
  })),
  setFolderExpanded: (id, isExpanded) => set((state) => ({
    expandedFolders: { ...state.expandedFolders, [id]: isExpanded }
  })),

  selectedItemId: null,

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
      // console.log('[Slice] loadItemsFromManifest called with tree keys:', Object.keys(manifest?.tree || {}).length)
      if (manifest?.tree) {
        Object.values(manifest.tree).filter(i => i.type === 'note').forEach(n => {
          // console.log(`[Slice] Loaded note ${n.name} (${n.id}) priority: ${n.priority}`)
        })
      }
      const newItems = mergeManifest(state.items, manifest?.tree || {})
      // Preserve selection and tabs if they still exist in the new tree
      const newSelectedId = newItems[state.selectedItemId] ? state.selectedItemId : null
      const newOpenTabs = state.openTabs.filter((id) => newItems[id])
      const newActiveTab = newItems[state.activeTabId] ? state.activeTabId : null

      // AUTO-SYNC: Populate openNotes based on the active tab (Context Awareness)
      let newOpenNotes = state.openNotes || []

      // If we have an active file, ensure its notes are shown
      if (newActiveTab && newItems[newActiveTab] && newItems[newActiveTab].children) {
        const childNotes = newItems[newActiveTab].children.filter(childId =>
          newItems[childId] && newItems[childId].type === 'note'
        )
        // If we found notes for this file, show them! 
        // Strategy: If the persistence had NO notes, or strictly following context -> use childNotes
        // User request: "corresponding records should display automatically even when you reload"
        // This implies strict sync.
        if (childNotes.length > 0) {
          newOpenNotes = childNotes
        }
      }

      return {
        items: newItems,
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
      selectedItemId: null,
      openTabs: [],
      activeTabId: null,
      expandedFolders: { 'root': true }
    }),

  // Actions

  selectItem: (id) => {
    const state = get()
    const item = state.items[id]
    const updates = { selectedItemId: id }

    // Auto-open Story Bible if a Note is selected
    if (item && item.type === 'note') {
      updates.isBibleOpen = true
    }

    set(updates)
  },

  // Update item content (with IPC persistence)
  updateItemContent: async (id, content) => {
    // Update local state immediately
    set((state) => ({
      items: {
        ...state.items,
        [id]: { ...state.items[id], content }
      }
    }))

    // Persist to file system via IPC
    try {
      const result = await window.api.file.write(id, content)
      if (!result.success) {
        console.error('Failed to save content:', result.error)
        get().addNotification('error', `Save failed: ${result.error}. Please close the file if it is open in Word/another app.`)
      }
    } catch (error) {
      console.error('Failed to save content:', error)
      get().addNotification('error', `Failed to save content: ${error.message}`)
    }
  },

  // Update item title (local state only for now, unless we want to rename the file which is separate)
  updateItemTitle: (id, title) => {
    set((state) => ({
      items: {
        ...state.items,
        [id]: { ...state.items[id], title }
      }
    }))
  },

  // Update item scroll position (local state only)
  updateItemScrollPosition: (id, scrollPosition) => {
    set((state) => ({
      items: {
        ...state.items,
        [id]: { ...state.items[id], scrollPosition }
      }
    }))
  },

  // Add item with IPC persistence
  addItem: async (parentId, type, name, icon) => {
    try {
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
              openNotes: newOpenNotes,
              isBibleOpen: type === 'note' ? true : state.isBibleOpen // Auto-open Bible for notes
            }
          })
        }
        return result
      } else {
        console.error('Failed to create item:', result?.error)
        get().addNotification('error', `Failed to create item: ${result?.error}`)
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
      const result = await window.api.item.delete(id)

      if (result?.success) {
        // Sync manifest from main process
        const manifestResult = await window.api.project.getManifest()
        if (manifestResult.success) {
          const state = get()
          const newSelectedId = state.selectedItemId === id ? null : state.selectedItemId

          set({
            items: mergeManifest(state.items, manifestResult.manifest.tree),
            selectedItemId: newSelectedId,
            itemToDeleteId: null,
            // Remove from open tabs
            openTabs: state.openTabs.filter((tabId) => tabId !== id),
            activeTabId:
              state.activeTabId === id
                ? state.openTabs.filter((t) => t !== id)[0] || null
                : state.activeTabId
          })
        }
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
      const result = await window.api.item.move(itemId, newParentId, newIndex)

      if (result?.success) {
        // Sync manifest from main process
        const manifestResult = await window.api.project.getManifest()
        if (manifestResult.success) {
          set((state) => ({ items: mergeManifest(state.items, manifestResult.manifest.tree) }))
        }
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
      // Optimistic update
      set((state) => ({
        items: {
          ...state.items,
          [itemId]: { ...state.items[itemId], priority }
        }
      }))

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
        // Revert? (Optional, but complexity vs benefit)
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
