'use strict'
// The evaluation calls the real controller; it never reimplements streaming policy.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
function captureResponse() {
  return {
    statusCode: 200,
    headersSent: false,
    writableEnded: false,
    writableLength: 0,
    text: '',
    body: null,
    setHeader() {},
    write(value) {
      this.headersSent = true
      this.text += value
      return true
    },
    end() {
      this.writableEnded = true
    },
    status(code) {
      this.statusCode = code
      return this
    },
    json(body) {
      this.body = body
      this.writableEnded = true
      return this
    },
    packets() {
      return this.text
        .split('\n')
        .filter((line) => line.startsWith('data: ') && line !== 'data: [DONE]')
        .map((line) => JSON.parse(line.slice(6)))
    }
  }
}
async function runControllerChat({
  body,
  owner,
  executeTool,
  controller = require('../server/src/controllers/chatController')
}) {
  const result = { answer: '', tools: [], packets: [], status: 'running', metadata: null }
  const started = performance.now()
  let current = body
  for (let continuation = 0; continuation <= 2; continuation++) {
    const response = captureResponse()
    await controller.handleChat({ body: current, user: { id: owner } }, response)
    const packets = response.packets()
    result.packets.push(...packets)
    if (response.body?.error) {
      result.error = response.body.error
      break
    }
    for (const packet of packets) {
      if (packet.resetContent) result.answer = ''
      if (packet.content) result.answer += packet.content
      if (packet.type === 'metadata') result.metadata = packet
      if (packet.error) result.error = packet.error
    }
    if (result.error) break
    const lookup = packets.find((packet) => packet.type === 'context_request')
    if (lookup) {
      const results = []
      for (const call of lookup.calls) {
        const evidence = await executeTool(call, body)
        result.tools.push({ round: continuation, ...call, result: evidence })
        results.push({ id: call.id, result: evidence })
      }
      current = { ...body, contextContinuation: { id: lookup.id, results } }
      continue
    }
    const completion = packets.find((packet) => packet.type === 'completion')
    if (completion?.responseStatus === 'complete' && response.text.includes('data: [DONE]'))
      result.status = 'complete'
    else result.error = 'Controller did not emit a complete response'
    break
  }
  if (result.status !== 'complete') result.status = 'failed'
  result.totalMs = performance.now() - started
  return result
}
function sourceManifest(root) {
  const files = []
  const visit = (relative) => {
    for (const entry of fs.readdirSync(path.join(root, relative), { withFileTypes: true })) {
      const name = path.join(relative, entry.name)
      if (entry.isDirectory()) visit(name)
      else if (/\.(?:c?js|mjs|jsx)$/.test(entry.name)) files.push(name)
    }
  }
  for (const directory of ['server/src', 'src', 'scripts', 'test/fixtures']) visit(directory)
  files.push('package.json', 'package-lock.json', 'server/package.json', 'server/package-lock.json')
  return Object.fromEntries(
    files.sort().map((file) => [
      file,
      createHash('sha256')
        .update(fs.readFileSync(path.join(root, file)))
        .digest('hex')
    ])
  )
}
module.exports = { captureResponse, runControllerChat, sourceManifest }
