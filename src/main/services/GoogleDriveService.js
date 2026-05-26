import { drive } from '@googleapis/drive'
import { OAuth2Client } from 'google-auth-library'
import { Readable } from 'stream'
import SupabaseAuthService from './SupabaseAuthService'

class GoogleDriveService {
  constructor() {
    this.oAuth2Client = null
    this.drive = null
  }

  get isAuthenticated() {
    return SupabaseAuthService.isAuthenticated && !!SupabaseAuthService.getGoogleToken()
  }

  async init() {
    this.clientId = process.env.GOOGLE_CLIENT_ID
    if (!this.clientId) {
      console.warn('GoogleDriveService: Missing GOOGLE_CLIENT_ID')
    }
    // Google OAuth2 client only needs the client ID for token authentication on client-side
    this.oAuth2Client = new OAuth2Client(this.clientId)
  }

  /**
   * Helper that injects the current access token and retries once on 401 (unauthorized)
   * by requesting a token refresh from SupabaseAuthService.
   */
  async executeWithRetry(fn) {
    try {
      const token = SupabaseAuthService.getGoogleToken()
      if (!token) throw new Error('Not authenticated to Google Drive')
      
      this.oAuth2Client.setCredentials({ access_token: token })
      this.drive = drive({ version: 'v3', auth: this.oAuth2Client })

      return await fn()
    } catch (err) {
      const is401 = err.status === 401 || (err.message && (err.message.includes('Invalid Credentials') || err.message.includes('auth error')));
      if (is401) {
        console.log('[GoogleDriveService] Access token expired (401). Attempting token refresh...')
        try {
          const newAccessToken = await SupabaseAuthService.refreshGoogleToken()
          this.oAuth2Client.setCredentials({ access_token: newAccessToken })
          this.drive = drive({ version: 'v3', auth: this.oAuth2Client })

          console.log('[GoogleDriveService] Token refreshed. Retrying Google Drive API request...')
          return await fn()
        } catch (refreshErr) {
          console.error('[GoogleDriveService] Token refresh retry failed:', refreshErr)
          throw refreshErr
        }
      }
      throw err
    }
  }

  async getOrCreateFolder(name, parentId = null) {
    return this.executeWithRetry(async () => {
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
    })
  }

  async findConfigFile(filename) {
    return this.executeWithRetry(async () => {
      const res = await this.drive.files.list({
        spaces: 'appDataFolder',
        q: `name = '${filename}'`,
        fields: 'files(id, name, modifiedTime)'
      })
      return res.data.files.length > 0 ? res.data.files[0] : null
    })
  }

  async downloadFile(fileId) {
    return this.executeWithRetry(async () => {
      const res = await this.drive.files.get(
        {
          fileId,
          alt: 'media'
        },
        { responseType: 'arraybuffer' }
      )
      return Buffer.from(res.data)
    })
  }

  async uploadConfigFile(filename, content) {
    return this.executeWithRetry(async () => {
      const existing = await this.findConfigFile(filename)
      const media = {
        mimeType: 'application/octet-stream',
        body: Readable.from(Buffer.from(content))
      }

      if (existing) {
        const res = await this.drive.files.update({
          fileId: existing.id,
          media
        })
        return res.data
      } else {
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
    })
  }

  async ensureFolder(name, parentId = 'root') {
    return this.getOrCreateFolder(name, parentId)
  }

  async listChildren(folderId) {
    return this.executeWithRetry(async () => {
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
      files.forEach((f) => {
        map.set(f.name, f)
      })
      return map
    })
  }

  async uploadFile(
    content,
    name,
    parentId,
    mimeType = 'application/octet-stream',
    existingId = null
  ) {
    return this.executeWithRetry(async () => {
      let body = content

      if (typeof content === 'string') {
        const fs = await import('fs')
        if (fs.existsSync(content)) {
          body = fs.createReadStream(content)
        } else {
          throw new Error(`File not found: ${content}`)
        }
      }

      if (Buffer.isBuffer(content)) {
        body = Readable.from(content)
      }

      const media = {
        mimeType,
        body
      }

      if (existingId) {
        console.log(`[Drive] Updating ${name} (${existingId})...`)
        const res = await this.drive.files.update({
          fileId: existingId,
          media,
          fields: 'id, name, modifiedTime'
        })
        return res.data
      }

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
    })
  }

  async listProjects() {
    return this.executeWithRetry(async () => {
      const res = await this.drive.files.list({
        q: `mimeType = 'application/vnd.google-apps.folder' and name = 'Zen App' and trashed = false and 'root' in parents`,
        fields: 'files(id, name)',
        spaces: 'drive'
      })

      if (res.data.files.length === 0) {
        return []
      }

      const rootFolderId = res.data.files[0].id
      const projects = await this.drive.files.list({
        q: `mimeType = 'application/vnd.google-apps.folder' and '${rootFolderId}' in parents and trashed = false`,
        fields: 'files(id, name, modifiedTime)',
        spaces: 'drive',
        orderBy: 'modifiedTime desc'
      })

      return projects.data.files || []
    })
  }

  async listFolderRecursive(folderId, prefix = '') {
    return this.executeWithRetry(async () => {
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
    })
  }

  async downloadFolderRecursive(folderId) {
    const fileList = await this.listFolderRecursive(folderId)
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

  async deleteFile(fileId) {
    return this.executeWithRetry(async () => {
      await this.drive.files.delete({ fileId })
    })
  }
}

export default new GoogleDriveService()
