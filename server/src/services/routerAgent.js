'use strict'

/**
 * routerAgent.js
 * Cheap, fast LLM call that classifies the user's intent and detects
 * commit intent in Brainstormer mode.
 *
 * Returns:
 * {
 *   resolvedMode: string,
 *   intent: string,
 *   entities: string[],
 *   commitDetection: {
 *     isCommit: boolean,
 *     confidence: number,   // 0.0 – 1.0
 *     extractedIdea: string | null,
 *     action: 'show_modal' | 'ask_clarification' | 'none'
 *   }
 * }
 */

const aiService = require('./aiService')

const ROUTER_SYSTEM = `You are a routing agent for a creative writing assistant. Analyze the user's message and return ONLY valid JSON — no markdown, no explanation, no code fences.

COMMIT DETECTION RULES (only applies in brainstormer mode):
High-confidence commit phrases (confidence ≥ 0.85): "let's go with", "let's do that", "add that to the bible", "add this to the bible", "commit that", "keep that", "that's what we'll do", "yes let's do that", "ok let's use that", "add this", "perfect let's go with", "they should be added to the story bible", "add these to the story bible", "commit these", "add to story bible", "add to bible"
Medium-confidence phrases (confidence 0.50–0.84): "i like that", "that sounds good", "that works", "i think so", "good idea", "i agree with that", "yeah that could work", "sounds right"
Low-confidence (confidence < 0.50): vague reactions, questions, further exploration without clear agreement.

action rules:
- confidence ≥ 0.85 AND isCommit = true → action: "show_modal"
- confidence 0.50–0.84 AND isCommit = true → action: "ask_clarification"
- all other cases → action: "none"

IMPORTANT: Only flag isCommit:true in brainstormer mode. In all other modes, always return isCommit:false and action:"none".

If isCommit is true, extract a comprehensive text summary of ALL specific facts, decisions, and options that the user is confirming/committing in "extractedIdea". You MUST perform pronoun resolution: resolve all pronouns like "these", "they", "that", or "it" by referring to the provided context snippet so that "extractedIdea" is self-contained and descriptive. For example, if the previous turn listed details about Leo (age 18, shipwreck survivor), and the user says "add them to the story bible", "extractedIdea" must explicitly list: "Leo (age 18, shipwreck survivor)".

Output EXACTLY this JSON shape:
{
  "resolvedMode": "<brainstormer|editor|writing_asst|critique|consistency-checker|character-drafting>",
  "intent": "<brief 3-6 word description>",
  "entities": ["<character or place name>"],
  "commitDetection": {
    "isCommit": false,
    "confidence": 0.0,
    "extractedIdea": null,
    "action": "none"
  }
}`

/**
 * Build the clarification message for medium-confidence commits.
 */
function buildClarificationMessage(extractedIdea) {
  if (!extractedIdea) {
    return `Just to confirm — did you want to commit that idea to the story bible, or are you still exploring?`
  }
  return `Just to confirm — did you want to add "${extractedIdea}" to the story bible, or are you still brainstorming?`
}

/**
 * Classify user intent and detect commit phrases.
 *
 * @param {string} userMessage   - The current user message
 * @param {string} clientMode    - Mode the client sent
 * @param {Array}  recentTurns   - Last few turns for context
 * @returns {Promise<object>}
 */
async function classifyIntent(userMessage, clientMode, recentTurns = [], latestSnapshot = null) {
  const promptParts = []

  if (latestSnapshot) {
    promptParts.push(`<latest_snapshot>\n${JSON.stringify(latestSnapshot, null, 2)}\n</latest_snapshot>`)
  }

  // Format last 5 raw turns (up to 10 messages)
  const recentTurnsText = recentTurns
    .slice(-10)
    .map((t) => `${t.role === 'assistant' ? 'Assistant' : 'User'}: ${String(t.content).slice(0, 1000)}`)
    .join('\n')

  promptParts.push(`<recent_turns>\n${recentTurnsText || '(No prior turns)'}\n</recent_turns>`)
  promptParts.push(`<user_message>\n${userMessage}\n</user_message>`)

  const userPrompt = promptParts.join('\n\n')

  try {
    const result = await aiService.getChatCompletion(
      [
        { role: 'system', content: ROUTER_SYSTEM },
        { role: 'user', content: userPrompt }
      ],
      'router'
    )

    // Strip markdown fences if model wraps JSON anyway
    const raw = result.content.replace(/```json|```/g, '').trim()
    const parsed = JSON.parse(raw)

    // Validate and normalize
    return {
      resolvedMode: parsed.resolvedMode || clientMode,
      intent: parsed.intent || 'general',
      entities: Array.isArray(parsed.entities) ? parsed.entities : [],
      commitDetection: {
        isCommit: !!parsed.commitDetection?.isCommit,
        confidence: Number(parsed.commitDetection?.confidence ?? 0),
        extractedIdea: parsed.commitDetection?.extractedIdea ?? null,
        action: parsed.commitDetection?.action ?? 'none'
      }
    }
  } catch (err) {
    console.error('[routerAgent] Parse or call error:', err.message)
    // Safe fallback — never crash the main pipeline
    return {
      resolvedMode: clientMode,
      intent: 'general',
      entities: [],
      commitDetection: { isCommit: false, confidence: 0, extractedIdea: null, action: 'none' }
    }
  }
}

module.exports = { classifyIntent, buildClarificationMessage }
