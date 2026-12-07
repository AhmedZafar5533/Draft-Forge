import { abortProjectAI } from '../utils/projectAIControl'
import { flushPendingSaves } from '../utils/pendingSaves'
import { createProjectTransitionQueue } from '../../../shared/projectTransitions.js'
/**
 * Project Store - Manages project state and IPC communication
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { useStore } from '../store/store'

// Check if running in Electron (window.api is available)
const isElectron = () => typeof window !== 'undefined' && window.api && window.api.project
const runProjectTransition = createProjectTransitionQueue()
const projectTransition =
  (operation) =>
  (...args) =>
    runProjectTransition(() => operation(...args))

export const useProjectStore = create(
  persist(
    (set, get) => ({
      // State
      currentProject: null, // { name, path, manifest }
      recentProjects: [],
      isProjectLoaded: false,
      isLoading: false,
      error: null,

      // Actions
      loadRecentProjects: async () => {
        if (!isElectron()) {
          // If we have persisted data, we can just use it or reset if empty.
          // But actually, if we are not in electron, allow persisted data to stay?
          // set({ recentProjects: [], isLoading: false }); // Don't clear if persistence is on?
          set({ isLoading: false })
          return
        }

        try {
          // Don't set isLoading=true here if we already have recentProjects populated from persistence
          // This prevents the "flash" of loading state if data is already there.
          const currentRecent = get().recentProjects
          if (!currentRecent || currentRecent.length === 0) {
            set({ isLoading: true, error: null })
          } else {
            set({ error: null }) // Just clear error
          }

          const projects = await window.api.project.getRecent()
          set({ recentProjects: projects || [], isLoading: false })
        } catch (error) {
          console.error('Failed to load recent projects:', error)
          useStore
            .getState()
            .addNotification('error', `Recent projects unavailable: ${error.message}`)
          set({ error: error.message, isLoading: false })
          // Keep existing recentProjects on error? Maybe safest.
        }
      },

      createProject: projectTransition(async (name) => {
        if (!isElectron()) {
          set({ error: 'Not running in Electron environment' })
          return { success: false, error: 'Not running in Electron' }
        }

        try {
          set({ isLoading: true, error: null })

          // Show folder picker
          const folderPath = await window.api.dialog.showSaveFolder(name)
          if (!folderPath) {
            set({ isLoading: false })
            return { success: false, canceled: true }
          }

          // Create project
          if (get().isProjectLoaded) {
            await flushPendingSaves()
          }
          const result = await window.api.project.create(folderPath, name)

          if (result.success) {
            abortProjectAI()
            // Reset old UI file system slice state
            useStore.getState().clearItems()

            set({
              currentProject: {
                name: result.manifest.name,
                path: result.path,
                manifest: result.manifest
              },
              isProjectLoaded: true,
              isLoading: false
            })

            // Explicitly hydrate items into UI state from manifest
            useStore.getState().loadItemsFromManifest(result.manifest)

            if (result.warning) useStore.getState().addNotification('warning', result.warning)
            // Refresh recent projects
            get().loadRecentProjects()
          } else {
            set({ error: result.error, isLoading: false })
          }

          return result
        } catch (error) {
          console.error('Failed to create project:', error)
          useStore.getState().addNotification('error', `Project creation failed: ${error.message}`)
          set({ error: error.message, isLoading: false })
          return { success: false, error: error.message }
        }
      }),

      openProject: projectTransition(async (path) => {
        if (!isElectron()) {
          set({ error: 'Not running in Electron environment' })
          return { success: false, error: 'Not running in Electron' }
        }

        try {
          set({ isLoading: true, error: null })

          if (get().isProjectLoaded) {
            await flushPendingSaves()
          }
          const result = await window.api.project.open(path)

          if (result.success) {
            abortProjectAI()
            // Reset old UI file system slice state
            useStore.getState().clearItems()

            set({
              currentProject: {
                name: result.manifest.name,
                path: result.path,
                manifest: result.manifest
              },
              isProjectLoaded: true,
              isLoading: false
            })

            // Explicitly hydrate items into UI state from manifest
            useStore.getState().loadItemsFromManifest(result.manifest)

            if (result.warning) useStore.getState().addNotification('warning', result.warning)
            // Refresh recent projects
            get().loadRecentProjects()
          } else {
            set({ error: result.error, isLoading: false })
          }

          return result
        } catch (error) {
          console.error('Failed to open project:', error)
          useStore.getState().addNotification('error', `Open project failed: ${error.message}`)
          set({ error: error.message, isLoading: false })
          return { success: false, error: error.message }
        }
      }),

      // Helper to get current manifest tree (for external access)
      getManifestTree: () => {
        const state = get()
        return state.currentProject?.manifest?.tree || {}
      },

      openProjectWithDialog: async () => {
        if (!isElectron()) {
          set({ error: 'Not running in Electron environment' })
          return { success: false, error: 'Not running in Electron' }
        }

        try {
          set({ isLoading: true, error: null })

          // Show folder picker
          const folderPath = await window.api.dialog.showOpenFolder()
          if (!folderPath) {
            set({ isLoading: false })
            return { success: false, canceled: true }
          }

          return get().openProject(folderPath)
        } catch (error) {
          console.error('Failed to open project:', error)
          useStore.getState().addNotification('error', `Open project failed: ${error.message}`)
          set({ error: error.message, isLoading: false })
          return { success: false, error: error.message }
        }
      },

      closeProject: projectTransition(async () => {
        try {
          if (isElectron()) {
            if (get().isProjectLoaded) {
              await flushPendingSaves()
            }
            const result = await window.api.project.close()
            if (!result?.success) throw new Error(result?.error || 'Project close failed')
          }
          abortProjectAI()
          useStore.getState().clearItems()
          set({
            currentProject: null,
            isProjectLoaded: false
          })
          return { success: true }
        } catch (error) {
          console.error('Failed to close project:', error)
          useStore.getState().addNotification('error', `Close project failed: ${error.message}`)
          return { success: false, error: error.message }
        }
      }),

      removeFromRecentProjects: async (path) => {
        if (!isElectron()) return

        try {
          await window.api.project.removeRecent(path)
          get().loadRecentProjects()
        } catch (error) {
          console.error('Failed to remove from recent:', error)
        }
      },

      // Sync manifest from main process
      syncManifest: async () => {
        if (!isElectron()) {
          return { success: false, error: 'Not running in Electron' }
        }

        try {
          const result = await window.api.project.getManifest()
          if (result.success && result.manifest) {
            set((state) => ({
              currentProject: {
                ...state.currentProject,
                manifest: result.manifest
              }
            }))
            return result
          }

          // If the main process does not have a project loaded, but the renderer
          // thinks there is a loaded project, attempt to auto-reopen it!
          const currentProj = get().currentProject
          if (currentProj && currentProj.path) {
            console.log(
              '[ProjectStore] Main process has no active project. Attempting to auto-reopen last project:',
              currentProj.path
            )
            const openResult = await get().openProject(currentProj.path)
            if (openResult.success) {
              console.log('[ProjectStore] Successfully auto-reopened project:', currentProj.path)
              return openResult
            }
          }

          // If there's no persisted path or auto-reopening failed, fall back to Welcome Screen
          console.warn(
            '[ProjectStore] Failed to sync or auto-open project. Resetting state to show Welcome Screen.'
          )
          set({
            currentProject: null,
            isProjectLoaded: false
          })
          return { success: false, error: 'Project not loaded in main process' }
        } catch (error) {
          console.error('Failed to sync manifest:', error)
          set({
            currentProject: null,
            isProjectLoaded: false,
            error: error.message
          })
          return { success: false, error: error.message }
        }
      },

      // Update tree in main process
      updateTree: async (tree) => {
        if (!isElectron()) {
          return { success: false, error: 'Not running in Electron' }
        }

        try {
          const result = await window.api.project.updateTree(tree)
          if (result.success) {
            set((state) => ({
              currentProject: {
                ...state.currentProject,
                manifest: {
                  ...state.currentProject.manifest,
                  tree
                }
              }
            }))
          }
          return result
        } catch (error) {
          console.error('Failed to update tree:', error)
          return { success: false, error: error.message }
        }
      },

      clearError: () => set({ error: null })
    }),
    {
      name: 'project-storage', // name of the item in the storage (must be unique)
      partialize: (state) => ({
        recentProjects: state.recentProjects,
        currentProject: state.currentProject,
        isProjectLoaded: state.isProjectLoaded
      })
    }
  )
)

export default useProjectStore
