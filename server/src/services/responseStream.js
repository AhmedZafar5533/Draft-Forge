'use strict'

function streamError(reason) {
  const truncated = reason === 'length'
  return Object.assign(
    new Error(
      truncated
        ? 'AI response reached its output limit'
        : 'AI response ended without a complete answer'
    ),
    {
      status: 502,
      code: truncated ? 'AI_OUTPUT_TRUNCATED' : 'AI_STREAM_INTERRUPTED',
      responseStatus: truncated ? 'truncated' : 'interrupted'
    }
  )
}

// Both initial and synthesis streams have the same completion contract.
async function* completedStream(stream, { allowTools = false } = {}) {
  let reason = null
  let tools = false
  try {
    for await (const chunk of stream) {
      const choice = chunk.choices?.[0]
      if (choice?.finish_reason) reason = choice.finish_reason
      if (choice?.delta?.tool_calls?.length) tools = true
      yield chunk
    }
  } catch (error) {
    error.responseStatus ||= 'interrupted'
    throw error
  }
  if (reason !== 'stop' && !(allowTools && reason === 'tool_calls')) throw streamError(reason)
  if (tools && !allowTools) throw streamError('tool_calls')
}

async function writeSSE(res, payload) {
  if (res.destroyed || res.writableEnded) throw streamError(null)
  if ((res.writableLength || 0) > 262144) throw streamError(null)
  if (res.write(`data: ${JSON.stringify(payload)}\n\n`) !== false) return
  await new Promise((resolve, reject) => {
    const done = (error) => {
      clearTimeout(timer)
      res.removeListener('drain', drained)
      res.removeListener('close', closed)
      error ? reject(error) : resolve()
    }
    const drained = () => done()
    const closed = () => done(streamError(null))
    const timer = setTimeout(closed, 10000)
    res.once('drain', drained)
    res.once('close', closed)
  })
}
module.exports = { completedStream, writeSSE, streamError }
