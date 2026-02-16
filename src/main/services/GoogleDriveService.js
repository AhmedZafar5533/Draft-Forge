
import { google } from 'googleapis'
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

        this.oAuth2Client = new google.auth.OAuth2(
            this.clientId,
            this.clientSecret,
            this.redirectUri
        )

        const tokens = this.store.get('tokens')
        if (tokens) {
            this.oAuth2Client.setCredentials(tokens)
            this.drive = google.drive({ version: 'v3', auth: this.oAuth2Client })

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

                        this.drive = google.drive({ version: 'v3', auth: this.oAuth2Client })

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
                this.oAuth2Client = new google.auth.OAuth2(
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
        const oauth2 = google.oauth2({ version: 'v2', auth: this.oAuth2Client })
        const { data } = await oauth2.userinfo.get()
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
        if (!this.drive) throw new Error('Not authenticated')

        // Find files created by this app (drive.file scope implies we only see files we created)
        // We look for 'backup.enc' (encrypted archive)
        const res = await this.drive.files.list({
            q: "name = 'backup.enc' and trashed = false",
            fields: 'files(id, name, modifiedTime, size)',
            orderBy: 'modifiedTime desc'
        })

        return res.data.files
    }

    async uploadBackup(contentBuffer, projectName) {
        if (!this.drive) throw new Error('Not authenticated')

        // 1. Get/Create "Zen App" root folder
        const rootFolderId = await this.getOrCreateFolder('Zen App')

        // 2. Get/Create Project folder
        const projectFolderId = await this.getOrCreateFolder(projectName, rootFolderId)

        const filename = 'backup.enc'

        // Check for existing backup in project folder
        const res = await this.drive.files.list({
            q: `name = '${filename}' and '${projectFolderId}' in parents and trashed = false`,
            fields: 'files(id, name)',
            orderBy: 'modifiedTime desc'
        })
        const existing = res.data.files[0]

        console.log('GoogleDriveService: Uploading backup to', projectName, 'Folder ID:', projectFolderId, 'Existing:', existing ? existing.id : 'None')

        const media = {
            mimeType: 'application/octet-stream',
            body: Readable.from(contentBuffer)
        }

        if (existing) {
            // Update existing backup
            const updateRes = await this.drive.files.update({
                fileId: existing.id,
                media,
                fields: 'id, name, size, modifiedTime'
            })
            console.log('GoogleDriveService: Updated backup', updateRes.data)
            return updateRes.data
        } else {
            // Create new backup
            const createRes = await this.drive.files.create({
                resource: {
                    name: filename,
                    parents: [projectFolderId]
                },
                media,
                fields: 'id, name, size, modifiedTime'
            })
            console.log('GoogleDriveService: Created backup', createRes.data)
            return createRes.data
        }
    }
}


export default new GoogleDriveService()
