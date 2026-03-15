
import { drive } from 'googleapis/build/src/apis/drive'
import { oauth2 } from 'googleapis/build/src/apis/oauth2'
import { OAuth2Client } from 'google-auth-library'
import { app, shell, safeStorage } from 'electron'
import http from 'http'
import url from 'url'
import path from 'path'
import fs from 'fs'
import { Readable } from 'stream'

class GoogleDriveService {

    constructor() {
        this.oAuth2Client = null
        this.drive = null
        this.server = null
        this.store = null
        this.clientId = null
        this.clientSecret = null
        this.redirectUri = 'http://127.0.0.1'
    }

    // --- Secure Token Helpers ---

    /**
     * Encrypts and saves tokens to electron-store.
     * Uses Electron's safeStorage API (DPAPI on Windows, Keychain on macOS).
     */
    saveSecureToken(tokens) {
        if (!this.store) return
        try {
            const json = JSON.stringify(tokens)
            if (safeStorage.isEncryptionAvailable()) {
                const encrypted = safeStorage.encryptString(json)
                this.store.set('tokens_encrypted', encrypted.toString('base64'))
                // Remove any legacy plaintext tokens
                this.store.delete('tokens')
            } else {
                // Fallback: store as-is if encryption unavailable (e.g. CI)
                console.warn('GoogleDriveService: safeStorage not available, storing tokens unencrypted')
                this.store.set('tokens', tokens)
            }
        } catch (err) {
            console.error('GoogleDriveService: Failed to save secure token', err)
        }
    }

    /**
     * Reads and decrypts tokens from electron-store.
     * @returns {Object|null} Parsed token object or null
     */
    getSecureToken() {
        if (!this.store) return null
        try {
            // Try encrypted first
            const encrypted = this.store.get('tokens_encrypted')
            if (encrypted && safeStorage.isEncryptionAvailable()) {
                const buffer = Buffer.from(encrypted, 'base64')
                const json = safeStorage.decryptString(buffer)
                return JSON.parse(json)
            }
            // Fallback: read legacy plaintext tokens and migrate them
            const legacy = this.store.get('tokens')
            if (legacy) {
                console.log('GoogleDriveService: Migrating plaintext tokens to encrypted storage')
                this.saveSecureToken(legacy)
                return legacy
            }
            return null
        } catch (err) {
            console.error('GoogleDriveService: Failed to read secure token', err)
            return null
        }
    }

    get isAuthenticated() {
        return !!this.getSecureToken()
    }

    /**
     * Initialize the OAuth2 Client. 
     * Loads tokens if they exist.
     */
    async init() {
        // Dynamic import for ESM-only electron-store
        const { default: Store } = await import('electron-store')
        this.store = new Store({ name: 'auth_tokens' })

        // Load credentials from build-time injected env
        this.clientId = process.env.GOOGLE_CLIENT_ID
        this.clientSecret = process.env.GOOGLE_CLIENT_SECRET || null

        if (!this.clientId) {
            console.error('GoogleDriveService: Missing GOOGLE_CLIENT_ID')
        }
        if (!this.clientSecret) {
            console.warn('GoogleDriveService: Missing GOOGLE_CLIENT_SECRET — Desktop apps require this for token exchange')
        }

        // Desktop app client: secret is required by Google even with PKCE
        this.oAuth2Client = new OAuth2Client(
            this.clientId,
            this.clientSecret,
            this.redirectUri
        )

        const tokens = this.getSecureToken()
        if (tokens) {
            this.oAuth2Client.setCredentials(tokens)
            this.drive = drive({ version: 'v3', auth: this.oAuth2Client })

            // Auto-refresh token if needed
            this.oAuth2Client.on('tokens', (newTokens) => {
                if (newTokens.refresh_token) {
                    this.saveSecureToken(newTokens)
                } else {
                    const existing = this.getSecureToken()
                    this.saveSecureToken({ ...existing, ...newTokens })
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
        return new Promise((resolve, reject) => {
            let authTimeout = null

            // 1. Start local HTTP server on a random available port
            this.server = http.createServer(async (req, res) => {
                try {
                    const reqUrl = new url.URL(req.url, `http://127.0.0.1`)
                    const code = reqUrl.searchParams.get('code')
                    const error = reqUrl.searchParams.get('error')

                    if (error) {
                        res.writeHead(200, { 'Content-Type': 'text/html' })
                        res.end(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Authentication Failed — Zen Writer</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{min-height:100vh;display:flex;align-items:center;justify-content:center;background:#fbfbfb;font-family:'Inter',system-ui,sans-serif;color:#37352f}
.container{text-align:center;padding:3rem 2.5rem;max-width:380px}
.icon{width:48px;height:48px;margin:0 auto 1.5rem;border-radius:50%;border:1.5px solid #dfdfde;display:flex;align-items:center;justify-content:center}
.icon svg{width:20px;height:20px;stroke:#c0392b;stroke-width:2;fill:none;stroke-linecap:round}
h1{font-size:1.1rem;font-weight:600;letter-spacing:-.01em;margin-bottom:.5rem}
p{color:rgba(55,53,47,.55);font-size:.875rem;line-height:1.6}
.divider{width:32px;height:1px;background:#dfdfde;margin:1.5rem auto}
.hint{color:rgba(55,53,47,.35);font-size:.75rem}
</style></head><body>
<div class="container">
<div class="icon"><svg viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg></div>
<h1>Something went wrong</h1>
<p>Access was denied or an error occurred during authentication.</p>
<div class="divider"></div>
<div class="hint">You can close this tab</div>
</div>
</body></html>`)
                        clearTimeout(authTimeout)
                        this.server.close()
                        reject(new Error(`OAuth error: ${error}`))
                        return
                    }

                    if (!code) return // Ignore favicon requests, etc.

                    // Send success page immediately
                    res.writeHead(200, { 'Content-Type': 'text/html' })
                    res.end(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Connected — Zen Writer</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{min-height:100vh;display:flex;align-items:center;justify-content:center;background:#fbfbfb;font-family:'Inter',system-ui,sans-serif;color:#37352f}
.container{text-align:center;padding:3rem 2.5rem;max-width:380px;animation:fadeIn .4s ease}
@keyframes fadeIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
.icon{width:48px;height:48px;margin:0 auto 1.5rem;border-radius:50%;border:1.5px solid #dfdfde;display:flex;align-items:center;justify-content:center;animation:appear .35s ease .15s both}
@keyframes appear{from{opacity:0;transform:scale(.85)}to{opacity:1;transform:scale(1)}}
.icon svg{width:22px;height:22px;stroke:#37352f;stroke-width:2;fill:none;stroke-linecap:round;stroke-linejoin:round}
.icon svg path{stroke-dasharray:24;stroke-dashoffset:24;animation:draw .4s ease .4s forwards}
@keyframes draw{to{stroke-dashoffset:0}}
h1{font-size:1.1rem;font-weight:600;letter-spacing:-.01em;margin-bottom:.5rem}
p{color:rgba(55,53,47,.55);font-size:.875rem;line-height:1.6;margin-bottom:1.75rem}
.btn{display:inline-flex;align-items:center;gap:6px;padding:8px 20px;background:#37352f;color:#fbfbfb;font-family:'Inter',sans-serif;font-size:.825rem;font-weight:500;border:none;border-radius:6px;cursor:pointer;text-decoration:none;transition:background .15s ease;letter-spacing:.01em}
.btn:hover{background:#555249}
.btn svg{width:14px;height:14px;stroke:currentColor;stroke-width:2;fill:none}
.divider{width:32px;height:1px;background:#dfdfde;margin:1.25rem auto}
.hint{color:rgba(55,53,47,.3);font-size:.7rem}
</style></head><body>
<div class="container">
<div class="icon"><svg viewBox="0 0 24 24"><path d="M5 13l4 4L19 7"/></svg></div>
<h1>Connected to Google Drive</h1>
<p>Zen Writer will sync your projects automatically.</p>
<a class="btn" href="#" onclick="window.close();return false;">
<svg viewBox="0 0 24 24"><path d="M9 18l6-6-6-6" stroke-linejoin="round"/></svg>
Open Zen Writer</a>
<div class="divider"></div>
<div class="hint">or close this tab manually</div>
</div>
</body></html>`)

                    console.log('PKCE: Received authorization code, exchanging for tokens...')

                    // 4. Exchange authorization code + code_verifier for tokens
                    const { tokens } = await this.oAuth2Client.getToken({
                        code,
                        codeVerifier: this._pkceCodeVerifier
                    })

                    this.oAuth2Client.setCredentials(tokens)
                    this.saveSecureToken(tokens)

                    this.drive = drive({ version: 'v3', auth: this.oAuth2Client })

                    // Listen for future token refreshes
                    this.oAuth2Client.on('tokens', (newTokens) => {
                        if (newTokens.refresh_token) {
                            this.saveSecureToken(newTokens)
                        } else {
                            const existing = this.getSecureToken()
                            this.saveSecureToken({ ...existing, ...newTokens })
                        }
                    })

                    // Get User Profile
                    const profile = await this.getUserProfile()

                    // Notify all windows
                    const { BrowserWindow } = await import('electron')
                    BrowserWindow.getAllWindows().forEach(win => {
                        win.webContents.send('auth:success', profile)
                        if (win.isMinimized()) win.restore()
                        win.focus()
                    })

                    clearTimeout(authTimeout)
                    this.server.close()
                    resolve(profile)
                } catch (err) {
                    console.error('PKCE: Token exchange failed', err)
                    clearTimeout(authTimeout)
                    this.server.close()
                    reject(err)
                }
            })

            this.server.listen(0, '127.0.0.1', async () => {
                try {
                    const port = this.server.address().port
                    const redirectUri = `http://127.0.0.1:${port}`
                    console.log('PKCE: Callback server listening on', redirectUri)

                    // 2. Create OAuth2Client with the FINAL redirect URI (created once, never re-created)
                    this.oAuth2Client = new OAuth2Client(
                        this.clientId,
                        this.clientSecret,
                        redirectUri
                    )

                    // 3. Generate PKCE codes using the library's built-in method
                    const codes = await this.oAuth2Client.generateCodeVerifierAsync()
                    this._pkceCodeVerifier = codes.codeVerifier
                    console.log('PKCE: Generated code verifier and challenge via library')

                    // Generate the authorization URL
                    const authUrl = this.oAuth2Client.generateAuthUrl({
                        access_type: 'offline',
                        scope: [
                            'https://www.googleapis.com/auth/drive.file',
                            'https://www.googleapis.com/auth/drive.appdata',
                            // 'https://www.googleapis.com/auth/drive.install',
                            'profile',
                            'email'
                        ],
                        code_challenge_method: 'S256',
                        code_challenge: codes.codeChallenge
                    })

                    console.log('PKCE: Opening browser for user consent')
                    await shell.openExternal(authUrl)

                    // 5. Timeout after 2 minutes to avoid hanging forever
                    authTimeout = setTimeout(() => {
                        console.warn('PKCE: Authentication timed out after 2 minutes')
                        this.server.close()
                        reject(new Error('Authentication timed out. Please try again.'))
                    }, 2 * 60 * 1000)
                } catch (err) {
                    console.error('PKCE: Failed to start auth flow', err)
                    this.server.close()
                    reject(err)
                }
            })

            this.server.on('error', (err) => {
                console.error('PKCE: Server error', err)
                reject(err)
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
