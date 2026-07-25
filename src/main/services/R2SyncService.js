import { net } from 'electron'
import zlib from 'zlib'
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
  }

  // ── Configuration ──────────────────────────────────────────────────────────

  configure({ token, backendUrl }) {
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
    const url = `${this._backendUrl}${endpoint}`
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${this._token}`,
      'X-Client-Secret': process.env.VITE_APP_SECRET || ''
    }

    return new Promise((resolve, reject) => {
      const request = net.request({ method, url })
      Object.entries(headers).forEach(([k, v]) => request.setHeader(k, v))

      let rawData = ''
      request.on('response', (response) => {
        response.on('data', (chunk) => { rawData += chunk.toString() })
        response.on('end', () => {
          try {
            const parsed = JSON.parse(rawData)
            if (response.statusCode >= 400) {
              reject(new Error(parsed.error || `HTTP ${response.statusCode}`))
            } else {
              resolve(parsed)
            }
          } catch (e) {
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
  async _getPresignedUrl(operation, relativePath, contentType = 'application/octet-stream') {
    const data = await this._apiRequest('POST', '/api/sync/url', {
      operation,
      relativePath,
      contentType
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
      return new Map()
    }
  }

  /**
   * List all project names for the current user.
   */
  async listProjects() {
    const data = await this._apiRequest('GET', '/api/sync/projects')
    return data.projects || []
  }

  // ── Upload ─────────────────────────────────────────────────────────────────

  /**
   * Upload a buffer directly to R2 via a presigned PUT URL.
   */
  async uploadBuffer(relativePath, buffer, contentType = 'application/octet-stream') {
    const url = await this._getPresignedUrl('upload', relativePath, contentType)
    console.log('[R2SyncService] Uploading buffer to:', url.split('?')[0])

    const response = await fetch(url, {
      method: 'PUT',
      headers: {
        'Content-Type': contentType
      },
      body: buffer
    })

    if (!response.ok) {
      const body = await response.text()
      throw new Error(`R2 upload failed: HTTP ${response.status} – ${body.slice(0, 200)}`)
    }

    return { success: true }
  }

  // ── Download ───────────────────────────────────────────────────────────────

  /**
   * Download a file from R2 via a presigned GET URL and return a Buffer.
   */
  async downloadFile(relativePath) {
    const url = await this._getPresignedUrl('download', relativePath)
    console.log('[R2SyncService] Downloading from:', url.split('?')[0])

    const response = await fetch(url, {
      method: 'GET'
    })

    if (!response.ok) {
      throw new Error(`R2 download failed: HTTP ${response.status}`)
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
  async uploadLocalFile(localFilePath, remoteRelPath, crypto = null) {
    const filename = path.basename(localFilePath)
    const isAlreadyGzipped = filename.endsWith('.gz')

    let content = fs.readFileSync(localFilePath)

    // Compress (unless already gzipped)
    let body = isAlreadyGzipped ? content : zlib.gzipSync(content)

    // Encrypt
    if (crypto && crypto.keyData) {
      const { encryptedData, iv, authTag } = crypto.encrypt(body)
      body = Buffer.concat([iv, authTag, encryptedData])
    }

    await this.uploadBuffer(remoteRelPath, body, 'application/octet-stream')
    console.log(`[R2SyncService] Uploaded: ${remoteRelPath}`)
  }

  /**
   * Download a file from R2, decrypt and decompress it, then write to disk.
   * @param {string} remoteRelPath   - Path relative to user namespace
   * @param {string} localFilePath   - Absolute path to write to
   * @param {object|null} crypto     - CryptoService instance (or null)
   * @returns {Promise<void>}
   */
  async downloadToFile(remoteRelPath, localFilePath, crypto = null) {
    let data = await this.downloadFile(remoteRelPath)

    // Decrypt
    if (crypto && crypto.keyData && data.length > 28) {
      try {
        const iv = data.subarray(0, 12)
        const authTag = data.subarray(12, 28)
        const ciphertext = data.subarray(28)
        data = crypto.decrypt(ciphertext, iv, authTag)
      } catch (e) {
        console.warn(`[R2SyncService] Decryption failed for ${remoteRelPath}, using raw:`, e.message)
      }
    }

    // Decompress (skip for .gz targets)
    const isGzTarget = localFilePath.endsWith('.gz')
    if (!isGzTarget) {
      try { data = zlib.gunzipSync(data) } catch (_) { /* not compressed */ }
    }

    const dir = path.dirname(localFilePath)
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(localFilePath, data)
    console.log(`[R2SyncService] Downloaded: ${remoteRelPath} → ${localFilePath}`)
  }
}

export default new R2SyncService()
