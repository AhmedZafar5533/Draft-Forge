import { useStore } from '../store/store'
import { createAuthenticatedRequest } from './authenticatedRequest'
import { useProjectStore } from '../store/projectStore'
import { projectAISignal } from './projectAIControl'

export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'
const request = createAuthenticatedRequest({
  fetch: (...args) => fetch(...args),
  refresh: () => window.api?.auth?.refreshSession?.(),
  getToken: () => useStore.getState().token,
  saveSession: (session) => {
    useStore.getState().setToken(session.token)
    if (session.profile) useStore.getState().setUserProfile(session.profile)
  },
  requestId: () => crypto.randomUUID()
})

export async function aiRequest(endpoint, { token, ...options } = {}) {
  const providerTask =
    (options.method || 'GET') !== 'GET' &&
    !['/bible', '/bible/patch', '/rules/verify'].includes(endpoint)
  if (providerTask && useProjectStore.getState().currentProject?.manifest?.aiSettings?.paused)
    throw new Error('Project AI is paused. Resume it in AI controls to continue.')
  const deadline = endpoint === '/critique' ? 1200000 : 300000
  const response = await request(`${API_URL}${endpoint}`, {
    token,
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-Client-Secret': import.meta.env.VITE_APP_SECRET || '',
      ...options.headers
    },
    signal: AbortSignal.any([
      ...(options.signal ? [options.signal] : []),
      ...(providerTask ? [projectAISignal()] : []),
      AbortSignal.timeout(deadline)
    ])
  })
  const project = useProjectStore.getState().currentProject
  if (
    response.ok &&
    (options.method || 'GET') !== 'GET' &&
    ['/bible', '/bible/patch'].includes(endpoint) &&
    project
  )
    window.api?.sync?.changed?.(project.path).catch(() => {})
  return response
}
