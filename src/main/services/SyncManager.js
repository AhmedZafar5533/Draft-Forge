
import { ipcMain } from 'electron'
import path from 'path'
import fs from 'fs'
import JSZip from 'jszip'
import CryptoService from './CryptoService'
import GoogleDriveService from './GoogleDriveService'

class SyncManager {
    constructor() {
        this.isSyncing = false
        this.lastSyncedChars = 0
        this.lastSyncTime = 0
        this.currentProject = null // { path, id, ... }
        this.userParams = null // { salt, userId }
        this.debounceTimer = null
    }

    async init() {
        // Listen for char count updates
        ipcMain.removeAllListeners('editor:char-count-update')
        ipcMain.on('editor:char-count-update', (event, { charCount, projectId, projectPath }) => {
            this.handleCharCountUpdate(charCount, projectId, projectPath)
        })

        // Helper to safely add handler
        const safeHandle = (channel, handler) => {
            try { ipcMain.removeHandler(channel) } catch (e) { }
            ipcMain.handle(channel, handler)
        }

        safeHandle('sync:now', async () => {
            return await this.syncNow()
        })

        safeHandle('auth:google', async () => {
            try {
                const profile = await GoogleDriveService.authenticate()
                await this.initializeKeys(profile.id)
                return { success: true, profile }
            } catch (err) {
                console.error('Auth failed', err)
                return { success: false, error: err.message }
            }
        })

        safeHandle('auth:status', () => {
            return GoogleDriveService.isAuthenticated
        })

        safeHandle('auth:logout', async () => {
            await this.logout()
            return { success: true }
        })

        // Check if already authenticated on startup
        try {
            // Initialize Drive Service (loads tokens from store)
            await GoogleDriveService.init()

            if (GoogleDriveService.isAuthenticated) {
                const profile = await GoogleDriveService.getUserProfile()
                await this.initializeKeys(profile.id)
                console.log('SyncManager: Authenticated and Keys Initialized')
            }
        } catch (e) {
            console.warn('SyncManager: Silent auth failed', e)

            // Check for scope error or invalid grant (refresh token expired)
            if (e.message && (e.message.includes('granted scopes') || e.message.includes('invalid_grant'))) {
                console.log('SyncManager: Scopes changed or token invalid. Logging out to force re-auth.')
                await this.logout()
            }
        }
    }

    async logout() {
        await GoogleDriveService.logout()
        this.userParams = null
        // We don't clear currentProject as the project is still open locally
    }

    setCurrentProject(projectPath) {
        if (!projectPath) {
            this.currentProject = null
            return
        }
        // We don't have projectId here easily from main process without reading manifest, 
        // but SyncManager only needs path for reading files. 
        // ID is used for char count updates, but handleCharCountUpdate updates it anyway.
        // We'll set ID to null or try to read it if essential.
        // Looking at syncNow, it uses this.currentProject.path. 
        // It doesn't seem to use .id explicitly in syncNow, only in handleCharCountUpdate to update context.
        this.currentProject = { path: projectPath, id: null }
        console.log('SyncManager: Project Context Set', projectPath)
    }

    async initializeKeys(userId) {
        // 1. Check for config.salt in Drive AppData
        let configFile = await GoogleDriveService.findConfigFile('config.salt')
        let salt

        if (configFile) {
            // Download
            const buffer = await GoogleDriveService.downloadFile(configFile.id)
            salt = buffer.toString('hex')
        } else {
            // Generate & Upload
            salt = CryptoService.generateSalt() // Returns hex string
            await GoogleDriveService.uploadConfigFile('config.salt', salt)
        }

        // 2. Derive Key
        await CryptoService.deriveKey(userId, salt)
        this.userParams = { userId, salt }
    }

    handleCharCountUpdate(charCount, projectId, projectPath) {
        if (!this.userParams) return // Not logged in

        // Update current project context
        this.currentProject = { id: projectId, path: projectPath }

        const diff = Math.abs(charCount - this.lastSyncedChars)
        if (diff > 200) {
            // Debounce sync
            if (this.debounceTimer) clearTimeout(this.debounceTimer)

            this.debounceTimer = setTimeout(() => {
                this.syncNow(charCount)
            }, 10000) // 10 seconds debounce
        }
    }

    async syncNow(charCount = null) {
        if (this.isSyncing) return { status: 'in-progress' }
        if (!this.currentProject || !this.userParams) {
            console.error('SyncManager: Sync failed. State:', { pro: !!this.currentProject, params: !!this.userParams })
            return { status: 'error', message: 'Not authenticated or no project open' }
        }

        this.isSyncing = true
        console.log('Starting Sync...')

        try {
            // 1. Compress
            const zip = new JSZip()

            // Add project.json
            const projectJsonPath = path.join(this.currentProject.path, 'project.json')
            if (fs.existsSync(projectJsonPath)) {
                const content = fs.readFileSync(projectJsonPath)
                zip.file('project.json', content)
            }

            // Add assets
            const assetsPath = path.join(this.currentProject.path, 'assets')
            if (fs.existsSync(assetsPath)) {
                const assets = fs.readdirSync(assetsPath)
                const assetsFolder = zip.folder('assets')
                assets.forEach(file => {
                    const filePath = path.join(assetsPath, file)
                    if (fs.statSync(filePath).isFile()) {
                        assetsFolder.file(file, fs.readFileSync(filePath))
                    }
                })
            }

            const zipBuffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })

            // 2. Encrypt
            const { encryptedData, iv, authTag } = CryptoService.encrypt(zipBuffer)

            // Format payload: IV (12) + AuthTag (16) + EncryptedData
            const payload = Buffer.concat([iv, authTag, encryptedData])

            // 3. Upload to Zen App / Project Name
            const projectName = path.basename(this.currentProject.path)
            await GoogleDriveService.uploadBackup(payload, projectName)

            this.lastSyncedChars = charCount || this.lastSyncedChars
            this.lastSyncTime = Date.now()

            console.log('Sync Complete')
            return { status: 'success', time: this.lastSyncTime }

        } catch (err) {
            console.error('Sync failed', err)
            return { status: 'error', message: err.message }
        } finally {
            this.isSyncing = false
        }
    }
}

export default new SyncManager()
