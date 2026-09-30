const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const zlib = require('node:zlib')
const { planCloudRetention } = require('../src/services/cloudRetention')

async function main() {
  const args = process.argv.slice(2)
  const options = { days: 30 }
  for (let i = 0; i < args.length; i++) {
    if (['--apply', '--writers-paused'].includes(args[i])) {
      options[args[i].slice(2)] = true
      continue
    }
    if (!['--owner', '--project', '--recovery', '--days'].includes(args[i]) || !args[i + 1])
      throw new Error(
        'Usage: --owner USER_ID --project CLOUD_FOLDER --recovery KEY_FILE [--days 30] [--apply --writers-paused]'
      )
    options[args[i].slice(2)] = args[++i]
  }
  for (const name of ['owner', 'project'])
    if (
      typeof options[name] !== 'string' ||
      Array.from(options[name]).some(
        (char) =>
          char === '/' || char === '\\' || char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127
      ) ||
      !options[name].trim() ||
      ['.', '..'].includes(options[name])
    )
      throw new Error('Explicit account and project namespace required')
  if (options.apply && !options['writers-paused'])
    throw new Error(
      'Applying retention requires disabled cloud writers and expired presigned uploads. Read the retention runbook first.'
    )
  const recovery = JSON.parse(fs.readFileSync(options.recovery, 'utf8'))
  const key = Buffer.from(recovery.key || '', 'base64')
  if (recovery.version !== 2 || recovery.userId !== options.owner || key.length !== 32)
    throw new Error('Recovery key does not match the selected account')
  require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true })
  const {
    S3Client,
    GetObjectCommand,
    HeadObjectCommand,
    DeleteObjectCommand
  } = require('@aws-sdk/client-s3')
  const { listObjects } = require('../src/services/r2Service')
  const client = new S3Client({
    region: 'auto',
    endpoint: process.env.R2_ENDPOINT,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY
    }
  })
  const prefix = `users/${options.owner}/${options.project}/`
  const bucket = process.env.R2_BUCKET_NAME || 'zen-writer-backups'
  const response = await client.send(
    new GetObjectCommand({ Bucket: bucket, Key: prefix + 'manifest.json' })
  )
  const encoded = Buffer.from(await response.Body.transformToByteArray())
  if (encoded.subarray(0, 4).toString() !== 'ZEN2' || encoded.length < 32)
    throw new Error('Encrypted version 2 manifest required')
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, encoded.subarray(4, 16))
  decipher.setAuthTag(encoded.subarray(16, 32))
  const gzip = Buffer.concat([decipher.update(encoded.subarray(32)), decipher.final()])
  const manifest = JSON.parse(
    zlib.gunzipSync(gzip, { maxOutputLength: 16 * 1024 * 1024 }).toString()
  )
  const candidates = planCloudRetention(manifest, await listObjects(prefix), prefix, {
    days: Number(options.days)
  })
  console.log(
    JSON.stringify(
      {
        dryRun: !options.apply,
        objects: candidates.length,
        bytes: candidates.reduce((sum, object) => sum + (object.size || 0), 0),
        candidates
      },
      null,
      2
    )
  )
  if (!options.apply) return
  for (const object of candidates) {
    // Recheck the committed version before every deletion. This is an extra
    // guard; disabling writers remains mandatory because DELETE has no CAS.
    await client.send(
      new HeadObjectCommand({
        Bucket: bucket,
        Key: prefix + 'manifest.json',
        IfMatch: response.ETag
      })
    )
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: object.key }))
  }
  console.log('Removed expired, unreferenced content objects: ' + candidates.length)
}

main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
