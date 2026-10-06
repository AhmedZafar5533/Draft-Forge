const { AsyncLocalStorage } = require('node:async_hooks')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

const context = new AsyncLocalStorage()
const active = new Map()
const usage = new Map()
const usageDir = path.join(__dirname, '..', '..', 'data', 'usage')
function quotaFile(key) {
  return path.join(usageDir, crypto.createHash('sha256').update(key).digest('hex') + '.json')
}
function readUsage(key) {
  if (usage.has(key)) return usage.get(key)
  const file = quotaFile(key)
  const value = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).tokens : 0
  if (!Number.isFinite(value) || value < 0) throw new Error('Invalid AI usage ledger')
  usage.set(key, value)
  return value
}
function reserveUsage(key, value) {
  fs.mkdirSync(usageDir, { recursive: true })
  const file = quotaFile(key)
  fs.writeFileSync(file + '.tmp', JSON.stringify({ day: key.slice(0, 10), tokens: value }), {
    mode: 0o600
  })
  fs.renameSync(file + '.tmp', file)
  usage.set(key, value)
}

const { recordUserUsage } = require('./aiUsageService')

function withAIRequest(handler) {
  return async (req, res, next) => {
    const user = req.user.id
    const day = new Date().toISOString().slice(0, 10)
    const key = `${day}:${user}`
    for (const old of usage.keys()) if (!old.startsWith(day)) usage.delete(old)
    if ((active.get(user) || 0) >= 2 || [...active.values()].reduce((a, b) => a + b, 0) >= 16) {
      return res.status(429).json({ error: 'AI is busy. Please wait for the current task.' })
    }
    const limit = Number(process.env.AI_DAILY_TOKEN_LIMIT || 5000000)
    if (!Number.isFinite(limit) || limit <= 0)
      return res.status(503).json({ error: 'AI allowance is not configured correctly' })
    try {
      readUsage(key)
    } catch {
      return res.status(503).json({ error: 'AI usage accounting unavailable' })
    }
    if ((usage.get(key) || 0) >= limit)
      return res.status(429).json({ error: 'Daily AI allowance reached' })
    const controller = new AbortController()
    const timeout = setTimeout(
      () => controller.abort(new Error('AI request deadline exceeded')),
      req.path.includes('critique') ? 1200000 : 300000
    )
    const abort = () => {
      if (!res.writableEnded) controller.abort()
    }
    res.on('close', abort)
    active.set(user, (active.get(user) || 0) + 1)
    const state = {
      signal: controller.signal,
      calls: 0,
      reserved: 0,
      tokens: 0,
      promptTokens: 0,
      completionTokens: 0,
      outputTokens: 0,
      cacheHitTokens: 0,
      cacheMissTokens: 0,
      requestId: crypto.randomUUID(),
      reserve(tokens) {
        if ((usage.get(key) || 0) + tokens > limit)
          throw Object.assign(new Error('Daily AI allowance reached'), { status: 429 })
        reserveUsage(key, (usage.get(key) || 0) + tokens)
        this.reserved += tokens
      }
    }
    const start = Date.now()
    res.setHeader('X-Request-ID', state.requestId)
    try {
      await context.run(state, () => handler(req, res, next))
    } catch (error) {
      if (!res.headersSent) res.status(error.status || 500).json({ error: error.message })
      else res.end()
    } finally {
      clearTimeout(timeout)
      res.removeListener('close', abort)
      const count = (active.get(user) || 1) - 1
      if (count > 0) active.set(user, count)
      else active.delete(user)

      // Persist aggregated token usage to database linked strictly to this user
      recordUserUsage({
        userId: user,
        promptTokens: state.promptTokens,
        completionTokens: state.completionTokens,
        outputTokens: state.outputTokens,
        cacheHitTokens: state.cacheHitTokens,
        cacheMissTokens: state.cacheMissTokens,
        totalTokens: state.tokens,
        calls: state.calls
      }).catch((dbErr) => {
        console.error('[AI Usage Ledger]', dbErr.message)
      })

      // Keep failed/unknown usage reservations; never assume an interrupted provider call was free.
      const record = {
        requestId: state.requestId,
        task: req.path,
        status: res.statusCode,
        calls: state.calls,
        tokens: state.tokens,
        promptTokens: state.promptTokens,
        completionTokens: state.completionTokens,
        outputTokens: state.outputTokens,
        cacheHitTokens: state.cacheHitTokens,
        cacheMissTokens: state.cacheMissTokens,
        reservedTokens: state.reserved,
        durationMs: Date.now() - start,
        cancelled: state.signal.aborted,
        at: new Date().toISOString()
      }
      try {
        const dir = path.join(__dirname, '..', '..', 'data', 'metrics')
        fs.mkdirSync(dir, { recursive: true })
        fs.appendFileSync(path.join(dir, `${day}.jsonl`), JSON.stringify(record) + '\n', {
          mode: 0o600
        })
      } catch (error) {
        console.error('[AI metrics]', error.message)
      }
    }
  }
}

module.exports = { context, withAIRequest }
