import { BrowserWindow, safeStorage } from 'electron'

class SupabaseAuthService {
  constructor() {
    this.store = null
    this.session = null // { access_token, refresh_token, provider_token, provider_refresh_token, user }
    this.apiUrl = process.env.VITE_API_URL || 'http://localhost:3001/api'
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

  getGoogleToken() {
    return this.session ? this.session.provider_token : null
  }

  getProfile() {
    return this.session ? this.session.user : null
  }

  /**
   * Save session securely using safeStorage.
   */
  async saveSession(sessionData) {
    this.session = sessionData
    if (!this.store) return

    try {
      const json = JSON.stringify(sessionData)
      if (safeStorage.isEncryptionAvailable()) {
        const encrypted = safeStorage.encryptString(json)
        this.store.set('session_encrypted', encrypted.toString('base64'))
      } else {
        console.warn('[SupabaseAuthService] safeStorage unavailable, saving session in plaintext')
        this.store.set('session', sessionData)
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
   * Opens the Google OAuth login window and intercepts the session tokens.
   */
  authenticate(targetPath = '/auth/login') {
    return new Promise(async (resolve, reject) => {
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
            if (parsedUrl.pathname === '/api/auth/success' || parsedUrl.pathname.endsWith('/auth/success')) {
              const access_token = parsedUrl.searchParams.get('access_token')
              const refresh_token = parsedUrl.searchParams.get('refresh_token')
              const provider_token = parsedUrl.searchParams.get('provider_token')
              const provider_refresh_token = parsedUrl.searchParams.get('provider_refresh_token')
              
              const id = parsedUrl.searchParams.get('id')
              const email = parsedUrl.searchParams.get('email')
              const name = parsedUrl.searchParams.get('name')

              if (access_token) {
                const sessionData = {
                  access_token,
                  refresh_token,
                  provider_token,
                  provider_refresh_token,
                  user: { id, email, name }
                }

                this.saveSession(sessionData).then(() => {
                  isResolved = true
                  cleanup()

                  // Broadcast success to frontend
                  BrowserWindow.getAllWindows().forEach((win) => {
                    win.webContents.send('auth:success', sessionData.user)
                  })

                  resolve({ success: true, profile: sessionData.user, token: access_token })
                })
              } else {
                reject(new Error('Authentication succeeded but returned no session access token'))
              }
            }
          } catch (e) {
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

  /**
   * Refreshes the Google OAuth token via the backend securely.
   */
  async refreshGoogleToken() {
    if (!this.session || !this.session.provider_refresh_token) {
      throw new Error('No refresh token available to refresh Google Drive session')
    }

    try {
      console.log('[SupabaseAuthService] Refreshing Google Drive token via backend...')
      const response = await fetch(`${this.apiUrl}/auth/refresh-google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          refresh_token: this.session.provider_refresh_token
        })
      })

      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || 'Failed to refresh Google token')
      }

      // Update cached session
      const updatedSession = {
        ...this.session,
        provider_token: data.access_token,
        provider_refresh_token: data.refresh_token || this.session.provider_refresh_token
      }

      await this.saveSession(updatedSession)
      console.log('[SupabaseAuthService] Google Drive token successfully refreshed')
      return data.access_token
    } catch (err) {
      console.error('[SupabaseAuthService] Google token refresh failed:', err)
      throw err
    }
  }
}

export default new SupabaseAuthService()
