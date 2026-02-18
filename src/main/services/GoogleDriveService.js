
import { drive } from 'googleapis/build/src/apis/drive'
import { oauth2 } from 'googleapis/build/src/apis/oauth2'
import { OAuth2Client } from 'google-auth-library'
import { app, shell } from 'electron'
import http from 'http'
import url from 'url'
import path from 'path'
import fs from 'fs'
import { Readable } from 'stream'
// Secure storage for tokens - initialized dynamically
// const store = new Store({ name: 'auth_tokens' })

class GoogleDriveService {

    constructor() {
        this.oAuth2Client = null
        this.drive = null
        this.server = null
        this.store = null
        this.clientId = null
        this.clientSecret = null
        this.redirectUri = 'http://localhost'
    }

    get isAuthenticated() {
        return this.store && !!this.store.get('tokens')
    }

    /**
     * Initialize the OAuth2 Client. 
     * Loads tokens if they exist.
     */
    async init() {
        // Dynamic import for ESM-only electron-store
        const { default: Store } = await import('electron-store')
        this.store = new Store({ name: 'auth_tokens' })

        // Load credentials from process.env at runtime
        this.clientId = process.env.GOOGLE_CLIENT_ID
        this.clientSecret = process.env.GOOGLE_CLIENT_SECRET

        if (!this.clientId || !this.clientSecret) {
            console.error('GoogleDriveService: Missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET')
        }

        this.oAuth2Client = new OAuth2Client(
            this.clientId,
            this.clientSecret,
            this.redirectUri
        )

        const tokens = this.store.get('tokens')
        if (tokens) {
            this.oAuth2Client.setCredentials(tokens)
            this.drive = drive({ version: 'v3', auth: this.oAuth2Client })


            // Auto-refresh token if needed
            this.oAuth2Client.on('tokens', (newTokens) => {
                if (newTokens.refresh_token) {
                    // Store new refresh_token
                    this.store.set('tokens', newTokens)
                } else {
                    // If no refresh_token, merge with existing
                    const existing = this.store.get('tokens')
                    this.store.set('tokens', { ...existing, ...newTokens })
                }
            })
        }
    }

    /**
     * Starts the OAuth2 flow.
     * Spawns a local server and opens the browser.
     * @returns {Promise<Object>} User Profile
     */
    /**
     * Helper to find or create a folder.
     */
    async getOrCreateFolder(name, parentId = null) {
        if (!this.drive) throw new Error('Not authenticated')

        const q = `mimeType = 'application/vnd.google-apps.folder' and name = '${name}' and trashed = false and '${parentId || 'root'}' in parents`

        const res = await this.drive.files.list({
            q,
            fields: 'files(id, name)',
            spaces: 'drive'
        })

        if (res.data.files.length > 0) {
            return res.data.files[0].id
        } else {
            const res = await this.drive.files.create({
                requestBody: {
                    name,
                    mimeType: 'application/vnd.google-apps.folder',
                    parents: parentId ? [parentId] : []
                },
                fields: 'id'
            })
            return res.data.id
        }
    }

    // --- Auth Flow ---

    authenticate() {
        return new Promise(async (resolve, reject) => {
            // Ensure store is initialized if authenticate is called directly (though init should be called first)
            if (!this.store) {
                const { default: Store } = await import('electron-store')
                this.store = new Store({ name: 'auth_tokens' })
            }

            // 1. Start local server
            this.server = http.createServer(async (req, res) => {
                if (req.url.startsWith('/?code')) {
                    const qs = new url.URL(req.url, 'http://localhost/').searchParams
                    const code = qs.get('code')

                    // HTML response to close tab
                    res.writeHead(200, { 'Content-Type': 'text/html' })
                    res.end('<h1>Authentication successful!</h1><p>You can close this window and return to the app.</p><script>window.close()</script>')
                    this.server.close()

                    try {
                        // 2. Exchange code for tokens
                        const { tokens } = await this.oAuth2Client.getToken(code)
                        this.oAuth2Client.setCredentials(tokens)
                        this.store.set('tokens', tokens)

                        this.drive = drive({ version: 'v3', auth: this.oAuth2Client })

                        // 3. Get User Profile
                        const profile = await this.getUserProfile()

                        // Notify all windows
                        const { BrowserWindow } = await import('electron')
                        BrowserWindow.getAllWindows().forEach(win => {
                            win.webContents.send('auth:success', profile)
                            if (win.isMinimized()) win.restore()
                            win.focus()
                        })

                        resolve(profile)
                    } catch (error) {
                        reject(error)
                    }
                }
            }).listen(0, async () => {
                const port = this.server.address().port
                const redirectUri = `http://127.0.0.1:${port}`

                // Re-instantiate with correct redirect URI
                this.oAuth2Client = new OAuth2Client(
                    this.clientId,
                    this.clientSecret,
                    redirectUri
                )

                const authUrl = this.oAuth2Client.generateAuthUrl({
                    access_type: 'offline', // Request refresh token
                    scope: [
                        'https://www.googleapis.com/auth/drive.file', // Create/Edit files created by app
                        'https://www.googleapis.com/auth/drive.appdata', // Store config/keys hidden from user
                        // 'https://www.googleapis.com/auth/drive', // Full access (too risky?)
                        // We need access to create 'Zen App' in root. 'drive.file' might be enough if we create it?
                        // Actually 'drive.file' allows creating files/folders. 
                        // But finding them later? Yes, if created by app.
                        'https://www.googleapis.com/auth/drive.install',
                        'profile',
                        'email'
                    ]
                })

                await shell.openExternal(authUrl)
            })
        })
    }

    async getUserProfile() {
        const oauth2Client = oauth2({ version: 'v2', auth: this.oAuth2Client })
        const { data } = await oauth2Client.userinfo.get()
        return data // Contains id, email, name
    }

    async logout() {
        // Clear tokens
        if (this.store) {
            const storePath = this.store.path
            this.store.clear()
            console.log('GoogleDriveService: Cleared store at', storePath)

            // Hard delete file just in case
            try {
                const fs = await import('fs')
                if (fs.existsSync(storePath)) {
                    fs.unlinkSync(storePath)
                    console.log('GoogleDriveService: Deleted token file')
                }
            } catch (e) {
                console.error('GoogleDriveService: Failed to delete token file', e)
            }
        }

        // Clear client
        if (this.oAuth2Client) {
            this.oAuth2Client.setCredentials(null)
        }

        // Clear drive instance
        this.drive = null

        // Stop server if running
        if (this.server) {
            this.server.close()
            this.server = null
        }

        this._isAuthenticated = false

        const { BrowserWindow } = await import('electron')
        BrowserWindow.getAllWindows().forEach(win => {
            win.webContents.send('auth:logout')
        })
    }

    // --- AppData / Config ---

    /**
     * Searches for a config file in the AppData folder.
     * @param {string} filename 
     * @returns {Promise<Object|null>} File metadata or null
     */
    async findConfigFile(filename) {
        if (!this.drive) throw new Error('Not authenticated')

        const res = await this.drive.files.list({
            spaces: 'appDataFolder',
            q: `name = '${filename}'`,
            fields: 'files(id, name, modifiedTime)'
        })

        return res.data.files.length > 0 ? res.data.files[0] : null
    }

    /**
     * Downloads config content.
     * @param {string} fileId 
     * @returns {Promise<Buffer>}
     */
    async downloadFile(fileId) {
        if (!this.drive) throw new Error('Not authenticated')

        const res = await this.drive.files.get({
            fileId,
            alt: 'media'
        }, { responseType: 'arraybuffer' })

        return Buffer.from(res.data)
    }

    /**
     * Uploads/Creates a config file in AppData.
     * @param {string} filename 
     * @param {Buffer|string} content 
     */
    async uploadConfigFile(filename, content) {
        if (!this.drive) throw new Error('Not authenticated')

        // Check if exists to update
        const existing = await this.findConfigFile(filename)

        const media = {
            mimeType: 'application/octet-stream',
            body: Readable.from(Buffer.from(content))
        }

        if (existing) {
            // Update
            const res = await this.drive.files.update({
                fileId: existing.id,
                media
            })
            return res.data
        } else {
            // Create
            const res = await this.drive.files.create({
                resource: {
                    name: filename,
                    parents: ['appDataFolder']
                },
                media,
                fields: 'id'
            })
            return res.data
        }
    }

    // --- Backup Operations ---

    async listBackups() {
        // Deprecated: We now use folder structure
        return []
    }

    /**
     * Recursively ensures a folder exists.
     * @param {string} name Folder name
     * @param {string} parentId Parent folder ID (or 'root')
     * @returns {Promise<string>} Folder ID
     */
    async ensureFolder(name, parentId = 'root') {
        if (!this.drive) throw new Error('Not authenticated')
        return this.getOrCreateFolder(name, parentId)
    }

    /**
     * Lists children of a folder to help with granular sync.
     * @param {string} folderId 
     * @returns {Promise<Map>} Map of 'name' -> { id, modifiedTime, size }
     */
    async listChildren(folderId) {
        if (!this.drive) throw new Error('Not authenticated')

        let files = []
        let pageToken = null

        do {
            const res = await this.drive.files.list({
                q: `'${folderId}' in parents and trashed = false`,
                fields: 'nextPageToken, files(id, name, modifiedTime, size, mimeType)',
                pageToken,
                pageSize: 1000
            })
            files = files.concat(res.data.files)
            pageToken = res.data.nextPageToken
        } while (pageToken)

        const map = new Map()
        files.forEach(f => {
            map.set(f.name, f)
        })
        return map
    }

    /**
     * Uploads or updates a file.
     * @param {string|Buffer|Stream} content Absolute path to local file OR Buffer/Stream
     * @param {string} name Filename on Drive
     * @param {string} parentId Parent Folder ID
     * @param {string} mimeType MimeType
     * @param {string} existingId (Optional) If we already know the ID, update it directly
     * @returns {Promise<Object>} File metadata
     */
    async uploadFile(content, name, parentId, mimeType = 'application/octet-stream', existingId = null) {
        if (!this.drive) throw new Error('Not authenticated')

        let body = content

        // If content is a string, check if it's a file path
        if (typeof content === 'string') {
            const fs = await import('fs')
            if (fs.existsSync(content)) {
                body = fs.createReadStream(content)
            } else {
                throw new Error(`File not found: ${content}`)
            }
        }

        if (Buffer.isBuffer(content)) {
            const { Readable } = await import('stream')
            body = Readable.from(content)
        }

        const media = {
            mimeType,
            body
        }

        // If existingId is provided, just update
        if (existingId) {
            console.log(`[Drive] Updating ${name} (${existingId})...`)
            const res = await this.drive.files.update({
                fileId: existingId,
                media,
                fields: 'id, name, modifiedTime'
            })
            return res.data
        }

        // Otherwise check existence (double check) or create
        // We assume the caller might have already checked existence to avoid double-requests, 
        // but if not, we can do a quick check? 
        // For efficiency, assume caller uses listChildren map. 
        // But if they passed null content, we can also search.

        // Let's just create if no ID provided. The caller should handle duplicates via listChildren.
        console.log(`[Drive] Creating ${name} in ${parentId}...`)
        const res = await this.drive.files.create({
            resource: {
                name,
                parents: [parentId]
            },
            media,
            fields: 'id, name, modifiedTime'
        })
        return res.data
    }

    /**
     * Lists all project folders inside the "Zen App" root folder.
     * @returns {Promise<Array>} Array of { id, name, modifiedTime }
     */
    async listProjects() {
        if (!this.drive) throw new Error('Not authenticated')

        // Find the "Zen App" root folder
        const res = await this.drive.files.list({
            q: `mimeType = 'application/vnd.google-apps.folder' and name = 'Zen App' and trashed = false and 'root' in parents`,
            fields: 'files(id, name)',
            spaces: 'drive'
        })

        if (res.data.files.length === 0) {
            return [] // No projects synced yet
        }

        const rootFolderId = res.data.files[0].id

        // List all child folders (each is a project)
        const projects = await this.drive.files.list({
            q: `mimeType = 'application/vnd.google-apps.folder' and '${rootFolderId}' in parents and trashed = false`,
            fields: 'files(id, name, modifiedTime)',
            spaces: 'drive',
            orderBy: 'modifiedTime desc'
        })

        return projects.data.files || []
    }

    /**
     * Recursively lists all files in a Drive folder (metadata only, no downloads).
     * @param {string} folderId - The Drive folder ID
     * @param {string} prefix - Current path prefix (for recursion)
     * @returns {Promise<Array>} Array of { relativePath, fileId, mimeType }
     */
    async listFolderRecursive(folderId, prefix = '') {
        if (!this.drive) throw new Error('Not authenticated')

        const results = []
        const children = await this.listChildren(folderId)

        for (const [name, file] of children) {
            const relativePath = prefix ? `${prefix}/${name}` : name

            if (file.mimeType === 'application/vnd.google-apps.folder') {
                const subFiles = await this.listFolderRecursive(file.id, relativePath)
                results.push(...subFiles)
            } else {
                results.push({ relativePath, fileId: file.id, mimeType: file.mimeType })
            }
        }

        return results
    }

    /**
     * Downloads all files from a Drive folder with parallel batched downloading.
     * Phase 1: Recursively list all files (fast, metadata only).
     * Phase 2: Download file contents in parallel batches.
     * @param {string} folderId - The Drive folder ID
     * @returns {Promise<Array>} Array of { relativePath, buffer, mimeType }
     */
    async downloadFolderRecursive(folderId) {
        if (!this.drive) throw new Error('Not authenticated')

        // Phase 1: Fast recursive listing (no downloads)
        const fileList = await this.listFolderRecursive(folderId)

        // Phase 2: Download in parallel batches of 5
        const BATCH_SIZE = 5
        const results = []

        for (let i = 0; i < fileList.length; i += BATCH_SIZE) {
            const batch = fileList.slice(i, i + BATCH_SIZE)
            const batchResults = await Promise.all(
                batch.map(async (file) => {
                    const buffer = await this.downloadFile(file.fileId)
                    return { relativePath: file.relativePath, buffer, mimeType: file.mimeType }
                })
            )
            results.push(...batchResults)
        }

        return results
    }

    /**
     * Delete file/folder
     */
    async deleteFile(fileId) {
        if (!this.drive) throw new Error('Not authenticated')
        await this.drive.files.delete({ fileId })
    }
}


export default new GoogleDriveService()
