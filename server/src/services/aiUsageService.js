'use strict'

const mongoose = require('mongoose')
const UserAIUsage = require('../models/UserAIUsage')
const User = require('../models/User')

/**
 * Atomically record user token usage into MongoDB.
 * Aggregates per user per day into a single document to prevent database bloat,
 * guaranteeing complete account isolation with composite keys (_id: `${userId}:${date}`).
 *
 * Tracks promptTokens, outputTokens (completionTokens), cacheHitTokens, and cacheMissTokens
 * separately for precise billing calculations.
 *
 * @param {Object} params
 * @param {string} params.userId
 * @param {number} params.promptTokens
 * @param {number} params.completionTokens
 * @param {number} params.outputTokens
 * @param {number} params.cacheHitTokens
 * @param {number} params.cacheMissTokens
 * @param {number} params.totalTokens
 * @param {number} params.calls
 */
async function recordUserUsage({
  userId,
  promptTokens = 0,
  completionTokens = 0,
  outputTokens = 0,
  cacheHitTokens = 0,
  cacheMissTokens = 0,
  totalTokens = 0,
  calls = 0
}) {
  if (!userId) return null

  // Ensure DB connection is established/ready
  if (mongoose.connection.readyState !== 1) {
    return null
  }

  const safePrompt = Math.max(0, Number(promptTokens) || 0)
  const safeOutput = Math.max(0, Number(outputTokens) || Number(completionTokens) || 0)
  const safeCacheHit = Math.max(0, Number(cacheHitTokens) || 0)
  const safeCacheMiss = Math.max(0, Number(cacheMissTokens) || 0)
  const safeTotal = Math.max(0, Number(totalTokens) || (safePrompt + safeOutput))
  const safeCalls = Math.max(0, Number(calls) || 0)
  const date = new Date().toISOString().slice(0, 10)
  const ledgerId = `${userId}:${date}`

  try {
    const dailyUpdate = await UserAIUsage.updateOne(
      { _id: ledgerId },
      {
        $setOnInsert: {
          _id: ledgerId,
          userId,
          date
        },
        $set: {
          lastRequestAt: new Date()
        },
        $inc: {
          promptTokens: safePrompt,
          completionTokens: safeOutput,
          outputTokens: safeOutput,
          cacheHitTokens: safeCacheHit,
          cacheMissTokens: safeCacheMiss,
          totalTokens: safeTotal,
          requestCount: 1,
          callsCount: safeCalls
        }
      },
      { upsert: true }
    )

    // Atomically increment lifetime tokens counter on User document
    if (safeTotal > 0) {
      await User.updateOne(
        { supabaseId: userId },
        {
          $inc: {
            'metadata.totalTokensUsed': safeTotal,
            'metadata.outputTokensUsed': safeOutput,
            'metadata.cacheHitTokensUsed': safeCacheHit,
            'metadata.cacheMissTokensUsed': safeCacheMiss
          },
          $set: { lastActiveAt: new Date() }
        }
      ).catch((err) => {
        console.warn('[AI Usage] Non-critical user metadata token increment failed:', err.message)
      })
    }

    return dailyUpdate
  } catch (err) {
    console.error('[AI Usage] Failed to record token usage to MongoDB:', err.message)
    return null
  }
}

/**
 * Retrieve a user's token usage summary (today and recent history).
 * Strictly filtered by userId.
 *
 * @param {string} userId
 * @param {number} days
 */
async function getUserUsageSummary(userId, days = 7) {
  if (!userId) return null
  if (mongoose.connection.readyState !== 1) {
    return { error: 'Database unavailable' }
  }

  const today = new Date().toISOString().slice(0, 10)
  const todayUsage = await UserAIUsage.findById(`${userId}:${today}`).lean()
  const history = await UserAIUsage.find({ userId })
    .sort({ date: -1 })
    .limit(days)
    .lean()

  const dailyLimit = Number(process.env.AI_DAILY_TOKEN_LIMIT || 5000000)

  return {
    userId,
    today: {
      date: today,
      promptTokens: todayUsage?.promptTokens || 0,
      completionTokens: todayUsage?.completionTokens || todayUsage?.outputTokens || 0,
      outputTokens: todayUsage?.outputTokens || todayUsage?.completionTokens || 0,
      cacheHitTokens: todayUsage?.cacheHitTokens || 0,
      cacheMissTokens: todayUsage?.cacheMissTokens || 0,
      totalTokens: todayUsage?.totalTokens || 0,
      requestCount: todayUsage?.requestCount || 0,
      dailyLimit,
      remainingTokens: Math.max(0, dailyLimit - (todayUsage?.totalTokens || 0))
    },
    history: history.map((entry) => ({
      date: entry.date,
      promptTokens: entry.promptTokens || 0,
      completionTokens: entry.completionTokens || entry.outputTokens || 0,
      outputTokens: entry.outputTokens || entry.completionTokens || 0,
      cacheHitTokens: entry.cacheHitTokens || 0,
      cacheMissTokens: entry.cacheMissTokens || 0,
      totalTokens: entry.totalTokens || 0,
      requestCount: entry.requestCount || 0
    }))
  }
}

module.exports = {
  recordUserUsage,
  getUserUsageSummary
}
