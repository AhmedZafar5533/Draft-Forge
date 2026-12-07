'use strict'
// Evaluation-only transport for full frozen references, never app chat or generation.
function gradingTransport(ai, config, model) {
  if (!config) return null
  const allowed = ['model', 'max_tokens', 'temperature', 'response_format', 'thinking']
  const body = config.body
  if (
    config.mode !== 'direct-sdk' ||
    !body ||
    Object.keys(body).some((key) => !allowed.includes(key)) ||
    body.model !== model ||
    (body.temperature != null && body.temperature !== 0) ||
    !Number.isSafeInteger(body.max_tokens) ||
    body.max_tokens < 1 ||
    body.max_tokens > 8192 ||
    body.response_format?.type !== 'json_object' ||
    (body.thinking && body.thinking.type !== 'disabled')
  )
    throw Error('Invalid frozen evaluation grader transport')
  const frozen = structuredClone(body)
  return async (messages) => {
    const response = await ai.client.chat.completions.create(
      {
        ...structuredClone(frozen),
        messages: structuredClone(messages)
      },
      { maxRetries: 0 }
    )
    const choice = response.choices?.[0]
    if (choice?.finish_reason !== 'stop')
      throw Object.assign(Error('Evaluation grader did not return a complete response'), {
        code: choice?.finish_reason === 'length' ? 'AI_OUTPUT_TRUNCATED' : 'AI_INCOMPLETE_RESPONSE'
      })
    if (typeof choice.message?.content !== 'string' || !choice.message.content.trim())
      throw Object.assign(Error('Evaluation grader returned no content'), {
        code: 'AI_EMPTY_RESPONSE'
      })
    return { content: choice.message.content, usage: response.usage }
  }
}
module.exports = { gradingTransport }
