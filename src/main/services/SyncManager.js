import { createBackupQueue } from './backupQueue.js'
import { captureBackup } from './backupCapture.js'
import { writeAtomicFile } from '../../shared/atomicFile.js'
import { recoverRuleCommit, verifyRuleBackupSnapshot, readRules } from './storyRuleStore.js'
import { exportProjectChats } from './projectAIMetadata.js'
import { restoreProject } from './restoreProject.js'
import { assertTrustedSender } from './ipcSecurity'
import { resolveWithin } from './projectPaths'
import { loadBackupKey, saveBackupKey, createBackupKey } from './BackupKeyStore'
import { createHash } from 'crypto'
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
    this.backupQueue = createBackupQueue({
      read: (project) => {
        const file = resolveWithin(project, '.backup-state.json')
        return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null
      },
      write: (project, value) =>
        writeAtomicFile(resolveWithin(project, '.backup-state.json'), JSON.stringify(value)),
      backup: (project) => this._performBackup(project),
      publish: (status) => {
        for (const window of BrowserWindow.getAllWindows())
          if (!window.isDestroyed()) window.webContents.send('sync:status', status)
      }
    })
  }

  // ── Initialization ─────────────────────────────────────────────────────────

  async init() {
    console.log('[SyncManager] Initializing IPC handlers...')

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
    safeHandle('sync:status', async () => this.backupQueue.status())
    safeHandle('sync:changed', async (_event, { projectPath }) => {
      if (projectPath !== this.currentProject?.path) throw new Error('Use the active project')
      this.markDirty(projectPath)
      return { success: true }
    })

    safeHandle('auth:google', async () => {
      try {
        const result = await SupabaseAuthService.authenticateGoogle()
        if (result && result.success && result.profile?.id) {
          await this._onAuthSuccess(result.profile.id)
        }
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
      if (this.currentProject) this.backupQueue.markDirty(this.currentProject.path)
      this.backupQueue.setEnabled(true)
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
      if (this.currentProject) this.backupQueue.markDirty(this.currentProject.path)
      this.backupQueue.setEnabled(true)
    } catch (error) {
      this.keyError = error.message
      this.userParams = null
      this.backupQueue.setEnabled(false)
      console.error('[Sync]', error.message)
    }
  }

  async logout() {
    this.backupQueue.setEnabled(false)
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
    this.currentProject = projectPath ? { path: projectPath, id: null } : null
    try {
      this.backupQueue.setProject(projectPath)
      // Opening also detects edits made while the app was closed.
      if (projectPath) this.backupQueue.markDirty(projectPath)
    } catch (error) {
      console.error('[Backup progress]', error.message)
      this.publishBackupError(projectPath, error.message)
    }
  }

  publishBackupError(projectPath, message) {
    for (const window of BrowserWindow.getAllWindows())
      if (!window.isDestroyed())
        window.webContents.send('sync:status', {
          projectPath,
          status: 'error',
          pending: true,
          message
        })
  }

  markDirty(projectPath) {
    try {
      this.backupQueue.markDirty(projectPath)
    } catch (error) {
      this.publishBackupError(projectPath, error.message)
    }
  }

  async syncNow() {
    return this.backupQueue.runNow()
  }

  async _performBackup(projectPath) {
    if (!this.userParams) return { status: 'error', message: this.keyError || 'Not authenticated' }
    this.isSyncing = true
    this.syncVersion = R2SyncService.configurationVersion
    this.backupProjectPath = projectPath
    const ownerId = this.userParams.userId
    let capture
    try {
      const manifestPath = resolveWithin(projectPath, 'manifest.json')
      const initial = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
      if (!initial.id) throw new Error('Open this project again to assign its backup identity')
      const canon = await R2SyncService._apiRequest(
        'GET',
        `/api/bible?project_id=${encodeURIComponent(initial.id)}`
      )
      if (
        this.syncVersion !== R2SyncService.configurationVersion ||
        this.userParams?.userId !== ownerId
      )
        throw new Error('Cloud account changed during backup')
      recoverRuleCommit(projectPath)
      readRules(projectPath, initial.id)
      exportProjectChats(projectPath, initial.id, ownerId)
      const bibleFile = resolveWithin(projectPath, '.ai/bible.json')
      writeAtomicFile(
        bibleFile,
        JSON.stringify({ projectId: initial.id, ownerId, bible: canon.bible })
      )
      capture = captureBackup(projectPath)
      const manifest = JSON.parse(fs.readFileSync(capture.files.get('manifest.json'), 'utf8'))
      const projectName = `${path.basename(projectPath)}--${manifest.id}`
      this.syncIndexPath = resolveWithin(projectPath, '.sync-index.json')
      if (fs.existsSync(this.syncIndexPath))
        this.syncIndex = JSON.parse(fs.readFileSync(this.syncIndexPath, 'utf8'))
      else this.syncIndex = {}
      const remoteFiles = await R2SyncService.listProjectFiles(projectName)
      if (
        remoteFiles.has('manifest.json') &&
        this.syncIndex['manifest.json']?.etag !== remoteFiles.get('manifest.json').etag
      )
        throw new Error('Cloud backup changed. Restore to a separate folder before continuing.')
      for (const [relative, staged] of capture.files) {
        if (relative === 'manifest.json') continue
        await this._syncFile(
          path.join(projectPath, relative),
          projectName,
          relative,
          remoteFiles,
          fs.readFileSync(staged)
        )
      }
      for (const relative of Object.keys(this.syncIndex))
        if (!capture.files.has(relative)) delete this.syncIndex[relative]
      // Verify exactly the rule registry in this captured revision.
      verifyRuleBackupSnapshot(path.dirname(capture.files.get('manifest.json')), this.syncIndex)
      await this._syncFile(
        manifestPath,
        projectName,
        'manifest.json',
        remoteFiles,
        fs.readFileSync(capture.files.get('manifest.json'))
      )
      writeAtomicFile(this.syncIndexPath, JSON.stringify(this.syncIndex))
      this.lastSyncTime = Date.now()
      return { status: 'success', time: this.lastSyncTime }
    } catch (error) {
      console.error('[SyncManager] Backup failed:', error.message)
      return { status: 'error', message: error.message }
    } finally {
      capture?.dispose()
      this.isSyncing = false
      this.backupProjectPath = null
    }
  }

  /**
   * Sync a single file.
   * @param {string} localPath     - Absolute local path
   * @param {string} projectName   - Project folder name in R2
   * @param {string} relName       - Path relative to project folder
   * @param {Map}    remoteFiles   - Remote file index
   */
  async _syncFile(localPath, projectName, relName, remoteFiles, capturedContent = null) {
    if (this.syncVersion !== R2SyncService.configurationVersion)
      throw new Error('Cloud account changed during backup')
    resolveWithin(this.backupProjectPath || this.currentProject.path, localPath)
    if (
      (capturedContent === null && !fs.existsSync(localPath)) ||
      /\.tmp(?:_|\.)|\.tmp$|\.bak$|\.corrupt$/.test(relName)
    )
      return
    let content = capturedContent ?? fs.readFileSync(localPath)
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
      writeAtomicFile(this.syncIndexPath, JSON.stringify(this.syncIndex))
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
