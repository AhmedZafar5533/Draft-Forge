
import { ipcMain, BrowserWindow } from 'electron'
import path from 'path'
import fs from 'fs'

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

        safeHandle('sync:listProjects', async () => {
            try {
                if (!GoogleDriveService.isAuthenticated) {
                    return { success: false, error: 'Not authenticated' }
                }
                const projects = await GoogleDriveService.listProjects()
                return { success: true, projects }
            } catch (err) {
                console.error('List projects failed', err)
                return { success: false, error: err.message }
            }
        })

        safeHandle('sync:importProject', async (event, { projectId, projectName, destPath }) => {
            try {
                return await this.importProject(projectId, projectName, destPath)
            } catch (err) {
                console.error('Import project failed', err)
                return { success: false, error: err.message }
            }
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
        console.log('Starting Granular Sync...')

        try {
            const projectPath = this.currentProject.path
            const projectName = path.basename(projectPath)

            // 1. Get/Create "Zen App" root folder
            const rootFolderId = await GoogleDriveService.ensureFolder('Zen App')

            // 2. Get/Create Project folder
            const projectFolderId = await GoogleDriveService.ensureFolder(projectName, rootFolderId)

            // 3. Sync Manifest (manifest.json) - Always upload
            await this.syncFile(path.join(projectPath, 'manifest.json'), 'manifest.json', projectFolderId)

            // 4. Sync Custom Dictionary (custom-dictionary.txt) - Always upload if exists
            if (fs.existsSync(path.join(projectPath, 'custom-dictionary.txt'))) {
                await this.syncFile(path.join(projectPath, 'custom-dictionary.txt'), 'custom-dictionary.txt', projectFolderId)
            }

            // 5. Sync Folders
            // Documents (Filter .docx, include .json)
            await this.syncFolder(
                path.join(projectPath, 'Documents'),
                await GoogleDriveService.ensureFolder('Documents', projectFolderId),
                (filename) => filename.endsWith('.json') // Only .json
            )

            // Notes (All .json)
            await this.syncFolder(
                path.join(projectPath, 'Notes'),
                await GoogleDriveService.ensureFolder('Notes', projectFolderId),
                (filename) => filename.endsWith('.json')
            )

            // Assets (All)
            if (fs.existsSync(path.join(projectPath, 'assets'))) {
                await this.syncFolder(
                    path.join(projectPath, 'assets'),
                    await GoogleDriveService.ensureFolder('assets', projectFolderId)
                )
            }

            // Snapshots (All)
            if (fs.existsSync(path.join(projectPath, '.snapshots'))) {
                await this.syncFolder(
                    path.join(projectPath, '.snapshots'),
                    await GoogleDriveService.ensureFolder('.snapshots', projectFolderId)
                )
            }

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

    /**
     * Helper to sync a single file structure
     */
    async syncFolder(localDir, remoteFolderId, filterFn = () => true) {
        if (!fs.existsSync(localDir)) return

        // 1. Get Remote State
        const remoteFiles = await GoogleDriveService.listChildren(remoteFolderId)

        // 2. Get Local State
        const localFiles = fs.readdirSync(localDir)

        // 3. Iterate Local
        for (const file of localFiles) {
            if (!filterFn(file)) continue

            const localPath = path.join(localDir, file)
            const stats = fs.statSync(localPath)

            if (stats.isDirectory()) {
                // Recursive sync (if needed)? 
                // For now, assuming flat structure inside Documents/Notes as per current app design.
                // If subfolders exist, we should handle them.
                const subFolderId = await GoogleDriveService.ensureFolder(file, remoteFolderId)
                await this.syncFolder(localPath, subFolderId, filterFn)
                continue
            }

            // It's a file
            const remoteFile = remoteFiles.get(file)

            let shouldUpload = false
            if (!remoteFile) {
                console.log(`[Sync] New file: ${file}`)
                shouldUpload = true
            } else {
                // Compare timestamps
                // Drive time is ISO string
                const remoteTime = new Date(remoteFile.modifiedTime).getTime()
                const localTime = stats.mtime.getTime()

                // Tolerance of 30 seconds
                if (localTime > remoteTime + 30000) {
                    console.log(`[Sync] Changed file: ${file} (Local: ${new Date(localTime).toISOString()}, Remote: ${remoteFile.modifiedTime})`)
                    shouldUpload = true
                }
            }

            if (shouldUpload) {
                const fs = await import('fs')
                const content = fs.readFileSync(localPath)
                const isGzipped = file.endsWith('.gz')
                let body = content

                if (!isGzipped) {
                    const zlib = await import('zlib')
                    body = zlib.gzipSync(content)
                }

                // Encrypt before uploading
                if (CryptoService.keyData) {
                    const { encryptedData, iv, authTag } = CryptoService.encrypt(body)
                    body = Buffer.concat([iv, authTag, encryptedData])
                }

                const mimeType = this.getMimeType(file)
                await GoogleDriveService.uploadFile(body, file, remoteFolderId, mimeType, remoteFile ? remoteFile.id : null)
            }
        }

        // 4. (Optional) Deletion Sync - Skipping for safety
    }

    getMimeType(filename) {
        const ext = path.extname(filename).toLowerCase()
        const map = {
            '.json': 'application/json',
            '.png': 'image/png',
            '.jpg': 'image/jpeg',
            '.jpeg': 'image/jpeg',
            '.txt': 'text/plain',
            '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            '.gz': 'application/gzip'
        }
        return map[ext] || 'application/octet-stream'
    }

    async syncFile(localPath, name, parentId) {
        // Always check if exists to get ID for update, or just list children of parent?
        // Efficiency: If we know parent, list children once? 
        // For single files like manifest, just list children of parent is fast.

        const remoteFiles = await GoogleDriveService.listChildren(parentId)
        const remoteFile = remoteFiles.get(name)

        if (fs.existsSync(localPath)) {
            const fs = await import('fs')
            const content = fs.readFileSync(localPath)
            const isGzipped = name.endsWith('.gz')
            let body = content

            if (!isGzipped) {
                const zlib = await import('zlib')
                body = zlib.gzipSync(content)
            }

            // Encrypt before uploading
            if (CryptoService.keyData) {
                const { encryptedData, iv, authTag } = CryptoService.encrypt(body)
                body = Buffer.concat([iv, authTag, encryptedData])
            }

            const mimeType = this.getMimeType(name)
            await GoogleDriveService.uploadFile(body, name, parentId, mimeType, remoteFile ? remoteFile.id : null)
        }
    }

    /**
     * Import a project from Google Drive.
     * Downloads all files, decrypts, decompresses, and writes to destPath.
     * Sends progress events to the renderer.
     */
    async importProject(projectId, projectName, destPath) {
        if (!this.userParams) {
            return { success: false, error: 'Encryption keys not initialized. Please authenticate first.' }
        }

        const sendProgress = (data) => {
            try {
                const win = BrowserWindow.getAllWindows()[0]
                if (win && !win.isDestroyed()) {
                    win.webContents.send('import:progress', data)
                }
            } catch (e) { /* ignore */ }
        }

        console.log(`[Import] Starting import of "${projectName}" to ${destPath}`)
        sendProgress({
            phase: 'discovering',
            projectName,
            currentFile: '',
            processed: 0,
            total: 0,
            percent: 0
        })

        // 1. Download all files recursively
        const files = await GoogleDriveService.downloadFolderRecursive(projectId)
        const total = files.length
        console.log(`[Import] Downloaded ${total} files from Drive`)

        sendProgress({
            phase: 'downloading',
            projectName,
            currentFile: '',
            processed: 0,
            total,
            percent: 0
        })

        // 2. Create project directory
        const projectDir = path.join(destPath, projectName)
        if (!fs.existsSync(projectDir)) {
            fs.mkdirSync(projectDir, { recursive: true })
        }

        // 3. Process each file: decrypt → decompress → write
        const zlib = await import('zlib')
        let processed = 0

        for (const file of files) {
            try {
                let data = file.buffer

                sendProgress({
                    phase: 'processing',
                    projectName,
                    currentFile: file.relativePath,
                    processed,
                    total,
                    percent: Math.round((processed / total) * 100)
                })

                // Decrypt if key is available (encrypted format: IV(12) + authTag(16) + ciphertext)
                if (CryptoService.keyData && data.length > 28) {
                    try {
                        const iv = data.subarray(0, 12)
                        const authTag = data.subarray(12, 28)
                        const ciphertext = data.subarray(28)
                        data = CryptoService.decrypt(ciphertext, iv, authTag)
                    } catch (decryptErr) {
                        // Fallback: maybe file was uploaded before encryption was enabled
                        console.warn(`[Import] Decryption failed for ${file.relativePath}, trying raw: ${decryptErr.message}`)
                        data = file.buffer
                    }
                }

                // Decompress (gunzip) — skip if file is already .gz (like snapshots)
                const isGzTarget = file.relativePath.endsWith('.gz')
                if (!isGzTarget) {
                    try {
                        data = zlib.gunzipSync(data)
                    } catch (decompressErr) {
                        // File might not have been compressed (e.g. binary assets)
                        console.warn(`[Import] Decompression failed for ${file.relativePath}, using raw data`)
                    }
                }

                // Write to disk
                const filePath = path.join(projectDir, file.relativePath.replace(/\//g, path.sep))
                const fileDir = path.dirname(filePath)
                if (!fs.existsSync(fileDir)) {
                    fs.mkdirSync(fileDir, { recursive: true })
                }
                fs.writeFileSync(filePath, data)
                processed++
            } catch (fileErr) {
                console.error(`[Import] Failed to process ${file.relativePath}:`, fileErr)
            }
        }

        console.log(`[Import] Successfully imported ${processed}/${total} files`)
        sendProgress({
            phase: 'done',
            projectName,
            currentFile: '',
            processed,
            total,
            percent: 100
        })

        return { success: true, path: projectDir, filesImported: processed }
    }
}

export default new SyncManager()
