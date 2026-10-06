'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const { ToolCallStream } = require('../src/services/toolCallStream')

const request = `<｜｜DSML｜｜ calls>
<｜｜DSML｜｜ invoke name="read_manuscript_passage">
<｜｜DSML｜｜ parameter name="fileId" string="true">file-cv8ilgpxd</｜｜DSML｜｜ parameter>
<｜｜DSML｜｜ parameter name="start" string="false">14800</｜｜DSML｜｜ parameter>
</｜｜DSML｜｜ invoke>
</｜｜DSML｜｜ calls>`

test('the reported DSML request is hidden across every stream boundary and decoded into typed arguments', () => {
  const preamble = 'Let me see how the chapter ends.\n\n'
  const response = preamble + request
  for (let index = 0; index <= response.length; index++) {
    const stream = new ToolCallStream()
    const content = stream.push(response.slice(0, index)) + stream.push(response.slice(index))
    const decoded = stream.finish()
    assert.equal(content + decoded.content, preamble)
    assert.equal(decoded.calls.length, 1)
    assert.equal(decoded.calls[0].function.name, 'read_manuscript_passage')
    assert.deepEqual(JSON.parse(decoded.calls[0].function.arguments), {
      fileId: 'file-cv8ilgpxd',
      start: 14800
    })
  }
})

test('DSML variants and batched calls work when streamed one character at a time', () => {
  for (const [bars, root] of [
    ['|', 'tool_calls'],
    ['||', 'function_calls'],
    ['｜', 'tool_calls']
  ]) {
    const body = `<${bars}DSML${bars}invoke name="search_manuscript"><${bars}DSML${bars}parameter name="query" string="true">oath & ash</${bars}DSML${bars}parameter></${bars}DSML${bars}invoke>`
    const request = `<${bars}DSML${bars}${root}>${body}${body}</${bars}DSML${bars}${root}>`
    const stream = new ToolCallStream()
    assert.equal([...request].map((character) => stream.push(character)).join(''), '')
    const decoded = stream.finish()
    assert.equal(decoded.calls.length, 2)
    assert.notEqual(decoded.calls[0].id, decoded.calls[1].id)
    assert.deepEqual(JSON.parse(decoded.calls[0].function.arguments), { query: 'oath & ash' })
  }
})

test('normal prose, XML, Markdown and angle brackets are preserved exactly', () => {
  const text =
    'The oath < the truth.\n<manuscript>He answered, “Yes.”</manuscript>\n```xml\n<scene />\n```\nEnd <'
  const stream = new ToolCallStream()
  const visible = [...text].map((character) => stream.push(character)).join('')
  const decoded = stream.finish()
  assert.equal(visible + decoded.content, text)
  assert.deepEqual(decoded.calls, [])
})

test('malformed, truncated and excessive DSML requests stay hidden and cannot execute', () => {
  for (const raw of [
    request.slice(0, -10),
    '<｜｜DSML',
    request.replace('>14800<', '>not-json<'),
    request.replace('name="start"', 'name="fileId"'),
    request.replace('string="false"', 'string="yes"'),
    request.replace('<｜｜DSML｜｜ calls>', '<｜｜DSML｜｜ calls unexpected="yes">'),
    request + request
  ]) {
    const stream = new ToolCallStream()
    assert.equal([...raw].map((character) => stream.push(character)).join(''), '')
    assert.throws(() => stream.finish(), /invalid context request/)
  }
  const excessive = new ToolCallStream()
  assert.throws(() => excessive.push(request + 'x'.repeat(24000)), /invalid context request/)
})

test('native tool calls take precedence over duplicated or malformed text protocol', () => {
  const stream = new ToolCallStream()
  assert.equal(stream.push('Checking.\n' + request.slice(0, -10)), 'Checking.\n')
  assert.deepEqual(stream.finish(true), { content: '', calls: [] })
})
