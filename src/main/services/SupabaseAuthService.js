import { BrowserWindow, safeStorage } from 'electron'

class SupabaseAuthService {
  constructor() {
    this.store = null
    this.session = null // { access_token, refresh_token, user }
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

                this.saveSession(sessionData).then(() => {
                  isResolved = true
                  cleanup()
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
}

export default new SupabaseAuthService()
