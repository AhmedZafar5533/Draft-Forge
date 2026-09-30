const {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command
} = require('@aws-sdk/client-s3')
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner')

// ── R2 Credential Validation ──────────────────────────────────────────────────
const R2_ENDPOINT = (process.env.R2_ENDPOINT || '').trim()
const R2_ACCESS_KEY_ID = (process.env.R2_ACCESS_KEY_ID || '').trim()
const R2_SECRET_ACCESS_KEY = (process.env.R2_SECRET_ACCESS_KEY || '').trim()
const BUCKET = (process.env.R2_BUCKET_NAME || 'zen-writer-backups').trim()

// Detect if the credentials are still placeholder values
const PLACEHOLDER_PATTERNS = ['your_', '<ACCOUNT_ID>', 'example', 'undefined']
const isPlaceholder = (val) =>
  !val || !val.trim() || PLACEHOLDER_PATTERNS.some((p) => val.includes(p))

const _configured =
  !isPlaceholder(R2_ENDPOINT) &&
  !isPlaceholder(R2_ACCESS_KEY_ID) &&
  !isPlaceholder(R2_SECRET_ACCESS_KEY)

console.log('[r2Service] Config check:', {
  endpointSet: !!R2_ENDPOINT,
  accessKeySet: !!R2_ACCESS_KEY_ID,
  secretKeySet: !!R2_SECRET_ACCESS_KEY,
  bucket: BUCKET,
  configured: _configured
})

if (!_configured) {
  console.warn(
    '[r2Service] ⚠️  R2 credentials are not configured. ' +
      'Set R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET_NAME in server/.env. ' +
      'Sync operations will fail until these are provided.'
  )
}

/**
 * Returns true if real R2 credentials are present.
 * Controllers use this to return a helpful 503 instead of crashing.
 */
function isConfigured() {
  return _configured
}

// ── R2 S3 Client ──────────────────────────────────────────────────────────────
// Cloudflare R2 exposes an S3-compatible API at a per-account endpoint.
// All credentials are read from environment variables and NEVER exposed to the client.
const r2Client = new S3Client({
  region: 'auto',
  endpoint: R2_ENDPOINT || 'https://invalid.example.com', // fallback avoids SDK crash on init
  credentials: {
    accessKeyId: R2_ACCESS_KEY_ID || 'invalid',
    secretAccessKey: R2_SECRET_ACCESS_KEY || 'invalid'
  }
})

// Presigned URL TTL: 15 minutes (900 seconds)
const PRESIGN_TTL = 900

// ── Helper: guard unconfigured calls ─────────────────────────────────────────
function requireConfigured() {
  if (!_configured) {
    throw new Error(
      'R2 is not configured. Please set R2_ENDPOINT, R2_ACCESS_KEY_ID, ' +
        'R2_SECRET_ACCESS_KEY, and R2_BUCKET_NAME in server/.env, then restart the server.'
    )
  }
}

/**
 * Generate a presigned PUT URL so the client can upload a file directly to R2.
 * @param {string} key - Full object key (e.g. "users/abc123/my-book/Documents/ch1.json.gz")
 * @param {string} [contentType] - Optional MIME type hint
 * @returns {Promise<string>} Presigned upload URL
 */
async function getPresignedUploadUrl(
  key,
  contentType = 'application/octet-stream',
  expectedETag = undefined
) {
  requireConfigured()
  const command = new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    ContentType: contentType,
    ...(expectedETag === null
      ? { IfNoneMatch: '*' }
      : expectedETag
        ? { IfMatch: expectedETag }
        : {})
  })
  return getSignedUrl(r2Client, command, {
    expiresIn: PRESIGN_TTL,
    unhoistableHeaders: new Set(['if-match', 'if-none-match'])
  })
}

/**
 * Generate a presigned GET URL so the client can download a file directly from R2.
 * @param {string} key - Full object key
 * @returns {Promise<string>} Presigned download URL
 */
async function getPresignedDownloadUrl(key) {
  requireConfigured()
  const command = new GetObjectCommand({ Bucket: BUCKET, Key: key })
  return getSignedUrl(r2Client, command, { expiresIn: PRESIGN_TTL })
}

/**
 * List all objects under a given prefix (recursively, no delimiter).
 * Returns an array of { key, size, lastModified, etag } objects.
 * @param {string} prefix - Key prefix to list (e.g. "users/abc123/my-book/")
 * @returns {Promise<Array<{key: string, size: number, lastModified: Date, etag: string}>>}
 */
async function listObjects(prefix) {
  requireConfigured()
  const items = []
  let continuationToken = undefined

  do {
    const command = new ListObjectsV2Command({
      Bucket: BUCKET,
      Prefix: prefix,
      ContinuationToken: continuationToken
    })
    const response = await r2Client.send(command)

    if (response.Contents) {
      for (const obj of response.Contents) {
        items.push({
          key: obj.Key,
          size: obj.Size,
          lastModified: obj.LastModified,
          etag: obj.ETag ? obj.ETag.replace(/"/g, '') : null
        })
      }
    }

    continuationToken = response.IsTruncated ? response.NextContinuationToken : undefined
  } while (continuationToken)

  return items
}

/**
 * List top-level "folder" prefixes under a given prefix (simulates directory listing).
 * @param {string} prefix - Parent prefix (e.g. "users/abc123/")
 * @returns {Promise<string[]>} Array of sub-prefix strings
 */
async function listPrefixes(prefix) {
  requireConfigured()
  const command = new ListObjectsV2Command({
    Bucket: BUCKET,
    Prefix: prefix,
    Delimiter: '/'
  })
  const response = await r2Client.send(command)
  return (response.CommonPrefixes || []).map((p) => p.Prefix)
}

/**
 * Delete a single object by key.
 * @param {string} key - Object key to delete
 */
async function deleteObject(key) {
  requireConfigured()
  const command = new DeleteObjectCommand({ Bucket: BUCKET, Key: key })
  await r2Client.send(command)
}

module.exports = {
  isConfigured,
  getPresignedUploadUrl,
  getPresignedDownloadUrl,
  listObjects,
  listPrefixes,
  deleteObject
}
