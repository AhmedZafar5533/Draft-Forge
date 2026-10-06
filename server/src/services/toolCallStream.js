'use strict'

const { randomUUID } = require('node:crypto')
const { fail } = require('./validation')

// Some compatible providers leak the model's DSML protocol into delta.content
// instead of decoding it into delta.tool_calls. Hold possible marker prefixes so
// protocol text never reaches the renderer, even when split between SSE chunks.
const markers = ['|', '||', '｜', '｜｜'].flatMap((bars) => [
  `<${bars}DSML${bars}`,
  `</${bars}DSML${bars}`
])
const marker = /<\/?[|｜]{1,2}DSML[|｜]{1,2}/
const tag =
  /^<(\/)?[|｜]{1,2}DSML[|｜]{1,2}\s*(calls|tool_calls|function_calls|invoke|parameter)\b([^<>]*)>/
const parameterEnd = /<\/[|｜]{1,2}DSML[|｜]{1,2}\s*parameter\s*>/

function invalid() {
  fail('AI returned an invalid context request. Retry the message.', 502)
}

function attributes(raw, required) {
  const result = Object.create(null)
  let remaining = raw.trim()
  while (remaining) {
    const match = /^([a-zA-Z_]\w*)\s*=\s*(?:"([^"]*)"|'([^']*)')(?:\s+|$)/.exec(remaining)
    if (!match || !required.includes(match[1]) || Object.hasOwn(result, match[1])) invalid()
    result[match[1]] = match[2] ?? match[3]
    remaining = remaining.slice(match[0].length)
  }
  if (required.some((key) => !Object.hasOwn(result, key))) invalid()
  return result
}

function parseCalls(raw) {
  let position = 0
  const calls = []
  function peek() {
    const whitespace = /^\s*/.exec(raw.slice(position))[0]
    position += whitespace.length
    const match = tag.exec(raw.slice(position))
    if (!match) invalid()
    return match
  }
  function consume(name, closing = false, required = []) {
    const match = peek()
    if (match[2] !== name || Boolean(match[1]) !== closing) invalid()
    position += match[0].length
    return attributes(match[3], required)
  }

  const root = peek()
  if (root[1] || !['calls', 'tool_calls', 'function_calls'].includes(root[2])) invalid()
  consume(root[2])
  while (true) {
    const next = peek()
    if (next[1] && next[2] === root[2]) {
      consume(root[2], true)
      break
    }
    if (calls.length >= 6) invalid()
    const { name } = consume('invoke', false, ['name'])
    const args = Object.create(null)
    while (true) {
      const nextParameter = peek()
      if (nextParameter[1] && nextParameter[2] === 'invoke') {
        consume('invoke', true)
        break
      }
      const parameter = consume('parameter', false, ['name', 'string'])
      if (Object.hasOwn(args, parameter.name) || !['true', 'false'].includes(parameter.string))
        invalid()
      const end = parameterEnd.exec(raw.slice(position))
      if (!end) invalid()
      const value = raw.slice(position, position + end.index)
      try {
        args[parameter.name] = parameter.string === 'true' ? value : JSON.parse(value)
      } catch {
        invalid()
      }
      position += end.index
      consume('parameter', true)
      if (JSON.stringify(args).length > 2000) invalid()
    }
    calls.push({
      id: `call_${randomUUID()}`,
      type: 'function',
      function: { name, arguments: JSON.stringify(args) }
    })
  }
  // A tool block is a request to continue, never a completed answer. Ignore
  // trailing narration, and reject a second or malformed protocol block.
  if (!calls.length || marker.test(raw.slice(position))) invalid()
  return calls
}

class ToolCallStream {
  constructor() {
    this.buffer = ''
    this.protocol = null
  }

  push(delta) {
    if (this.protocol !== null) {
      this.protocol += delta
      if (this.protocol.length > 24000) invalid()
      return ''
    }
    this.buffer += delta
    const start = marker.exec(this.buffer)
    if (start) {
      const content = this.buffer.slice(0, start.index)
      this.protocol = this.buffer.slice(start.index)
      this.buffer = ''
      if (this.protocol.length > 24000) invalid()
      return content
    }
    let held = 0
    for (const prefix of markers) {
      for (let length = 1; length < prefix.length; length++) {
        if (length > held && this.buffer.endsWith(prefix.slice(0, length))) held = length
      }
    }
    const content = this.buffer.slice(0, this.buffer.length - held)
    this.buffer = this.buffer.slice(this.buffer.length - held)
    return content
  }

  finish(hasNativeCalls = false) {
    if (this.protocol !== null) {
      return { content: '', calls: hasNativeCalls ? [] : parseCalls(this.protocol) }
    }
    if (/^<\/?[|｜]{1,2}(?:D(?:S(?:M(?:L)?)?)?)?$/.test(this.buffer)) {
      if (!hasNativeCalls) invalid()
      return { content: '', calls: [] }
    }
    const content = this.buffer
    this.buffer = ''
    return { content, calls: [] }
  }
}

module.exports = { ToolCallStream }
