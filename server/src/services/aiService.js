const { OpenAI } = require('openai')

const openai = new OpenAI({
  apiKey: process.env.DEEPSEEK_API_KEY,
  baseURL: 'https://api.deepseek.com'
})

// deepseek-v4-pro supports native thinking/reasoning mode
const MODEL = 'deepseek-v4-flash'
const MAX_TOKENS = 16384 // Pass 1 output is always compact JSON; Pass 2 is prose

class AIService {
  /**
   * Non-streaming completion.
   * Used for: Pass 1 (context manager), summary compressor.
   *
   * @param {Array}  messages  - Full messages array including system prompt
   * @param {string} passLabel - Label for console logging only
   */
  async getChatCompletion(messages, passLabel = 'completion', retries = 3, delay = 1500, extraOptions = {}) {
    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        const completion = await openai.chat.completions.create({
          model: MODEL,
          max_tokens: MAX_TOKENS,
          messages,
          ...extraOptions
        })

        const usage = completion.usage
        if (usage) {
          console.log(`\n─── Token Usage (${passLabel}) ───`)
          console.log(`Prompt tokens      : ${usage.prompt_tokens}`)
          console.log(`Completion tokens  : ${usage.completion_tokens}`)
          console.log(`Total tokens       : ${usage.total_tokens}`)
          if (usage.prompt_cache_hit_tokens !== undefined)
            console.log(`Cache HIT tokens   : ${usage.prompt_cache_hit_tokens}`)
          if (usage.prompt_cache_miss_tokens !== undefined)
            console.log(`Cache MISS tokens  : ${usage.prompt_cache_miss_tokens}`)
          console.log('─────────────────────────────\n')
        }

        return {
          content: completion.choices[0].message.content || '',
          usage
        }
      } catch (err) {
        console.error(`[AIService] Error on attempt ${attempt}/${retries} for ${passLabel}:`, err.message || err)
        if (attempt === retries) {
          throw err
        }
        const backoffDelay = delay * Math.pow(2, attempt - 1)
        console.log(`[AIService] Retrying in ${backoffDelay}ms...`)
        await new Promise((resolve) => setTimeout(resolve, backoffDelay))
      }
    }
  }

  /**
   * Streaming completion.
   * Used for: Pass 2 (creative response).
   * Usage stats arrive in the final chunk via stream_options.
   *
   * @param {Array} messages - Full messages array including system prompt
   */
  async getChatStream(messages) {
    return await openai.chat.completions.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      messages,
      stream: true,
      stream_options: { include_usage: true },
      extra_body: {
        thinking: { type: 'enabled' }
      },
      reasoning_effort: 'high'
    })
  }
}

module.exports = new AIService()
