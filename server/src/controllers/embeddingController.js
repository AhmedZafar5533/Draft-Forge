'use strict'
const { OpenAI } = require('openai')
const { context } = require('../services/aiRequestContext')
const { fail } = require('../services/validation')
function config(_req, res) {
  res.json({
    enabled: !!(
      process.env.AI_EMBEDDING_BASE_URL &&
      process.env.AI_EMBEDDING_API_KEY &&
      process.env.AI_EMBEDDING_MODEL
    ),
    model: process.env.AI_EMBEDDING_MODEL || ''
  })
}
async function embed(req, res) {
  try {
    if (
      !(
        process.env.AI_EMBEDDING_BASE_URL &&
        process.env.AI_EMBEDDING_API_KEY &&
        process.env.AI_EMBEDDING_MODEL
      )
    )
      return res.json({ enabled: false, vectors: [] })
    const { texts } = req.body
    if (
      !Array.isArray(texts) ||
      !texts.length ||
      texts.length > 16 ||
      !texts.every((text) => typeof text === 'string' && text.length <= 3000)
    )
      fail('Invalid search embedding batch')
    const state = context.getStore()
    if (state && ++state.calls > 50) fail('AI task call limit exceeded', 429)
    const client = new OpenAI({
      apiKey: process.env.AI_EMBEDDING_API_KEY,
      baseURL: process.env.AI_EMBEDDING_BASE_URL,
      maxRetries: 0
    })
    const reservation = state?.reserve(Math.ceil(texts.join('').length / 2))
    const result = await client.embeddings.create(
      { model: process.env.AI_EMBEDDING_MODEL, input: texts, encoding_format: 'float' },
      { signal: state?.signal, timeout: 20000 }
    )
    if (state && result.usage) {
      state.settle?.(reservation, result.usage)
      state.tokens += result.usage.total_tokens || 0
      state.promptTokens =
        (state.promptTokens || 0) + (result.usage.prompt_tokens || result.usage.total_tokens || 0)
    }
    const vectors = result.data.sort((a, b) => a.index - b.index).map((item) => item.embedding)
    if (
      vectors.length !== texts.length ||
      !vectors.every(
        (vector) =>
          Array.isArray(vector) &&
          vector.length > 0 &&
          vector.length <= 4096 &&
          vector.every(Number.isFinite)
      )
    )
      fail('Invalid search embeddings', 502)
    res.json({ enabled: true, model: process.env.AI_EMBEDDING_MODEL, vectors })
  } catch (error) {
    res
      .status(error.status || 500)
      .json({ error: error.status ? error.message : 'Semantic search unavailable' })
  }
}
module.exports = { config, embed }
