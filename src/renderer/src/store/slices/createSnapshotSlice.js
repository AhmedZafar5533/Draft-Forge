/**
 * Snapshot Slice
 * Manages version history state in the frontend
 */
export const createSnapshotSlice = (set, get) => ({
  snapshots: [], // List of { id, timestamp, label, type }
  isLoadingSnapshots: false,
  isSnapshotSidebarOpen: false,
  activeSnapshot: null, // If viewing a snapshot (diff mode)

  // Actions
  loadSnapshots: async (fileId) => {
    set({ isLoadingSnapshots: true })
    try {
      const list = await window.api.snapshot.list(fileId)
      set({ snapshots: list, isLoadingSnapshots: false })
    } catch (err) {
      console.error('Failed to load snapshots:', err)
      get().addNotification('error', `Failed to load snapshots: ${err.message}`)
      set({ snapshots: [], isLoadingSnapshots: false })
    }
  },

  createSnapshot: async (fileId, content, label, isManual = false) => {
    try {
      await window.api.snapshot.create(fileId, content, label, isManual)
      // Reload list
      get().loadSnapshots(fileId)
      return true
    } catch (err) {
      console.error('Failed to create snapshot:', err)
      get().addNotification('error', `Snapshot creation failed: ${err.message}`)
      return false
    }
  },

  pruneSnapshots: async (fileId) => {
    try {
      await window.api.snapshot.prune(fileId)
      get().loadSnapshots(fileId)
      return true
    } catch (err) {
      console.error('Failed to prune snapshots:', err)
      get().addNotification('error', `Failed to prune snapshots: ${err.message}`)
      return false
    }
  },

  viewSnapshot: async (fileId, snapshotId) => {
    // Determine active file logic here if needed
    // Usually triggers a mode switch in Editor
    try {
      const result = await window.api.snapshot.get(fileId, snapshotId)
      if (result.success) {
        set({ activeSnapshot: { id: snapshotId, content: result.content } })
      }
    } catch (err) {
      console.error('Failed to view snapshot:', err)
      get().addNotification('error', `Failed to open snapshot: ${err.message}`)
    }
  },

  closeSnapshotView: () => set({ activeSnapshot: null }),

  toggleSnapshotSidebar: () =>
    set((state) => ({ isSnapshotSidebarOpen: !state.isSnapshotSidebarOpen }))
})
