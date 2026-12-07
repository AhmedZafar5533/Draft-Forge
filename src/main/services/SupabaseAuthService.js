import { BrowserWindow, safeStorage } from 'electron'

class SupabaseAuthService {
  constructor() {
    this.store = null
    this.session = null // { access_token, refresh_token, user }
    this.apiUrl = process.env.VITE_API_URL || 'http://localhost:3001/api'
    this.refreshInterval = null
    this._googleAuthAbortController = null
  }

  /**
   * Check if JWT token is expired or expiring within marginSeconds (default 5 min)
   */
  isTokenExpired(token, marginSeconds = 300) {
    if (!token) return true
    try {
      const parts = token.split('.')
      if (parts.length < 2) return true
      const base64Url = parts[1]
      const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/')
      const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=')
      const payload = JSON.parse(Buffer.from(padded, 'base64').toString('utf8'))
      if (!Number.isFinite(payload.exp)) return true
      const now = Math.floor(Date.now() / 1000)
      return payload.exp - now < marginSeconds
    } catch {
      return true
    }
  }

  /**
   * Refreshes access token using refresh_token against backend /api/auth/refresh
   */
  async refreshSession() {
    if (!this.refreshJob) {
      this.refreshJob = this._refreshSession().finally(() => {
        this.refreshJob = null
      })
    }
    return this.refreshJob
  }

  async _refreshSession() {
    if (!this.session || !this.session.refresh_token) {
      console.warn('[SupabaseAuthService] Cannot refresh session — no refresh token available')
      return { success: false, error: 'No refresh token available' }
    }

    try {
      console.log('[SupabaseAuthService] Attempting session refresh with backend...')
      const response = await fetch(`${this.apiUrl}/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Client-Secret': process.env.VITE_APP_SECRET || ''
        },
        body: JSON.stringify({ refresh_token: this.session.refresh_token })
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        console.error('[SupabaseAuthService] Refresh request failed:', response.status, errorData)
        if (response.status === 401 || response.status === 400) {
          await this.logout()
        }
        return { success: false, error: errorData.error || 'Refresh failed' }
      }

      const data = await response.json()
      const sessionObj = data.session || (data.access_token ? data : null)
      if (sessionObj && sessionObj.access_token) {
        const updatedSession = {
          ...(this.session || {}),
          ...sessionObj,
          access_token: sessionObj.access_token,
          refresh_token: sessionObj.refresh_token || this.session?.refresh_token,
          user:
            sessionObj.user && sessionObj.user.id
              ? sessionObj.user
              : this.session
                ? this.session.user
                : {}
        }
        await this.saveSession(updatedSession)
        console.log('[SupabaseAuthService] Session refreshed successfully!')
        return { success: true, profile: updatedSession.user, token: updatedSession.access_token }
      } else {
        throw new Error('Refresh response missing access_token')
      }
    } catch (err) {
      console.error('[SupabaseAuthService] Session refresh error:', err)
      return { success: false, error: err.message }
    }
  }

  /**
   * Ensures the active session has a valid, non-expired access token.
   * Auto-refreshes if token is expiring within 5 minutes.
   */
  async ensureValidToken() {
    if (!this.session) return null
    if (this.isTokenExpired(this.session.access_token)) {
      if (this.session.refresh_token) {
        console.log(
          '[SupabaseAuthService] Access token expired or expiring soon; auto-refreshing...'
        )
        const res = await this.refreshSession()
        if (res.success) {
          return res.token
        }
      }
    }
    return this.session ? this.session.access_token : null
  }

  /**
   * Initializes the secure store and loads any active sessions on startup.
   */
  async init() {
    try {
      const StoreModule = await import('electron-store')
      const StoreClass = StoreModule.default?.default || StoreModule.default || StoreModule
      this.store = new StoreClass({
        name: 'supabase_auth_state',
        defaults: {}
      })

      await this.loadSession()

      if (this.session && this.session.refresh_token) {
        await this.ensureValidToken()
      }

      // Periodic background refresh every 20 minutes (access tokens last 1 hour)
      if (this.refreshInterval) clearInterval(this.refreshInterval)
      this.refreshInterval = setInterval(
        () => {
          if (this.session && this.session.refresh_token) {
            console.log('[SupabaseAuthService] Executing 20-min periodic token refresh...')
            this.ensureValidToken().catch((err) =>
              console.error('[SupabaseAuthService] Periodic token refresh error:', err)
            )
          }
        },
        20 * 60 * 1000
      )

      console.log('[SupabaseAuthService] Initialized. Authenticated:', this.isAuthenticated)
    } catch (err) {
      console.error('[SupabaseAuthService] Initialization failed:', err)
    }
  }

  get isAuthenticated() {
    return !!(this.session && this.session.access_token)
  }

  getToken() {
    return this.session ? this.session.access_token : null
  }

  getProfile() {
    return this.session ? this.session.user : null
  }

  /**
   * Save session securely using safeStorage.
   */
  async saveSession(sessionData) {
    if (sessionData && sessionData.access_token) {
      if (!sessionData.user) {
        sessionData.user = {}
      }
      if (!sessionData.user.id) {
        try {
          const parts = sessionData.access_token.split('.')
          if (parts.length >= 2) {
            const base64Url = parts[1]
            const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/')
            const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=')
            const payload = JSON.parse(Buffer.from(padded, 'base64').toString('utf8'))
            sessionData.user.id = payload.sub || payload.id
            sessionData.user.email = sessionData.user.email || payload.email
            sessionData.user.name =
              sessionData.user.name ||
              payload.user_metadata?.full_name ||
              payload.user_metadata?.name ||
              sessionData.user.email?.split('@')[0] ||
              'User'
            console.log(
              '[SupabaseAuthService] saveSession — populated missing user profile from JWT:',
              sessionData.user
            )
          }
        } catch (err) {
          console.error('[SupabaseAuthService] saveSession — failed to parse JWT payload:', err)
        }
      }
    }

    this.session = sessionData

    // Broadcast success to frontend
    if (sessionData && sessionData.user) {
      BrowserWindow.getAllWindows().forEach((win) => {
        win.webContents.send('auth:success', sessionData.user)
      })
    }

    if (!this.store) return

    try {
      const json = JSON.stringify(sessionData)
      if (
        safeStorage.isEncryptionAvailable() &&
        safeStorage.getSelectedStorageBackend?.() !== 'basic_text'
      ) {
        const encrypted = safeStorage.encryptString(json)
        this.store.set('session_encrypted', encrypted.toString('base64'))
      } else {
        console.warn(
          '[SupabaseAuthService] Secure storage unavailable; session remains in memory only'
        )
        this.store.delete('session')
        this.store.delete('session_encrypted')
      }
    } catch (err) {
      console.error('[SupabaseAuthService] Failed to securely save session:', err)
    }
  }

  /**
   * Load securely saved session.
   */
  async loadSession() {
    if (!this.store) return

    try {
      const encrypted = this.store.get('session_encrypted')
      if (encrypted && safeStorage.isEncryptionAvailable()) {
        const buffer = Buffer.from(encrypted, 'base64')
        const json = safeStorage.decryptString(buffer)
        this.session = JSON.parse(json)
        return
      }

      // Fallback/Plaintext
      const plaintext = this.store.get('session')
      if (plaintext) {
        this.session = plaintext
        // Migrate to encrypted if possible
        await this.saveSession(plaintext)
        this.store.delete('session')
      }
    } catch (err) {
      console.error('[SupabaseAuthService] Failed to load secure session:', err)
      this.session = null
    }
  }

  /**
   * Clears the active session and logs out locally.
   */
  async logout() {
    this._googleAuthAbortController?.abort()
    if (this.refreshInterval) {
      clearInterval(this.refreshInterval)
      this.refreshInterval = null
    }
    this.session = null
    if (this.store) {
      this.store.clear()
    }

    // Notify all open windows
    BrowserWindow.getAllWindows().forEach((win) => {
      win.webContents.send('auth:logout')
    })
    console.log('[SupabaseAuthService] User logged out')
  }

  /**
   * Performs Google OAuth authentication via the user's default system browser.
   * This complies with Google's secure browser policy (RFC 8252) and prevents 403 disallowed_useragent.
   */
  async authenticateGoogle() {
    if (this._googleAuthAbortController) {
      this._googleAuthAbortController.abort()
    }
    this._googleAuthAbortController = new AbortController()
    const { signal } = this._googleAuthAbortController

    try {
      const crypto = await import('node:crypto')
      const state = crypto.randomUUID()
      const loginUrl = `${this.apiUrl}/auth/login-url-redirect?state=${encodeURIComponent(state)}`

      console.log('[SupabaseAuthService] Launching Google OAuth in system default browser...')
      const electron = await import('electron')
      if (signal.aborted) throw new Error('Authentication aborted')
      if (electron.shell?.openExternal) {
        await electron.shell.openExternal(loginUrl)
      } else if (electron.default?.shell?.openExternal) {
        await electron.default.shell.openExternal(loginUrl)
      } else {
        throw new Error('Unable to open the system browser for authentication')
      }

      const startTime = Date.now()
      const TIMEOUT_MS = 3 * 60 * 1000 // 3 minutes timeout
      const POLL_PAUSE_MS = 800

      while (Date.now() - startTime < TIMEOUT_MS) {
        if (signal.aborted) {
          throw new Error('Authentication aborted')
        }

        try {
          const response = await fetch(
            `${this.apiUrl}/auth/session-poll?state=${encodeURIComponent(state)}`,
            {
              headers: {
                'X-Client-Secret': process.env.VITE_APP_SECRET || ''
              },
              signal: AbortSignal.any([
                signal,
                AbortSignal.timeout(
                  Math.max(1, Math.min(28000, TIMEOUT_MS - (Date.now() - startTime)))
                )
              ])
            }
          )

          if (response.ok) {
            const data = await response.json()
            if (data.success && data.session && data.session.access_token) {
              console.log('[SupabaseAuthService] Received Google OAuth session from backend!')
              const sessionData = data.session

              // The backend verified the token and supplied its authenticated user.
              if (signal.aborted) throw new Error('Authentication aborted')
              if (!sessionData.user?.id)
                throw new Error('Invalid authentication session from backend')
              await this.saveSession(sessionData)
              return {
                success: true,
                profile: sessionData.user,
                token: sessionData.access_token
              }
            }

            if (data.expired) {
              throw new Error('Google sign-in session expired. Please try again.')
            }
          } else if (response.status < 500 && response.status !== 429) {
            const data = await response.json().catch(() => ({}))
            const error = new Error(
              data.error || `Authentication request failed (${response.status})`
            )
            error.authTerminal = true
            throw error
          }
        } catch (err) {
          if (signal.aborted) {
            throw new Error('Authentication aborted')
          }
          if (err.name === 'TimeoutError' || err.message?.includes('timeout')) {
            // Expected long-poll timeout, loop continues
          } else if (
            err.message?.includes('session expired') ||
            err.message?.includes('authentication session') ||
            err.authTerminal
          ) {
            throw err
          } else {
            console.warn('[SupabaseAuthService] Google session poll warning:', err.message)
          }
        }

        await new Promise((resolve) => setTimeout(resolve, POLL_PAUSE_MS))
      }

      throw new Error('Google sign-in timed out. Please try again.')
    } finally {
      if (this._googleAuthAbortController?.signal === signal) {
        this._googleAuthAbortController = null
      }
    }
  }

  /**
   * Opens the OAuth login window and intercepts the session tokens.
   */
  authenticate(targetPath = '/auth/login') {
    if (targetPath.includes('login-url-redirect') || targetPath.includes('google')) {
      return this.authenticateGoogle()
    }
    return new Promise((resolve, reject) => {
      let authWindow = null
      let isResolved = false

      const cleanup = () => {
        if (authWindow) {
          authWindow.destroy()
          authWindow = null
        }
      }

      try {
        console.log('[SupabaseAuthService] Launching unified login BrowserWindow...')

        // Open custom BrowserWindow for Email/Google Auth
        authWindow = new BrowserWindow({
          width: 580,
          height: 680,
          show: false,
          alwaysOnTop: true,
          autoHideMenuBar: true,
          title: 'Sign In — Zen Writer',
          webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true
          }
        })

        // Once page loads, show the window
        authWindow.once('ready-to-show', () => {
          authWindow.show()
        })

        const handleNavigation = (urlStr) => {
          try {
            const parsedUrl = new URL(urlStr)

            // Look for redirection to backend success page
            if (parsedUrl.origin !== new URL(this.apiUrl).origin || isResolved) return
            if (
              parsedUrl.pathname === '/api/auth/success' ||
              parsedUrl.pathname.endsWith('/auth/success')
            ) {
              const access_token = parsedUrl.searchParams.get('access_token')
              const refresh_token = parsedUrl.searchParams.get('refresh_token')
              const provider_token = parsedUrl.searchParams.get('provider_token')
              const provider_refresh_token = parsedUrl.searchParams.get('provider_refresh_token')

              let id = parsedUrl.searchParams.get('id')
              let email = parsedUrl.searchParams.get('email')
              let name = parsedUrl.searchParams.get('name')

              // Fallback: If id is missing, decode the JWT payload directly
              if (!id && access_token) {
                try {
                  const parts = access_token.split('.')
                  if (parts.length >= 2) {
                    const base64Url = parts[1]
                    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/')
                    const padded = base64.padEnd(
                      base64.length + ((4 - (base64.length % 4)) % 4),
                      '='
                    )
                    const payload = JSON.parse(Buffer.from(padded, 'base64').toString('utf8'))
                    id = payload.sub || payload.id
                    email = email || payload.email
                    name =
                      name ||
                      payload.user_metadata?.full_name ||
                      payload.user_metadata?.name ||
                      email?.split('@')[0] ||
                      'User'
                    console.log('[SupabaseAuthService] Reconstructed profile from JWT payload:', {
                      id,
                      email,
                      name
                    })
                  }
                } catch (decodeErr) {
                  console.error('[SupabaseAuthService] Failed to decode JWT payload:', decodeErr)
                }
              }

              if (access_token) {
                const sessionData = {
                  access_token,
                  refresh_token,
                  provider_token,
                  provider_refresh_token,
                  user: { id, email, name }
                }

                isResolved = true
                fetch(`${this.apiUrl}/auth/me`, {
                  headers: { Authorization: `Bearer ${access_token}` },
                  signal: AbortSignal.timeout(10000)
                })
                  .then(async (response) => {
                    if (!response.ok) throw new Error('Authentication could not be verified')
                    const verified = await response.json()
                    sessionData.user = verified.user
                    await this.saveSession(sessionData)
                  })
                  .then(() => {
                    isResolved = true
                    cleanup()
                    resolve({ success: true, profile: sessionData.user, token: access_token })
                  })
                  .catch((error) => {
                    cleanup()
                    reject(error)
                  })
              } else {
                reject(new Error('Authentication succeeded but returned no session access token'))
              }
            }
          } catch {
            // Ignore URL parsing errors on intermediate redirects
          }
        }

        authWindow.webContents.on('will-navigate', (event, urlStr) => {
          handleNavigation(urlStr)
        })

        authWindow.webContents.on('did-navigate', (event, urlStr) => {
          handleNavigation(urlStr)
        })

        authWindow.on('closed', () => {
          if (!isResolved) {
            reject(new Error('Authentication window closed by user'))
          }
        })

        // Load the backend-served Login/Signup UI or provider direct endpoint
        authWindow.loadURL(`${this.apiUrl}${targetPath}`)
      } catch (err) {
        cleanup()
        console.error('[SupabaseAuthService] Auth flow error:', err)
        reject(err)
      }
    })
  }
}

export default new SupabaseAuthService()
