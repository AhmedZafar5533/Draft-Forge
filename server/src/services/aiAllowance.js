'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { createHash, randomUUID } = require('node:crypto')
const { createAllowanceStorage } = require('./allowanceStorage')

const fields = [
  'promptTokens',
  'completionTokens',
  'outputTokens',
  'cacheHitTokens',
  'cacheMissTokens',
  'totalTokens'
]
function createAllowanceLedger(directory, options) {
  const active = new Set()
  const storage = createAllowanceStorage(directory, options)
  const fileFor = (user, day) =>
    path.join(directory, createHash('sha256').update(`${day}:${user}`).digest('hex') + '.json')
  const isCount = (amount) => Number.isSafeInteger(amount) && amount >= 0
  function validate(value, day) {
    if (value === null) return null
    if (typeof value !== 'object' || Array.isArray(value) || (value.day && value.day !== day))
      throw Error('Invalid AI allowance ledger')
    if (!Number.isSafeInteger(value.tokens) || value.tokens < 0)
      throw Error('Invalid AI allowance ledger')
    if (value.version != null && ![1, 2].includes(value.version))
      throw Error('Unknown AI allowance ledger version')
    if (value.version !== 2)
      return {
        version: 2,
        day,
        tokens: value.tokens,
        legacyExposure: value.tokens,
        pending: {},
        totals: {}
      }
    if (
      !value.pending ||
      typeof value.pending !== 'object' ||
      Array.isArray(value.pending) ||
      !value.totals ||
      typeof value.totals !== 'object' ||
      Array.isArray(value.totals) ||
      !Number.isSafeInteger(value.legacyExposure) ||
      value.legacyExposure < 0 ||
      !Object.values(value.pending).every(
        (entry) => Number.isSafeInteger(entry?.tokens) && entry.tokens >= 0
      ) ||
      !Object.values(value.totals).every(isCount) ||
      value.tokens !==
        value.legacyExposure +
          (value.totals.totalTokens || 0) +
          Object.values(value.pending).reduce((sum, entry) => sum + entry.tokens, 0)
    )
      throw Error('Invalid AI allowance ledger')
    return value
  }
  function transaction(user, day, operation) {
    if (typeof user !== 'string' || !user || !/^\d{4}-\d{2}-\d{2}$/.test(day))
      throw Error('Invalid AI allowance identity')
    return storage.transaction(
      user,
      day,
      () => {
        const file = fileFor(user, day)
        if (!fs.existsSync(file)) return null
        const value = JSON.parse(fs.readFileSync(file, 'utf8'))
        if (value === null) throw Error('Invalid AI allowance ledger')
        return validate(value, day)
      },
      (value, save) => operation(validate(value, day), (next) => save(validate(next, day)))
    )
  }
  function validateLimit(limit) {
    if (!Number.isSafeInteger(limit) || limit <= 0) throw Error('Invalid AI allowance limit')
  }
  function summary(user, day, limit) {
    validateLimit(limit)
    return transaction(user, day, (value) => {
      if (!value) return null
      let reservedTokens = 0,
        unresolvedTokens = value.legacyExposure
      for (const [id, entry] of Object.entries(value.pending)) {
        if (!Number.isFinite(entry.tokens) || entry.tokens < 0)
          throw Error('Invalid AI reservation')
        if (active.has(id)) reservedTokens += entry.tokens
        else unresolvedTokens += entry.tokens
      }
      return {
        ...Object.fromEntries(fields.map((field) => [field, value.totals[field] || 0])),
        date: day,
        requestCount: value.totals.requestCount || 0,
        settledTokens: value.totals.totalTokens || 0,
        reservedTokens,
        unresolvedTokens,
        effectiveUsedTokens: value.tokens,
        dailyLimit: limit,
        remainingTokens: Math.max(0, limit - value.tokens),
        accountingSource: 'durable_allowance'
      }
    })
  }
  function reserve(user, day, tokens, limit, requestId) {
    if (!Number.isSafeInteger(tokens) || tokens < 0) throw Error('Invalid AI reservation')
    validateLimit(limit)
    const id = transaction(user, day, (stored, save) => {
      const value = stored || {
        version: 2,
        day,
        tokens: 0,
        legacyExposure: 0,
        pending: {},
        totals: {}
      }
      if (tokens > limit - value.tokens)
        throw Object.assign(Error('Daily AI allowance reached'), { status: 429 })
      const id = randomUUID()
      value.pending[id] = { tokens, requestId }
      value.tokens += tokens
      save(value)
      return id
    })
    active.add(id)
    return id
  }
  function settle(user, day, id, usage) {
    // A missing usage chunk is an unknown outcome; retain its full reservation.
    if (!usage || !Number.isSafeInteger(usage.total_tokens) || usage.total_tokens < 0) return false
    const settled = transaction(user, day, (value, save) => {
      if (!value?.pending[id]) return false
      const metrics = {
        promptTokens: usage.prompt_tokens ?? 0,
        completionTokens: usage.completion_tokens ?? 0,
        outputTokens: usage.completion_tokens ?? 0,
        cacheHitTokens: usage.prompt_cache_hit_tokens ?? 0,
        cacheMissTokens: usage.prompt_cache_miss_tokens ?? 0,
        totalTokens: usage.total_tokens
      }
      if (!Object.values(metrics).every((n) => Number.isSafeInteger(n) && n >= 0)) return false
      value.tokens += usage.total_tokens - value.pending[id].tokens
      for (const field of fields) value.totals[field] = (value.totals[field] || 0) + metrics[field]
      delete value.pending[id]
      save(value)
      return true
    })
    if (settled) active.delete(id)
    return settled
  }
  function finish(user, day, ids) {
    for (const id of ids) active.delete(id)
    transaction(user, day, (value, save) => {
      if (!value) return
      value.totals.requestCount = (value.totals.requestCount || 0) + 1
      save(value)
    })
  }
  return { summary, reserve, settle, finish }
}
const allowance = createAllowanceLedger(path.join(__dirname, '..', '..', 'data', 'usage'))
module.exports = { createAllowanceLedger, allowance }
