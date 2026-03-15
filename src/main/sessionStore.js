// Use a lazy dynamic import for electron-store because it is an ESM-only module
// that behaves weirdly with Vite's main process bundling
let store = null
let initialized = false

async function getStore() {
  if (!initialized) {
    try {
      const StoreModule = await import('electron-store')
      // Handle potential default export nesting
      const StoreClass = StoreModule.default?.default || StoreModule.default || StoreModule
      store = new StoreClass({
        name: 'session_state',
        defaults: {}
      })
      initialized = true
    } catch (e) {
      console.error('[SessionStore] Could not instantiate Store:', e)
    }
  }
  return store
}

export async function saveSessionState(projectId, data) {
  if (!projectId) return false
  try {
    const s = await getStore()
    if (s) s.set(`session.${projectId}`, data)
    return true
  } catch (error) {
    console.error('[SessionStore] Error saving session state:', error)
    return false
  }
}

export async function getSessionState(projectId) {
  if (!projectId) return null
  try {
    const s = await getStore()
    return s ? (s.get(`session.${projectId}`) || null) : null
  } catch (error) {
    console.error('[SessionStore] Error reading session state:', error)
    return null
  }
}

export async function deleteSessionState(projectId) {
  if (!projectId) return
  try {
    const s = await getStore()
    if (s) s.delete(`session.${projectId}`)
  } catch (error) {
    console.error('[SessionStore] Error deleting session state:', error)
  }
}
