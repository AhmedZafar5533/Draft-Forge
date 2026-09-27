import { ipcMain, BrowserWindow } from 'electron'
import path from 'path'
import fs from 'fs'

import CryptoService from './CryptoService'
import R2SyncService from './R2SyncService'
import SupabaseAuthService from './SupabaseAuthService'

// ── Constants ──────────────────────────────────────────────────────────────
// Derive backend base URL from VITE_API_URL (which includes /api suffix) so we
// always hit the correct local or production server without needing a separate env var.
// e.g. VITE_API_URL='http://localhost:3001/api' → BACKEND_URL='http://localhost:3001'
const _rawApiUrl = process.env.VITE_API_URL || process.env.BACKEND_URL || 'http://localhost:3001/api'
const BACKEND_URL = _rawApiUrl.replace(/\/api\/?$/, '')

/**
 * SyncManager
 * ─────────────────────────────────────────────────────────────────────────────
 * Orchestrates file sync between the local project and Cloudflare R2.
 * Uses R2SyncService (presigned URLs via backend) instead of Google Drive.
 * ─────────────────────────────────────────────────────────────────────────────
 */
class SyncManager {
  constructor() {
    this.isSyncing = false
    this.lastSyncedChars = 0
    this.lastSyncTime = 0
    this.currentProject = null // { path, id }
    this.userParams = null     // { userId, salt }
    this.debounceTimer = null
  }

  // ── Initialization ─────────────────────────────────────────────────────────

  async init() {
    console.log('[SyncManager] Initializing IPC handlers...')

    // ── Char count driven debounce ──
    ipcMain.removeAllListeners('editor:char-count-update')
    ipcMain.on('editor:char-count-update', (event, { charCount, projectId, projectPath }) => {
      this.handleCharCountUpdate(charCount, projectId, projectPath)
    })

    // ── Utility: safe (re-)register handle ──
    const safeHandle = (channel, handler) => {
      try { ipcMain.removeHandler(channel) } catch (_) {}
      ipcMain.handle(channel, handler)
      console.log(`[SyncManager] Registered handler: ${channel}`)
    }

    // ── IPC Handlers ──
    safeHandle('sync:now', async () => this.syncNow())

    safeHandle('auth:google', async () => {
      try {
        const result = await SupabaseAuthService.authenticate('/auth/login-url-redirect')
        await this._onAuthSuccess(result.profile.id)
        return result
      } catch (err) {
        console.error('[SyncManager] auth:google failed', err)
        return { success: false, error: err.message }
      }
    })

    safeHandle('auth:status', async () => {
      await SupabaseAuthService.ensureValidToken()
      return {
        isAuthenticated: SupabaseAuthService.isAuthenticated,
        token: SupabaseAuthService.getToken(),
        profile: SupabaseAuthService.getProfile()
      }
    })

    safeHandle('auth:logout', async () => {
      await this.logout()
      return { success: true }
    })

    safeHandle('auth:getToken', async () => {
      await SupabaseAuthService.ensureValidToken()
      return SupabaseAuthService.getToken()
    })

    safeHandle('auth:refreshSession', async () => {
      return await SupabaseAuthService.refreshSession()
    })

    safeHandle('auth:saveSession', async (event, sessionData) => {
      await SupabaseAuthService.saveSession(sessionData)
      // Initialize encryption keys and configure R2 now that we have a valid session.
      // This is the critical step that allows syncNow() to proceed.
      try {
        if (sessionData && sessionData.user && sessionData.user.id) {
          await this._onAuthSuccess(sessionData.user.id)
          console.log('[SyncManager] auth:saveSession — keys initialized for user:', sessionData.user.id)
        }
      } catch (err) {
        console.error('[SyncManager] auth:saveSession — key init failed:', err)
      }
      return { success: true }
    })

    safeHandle('sync:listProjects', async () => {
      try {
        if (!R2SyncService.isConfigured) {
          return { success: false, error: 'Not authenticated' }
        }
        const projects = await R2SyncService.listProjects()
        return { success: true, projects }
      } catch (err) {
        console.error('[SyncManager] sync:listProjects failed', err)
        return { success: false, error: err.message }
      }
    })

    safeHandle('sync:importProject', async (event, { projectName, destPath }) => {
      try {
        return await this.importProject(projectName, destPath)
      } catch (err) {
        console.error('[SyncManager] sync:importProject failed', err)
        return { success: false, error: err.message }
      }
    })

    // ── Startup: restore session ──
    try {
      await SupabaseAuthService.init()

      if (SupabaseAuthService.isAuthenticated) {
        const profile = SupabaseAuthService.getProfile()
        await this._onAuthSuccess(profile.id)
        console.log('[SyncManager] Session restored for user:', profile.id)
      }
    } catch (e) {
      console.warn('[SyncManager] Silent auth restore failed:', e.message)
    }
  }

  // ── Auth Lifecycle ─────────────────────────────────────────────────────────

  /**
   * Called whenever a successful login completes.
   * Initializes the encryption key and configures R2SyncService.
   */
  async _onAuthSuccess(userId) {
    const token = SupabaseAuthService.getToken()
    R2SyncService.configure({ token, backendUrl: BACKEND_URL })
    await this.initializeKeys(userId)
  }

  async logout() {
    await SupabaseAuthService.logout()
    this.userParams = null
    R2SyncService.configure({ token: null, backendUrl: BACKEND_URL })
  }

  // ── Key Management ─────────────────────────────────────────────────────────

  /**
   * Derive/restore the per-user encryption key.
   * The salt is stored in R2 under a hidden config file.
   */
  async initializeKeys(userId) {
    let activeUserId = userId
    if (!activeUserId) {
      const profile = SupabaseAuthService.getProfile()
      activeUserId = profile?.id
    }

    if (!activeUserId) {
      const token = SupabaseAuthService.getToken()
      if (token) {
        try {
          const parts = token.split('.')
          if (parts.length >= 2) {
            const base64Url = parts[1]
            const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/')
            const padded = base64.padEnd(base64.length + (4 - base64.length % 4) % 4, '=')
            const payload = JSON.parse(Buffer.from(padded, 'base64').toString('utf8'))
            activeUserId = payload.sub || payload.id
            console.log('[SyncManager] Recovered activeUserId from JWT token:', activeUserId)
          }
        } catch (e) {
          console.error('[SyncManager] Failed to recover activeUserId from JWT token:', e)
        }
      }
    }

    if (!activeUserId) {
      console.error('[SyncManager] initializeKeys error: userId is empty and could not be resolved.')
      throw new Error('Missing User ID or Salt for key derivation: user profile ID could not be resolved.')
    }

    const configRelPath = '.config/config.salt'
    let salt

    try {
      // Try to download existing salt from R2
      const saltBuffer = await R2SyncService.downloadFile(configRelPath)
      salt = saltBuffer.toString('hex')
      console.log('[SyncManager] Restored existing salt from R2')
    } catch (downloadErr) {
      console.warn('[SyncManager] Salt not found in R2, generating new one...')
      // Generate a new salt
      salt = CryptoService.generateSalt()
      try {
        // Attempt to persist it to R2 so future logins restore the same key
        const saltBuffer = Buffer.from(salt, 'hex')
        await R2SyncService.uploadBuffer(configRelPath, saltBuffer, 'text/plain')
        console.log('[SyncManager] Uploaded new salt to R2')
      } catch (uploadErr) {
        // R2 not yet configured — still derive a deterministic local key so
        // userParams is set and syncNow() won't fail with "Not authenticated".
        // When R2 creds are added later, the salt will be persisted on next sync.
        console.warn('[SyncManager] Could not upload salt to R2 (creds not set?). Using local key derivation:', uploadErr.message)
      }
    }

    await CryptoService.deriveKey(activeUserId, salt)
    this.userParams = { userId: activeUserId, salt }
    console.log('[SyncManager] Encryption keys ready for user:', activeUserId)
  }

  // ── Project Context ────────────────────────────────────────────────────────

  setCurrentProject(projectPath) {
    if (!projectPath) {
      this.currentProject = null
      return
    }
    this.currentProject = { path: projectPath, id: null }
    console.log('[SyncManager] Project context set:', projectPath)
  }

  // ── Debounced Sync Trigger ─────────────────────────────────────────────────

  handleCharCountUpdate(charCount, projectId, projectPath) {
    if (!this.userParams) return

    this.currentProject = { id: projectId, path: projectPath }

    const diff = Math.abs(charCount - this.lastSyncedChars)
    if (diff > 200) {
      if (this.debounceTimer) clearTimeout(this.debounceTimer)
      this.debounceTimer = setTimeout(() => this.syncNow(charCount), 10_000)
    }
  }

  // ── Core Sync ──────────────────────────────────────────────────────────────

  async syncNow(charCount = null) {
    if (this.isSyncing) return { status: 'in-progress' }
    if (!this.currentProject || !this.userParams) {
      return { status: 'error', message: 'Not authenticated or no project open' }
    }

    this.isSyncing = true
    console.log('[SyncManager] Starting R2 sync...')

    try {
      const projectPath = this.currentProject.path
      const projectName = path.basename(projectPath)

      // Fetch remote file index for this project once (avoids per-file API calls)
      const remoteFiles = await R2SyncService.listProjectFiles(projectName)

      // Sync manifest.json (always)
      await this._syncFile(
        path.join(projectPath, 'manifest.json'),
        projectName,
        'manifest.json',
        remoteFiles
      )

      // Sync custom-dictionary.txt (if exists)
      const dictPath = path.join(projectPath, 'custom-dictionary.txt')
      if (fs.existsSync(dictPath)) {
        await this._syncFile(dictPath, projectName, 'custom-dictionary.txt', remoteFiles)
      }

      // Sync subfolders
      const foldersToSync = ['Documents', 'Notes', 'assets', '.snapshots']
      for (const folder of foldersToSync) {
        const localDir = path.join(projectPath, folder)
        if (fs.existsSync(localDir)) {
          await this._syncDir(localDir, projectName, folder, remoteFiles)
        }
      }

      this.lastSyncedChars = charCount ?? this.lastSyncedChars
      this.lastSyncTime = Date.now()

      console.log('[SyncManager] Sync complete ✓')
      return { status: 'success', time: this.lastSyncTime }
    } catch (err) {
      console.error('[SyncManager] Sync failed:', err)
      return { status: 'error', message: err.message }
    } finally {
      this.isSyncing = false
    }
  }

  /**
   * Sync a single file.
   * @param {string} localPath     - Absolute local path
   * @param {string} projectName   - Project folder name in R2
   * @param {string} relName       - Path relative to project folder
   * @param {Map}    remoteFiles   - Remote file index
   */
  async _syncFile(localPath, projectName, relName, remoteFiles) {
    if (!fs.existsSync(localPath)) return

    const stats = fs.statSync(localPath)
    const remoteKey = relName
    const remote = remoteFiles.get(remoteKey)

    let shouldUpload = false
    if (!remote) {
      shouldUpload = true
    } else {
      // Compare local mtime vs remote lastModified (30-second tolerance)
      const localTime = stats.mtime.getTime()
      const remoteTime = remote.lastModified.getTime()
      shouldUpload = localTime > remoteTime + 30_000
    }

    if (shouldUpload) {
      console.log(`[SyncManager] Uploading: ${relName}`)
      const r2RelPath = `${projectName}/${relName}`
      await R2SyncService.uploadLocalFile(localPath, r2RelPath, CryptoService)
    }
  }

  /**
   * Recursively sync a local directory.
   * @param {string} localDir     - Absolute local directory
   * @param {string} projectName  - Project folder name in R2
   * @param {string} relDir       - Relative directory path within project
   * @param {Map}    remoteFiles  - Remote file index
   * @param {Function} filterFn   - Optional filename filter
   */
  async _syncDir(localDir, projectName, relDir, remoteFiles, filterFn = null) {
    const entries = fs.readdirSync(localDir)

    for (const entry of entries) {
      const localEntry = path.join(localDir, entry)
      const relEntry = `${relDir}/${entry}`
      const stat = fs.statSync(localEntry)

      if (stat.isDirectory()) {
        await this._syncDir(localEntry, projectName, relEntry, remoteFiles, filterFn)
        continue
      }

      // Apply file filter (e.g., only .json for Documents)
      if (filterFn && !filterFn(entry)) continue

      await this._syncFile(localEntry, projectName, relEntry, remoteFiles)
    }
  }

  // ── Import ─────────────────────────────────────────────────────────────────

  /**
   * Download and restore a project from R2.
   * @param {string} projectName  - Project name (as stored in R2)
   * @param {string} destPath     - Local parent directory to restore into
   */
  async importProject(projectName, destPath) {
    if (!this.userParams) {
      return { success: false, error: 'Encryption keys not initialized. Please authenticate first.' }
    }

    const sendProgress = (data) => {
      try {
        const win = BrowserWindow.getAllWindows()[0]
        if (win && !win.isDestroyed()) win.webContents.send('import:progress', data)
      } catch (_) {}
    }

    console.log(`[SyncManager] Importing "${projectName}" to ${destPath}`)
    sendProgress({ phase: 'discovering', projectName, currentFile: '', processed: 0, total: 0, percent: 0 })

    // 1. List all remote files for this project
    const remoteFiles = await R2SyncService.listProjectFiles(projectName)
    const files = [...remoteFiles.keys()]
    const total = files.length

    sendProgress({ phase: 'downloading', projectName, currentFile: '', processed: 0, total, percent: 0 })

    // 2. Create local project directory
    const projectDir = path.join(destPath, projectName)
    if (!fs.existsSync(projectDir)) fs.mkdirSync(projectDir, { recursive: true })

    // 3. Download each file, decrypt, decompress, write
    let processed = 0
    for (const relPath of files) {
      try {
        sendProgress({
          phase: 'processing',
          projectName,
          currentFile: relPath,
          processed,
          total,
          percent: Math.round((processed / total) * 100)
        })

        const localFilePath = path.join(projectDir, relPath.replace(/\//g, path.sep))
        const r2RelPath = `${projectName}/${relPath}`
        await R2SyncService.downloadToFile(r2RelPath, localFilePath, CryptoService)
        processed++
      } catch (err) {
        console.error(`[SyncManager] Failed to import ${relPath}:`, err)
      }
    }

    console.log(`[SyncManager] Import complete: ${processed}/${total} files`)
    sendProgress({ phase: 'done', projectName, currentFile: '', processed, total, percent: 100 })

    return { success: true, path: projectDir, filesImported: processed }
  }
}

export default new SyncManager()
