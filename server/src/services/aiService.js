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
function options(messages, task, maxTokens, timeoutMs) {
  const state = context.getStore()
  if (state?.signal.aborted) throw new Error('AI task cancelled')
  if (state && ++state.calls > 50) fail('AI task call limit exceeded', 429)
  const inputTokens = Math.ceil(JSON.stringify(messages).length / 2)
  if (inputTokens > 60000)
    fail('AI context is too large; split the manuscript into smaller sections', 413)
  state?.reserve(inputTokens + maxTokens)
  return {
    signal: state?.signal,
    timeout:
      timeoutMs ||
      (/topic/.test(task) ? 3500 : /critique|consistency|report/.test(task) ? 120000 : 60000),
    maxRetries: 0
  }
}
function track(usage) {
  const state = context.getStore()
  if (state && usage) {
    state.tokens += usage.total_tokens || 0
    state.promptTokens = (state.promptTokens || 0) + (usage.prompt_tokens || 0)
    state.completionTokens = (state.completionTokens || 0) + (usage.completion_tokens || 0)
    state.outputTokens = (state.outputTokens || 0) + (usage.completion_tokens || 0)
    state.cacheHitTokens = (state.cacheHitTokens || 0) + (usage.prompt_cache_hit_tokens || 0)
    state.cacheMissTokens = (state.cacheMissTokens || 0) + (usage.prompt_cache_miss_tokens || 0)
  }
}

function structuredThinking(extraOptions, task) {
  const host = new URL(process.env.AI_BASE_URL || 'https://api.deepseek.com').hostname
  if (
    host !== 'api.deepseek.com' ||
    !(extraOptions.response_format || /router|topic|memory|snapshot|consolidate/.test(task))
  )
    return {}
  const mode = process.env.AI_STRUCTURED_THINKING || 'disabled'
  if (!['enabled', 'disabled'].includes(mode)) fail('Invalid AI_STRUCTURED_THINKING setting', 503)
  return { thinking: { type: mode } }
}

class AIService {
  constructor(provider = client) {
    this.client = provider
  }

  async getChatCompletion(
    messages,
    task = 'completion',
    retries = 2,
    wait = 500,
    extraOptions = {}
  ) {
    if (!process.env.DEEPSEEK_API_KEY) fail('AI provider is not configured', 503)
    const { timeoutMs, ...providerOptions } = extraOptions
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
        const result = await this.client.chat.completions.create(
          {
            model: /router|topic|memory|snapshot/.test(task)
              ? process.env.AI_SMALL_MODEL || model
              : model,
            ...structuredThinking(providerOptions, task),
            ...providerOptions,
            max_tokens: maxTokens,
            messages
          },
          options(messages, task, maxTokens, timeoutMs)
        )
        track(result.usage)
        const reason = result.choices[0]?.finish_reason
        if (reason !== 'stop') {
          const error = Object.assign(
            new Error(
              reason === 'length'
                ? 'AI output reached its token limit; the chapter needs smaller extraction sections'
                : `AI response did not complete (${reason || 'missing finish reason'})`
            ),
            {
              status: 502,
              code: reason === 'length' ? 'AI_OUTPUT_TRUNCATED' : 'AI_INCOMPLETE_RESPONSE',
              finishReason: reason,
              retryable: false
            }
          )
          console.warn('[AI completion]', {
            task,
            finishReason: reason,
            maxTokens,
            completionTokens: result.usage?.completion_tokens
          })
          throw error
        }
        const content = result.choices[0]?.message?.content
        if (!content) fail('AI returned an empty response', 502)
        return { content, usage: result.usage }
      } catch (error) {
        if (
          error.name === 'APIConnectionTimeoutError' ||
          error.constructor?.name === 'APIConnectionTimeoutError'
        )
          throw Object.assign(
            new Error(
              'AI provider timed out while processing this section. Retry the build to resume completed chapters.'
            ),
            { status: 504, code: 'AI_PROVIDER_TIMEOUT', retryable: false }
          )
        const retryable =
          error.retryable !== false &&
          error.name !== 'APIConnectionTimeoutError' &&
          (error.status === 429 || error.status >= 500 || error.name === 'APIConnectionError')
        if (context.getStore()?.signal.aborted || !retryable || attempt + 1 >= Math.min(retries, 3))
          throw error
        await delay(wait * 2 ** attempt, undefined, { signal: context.getStore()?.signal })
      }
    }
  }
  async getChatStream(messages, task = 'chat', extraOptions = {}) {
    if (!process.env.DEEPSEEK_API_KEY) fail('AI provider is not configured', 503)
    // DeepSeek requires reasoning_content during thinking-mode tool continuations.
    // Keep it only within this request; conversation persistence remains prose-only.
    if (
      new URL(process.env.AI_BASE_URL || 'https://api.deepseek.com').hostname ===
        'api.deepseek.com' &&
      (extraOptions.tools || messages.some((message) => message.tool_calls))
    )
      messages = messages.map((message) =>
        message.role === 'assistant'
          ? { ...message, reasoning_content: message.reasoning_content || '' }
          : message
      )
    return this.client.chat.completions.create(
      {
        model,
        max_tokens: 8192,
        ...extraOptions,
        messages,
        stream: true,
        stream_options: { include_usage: true }
      },
      options(messages, task, 8192)
    )
  }
  trackUsage(usage) {
    track(usage)
  }
}
module.exports = new AIService()

module.exports.AIService = AIService
