import { recoverRuleCommit, verifyRuleBackupSnapshot } from './storyRuleStore.js'
import { exportProjectChats } from './projectAIMetadata.js'
import { restoreProject } from './restoreProject.js'
import { assertTrustedSender } from './ipcSecurity'
import { resolveWithin } from './projectPaths'
import { loadBackupKey, saveBackupKey, createBackupKey } from './BackupKeyStore'
import { createHash, randomUUID } from 'crypto'
import { ipcMain, BrowserWindow, dialog } from 'electron'
import path from 'path'
import fs from 'fs'

import CryptoService from './CryptoService'
import R2SyncService from './R2SyncService'
import SupabaseAuthService from './SupabaseAuthService'

// ── Constants ──────────────────────────────────────────────────────────────
// Derive backend base URL from VITE_API_URL (which includes /api suffix) so we
// always hit the correct local or production server without needing a separate env var.
// e.g. VITE_API_URL='http://localhost:3001/api' → BACKEND_URL='http://localhost:3001'
const _rawApiUrl =
  process.env.VITE_API_URL || process.env.BACKEND_URL || 'http://localhost:3001/api'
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
    this.userParams = null // { userId, salt }
    this.debounceTimer = null
  }

  // ── Initialization ─────────────────────────────────────────────────────────

  async init() {
    console.log('[SyncManager] Initializing IPC handlers...')

    // ── Char count driven debounce ──
    ipcMain.removeAllListeners('editor:char-count-update')
    ipcMain.on('editor:char-count-update', (event, { charCount, projectId, projectPath }) => {
      assertTrustedSender(event)
      if (projectPath !== this.currentProject?.path) return
      this.handleCharCountUpdate(charCount, projectId, projectPath)
    })

    // ── Utility: safe (re-)register handle ──
    const safeHandle = (channel, handler) => {
      try {
        ipcMain.removeHandler(channel)
      } catch {
        /* Optional operation; failure leaves the current state unchanged. */
      }
      ipcMain.handle(channel, (event, ...args) => {
        assertTrustedSender(event)
        return handler(event, ...args)
      })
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
          console.log(
            '[SyncManager] auth:saveSession — keys initialized for user:',
            sessionData.user.id
          )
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

    safeHandle('sync:exportRecoveryKey', async () => {
      const user = SupabaseAuthService.getProfile()?.id
      if (!user) throw new Error('Please sign in first')
      const key = loadBackupKey(user)
      if (!key) throw new Error('No backup key exists on this device')
      const result = await dialog.showSaveDialog({
        title: 'Save backup recovery key somewhere secure',
        defaultPath: 'zen-writer-recovery.json',
        filters: [{ name: 'Recovery key', extensions: ['json'] }]
      })
      if (result.canceled) return { cancelled: true }
      fs.writeFileSync(
        result.filePath,
        JSON.stringify({ version: 2, userId: user, key: key.toString('base64') }),
        { mode: 0o600 }
      )
      return { success: true }
    })
    safeHandle('sync:importRecoveryKey', async () => {
      const user = SupabaseAuthService.getProfile()?.id
      if (!user) throw new Error('Please sign in first')
      const result = await dialog.showOpenDialog({
        title: 'Import backup recovery key',
        properties: ['openFile'],
        filters: [{ name: 'Recovery key', extensions: ['json'] }]
      })
      if (result.canceled) return { cancelled: true }
      const record = JSON.parse(fs.readFileSync(result.filePaths[0], 'utf8'))
      if (record.version !== 2 || record.userId !== user)
        throw new Error('This recovery key belongs to another account')
      const key = Buffer.from(record.key || '', 'base64')
      if (key.length !== 32) throw new Error('Invalid recovery key')
      const marker = JSON.parse(
        (await R2SyncService.downloadFile('.config/key-version.json')).toString()
      )
      if (marker.fingerprint !== createHash('sha256').update(key).digest('hex'))
        throw new Error('Recovery key does not match the cloud backup')
      saveBackupKey(user, key)
      await this.initializeKeys(user)
      return { success: true }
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
    try {
      await this.initializeKeys(userId)
      this.keyError = null
    } catch (error) {
      this.keyError = error.message
      this.userParams = null
      console.error('[Sync]', error.message)
    }
  }

  async logout() {
    await SupabaseAuthService.logout()
    this.userParams = null
    CryptoService.reset()
    this.keyError = null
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
            const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=')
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
      console.error(
        '[SyncManager] initializeKeys error: userId is empty and could not be resolved.'
      )
      throw new Error(
        'Missing User ID or Salt for key derivation: user profile ID could not be resolved.'
      )
    }

    this.userParams = null
    CryptoService.reset()
    let key = loadBackupKey(activeUserId)
    let marker = null
    try {
      marker = JSON.parse((await R2SyncService.downloadFile('.config/key-version.json')).toString())
    } catch (error) {
      if (error.status !== 404) throw error
    }
    if (marker && (!key || createHash('sha256').update(key).digest('hex') !== marker.fingerprint)) {
      throw new Error(
        'Import your backup recovery key from the original device before syncing or restoring.'
      )
    }
    if (!key) key = createBackupKey(activeUserId)
    // Older encrypted backups remain readable without weakening new backups.
    try {
      const salt = await R2SyncService.downloadFile('.config/config.salt')
      await CryptoService.deriveKey(activeUserId, salt, true)
    } catch (error) {
      if (error.status !== 404) throw error
    }
    if (!marker)
      await R2SyncService.uploadBuffer(
        '.config/key-version.json',
        Buffer.from(
          JSON.stringify({
            version: 2,
            fingerprint: createHash('sha256').update(key).digest('hex')
          })
        ),
        'application/json',
        null
      )
    CryptoService.setKey(key)
    this.userParams = { userId: activeUserId }
    this.keyError = null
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
      return { status: 'error', message: this.keyError || 'Not authenticated or no project open' }
    }

    this.isSyncing = true
    this.syncVersion = R2SyncService.configurationVersion
    console.log('[SyncManager] Starting R2 sync...')

    try {
      const projectPath = this.currentProject.path
      const manifestPath = path.join(projectPath, 'manifest.json')
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
      if (!manifest.id) {
        manifest.id = randomUUID()
        fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
      }
      const projectName = `${path.basename(projectPath)}--${manifest.id}`
      const indexPath = path.join(projectPath, '.sync-index.json')
      try {
        this.syncIndex = JSON.parse(fs.readFileSync(indexPath, 'utf8'))
      } catch {
        this.syncIndex = {}
      }
      this.syncIndexPath = indexPath

      exportProjectChats(projectPath, manifest.id, this.userParams.userId)
      const canon = await R2SyncService._apiRequest(
        'GET',
        `/api/bible?project_id=${encodeURIComponent(manifest.id)}`
      )
      recoverRuleCommit(projectPath)
      const bibleFile = path.join(projectPath, '.ai', 'bible.json')
      fs.writeFileSync(
        bibleFile + '.tmp',
        JSON.stringify({
          projectId: manifest.id,
          ownerId: this.userParams.userId,
          bible: canon.bible
        }),
        { mode: 0o600 }
      )
      fs.renameSync(bibleFile + '.tmp', bibleFile)

      // Fetch remote file index for this project once (avoids per-file API calls)
      const remoteFiles = await R2SyncService.listProjectFiles(projectName)
      const previousManifest = this.syncIndex['manifest.json']
      if (
        remoteFiles.has('manifest.json') &&
        previousManifest?.etag !== remoteFiles.get('manifest.json').etag
      )
        throw new Error('Cloud backup changed. Restore to a separate folder before continuing.')

      // Sync custom-dictionary.txt (if exists)
      const dictPath = path.join(projectPath, 'custom-dictionary.txt')
      if (fs.existsSync(dictPath)) {
        await this._syncFile(dictPath, projectName, 'custom-dictionary.txt', remoteFiles)
      }

      // Sync subfolders
      const foldersToSync = ['Documents', 'Notes', 'assets', '.snapshots', '.consistency', '.ai']
      for (const folder of foldersToSync) {
        const localDir = path.join(projectPath, folder)
        if (fs.existsSync(localDir)) {
          await this._syncDir(localDir, projectName, folder, remoteFiles)
        }
      }

      for (const relativePath of Object.keys(this.syncIndex)) {
        if (!fs.existsSync(resolveWithin(projectPath, relativePath))) {
          // Omit deletions from the committed manifest. Retain remote objects
          // because R2 does not document conditional DELETE support.
          delete this.syncIndex[relativePath]
        }
      }
      // Sync manifest.json (always)
      verifyRuleBackupSnapshot(projectPath, this.syncIndex)
      await this._syncFile(
        path.join(projectPath, 'manifest.json'),
        projectName,
        'manifest.json',
        remoteFiles
      )

      fs.writeFileSync(this.syncIndexPath + '.tmp', JSON.stringify(this.syncIndex))
      fs.renameSync(this.syncIndexPath + '.tmp', this.syncIndexPath)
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
    if (this.syncVersion !== R2SyncService.configurationVersion)
      throw new Error('Cloud account changed during backup')
    resolveWithin(this.currentProject.path, localPath)
    if (!fs.existsSync(localPath) || /\.tmp(?:_|\.)|\.tmp$|\.bak$|\.corrupt$/.test(relName)) return
    let content = fs.readFileSync(localPath)
    const isManifest = relName === 'manifest.json'
    if (isManifest) {
      const files = Object.fromEntries(
        Object.entries(this.syncIndex)
          .filter(([name]) => name !== 'manifest.json')
          .map(([name, entry]) => [name, entry.hash])
      )
      content = Buffer.from(
        JSON.stringify(
          { ...JSON.parse(content.toString('utf8')), cloudBackup: { version: 2, files } },
          null,
          2
        )
      )
    }
    const hash = createHash('sha256').update(content).digest('hex')
    const remoteName = isManifest ? relName : `.backup-content/${hash}`
    const remote = remoteFiles.get(remoteName)
    if (
      isManifest &&
      this.syncIndex[relName]?.hash === hash &&
      this.syncIndex[relName]?.etag === remote?.etag
    )
      return
    if (!isManifest && remote) {
      this.syncIndex[relName] = { hash, etag: remote.etag }
      return
    }
    const result = await R2SyncService.uploadLocalFile(
      localPath,
      `${projectName}/${remoteName}`,
      CryptoService,
      isManifest ? remote?.etag || null : null,
      content
    )
    if (!result.etag) throw new Error('Cloud upload did not return a version identifier')
    remoteFiles.set(remoteName, { etag: result.etag })
    this.syncIndex[relName] = { hash, etag: result.etag }
    // File blobs are immutable. Publishing manifest.json is the commit point;
    // interrupted uploads leave the last committed backup fully readable.
    if (isManifest) {
      fs.writeFileSync(this.syncIndexPath + '.tmp', JSON.stringify(this.syncIndex))
      fs.renameSync(this.syncIndexPath + '.tmp', this.syncIndexPath)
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
      if (fs.lstatSync(localEntry).isSymbolicLink())
        throw new Error('Symlinks cannot be included in backups')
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
      return {
        success: false,
        error: this.keyError || 'Encryption keys not initialized. Please authenticate first.'
      }
    }

    const sendProgress = (data) => {
      try {
        const win = BrowserWindow.getAllWindows()[0]
        if (win && !win.isDestroyed()) win.webContents.send('import:progress', data)
      } catch {
        /* Optional operation; failure leaves the current state unchanged. */
      }
    }

    console.log(`[SyncManager] Importing "${projectName}" to ${destPath}`)
    sendProgress({
      phase: 'discovering',
      projectName,
      currentFile: '',
      processed: 0,
      total: 0,
      percent: 0
    })

    // 1. List all remote files for this project
    const remoteFiles = await R2SyncService.listProjectFiles(projectName)
    return restoreProject({
      projectName,
      destPath,
      remoteFiles,
      ownerId: this.userParams.userId,
      download: (remote, local) => R2SyncService.downloadToFile(remote, local, CryptoService),
      progress: sendProgress
    })
  }
}

export default new SyncManager()
