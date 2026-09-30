const { OpenAI } = require('openai')
const { context } = require('./aiRequestContext')
const { fail } = require('./validation')
const { setTimeout: delay } = require('node:timers/promises')

const client = new OpenAI({
  apiKey: process.env.DEEPSEEK_API_KEY || 'not-configured',
  baseURL: process.env.AI_BASE_URL || 'https://api.deepseek.com',
  maxRetries: 0
})
const model = process.env.AI_MODEL || 'deepseek-v4-flash'
function options(messages, task, maxTokens) {
  const state = context.getStore()
  if (state?.signal.aborted) throw new Error('AI task cancelled')
  if (state && ++state.calls > 50) fail('AI task call limit exceeded', 429)
  const inputTokens = Math.ceil(messages.reduce((sum, m) => sum + String(m.content).length, 0) / 2)
  if (inputTokens > 60000)
    fail('AI context is too large; split the manuscript into smaller sections', 413)
  state?.reserve(inputTokens + maxTokens)
  return {
    signal: state?.signal,
    timeout: /topic/.test(task) ? 3500 : /critique|consistency|report/.test(task) ? 120000 : 60000,
    maxRetries: 0
  }
}
function track(usage) {
  const state = context.getStore()
  if (state && usage) state.tokens += usage.total_tokens || 0
}

class AIService {
  async getChatCompletion(
    messages,
    task = 'completion',
    retries = 2,
    wait = 500,
    extraOptions = {}
  ) {
    if (!process.env.DEEPSEEK_API_KEY) fail('AI provider is not configured', 503)
    const maxTokens =
      extraOptions.max_tokens ||
      (/router/.test(task)
        ? 1024
        : /topic/.test(task)
          ? 32
          : /memory|snapshot|consolidate/.test(task)
            ? 4096
            : 8192)
    for (let attempt = 0; attempt < Math.min(retries, 3); attempt++) {
      try {
        const result = await client.chat.completions.create(
          {
            model: /router|topic|memory/.test(task) ? process.env.AI_SMALL_MODEL || model : model,
            ...extraOptions,
            max_tokens: maxTokens,
            messages
          },
          options(messages, task, maxTokens)
        )
        track(result.usage)
        if (result.choices[0]?.finish_reason !== 'stop')
          fail('AI response was incomplete; retry with a smaller input', 502)
        const content = result.choices[0]?.message?.content
        if (!content) fail('AI returned an empty response', 502)
        return { content, usage: result.usage }
      } catch (error) {
        const retryable =
          error.status === 429 || error.status >= 500 || error.name === 'APIConnectionError'
        if (context.getStore()?.signal.aborted || !retryable || attempt + 1 >= Math.min(retries, 3))
          throw error
        await delay(wait * 2 ** attempt, undefined, { signal: context.getStore()?.signal })
      }
    }
  }
  async getChatStream(messages, task = 'chat') {
    if (!process.env.DEEPSEEK_API_KEY) fail('AI provider is not configured', 503)
    return client.chat.completions.create(
      { model, max_tokens: 8192, messages, stream: true, stream_options: { include_usage: true } },
      options(messages, task, 8192)
    )
  }
  trackUsage(usage) {
    track(usage)
  }
}
module.exports = new AIService()
