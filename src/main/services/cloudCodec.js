import zlib from 'node:zlib'

export function encodeBackup(content, crypto, alreadyGzipped = false) {
  const body = alreadyGzipped ? content : zlib.gzipSync(content)
  if (!crypto?.keyData) throw new Error('Backup encryption key required')
  const { encryptedData, iv, authTag } = crypto.encrypt(body)
  return Buffer.concat([Buffer.from('ZEN2'), iv, authTag, encryptedData])
}

export function decodeBackup(encoded, crypto, gzipTarget = false) {
  let data = encoded
  if (data.subarray(0, 4).toString() === 'ZEN2') {
    if (!crypto?.keyData || data.length < 32) throw new Error('Backup recovery key required')
    try {
      data = crypto.decrypt(data.subarray(32), data.subarray(4, 16), data.subarray(16, 32))
    } catch {
      throw new Error('Backup decryption failed. Import the recovery key from the original device.')
    }
  } else if (crypto?.legacyKey && data.length > 28 && !(data[0] === 0x1f && data[1] === 0x8b)) {
    data = crypto.decrypt(data.subarray(28), data.subarray(0, 12), data.subarray(12, 28), true)
  }
  if (data[0] !== 0x1f || data[1] !== 0x8b) throw new Error('Invalid or damaged backup data')
  const unpacked = zlib.gunzipSync(data, { maxOutputLength: 256 * 1024 * 1024 })
  return gzipTarget ? data : unpacked
}

export function syncDecision(hash, previous, remote) {
  if (previous && previous.etag !== remote?.etag)
    throw new Error('Cloud version changed; restore to a separate folder before continuing')
  if (remote && !previous)
    throw new Error('Cloud version is unknown; restore to a separate folder before continuing')
  return previous?.hash === hash ? 'skip' : 'upload'
}
