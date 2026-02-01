/**
 * File System Slice - Manages file tree structure
 * Now integrated with project system for persistence
 */
export const createFileSystemSlice = (set, get) => ({
  // File Tree Structure - starts empty, loaded from project manifest
  items: {},
  
  selectedItemId: null,

  // Inline Creation State
  creationState: { 
    parentId: null, 
    type: null
  },

  setCreationState: (parentId, type) => set({ creationState: { parentId, type } }),
  cancelCreation: () => set({ creationState: { parentId: null, type: null } }),

  // Load items from project manifest
  loadItemsFromManifest: (manifest) => set({
    items: manifest?.tree || {},
    selectedItemId: null,
    openTabs: [],
    activeTabId: null,
  }),

  // Clear items (when closing project)
  clearItems: () => set({
    items: {},
    selectedItemId: null,
    openTabs: [],
    activeTabId: null,
  }),

  // Actions
  selectItem: (id) => set({ selectedItemId: id }),
  
  // Update item content (with IPC persistence)
  updateItemContent: async (id, content) => {
    // Update local state immediately
    set((state) => ({
      items: {
        ...state.items,
        [id]: { ...state.items[id], content }
      }
    }));

    // Persist to file system via IPC
    try {
      await window.api.file.write(id, content);
    } catch (error) {
      console.error('Failed to save content:', error);
    }
  },

  // Add item with IPC persistence
  addItem: async (parentId, type, name, icon) => {
    try {
      let result;
      
      if (type === 'file') {
        result = await window.api.file.create(parentId, name);
      } else if (type === 'note') {
        result = await window.api.note.create(parentId, name, 'low');
      } else if (type === 'folder') {
        const iconToUse = icon || 'folder';
        console.log('[Slice] creating folder with icon:', iconToUse);
        result = await window.api.folder.create(parentId, name, iconToUse);
      }

      if (result?.success) {
        // Sync manifest from main process
        const manifestResult = await window.api.project.getManifest();
        if (manifestResult.success) {
          set((state) => {
             // Logic to auto-open file/note
             const newOpenTabs = (type === 'file' && !state.openTabs.includes(result.id)) 
               ? [...state.openTabs, result.id] 
               : state.openTabs;
             
             const newActiveTabId = (type === 'file') ? result.id : state.activeTabId;

             return {
               items: manifestResult.manifest.tree,
               selectedItemId: result.id,
               creationState: { parentId: null, type: null },
               openTabs: newOpenTabs,
               activeTabId: newActiveTabId
             };
          });
        }
        return result;
      } else {
        console.error('Failed to create item:', result?.error);
        return result;
      }
    } catch (error) {
      console.error('Failed to add item:', error);
      return { success: false, error: error.message };
    }
  },

  // Rename
  renamingId: null,
  setRenamingId: (id) => set({ renamingId: id }),
  
  renameItem: async (id, newName) => {
    try {
      const result = await window.api.item.rename(id, newName);
      
      if (result?.success) {
        // Sync manifest from main process
        const manifestResult = await window.api.project.getManifest();
        if (manifestResult.success) {
          set({
            items: manifestResult.manifest.tree,
            renamingId: null
          });
        }
      }
      return result;
    } catch (error) {
      console.error('Failed to rename item:', error);
      set({ renamingId: null });
      return { success: false, error: error.message };
    }
  },

  // Delete
  itemToDeleteId: null,
  setItemToDelete: (id) => set({ itemToDeleteId: id }),
  
  deleteItem: async (id) => {
    if (id === 'root') return { success: false, error: 'Cannot delete root' };
    
    try {
      const result = await window.api.item.delete(id);
      
      if (result?.success) {
        // Sync manifest from main process
        const manifestResult = await window.api.project.getManifest();
        if (manifestResult.success) {
          const state = get();
          const newSelectedId = state.selectedItemId === id ? null : state.selectedItemId;
          
          set({
            items: manifestResult.manifest.tree,
            selectedItemId: newSelectedId,
            itemToDeleteId: null,
            // Remove from open tabs
            openTabs: state.openTabs.filter(tabId => tabId !== id),
            activeTabId: state.activeTabId === id ? (state.openTabs.filter(t => t !== id)[0] || null) : state.activeTabId
          });
        }
      }
      return result;
    } catch (error) {
      console.error('Failed to delete item:', error);
      return { success: false, error: error.message };
    }
  },

  // Move item with IPC persistence
  moveItem: async (itemId, newParentId, newIndex) => {
    if (itemId === newParentId || itemId === 'root') {
      return { success: false, error: 'Invalid move' };
    }
    
    try {
      const result = await window.api.item.move(itemId, newParentId, newIndex);
      
      if (result?.success) {
        // Sync manifest from main process
        const manifestResult = await window.api.project.getManifest();
        if (manifestResult.success) {
          set({ items: manifestResult.manifest.tree });
        }
      }
      return result;
    } catch (error) {
      console.error('Failed to move item:', error);
      return { success: false, error: error.message };
    }
  },
});
