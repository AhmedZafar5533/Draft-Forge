const dotenv = require('dotenv')
dotenv.config()

const { getPresignedUploadUrl, getPresignedDownloadUrl, isConfigured } = require('./src/services/r2Service')

async function run() {
  console.log('Is Configured:', isConfigured())
  try {
    const uploadUrl = await getPresignedUploadUrl('test-key.txt', 'text/plain')
    console.log('Generated Upload URL:', uploadUrl)
  } catch (err) {
    console.error('Error generating upload URL:', err)
  }
}

run()
