'use strict'

/**
 * summarizer.js
 * Compresses raw conversation turns into a rolling NARRATIVE summary.
 * Called by the /api/summarize endpoint when the client's turn_count % 4 === 0.
 *
 * NOTE: Facts (names, decisions, world rules) are now stored in the
 * structured session memory ledger (memoryExtractor.js). This summarizer
 * only tracks the FLOW of the conversation — what was discussed, in what
 * order, and the user's creative direction.
 */

const aiService = require('./aiService')

const SUMMARIZER_SYSTEM = `You are a conversation flow summarizer for a creative writing assistant.

Your job is to produce a SHORT narrative summary of what happened in this brainstorming session. Focus ONLY on the flow and progression of the conversation — not specific facts.

DO include:
- What topics were discussed and in what order
- The user's general creative direction and preferences
- What the conversation is currently focused on
- Any shifts in direction or tone

DO NOT include (these are tracked separately):
- Specific character names, traits, or details
- Exact world rules or plot points
- Specific decisions or choices made

Format: 2-4 sentences. Be concise. Think of this as a "previously on..." recap of the conversation's journey, not a factual record.

Keep under 300 tokens.`

/**
 * Generate a compressed narrative session summary from raw turns.
 *
 * @param {Array}  turns          - Array of { role, content } objects
 * @param {string} currentSummary - The existing summary to build upon
 * @returns {Promise<string>}     - New compressed summary
 */
async function generateSummary(turns, currentSummary = '') {
  if (!turns?.length) return currentSummary

  // Format recent turns — we only need the last few for narrative flow
  const conversation = turns
    .slice(-10)
    .map((t) => `${t.role === 'assistant' ? 'AI' : 'User'}: ${String(t.content).slice(0, 1500)}`)
    .join('\n\n')

  const userPrompt = [
    currentSummary
      ? `Previous flow summary:\n${currentSummary}\n\n`
      : '',
    `Recent conversation:\n${conversation}`,
    `\nProduce an updated conversation flow summary (2-4 sentences, max 300 tokens).`
  ].join('')

  try {
    const result = await aiService.getChatCompletion(
      [
        { role: 'system', content: SUMMARIZER_SYSTEM },
        { role: 'user', content: userPrompt }
      ],
      'summarizer'
    )
    return result.content.trim()
  } catch (err) {
    console.error('[summarizer] Error:', err.message)
    return currentSummary // Fall back to old summary on error
  }
}

module.exports = { generateSummary }
