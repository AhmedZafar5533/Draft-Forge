const { test } = require('node:test')
const assert = require('node:assert/strict')
const mongoose = require('mongoose')
const { withAIRequest } = require('../src/services/aiRequestContext')
const ai = require('../src/services/aiService')
const UserAIUsage = require('../src/models/UserAIUsage')
const User = require('../src/models/User')
const { getUserUsageSummary, recordUserUsage } = require('../src/services/aiUsageService')

test('in-memory DB mock verification of user isolation, cache hit/miss and output tokens', async () => {
  const originalReadyState = mongoose.connection.readyState
  Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true })

  const mockStorage = new Map()

  const originalUpdateOne = UserAIUsage.updateOne
  UserAIUsage.updateOne = async (filter, update, options) => {
    const id = filter._id
    let doc = mockStorage.get(id) || {
      _id: id,
      userId: update.$setOnInsert?.userId,
      date: update.$setOnInsert?.date,
      promptTokens: 0,
      completionTokens: 0,
      outputTokens: 0,
      cacheHitTokens: 0,
      cacheMissTokens: 0,
      totalTokens: 0,
      requestCount: 0,
      callsCount: 0
    }
    if (update.$inc) {
      doc.promptTokens += update.$inc.promptTokens || 0
      doc.completionTokens += update.$inc.completionTokens || 0
      doc.outputTokens += update.$inc.outputTokens || 0
      doc.cacheHitTokens += update.$inc.cacheHitTokens || 0
      doc.cacheMissTokens += update.$inc.cacheMissTokens || 0
      doc.totalTokens += update.$inc.totalTokens || 0
      doc.requestCount += update.$inc.requestCount || 0
      doc.callsCount += update.$inc.callsCount || 0
    }
    mockStorage.set(id, doc)
    return { acknowledged: true }
  }

  const originalFindById = UserAIUsage.findById
  UserAIUsage.findById = (id) => ({
    lean: async () => mockStorage.get(id) || null
  })

  const originalFind = UserAIUsage.find
  UserAIUsage.find = (filter) => ({
    sort: () => ({
      limit: () => ({
        lean: async () => [...mockStorage.values()].filter(d => d.userId === filter.userId)
      })
    })
  })

  const originalUserUpdateOne = User.updateOne
  User.updateOne = async () => ({ acknowledged: true })

  try {
    const user1 = 'acc-user-billing-1'
    const user2 = 'acc-user-billing-2'

    // Simulate requests tracking prompt, output, cache hit, cache miss tokens
    await Promise.all([
      recordUserUsage({
        userId: user1,
        promptTokens: 100,
        outputTokens: 50,
        cacheHitTokens: 40,
        cacheMissTokens: 60,
        totalTokens: 150,
        calls: 1
      }),
      recordUserUsage({
        userId: user2,
        promptTokens: 400,
        outputTokens: 200,
        cacheHitTokens: 300,
        cacheMissTokens: 100,
        totalTokens: 600,
        calls: 2
      }),
      recordUserUsage({
        userId: user1,
        promptTokens: 80,
        outputTokens: 30,
        cacheHitTokens: 50,
        cacheMissTokens: 30,
        totalTokens: 110,
        calls: 1
      })
    ])

    const date = new Date().toISOString().slice(0, 10)
    const user1Doc = mockStorage.get(`${user1}:${date}`)
    const user2Doc = mockStorage.get(`${user2}:${date}`)

    assert.ok(user1Doc)
    assert.ok(user2Doc)

    // Verify User 1 billing metrics
    assert.equal(user1Doc.userId, user1)
    assert.equal(user1Doc.promptTokens, 180) // 100 + 80
    assert.equal(user1Doc.outputTokens, 80) // 50 + 30
    assert.equal(user1Doc.completionTokens, 80)
    assert.equal(user1Doc.cacheHitTokens, 90) // 40 + 50
    assert.equal(user1Doc.cacheMissTokens, 90) // 60 + 30
    assert.equal(user1Doc.totalTokens, 260)
    assert.equal(user1Doc.requestCount, 2)

    // Verify User 2 billing metrics
    assert.equal(user2Doc.userId, user2)
    assert.equal(user2Doc.promptTokens, 400)
    assert.equal(user2Doc.outputTokens, 200)
    assert.equal(user2Doc.cacheHitTokens, 300)
    assert.equal(user2Doc.cacheMissTokens, 100)
    assert.equal(user2Doc.totalTokens, 600)
    assert.equal(user2Doc.requestCount, 1)

    // Summary endpoint check
    const summary1 = await getUserUsageSummary(user1)
    assert.equal(summary1.today.outputTokens, 80)
    assert.equal(summary1.today.cacheHitTokens, 90)
    assert.equal(summary1.today.cacheMissTokens, 90)
    assert.equal(summary1.today.totalTokens, 260)
  } finally {
    Object.defineProperty(mongoose.connection, 'readyState', { value: originalReadyState, configurable: true })
    UserAIUsage.updateOne = originalUpdateOne
    UserAIUsage.findById = originalFindById
    UserAIUsage.find = originalFind
    User.updateOne = originalUserUpdateOne
  }
})
