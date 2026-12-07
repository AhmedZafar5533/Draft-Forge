// Injectable transport keeps the refresh contract testable without a renderer.
export function createAuthenticatedRequest({ fetch, refresh, getToken, saveSession, requestId }) {
  let refreshJob = null
  return async (url, { token, ...options } = {}) => {
    const id = requestId()
    const accessToken = getToken() || token
    const send = (value) => {
      const headers = new Headers(options.headers)
      headers.delete('Authorization')
      if (value) headers.set('Authorization', `Bearer ${value}`)
      headers.set('X-Request-ID', id)
      return fetch(url, { ...options, headers })
    }
    let response = await send(accessToken)
    // Only the authentication middleware can declare that execution never began.
    if (response.status !== 401 || response.headers.get('X-Auth-Rejected') !== 'before-execution')
      return response
    let renewed = getToken()
    if (!renewed || renewed === accessToken) {
      if (!refreshJob) {
        refreshJob = Promise.resolve()
          .then(refresh)
          .then(async (session) => {
            if (!session?.success || !session.token) return null
            await saveSession(session)
            return session.token
          })
          .finally(() => {
            refreshJob = null
          })
      }
      renewed = await refreshJob
    }
    if (renewed && !options.signal?.aborted) response = await send(renewed)
    return response
  }
}
