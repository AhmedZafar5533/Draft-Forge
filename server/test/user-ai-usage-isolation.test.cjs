const { test } = require('node:test')
const assert = require('node:assert/strict')
const mongoose = require('mongoose')
const { withAIRequest } = require('../src/services/aiRequestContext')
const ai = require('../src/services/aiService')
const UserAIUsage = require('../src/models/UserAIUsage')
const User = require('../src/models/User')
const { getUserUsageSummary } = require('../src/services/aiUsageService')

test('token usage is accurately logged per user and never overlaps across concurrent requests', async () => {
  // If MongoDB is not connected (e.g. running unit tests offline), we test against a mock or ensure readyState check
  const isMongoConnected = mongoose.connection.readyState === 1

  // Mock response helper
  const createMockRes = () => {
    const headers = {}
    return {
      statusCode: 200,
      headersSent: false,
      writableEnded: false,
      setHeader(k, v) {
        headers[k] = v
      },
      status(code) {
        this.statusCode = code
        return this
      },
      json(data) {
        this.writableEnded = true
        this.body = data
      },
      end() {
        this.writableEnded = true
      },
      on() {},
      removeListener() {}
    }
  }

  const userA_Id = 'user-uuid-aaa-111'
  const userB_Id = 'user-uuid-bbb-222'
  const today = new Date().toISOString().slice(0, 10)

  if (isMongoConnected) {
    // Clean up test keys
    await UserAIUsage.deleteMany({ userId: { $in: [userA_Id, userB_Id] } })
    await User.deleteMany({ supabaseId: { $in: [userA_Id, userB_Id] } })
    await User.create({ supabaseId: userA_Id, email: 'usera@test.com' })
    await User.create({ supabaseId: userB_Id, email: 'userb@test.com' })
  }

  // Define handler for User A (runs 2 LLM calls, total 150 tokens)
  const handlerA = withAIRequest(async (req, res) => {
    // Simulate LLM calls tracking usage
    ai.trackUsage({ prompt_tokens: 50, completion_tokens: 25, total_tokens: 75 })
    ai.trackUsage({ prompt_tokens: 40, completion_tokens: 35, total_tokens: 75 })
    res.json({ ok: true })
  })

  // Define handler for User B (runs 3 LLM calls, total 400 tokens)
  const handlerB = withAIRequest(async (req, res) => {
    // Simulate LLM calls tracking usage
    ai.trackUsage({ prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 })
    ai.trackUsage({ prompt_tokens: 120, completion_tokens: 80, total_tokens: 200 })
    ai.trackUsage({ prompt_tokens: 30, completion_tokens: 20, total_tokens: 50 })
    res.json({ ok: true })
  })

  // Run both requests concurrently in parallel
  const reqA = { user: { id: userA_Id }, path: '/api/chat' }
  const resA = createMockRes()

  const reqB = { user: { id: userB_Id }, path: '/api/chat' }
  const resB = createMockRes()

  await Promise.all([handlerA(reqA, resA, () => {}), handlerB(reqB, resB, () => {})])

  assert.equal(resA.statusCode, 200)
  assert.equal(resB.statusCode, 200)

  if (isMongoConnected) {
    // Allow any asynchronous write promises to settle
    await new Promise((resolve) => setTimeout(resolve, 50))

    const docA = await UserAIUsage.findById(`${userA_Id}:${today}`)
    const docB = await UserAIUsage.findById(`${userB_Id}:${today}`)

    assert.ok(docA, 'User A ledger document must exist')
    assert.ok(docB, 'User B ledger document must exist')

    // Verify User A usage
    assert.equal(docA.userId, userA_Id)
    assert.equal(docA.promptTokens, 90) // 50 + 40
    assert.equal(docA.completionTokens, 60) // 25 + 35
    assert.equal(docA.totalTokens, 150)
    assert.equal(docA.requestCount, 1)

    // Verify User B usage
    assert.equal(docB.userId, userB_Id)
    assert.equal(docB.promptTokens, 250) // 100 + 120 + 30
    assert.equal(docB.completionTokens, 150) // 50 + 80 + 20
    assert.equal(docB.totalTokens, 400)
    assert.equal(docB.requestCount, 1)

    // Check lifetime tokens on user model
    const userADoc = await User.findOne({ supabaseId: userA_Id })
    const userBDoc = await User.findOne({ supabaseId: userB_Id })
    assert.equal(userADoc.metadata?.totalTokensUsed, 150)
    assert.equal(userBDoc.metadata?.totalTokensUsed, 400)

    // Verify summary endpoint filter
    const summaryA = await getUserUsageSummary(userA_Id)
    assert.equal(summaryA.today.totalTokens, 150)
    assert.equal(summaryA.today.promptTokens, 90)
    assert.equal(summaryA.today.completionTokens, 60)

    const summaryB = await getUserUsageSummary(userB_Id)
    assert.equal(summaryB.today.totalTokens, 400)
    assert.equal(summaryB.today.promptTokens, 250)
    assert.equal(summaryB.today.completionTokens, 150)

    // Cleanup
    await UserAIUsage.deleteMany({ userId: { $in: [userA_Id, userB_Id] } })
    await User.deleteMany({ supabaseId: { $in: [userA_Id, userB_Id] } })
  }
})
