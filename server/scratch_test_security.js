const dotenv = require('dotenv')
dotenv.config()

// Mock Supabase verification before loading the app
const supabaseService = require('./src/services/supabaseService')
supabaseService.verifyToken
supabaseService.verifyToken = async (token) => {
  if (token === 'valid-test-token') {
    return {
      id: 'test-user-uuid-12345',
      email: 'test@example.com'
    }
  }
  throw new Error('Invalid or expired token')
}
const app = require('./src/app')
const http = require('http')
const PORT = 3009
let server
function startServer() {
  return new Promise((resolve) => {
    server = app.listen(PORT, () => {
      console.log(`[Test Server] Listening on port ${PORT}`)
      resolve()
    })
  })
}
function stopServer() {
  return new Promise((resolve) => {
    server.close(() => {
      console.log('[Test Server] Stopped')
      resolve()
    })
  })
}
function makeRequest(options, postData = null) {
  return new Promise((resolve, reject) => {
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
    const reqOptions = {
      hostname: 'localhost',
      port: PORT,
      path: options.path,
      method: options.method || 'GET',
      headers
    }
    const req = http.request(reqOptions, (res) => {
      let data = ''
      res.on('data', (chunk) => {
        data += chunk
      })
      res.on('end', () => {
        let json = null
        try {
          json = JSON.parse(data)
        } catch {
          json = data
        }
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          body: json
        })
      })
    })
    req.on('error', (err) => reject(err))
    if (postData) {
      req.write(JSON.stringify(postData))
    }
    req.end()
  })
}
async function runTests() {
  await startServer()
  let failed = false
  const runTest = async (name, fn) => {
    try {
      await fn()
      console.log(`PASS: ${name}`)
    } catch (err) {
      console.error(`FAIL: ${name}`)
      console.error(err)
      failed = true
    }
  }

  // 1. Check Client Secret protection
  await runTest('Require client secret on chat API (missing)', async () => {
    const res = await makeRequest(
      {
        path: '/api/chat',
        method: 'POST',
        headers: {}
      },
      {
        message: 'hello'
      }
    )
    if (res.statusCode !== 403) {
      throw new Error(`Expected 403, got ${res.statusCode}: ${JSON.stringify(res.body)}`)
    }
  })
  await runTest('Require client secret on sync API (incorrect secret)', async () => {
    const res = await makeRequest({
      path: '/api/sync/projects',
      method: 'GET',
      headers: {
        'X-Client-Secret': 'wrong-handshake-secret'
      }
    })
    if (res.statusCode !== 403) {
      throw new Error(`Expected 403, got ${res.statusCode}: ${JSON.stringify(res.body)}`)
    }
  })

  // 2. Check Auth token validation
  await runTest('Require token on sync API (missing token)', async () => {
    const res = await makeRequest({
      path: '/api/sync/projects',
      method: 'GET',
      headers: {
        'X-Client-Secret': 'zenwriter-secret-handshake-98765'
      }
    })
    if (res.statusCode !== 401) {
      throw new Error(`Expected 401, got ${res.statusCode}: ${JSON.stringify(res.body)}`)
    }
  })
  await runTest('Require token on sync API (invalid token)', async () => {
    const res = await makeRequest({
      path: '/api/sync/projects',
      method: 'GET',
      headers: {
        'X-Client-Secret': 'zenwriter-secret-handshake-98765',
        Authorization: 'Bearer bad-token'
      }
    })
    if (res.statusCode !== 401) {
      throw new Error(`Expected 401, got ${res.statusCode}: ${JSON.stringify(res.body)}`)
    }
  })

  // 3. Path Traversal Guard Tests (POST /api/sync/url)
  const commonHeaders = {
    'X-Client-Secret': 'zenwriter-secret-handshake-98765',
    Authorization: 'Bearer valid-test-token'
  }
  await runTest('Path Traversal: rejects dot-dot (..)', async () => {
    const res = await makeRequest(
      {
        path: '/api/sync/url',
        method: 'POST',
        headers: commonHeaders
      },
      {
        operation: 'upload',
        relativePath: '../../another-user/key.json'
      }
    )
    if (res.statusCode !== 400 || !res.body.error.includes('unsafe')) {
      throw new Error(
        `Expected 400 with unsafe path message, got ${res.statusCode}: ${JSON.stringify(res.body)}`
      )
    }
  })
  await runTest('Path Traversal: rejects absolute path', async () => {
    const res = await makeRequest(
      {
        path: '/api/sync/url',
        method: 'POST',
        headers: commonHeaders
      },
      {
        operation: 'upload',
        relativePath: '/etc/passwd'
      }
    )
    if (res.statusCode !== 400 || !res.body.error.includes('unsafe')) {
      throw new Error(
        `Expected 400 with unsafe path message, got ${res.statusCode}: ${JSON.stringify(res.body)}`
      )
    }
  })
  await runTest('Path Traversal: rejects backslash relative traversal', async () => {
    const res = await makeRequest(
      {
        path: '/api/sync/url',
        method: 'POST',
        headers: commonHeaders
      },
      {
        operation: 'upload',
        relativePath: '..\\..\\hack.json'
      }
    )
    if (res.statusCode !== 400 || !res.body.error.includes('unsafe')) {
      throw new Error(
        `Expected 400 with unsafe path message, got ${res.statusCode}: ${JSON.stringify(res.body)}`
      )
    }
  })
  await runTest('Path Traversal: accepts valid safe relative path', async () => {
    const res = await makeRequest(
      {
        path: '/api/sync/url',
        method: 'POST',
        headers: commonHeaders
      },
      {
        operation: 'upload',
        relativePath: 'my-project/chapters/chap1.json'
      }
    )
    // Since R2 is configured in env, it should return 200 and a presigned URL
    if (res.statusCode !== 200) {
      throw new Error(`Expected 200, got ${res.statusCode}: ${JSON.stringify(res.body)}`)
    }
    if (!res.body.url || !res.body.url.includes('novel-app-backups')) {
      throw new Error(`Expected presigned URL, got: ${JSON.stringify(res.body)}`)
    }
    console.log(` -> Key generated successfully: ${res.body.key}`)
  })

  // 4. CORS preflight / origin checks
  await runTest('CORS: allows localhost origin', async () => {
    const res = await makeRequest({
      path: '/api/sync/projects',
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:5173',
        'Access-Control-Request-Method': 'GET'
      }
    })
    if (res.headers['access-control-allow-origin'] !== 'http://localhost:5173') {
      throw new Error(
        `Expected Access-Control-Allow-Origin: http://localhost:5173, got ${res.headers['access-control-allow-origin']}`
      )
    }
  })
  await runTest('CORS: rejects malicious external web origin', async () => {
    const res = await makeRequest({
      path: '/api/sync/projects',
      method: 'OPTIONS',
      headers: {
        Origin: 'https://malicious-site.com',
        'Access-Control-Request-Method': 'GET'
      }
    })
    // Express cors middleware returns 200 or 204 but leaves Access-Control-Allow-Origin header off or returns error
    if (res.headers['access-control-allow-origin'] === 'https://malicious-site.com') {
      throw new Error('Expected Origin https://malicious-site.com to be rejected (no CORS header)')
    }
  })
  await stopServer()
  if (failed) {
    console.error('\nSOME TESTS FAILED!')
    process.exit(1)
  } else {
    console.log('\nALL SECURITY TESTS PASSED!')
    process.exit(0)
  }
}
runTests().catch((err) => {
  console.error('Test execution error:', err)
  process.exit(1)
})
