const path = require('path')
const {
  isConfigured,
  getPresignedUploadUrl,
  getPresignedDownloadUrl,
  listObjects,
  listPrefixes,
  deleteObject
} = require('../services/r2Service')

/**
 * Returns a 503 response if R2 credentials are not yet configured.
 */
function requireR2(res) {
  if (!isConfigured()) {
    res.status(503).json({
      error:
        'Cloud sync is not yet configured. Please set R2_ENDPOINT, R2_ACCESS_KEY_ID, ' +
        'R2_SECRET_ACCESS_KEY, and R2_BUCKET_NAME in server/.env and restart the server. ' +
        'See the walkthrough for step-by-step Cloudflare R2 setup instructions.'
    })
    return false
  }
  return true
}

/**
 * Security guard: ensures the requesting user is authenticated and the key
 * they are requesting belongs to their own namespace.
 */
function requireAuth(req, res) {
  if (!req.user || !req.user.id) {
    res.status(401).json({ error: 'Unauthorized: authentication required for sync operations' })
    return false
  }
  return true
}

/**
 * Build the root key prefix for a user.
 * All user data lives under: users/<userId>/
 */
function userPrefix(userId) {
  return `users/${userId}/`
}

/**
 * Security helper: prevents path traversal attacks (e.g. relativePath = '../../../other-user')
 */
function isSafePath(relativePath) {
  if (!relativePath || typeof relativePath !== 'string') return false

  return (
    !relativePath.includes('\\') &&
    !relativePath.includes(':') &&
    !relativePath.includes('\0') &&
    !path.isAbsolute(relativePath) &&
    relativePath.split('/').every((part) => part && part !== '..' && part !== '.')
  )
}

/**
 * POST /api/sync/url
 * Body: { operation: 'upload'|'download', relativePath: string, contentType?: string }
 * relativePath is relative to the user's namespace (e.g. "my-book/Documents/ch1.json.gz")
 */
async function handleGetUrl(req, res) {
  if (!requireR2(res)) return
  if (!requireAuth(req, res)) return

  const { operation, relativePath, contentType, expectedETag } = req.body
  if (
    expectedETag !== undefined &&
    expectedETag !== null &&
    (typeof expectedETag !== 'string' || !/^"?[a-fA-F0-9-]{1,100}"?$/.test(expectedETag))
  )
    return res.status(400).json({ error: 'Invalid cloud version' })
  if (!operation || !relativePath) {
    return res.status(400).json({ error: 'Missing required fields: operation, relativePath' })
  }
  if (!['upload', 'download'].includes(operation)) {
    return res.status(400).json({ error: 'operation must be "upload" or "download"' })
  }
  if (!isSafePath(relativePath)) {
    return res.status(400).json({ error: 'Invalid or unsafe relativePath provided' })
  }

  try {
    const key = `${userPrefix(req.user.id)}${relativePath}`
    let url
    if (operation === 'upload') {
      url = await getPresignedUploadUrl(key, contentType, expectedETag)
    } else {
      url = await getPresignedDownloadUrl(key)
    }
    return res.json({ url, key })
  } catch (err) {
    console.error('[SyncController] handleGetUrl error:', err)
    return res.status(500).json({ error: err.message })
  }
}

/**
 * POST /api/sync/list
 * Body: { projectName?: string }
 * Lists all files under users/<userId>/<projectName>/ (or the entire user namespace
 * if projectName is omitted).
 * Returns: Array<{ key, relativePath, size, lastModified, etag }>
 */
async function handleListFiles(req, res) {
  if (!requireR2(res)) return
  if (!requireAuth(req, res)) return

  const { projectName } = req.body || {}
  if (projectName && !isSafePath(projectName)) {
    return res.status(400).json({ error: 'Invalid or unsafe projectName provided' })
  }

  const prefix = projectName ? `${userPrefix(req.user.id)}${projectName}/` : userPrefix(req.user.id)

  try {
    const objects = await listObjects(prefix)
    const files = objects.map((obj) => ({
      key: obj.key,
      // Strip the user prefix so the client only sees relative paths
      relativePath: obj.key.replace(`${userPrefix(req.user.id)}`, ''),
      size: obj.size,
      lastModified: obj.lastModified,
      etag: obj.etag
    }))
    return res.json({ files })
  } catch (err) {
    console.error('[SyncController] handleListFiles error:', err)
    return res.status(500).json({ error: err.message })
  }
}

/**
 * POST /api/sync/delete
 * Body: { relativePath: string }
 */
async function handleDeleteFile(req, res) {
  if (!requireR2(res)) return
  if (!requireAuth(req, res)) return

  const { relativePath } = req.body
  if (!relativePath) {
    return res.status(400).json({ error: 'Missing required field: relativePath' })
  }
  if (!isSafePath(relativePath)) {
    return res.status(400).json({ error: 'Invalid or unsafe relativePath provided' })
  }

  try {
    const key = `${userPrefix(req.user.id)}${relativePath}`
    await deleteObject(key)
    return res.json({ success: true, key })
  } catch (err) {
    console.error('[SyncController] handleDeleteFile error:', err)
    return res.status(500).json({ error: err.message })
  }
}

/**
 * GET /api/sync/projects
 * Lists all project folders in the user's namespace.
 * Returns: Array<string> of project names.
 */
async function handleListProjects(req, res) {
  if (!requireR2(res)) return
  if (!requireAuth(req, res)) return

  try {
    const prefix = userPrefix(req.user.id)
    const subPrefixes = await listPrefixes(prefix)
    // Strip the user prefix and trailing slash to get clean project names
    const projects = subPrefixes.map((p) => p.replace(prefix, '').replace(/\/$/, ''))
    return res.json({ projects })
  } catch (err) {
    console.error('[SyncController] handleListProjects error:', err)
    return res.status(500).json({ error: err.message })
  }
}

module.exports = { handleGetUrl, handleListFiles, handleDeleteFile, handleListProjects }
