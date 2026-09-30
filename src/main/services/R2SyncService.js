import SupabaseAuthService from './SupabaseAuthService'
import { randomUUID } from 'crypto'
import { net } from 'electron'
import { encodeBackup, decodeBackup } from './cloudCodec.js'
import fs from 'fs'
import path from 'path'

/**
 * R2SyncService
 * ─────────────────────────────────────────────────────────────────────────────
 * Handles all communication with the backend's /api/sync endpoints.
 * - Requests presigned S3 URLs from the backend (credentials never leave server)
 * - Uploads / downloads directly to/from Cloudflare R2 via presigned URLs
 * - Lists remote files for delta-sync comparison
 * ─────────────────────────────────────────────────────────────────────────────
 */
class R2SyncService {
  constructor() {
    this._token = null
    this._backendUrl = null
    this.configurationVersion = 0
  }

  // ── Configuration ──────────────────────────────────────────────────────────

  configure({ token, backendUrl }) {
    this.configurationVersion++
    this._token = token
    this._backendUrl = backendUrl
  }

  get isConfigured() {
    return !!(this._token && this._backendUrl)
  }

  // ── Backend API Helpers ────────────────────────────────────────────────────

  /**
   * Make a JSON request to the backend.
   */
  async _apiRequest(method, endpoint, body = null) {
    const configurationVersion = this.configurationVersion
    this._token = await SupabaseAuthService.ensureValidToken()
    if (configurationVersion !== this.configurationVersion)
      throw new Error('Cloud account changed during operation')
    if (!this._token) throw new Error('Please sign in again')
    const url = `${this._backendUrl}${endpoint}`
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${this._token}`,
      'X-Client-Secret': process.env.VITE_APP_SECRET || ''
    }

    return new Promise((resolve, reject) => {
      const request = net.request({ method, url })
      const deadline = setTimeout(() => {
        request.abort()
        reject(new Error('Cloud request timed out'))
      }, 30000)
      request.on('close', () => clearTimeout(deadline))
      Object.entries(headers).forEach(([k, v]) => request.setHeader(k, v))

      let rawData = ''
      request.on('response', (response) => {
        response.on('data', (chunk) => {
          rawData += chunk.toString()
        })
        response.on('end', () => {
          if (configurationVersion !== this.configurationVersion) {
            reject(new Error('Cloud account changed during operation'))
            return
          }
          try {
            const parsed = JSON.parse(rawData)
            if (response.statusCode >= 400) {
              reject(new Error(parsed.error || `HTTP ${response.statusCode}`))
            } else {
              resolve(parsed)
            }
          } catch {
            reject(new Error(`Failed to parse response: ${rawData.slice(0, 200)}`))
          }
        })
      })
      request.on('error', reject)

      if (body) {
        request.write(JSON.stringify(body))
      }
      request.end()
    })
  }

  /**
   * Request a presigned upload or download URL from the backend.
   */
  async _getPresignedUrl(
    operation,
    relativePath,
    contentType = 'application/octet-stream',
    expectedETag = undefined
  ) {
    const data = await this._apiRequest('POST', '/api/sync/url', {
      operation,
      relativePath,
      contentType,
      expectedETag
    })
    return data.url
  }

  // ── List Remote Files ──────────────────────────────────────────────────────

  /**
   * List all remote files for a project.
   * Returns a Map<relativePath, { size, lastModified, etag }> for easy lookup.
   */
  async listProjectFiles(projectName) {
    try {
      const data = await this._apiRequest('POST', '/api/sync/list', { projectName })
      const map = new Map()
      for (const f of data.files || []) {
        // relativePath from server is e.g. "my-book/Documents/ch1.json.gz"
        // Strip the project prefix to get the file-level relative path
        const prefix = `${projectName}/`
        const key = f.relativePath.startsWith(prefix)
          ? f.relativePath.slice(prefix.length)
          : f.relativePath
        map.set(key, { size: f.size, lastModified: new Date(f.lastModified), etag: f.etag })
      }
      return map
    } catch (err) {
      console.error('[R2SyncService] listProjectFiles error:', err)
      throw err
    }
  }

  /**
   * List all project names for the current user.
   */
  async listProjects() {
    const data = await this._apiRequest('GET', '/api/sync/projects')
    return (data.projects || []).filter((name) => !name.startsWith('.'))
  }

  // ── Upload ─────────────────────────────────────────────────────────────────

  /**
   * Upload a buffer directly to R2 via a presigned PUT URL.
   */
  async uploadBuffer(
    relativePath,
    buffer,
    contentType = 'application/octet-stream',
    expectedETag = undefined
  ) {
    const url = await this._getPresignedUrl('upload', relativePath, contentType, expectedETag)
    console.log('[R2SyncService] Uploading buffer to:', url.split('?')[0])

    const response = await fetch(url, {
      method: 'PUT',
      headers: {
        'Content-Type': contentType,
        ...(expectedETag === null
          ? { 'If-None-Match': '*' }
          : expectedETag
            ? { 'If-Match': expectedETag }
            : {})
      },
      body: buffer,
      signal: AbortSignal.timeout(60000)
    })

    if (!response.ok) {
      if ([409, 412].includes(response.status))
        throw new Error(
          'Cloud file changed during upload. Restore to a separate folder before continuing.'
        )
      const body = await response.text()
      throw new Error(`R2 upload failed: HTTP ${response.status} – ${body.slice(0, 200)}`)
    }

    return { success: true, etag: response.headers.get('etag') }
  }

  // ── Download ───────────────────────────────────────────────────────────────

  /**
   * Download a file from R2 via a presigned GET URL and return a Buffer.
   */
  async downloadFile(relativePath) {
    const url = await this._getPresignedUrl('download', relativePath)
    console.log('[R2SyncService] Downloading from:', url.split('?')[0])

    const response = await fetch(url, {
      method: 'GET',
      signal: AbortSignal.timeout(60000)
    })

    if (!response.ok) {
      throw Object.assign(new Error(`R2 download failed: HTTP ${response.status}`), {
        status: response.status
      })
    }

    const arrayBuffer = await response.arrayBuffer()
    return Buffer.from(arrayBuffer)
  }

  // ── Delete ─────────────────────────────────────────────────────────────────

  async deleteFile(relativePath) {
    return this._apiRequest('POST', '/api/sync/delete', { relativePath })
  }

  // ── Higher-level Sync Helpers ──────────────────────────────────────────────

  /**
   * Read a local file, compress it, optionally encrypt it, and upload to R2.
   * @param {string} localFilePath   - Absolute path on disk
   * @param {string} remoteRelPath   - Path relative to user namespace (e.g. "my-book/manifest.json")
   * @param {object|null} crypto     - CryptoService instance (or null to skip encryption)
   * @returns {Promise<void>}
   */
  async uploadLocalFile(
    localFilePath,
    remoteRelPath,
    crypto = null,
    expectedETag = undefined,
    content = null
  ) {
    const filename = path.basename(localFilePath)
    const isAlreadyGzipped = filename.endsWith('.gz')

    const body = encodeBackup(content ?? fs.readFileSync(localFilePath), crypto, isAlreadyGzipped)
    const result = await this.uploadBuffer(
      remoteRelPath,
      body,
      'application/octet-stream',
      expectedETag
    )
    console.log(`[R2SyncService] Uploaded: ${remoteRelPath}`)
    return result
  }

  /**
   * Download a file from R2, decrypt and decompress it, then write to disk.
   * @param {string} remoteRelPath   - Path relative to user namespace
   * @param {string} localFilePath   - Absolute path to write to
   * @param {object|null} crypto     - CryptoService instance (or null)
   * @returns {Promise<void>}
   */
  async downloadToFile(remoteRelPath, localFilePath, crypto = null) {
    const configurationVersion = this.configurationVersion
    const encoded = await this.downloadFile(remoteRelPath)
    if (configurationVersion !== this.configurationVersion)
      throw new Error('Cloud account changed during restore')
    const data = decodeBackup(encoded, crypto, localFilePath.endsWith('.gz'))

    const dir = path.dirname(localFilePath)
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
    const temp = localFilePath + `.${randomUUID()}.tmp`
    fs.writeFileSync(temp, data)
    fs.renameSync(temp, localFilePath)
    console.log(`[R2SyncService] Downloaded: ${remoteRelPath} → ${localFilePath}`)
  }
}

export default new R2SyncService()
