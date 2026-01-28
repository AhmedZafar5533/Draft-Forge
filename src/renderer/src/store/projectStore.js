/**
 * Project Store - Manages project state and IPC communication
 */
import { create } from 'zustand';

// Check if running in Electron (window.api is available)
const isElectron = () => typeof window !== 'undefined' && window.api && window.api.project;

export const useProjectStore = create((set, get) => ({
  // State
  currentProject: null, // { name, path, manifest }
  recentProjects: [],
  isProjectLoaded: false,
  isLoading: false,
  error: null,

  // Actions
  loadRecentProjects: async () => {
    if (!isElectron()) {
      set({ recentProjects: [], isLoading: false });
      return;
    }
    
    try {
      set({ isLoading: true, error: null });
      const projects = await window.api.project.getRecent();
      set({ recentProjects: projects || [], isLoading: false });
    } catch (error) {
      console.error('Failed to load recent projects:', error);
      set({ error: error.message, isLoading: false, recentProjects: [] });
    }
  },

  createProject: async (name) => {
    if (!isElectron()) {
      set({ error: 'Not running in Electron environment' });
      return { success: false, error: 'Not running in Electron' };
    }
    
    try {
      set({ isLoading: true, error: null });
      
      // Show folder picker
      const folderPath = await window.api.dialog.showSaveFolder(name);
      if (!folderPath) {
        set({ isLoading: false });
        return { success: false, canceled: true };
      }

      // Create project
      const result = await window.api.project.create(folderPath, name);
      
      if (result.success) {
        set({
          currentProject: {
            name: result.manifest.name,
            path: result.path,
            manifest: result.manifest
          },
          isProjectLoaded: true,
          isLoading: false
        });
        
        // Refresh recent projects
        get().loadRecentProjects();
      } else {
        set({ error: result.error, isLoading: false });
      }
      
      return result;
    } catch (error) {
      console.error('Failed to create project:', error);
      set({ error: error.message, isLoading: false });
      return { success: false, error: error.message };
    }
  },

  openProject: async (path) => {
    if (!isElectron()) {
      set({ error: 'Not running in Electron environment' });
      return { success: false, error: 'Not running in Electron' };
    }
    
    try {
      set({ isLoading: true, error: null });
      
      const result = await window.api.project.open(path);
      
      if (result.success) {
        set({
          currentProject: {
            name: result.manifest.name,
            path: result.path,
            manifest: result.manifest
          },
          isProjectLoaded: true,
          isLoading: false
        });
        
        // Refresh recent projects
        get().loadRecentProjects();
      } else {
        set({ error: result.error, isLoading: false });
      }
      
      return result;
    } catch (error) {
      console.error('Failed to open project:', error);
      set({ error: error.message, isLoading: false });
      return { success: false, error: error.message };
    }
  },

  // Helper to get current manifest tree (for external access)
  getManifestTree: () => {
    const state = get();
    return state.currentProject?.manifest?.tree || {};
  },

  openProjectWithDialog: async () => {
    if (!isElectron()) {
      set({ error: 'Not running in Electron environment' });
      return { success: false, error: 'Not running in Electron' };
    }
    
    try {
      set({ isLoading: true, error: null });
      
      // Show folder picker
      const folderPath = await window.api.dialog.showOpenFolder();
      if (!folderPath) {
        set({ isLoading: false });
        return { success: false, canceled: true };
      }

      return get().openProject(folderPath);
    } catch (error) {
      console.error('Failed to open project:', error);
      set({ error: error.message, isLoading: false });
      return { success: false, error: error.message };
    }
  },

  closeProject: async () => {
    try {
      if (isElectron()) {
        await window.api.project.close();
      }
      set({
        currentProject: null,
        isProjectLoaded: false
      });
      return { success: true };
    } catch (error) {
      console.error('Failed to close project:', error);
      return { success: false, error: error.message };
    }
  },

  removeFromRecentProjects: async (path) => {
    if (!isElectron()) return;
    
    try {
      await window.api.project.removeRecent(path);
      get().loadRecentProjects();
    } catch (error) {
      console.error('Failed to remove from recent:', error);
    }
  },

  // Sync manifest from main process
  syncManifest: async () => {
    if (!isElectron()) {
      return { success: false, error: 'Not running in Electron' };
    }
    
    try {
      const result = await window.api.project.getManifest();
      if (result.success && result.manifest) {
        set(state => ({
          currentProject: {
            ...state.currentProject,
            manifest: result.manifest
          }
        }));
      }
      return result;
    } catch (error) {
      console.error('Failed to sync manifest:', error);
      return { success: false, error: error.message };
    }
  },

  // Update tree in main process
  updateTree: async (tree) => {
    if (!isElectron()) {
      return { success: false, error: 'Not running in Electron' };
    }
    
    try {
      const result = await window.api.project.updateTree(tree);
      if (result.success) {
        set(state => ({
          currentProject: {
            ...state.currentProject,
            manifest: {
              ...state.currentProject.manifest,
              tree
            }
          }
        }));
      }
      return result;
    } catch (error) {
      console.error('Failed to update tree:', error);
      return { success: false, error: error.message };
    }
  },

  clearError: () => set({ error: null }),
}));

export default useProjectStore;
