import { setTimeout as delay } from 'node:timers/promises'

// Consume the complete Fetch response rather than coordinating Electron's
// ClientRequest close/data/end events. Only idempotent reads may be retried.
export async function requestBackendJson({
  fetch,
  url,
  method = 'GET',
  headers,
  body,
  signal,
  timeoutMs = 30000,
  assertCurrent = () => {}
}) {
  const location = new URL(url)
  const endpoint = `${method} ${location.pathname}`
  const deadline = AbortSignal.timeout(timeoutMs)
  const combined = signal ? AbortSignal.any([signal, deadline]) : deadline
  const check = () => {
    if (signal?.aborted) throw signal.reason || new Error('Request cancelled')
    if (deadline.aborted)
      throw Object.assign(
        new Error(`The app service timed out (${endpoint}). Retry when the service is available.`),
        { code: 'SERVICE_TIMEOUT' }
      )
    assertCurrent()
  }
  const attempts = method === 'GET' || method === 'HEAD' ? 2 : 1
  for (let attempt = 0; attempt < attempts; attempt++) {
    check()
    let response, raw
    try {
      response = await fetch(url, { method, headers, body, signal: combined })
      raw = await response.text()
    } catch (cause) {
      check()
      if (attempt + 1 < attempts) {
        await delay(350, undefined, { signal: combined }).catch(() => {
          check()
        })
        continue
      }
      const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
      throw Object.assign(
        new Error(
          `Cannot reach the app service at ${location.host} (${endpoint}). ${local ? 'Check that the backend is running, then retry.' : 'Check your connection and retry.'}`,
          { cause }
        ),
        { code: 'SERVICE_UNAVAILABLE' }
      )
    }
    check()
    let data
    try {
      data = raw ? JSON.parse(raw) : {}
    } catch {
      throw Object.assign(
        new Error(
          `The app service returned ${response.ok ? 'an unreadable response' : `HTTP ${response.status}`} (${endpoint}).`
        ),
        { code: 'SERVICE_INVALID_RESPONSE', status: response.status }
      )
    }
    if (!response.ok) {
      throw Object.assign(
        new Error(
          typeof data?.error === 'string'
            ? data.error
            : `The app service returned HTTP ${response.status} (${endpoint}).`
        ),
        { code: 'SERVICE_HTTP_ERROR', status: response.status }
      )
    }
    return data
  }
}
