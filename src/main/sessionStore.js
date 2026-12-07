// Keep project paths out of electron-store's dotted-key syntax. An explicit null
// record prevents clearing a session from resurrecting its older legacy entry.
export function createSessionStore({
  load = async () => {
    const module = await import('electron-store')
    const Store = module.default?.default || module.default || module
    return new Store({ name: 'session_state', defaults: {} })
  },
  log = (error) => console.error('[SessionStore]', error.message)
} = {}) {
  let store, loading
  const getStore = async () => {
    if (store) return store
    if (!loading)
      loading = Promise.resolve()
        .then(load)
        .then((value) => {
          if (!value) throw new Error('Session storage is unavailable')
          store = value
          return value
        })
        .finally(() => {
          loading = null
        })
    return loading
  }
  const key = (project) => `session_v2.${Buffer.from(project).toString('base64url')}`
  const saveSessionState = async (project, data) => {
    if (typeof project !== 'string' || !project) return false
    try {
      const current = await getStore()
      current.set(key(project), { version: 2, data })
      return true
    } catch (error) {
      log(error)
      return false
    }
  }
  const getSessionState = async (project) => {
    if (typeof project !== 'string' || !project) return null
    try {
      const current = await getStore(),
        record = current.get(key(project))
      if (record?.version === 2) return record.data || null
      const legacy = current.get(`session.${project}`) || null
      if (legacy) current.set(key(project), { version: 2, data: legacy })
      return legacy
    } catch (error) {
      log(error)
      return null
    }
  }
  return {
    saveSessionState,
    getSessionState,
    deleteSessionState: (project) => saveSessionState(project, null)
  }
}
const sessions = createSessionStore()
export const saveSessionState = sessions.saveSessionState
export const getSessionState = sessions.getSessionState
export const deleteSessionState = sessions.deleteSessionState
