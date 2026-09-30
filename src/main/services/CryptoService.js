import crypto from 'crypto'
import zlib from 'zlib'
import { promisify } from 'util'

const scryptAsync = promisify(crypto.scrypt)
const deflateAsync = promisify(zlib.deflate)
const inflateAsync = promisify(zlib.inflate)

// PBKDF2 parameters for key derivation
// Ideally, use scrypt with appropriate parameters for 2024 standards.
// N=16384, r=8, p=1 is a good balance for browser/node.
// Key length for AES-256 is 32 bytes (256 bits).

class CryptoService {
  constructor() {
    this.legacyKey = null
    this.keyData = null // { key: Buffer, salt: Buffer }
  }

  /**
   * Derive a key from a user identifier and a salt.
   * This operation is computationally expensive by design.
   * @param {string} userId - Unique user ID from Google Profile.
   * @param {string|Buffer} salt - Random 32-byte salt from config.salt.
   */
  async deriveKey(userId, salt, legacy = false) {
    if (!userId || !salt) {
      console.error('[CryptoService] deriveKey error: userId =', userId, ', salt =', salt)
      throw new Error(
        `Missing User ID or Salt for key derivation. (userId: ${userId ? 'present' : 'missing'}, salt: ${salt ? 'present' : 'missing'})`
      )
    }

    // Ensure salt is a Buffer
    const saltBuffer = Buffer.isBuffer(salt) ? salt : Buffer.from(salt, 'hex')

    // Using scrypt for strong key derivation
    // Cost factor: 16384, Block size: 8, Parallelization: 1
    const key = await scryptAsync(userId, saltBuffer, 32, { N: 16384, r: 8, p: 1 })

    if (legacy) this.legacyKey = key
    else this.keyData = { key, salt: saltBuffer }
    console.log('Detailed crypto key derived successfully.')
  }

  /**
   * Encrypts data using AES-256-GCM.
   * @param {Buffer} buffer - The raw data to encrypt.
   * @returns {Object} { encryptedData: Buffer, iv: Buffer, authTag: Buffer }
   */
  setKey(key) {
    if (!Buffer.isBuffer(key) || key.length !== 32) throw new Error('Invalid encryption key')
    this.keyData = { key }
  }

  reset() {
    this.keyData = null
    this.legacyKey = null
  }

  encrypt(buffer) {
    if (!this.keyData) throw new Error('Encryption key not initialized.')

    const iv = crypto.randomBytes(12) // GCM standard IV size is 12 bytes
    const cipher = crypto.createCipheriv('aes-256-gcm', this.keyData.key, iv)

    const encrypted = Buffer.concat([cipher.update(buffer), cipher.final()])
    const authTag = cipher.getAuthTag()

    return {
      encryptedData: encrypted,
      iv,
      authTag
    }
  }

  /**
   * Decrypts AES-256-GCM encrypted data.
   * @param {Buffer} encryptedData - The ciphertext.
   * @param {Buffer} iv - Initialization Vector (12 bytes).
   * @param {Buffer} authTag - Auth Tag (16 bytes).
   * @returns {Buffer} Decrypted plaintext.
   */
  decrypt(encryptedData, iv, authTag, legacy = false) {
    if (!this.keyData) throw new Error('Decryption key not initialized.')

    const key = legacy ? this.legacyKey : this.keyData.key
    if (!key) throw new Error('Legacy backup key is unavailable')
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAuthTag(authTag)

    // This will throw if auth tag verification fails (tampering)
    const decrypted = Buffer.concat([decipher.update(encryptedData), decipher.final()])
    return decrypted
  }

  /**
   * Generates a random 32-byte salt.
   * @returns {string} Hex string of the salt.
   */
  generateSalt() {
    return crypto.randomBytes(32).toString('hex')
  }

  /**
   * Compresses data using zlib deflate.
   * @param {string|Buffer} data
   * @returns {Promise<Buffer>}
   */
  async compress(data) {
    return await deflateAsync(data)
  }

  /**
   * Decompresses data using zlib inflate.
   * @param {Buffer} buffer
   * @returns {Promise<Buffer>}
   */
  async decompress(buffer) {
    return await inflateAsync(buffer)
  }
}

export default new CryptoService()
