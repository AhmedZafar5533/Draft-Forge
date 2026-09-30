export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'

export async function aiRequest(endpoint, { token, ...options } = {}) {
  const deadline = endpoint === '/critique' ? 1200000 : 300000
  const send = (accessToken) =>
    fetch(`${API_URL}${endpoint}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        'X-Client-Secret': import.meta.env.VITE_APP_SECRET || '',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...options.headers
      },
      signal: options.signal
        ? AbortSignal.any([options.signal, AbortSignal.timeout(deadline)])
        : AbortSignal.timeout(deadline)
    })
  let response = await send(token)
  if (response.status === 401 && window.api?.auth?.refreshSession) {
    const session = await window.api.auth.refreshSession()
    if (session?.success) response = await send(session.token)
  }
  return response
}
