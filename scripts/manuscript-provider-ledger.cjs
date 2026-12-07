'use strict'
const fs = require('node:fs'),
  path = require('node:path'),
  { createHash } = require('node:crypto')
const hash = (value) => createHash('sha256').update(value).digest('hex')
const save = (file, value) => {
  fs.writeFileSync(file + '.tmp', JSON.stringify(value, null, 2) + '\n')
  fs.renameSync(file + '.tmp', file)
}
function instrumentProvider(ai, directory, { maxCalls, maxEstimatedTokens }) {
  if (
    !Number.isSafeInteger(maxCalls) ||
    maxCalls < 1 ||
    !Number.isSafeInteger(maxEstimatedTokens) ||
    maxEstimatedTokens < 1
  )
    throw Error('Explicit provider budgets are required')
  const file = path.join(directory, 'PROVIDER_CALLS.json')
  const ledger = fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file))
    : { calls: [], providerCalls: 0, reportedTokens: 0, estimatedExposure: 0 }
  let task = 'unlabelled'
  const original = ai.client.chat.completions.create.bind(ai.client.chat.completions)
  const resolved = () =>
    ledger.calls.every((call) =>
      ['complete', 'complete_truncated', 'failed_http'].includes(call.status)
    )
  ai.client.chat.completions.create = async (body, options) => {
    if (!resolved()) throw Error('Earlier provider outcome unresolved; no implicit replay')
    const estimated =
      Math.ceil(JSON.stringify(body.messages).length / 2) + (body.max_tokens || 8192)
    if (
      ledger.providerCalls >= maxCalls ||
      ledger.estimatedExposure + estimated > maxEstimatedTokens
    )
      throw Error('Frozen manuscript-test budget exhausted')
    const call = {
      task,
      sequence: ledger.providerCalls + 1,
      inputHash: hash(JSON.stringify(body)),
      estimatedTokens: estimated,
      model: body.model,
      stream: !!body.stream,
      status: 'started',
      startedAt: new Date().toISOString()
    }
    const inputs = path.join(directory, 'provider-inputs')
    fs.mkdirSync(inputs, { recursive: true })
    call.inputPath = `provider-inputs/${String(call.sequence).padStart(4, '0')}.json`
    fs.writeFileSync(path.join(directory, call.inputPath), JSON.stringify(body, null, 2) + '\n', {
      flag: 'wx'
    })
    ledger.calls.push(call)
    ledger.providerCalls++
    ledger.estimatedExposure += estimated
    save(file, ledger)
    const finish = (content, usage, reason) => {
      Object.assign(call, {
        content,
        usage,
        finishReason: reason,
        status:
          reason === 'length'
            ? 'complete_truncated'
            : reason === 'stop' || reason === 'tool_calls'
              ? 'complete'
              : 'unknown_or_failed',
        completedAt: new Date().toISOString()
      })
      ledger.reportedTokens += usage?.total_tokens || 0
      save(file, ledger)
    }
    try {
      const response = await original(body, options)
      if (!body.stream) {
        finish(
          response.choices?.[0]?.message?.content,
          response.usage,
          response.choices?.[0]?.finish_reason
        )
        return response
      }
      return (async function* () {
        let content = '',
          usage = null,
          reason = null
        const toolDeltas = []
        try {
          for await (const chunk of response) {
            const choice = chunk.choices?.[0]
            content += choice?.delta?.content || ''
            if (choice?.delta?.tool_calls) toolDeltas.push(...choice.delta.tool_calls)
            if (choice?.finish_reason) reason = choice.finish_reason
            if (chunk.usage) usage = chunk.usage
            yield chunk
          }
          call.toolDeltas = toolDeltas
          finish(content, usage, reason)
        } catch (error) {
          Object.assign(call, {
            status: 'unknown_or_failed',
            partial: content,
            error: error.code || error.message
          })
          save(file, ledger)
          throw error
        }
      })()
    } catch (error) {
      if (call.status === 'started') {
        call.status = Number.isInteger(error.status) ? 'failed_http' : 'unknown_or_failed'
        call.error = error.code || error.message
        save(file, ledger)
      }
      throw error
    }
  }
  return {
    ledger,
    async withTask(label, handler) {
      task = label
      return handler()
    },
    restore() {
      ai.client.chat.completions.create = original
    }
  }
}
module.exports = { instrumentProvider, save, hash }
