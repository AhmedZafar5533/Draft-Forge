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
const { parseModelJson, fail } = require('./validation')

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
  "resolvedMode": "<brainstormer|editor|critique|character-drafting>",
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

// Precise commit phrase patterns (high and medium confidence intent)
const COMMIT_PHRASE_REGEX =
  /\b(?:add (?:this|that|these|them|it)? to (?:the )?(?:story )?bible|commit (?:this|that|these|them|it)?|(?:let'?s|lets) (?:go with|do that|use that|keep that)|keep (?:that|this)|that'?s what we'?ll do|sounds? (?:good|right)|good idea|i like that|i agree|that works|canonize|put (?:this|that|these) in (?:the )?bible)\b/i

/**
 * Classify user intent and detect commit phrases.
 * Fast-paths:
 * Auto mode selects a task using explicit request phrases. Only potential
 * brainstormer commits require a model call, with up to 6,000 characters each
 * of the previous assistant response and current request for pronoun resolution.
 *
 * @param {string} userMessage   - The current user message
 * @param {string} clientMode    - Mode the client sent
 * @param {Array}  recentTurns   - Last few turns for context
 * @returns {Promise<object>}
 */
async function classifyIntent(userMessage, clientMode, recentTurns = [], _latestSnapshot = null) {
  const rawMsg = (userMessage || '').trim()
  const validModes = new Set(['brainstormer', 'editor', 'critique', 'character-drafting', 'auto'])
  if (!validModes.has(clientMode || 'auto'))
    throw Object.assign(new Error('Unknown chat mode'), { status: 400 })
  let resolvedMode = clientMode || 'auto'
  if (resolvedMode === 'auto') {
    if (
      /\b(critique|evaluate|review (?:my|this|the) (?:chapter|manuscript)|pacing analysis)\b/i.test(
        rawMsg
      )
    )
      resolvedMode = 'critique'
    else if (
      /\b(rewrite|proofread|edit|polish|improve (?:this|the) prose|fix (?:the )?grammar|draft (?:a |the )?(?:new )?(?:chapter|scene|passage|prose)|write (?:a |the )?(?:new )?(?:chapter|scene|passage|prose)|write it|draft it)\b/i.test(
        rawMsg
      ) &&
      !/\b(outline|beat\s*sheet|brainstorm|ideas?)\b/i.test(rawMsg)
    )
      resolvedMode = 'editor'
    else if (/\b(character (?:profile|sheet)|develop (?:a |the )?character)\b/i.test(rawMsg))
      resolvedMode = 'character-drafting'
    else resolvedMode = 'brainstormer'
  }
  const fallback = {
    resolvedMode,
    intent: resolvedMode,
    entities: [],
    commitDetection: { isCommit: false, confidence: 0, extractedIdea: null, action: 'none' }
  }
  if (resolvedMode !== 'brainstormer' || !COMMIT_PHRASE_REGEX.test(rawMsg)) return fallback

  // Potential commit: find the last assistant message so the router can resolve pronouns
  const lastAssistantTurn = [...recentTurns].reverse().find((t) => t.role === 'assistant')
  const lastAssistantSnippet = lastAssistantTurn
    ? String(lastAssistantTurn.content).slice(-6000)
    : '(No prior assistant turns)'

  const userSnippet = rawMsg.slice(-6000)

  const promptParts = [
    `<previous_assistant_response>\n${lastAssistantSnippet}\n</previous_assistant_response>`,
    `<user_message>\n${userSnippet}\n</user_message>`
  ]

  const userPrompt = promptParts.join('\n\n')

  try {
    const result = await aiService.getChatCompletion(
      [
        { role: 'system', content: ROUTER_SYSTEM },
        { role: 'user', content: userPrompt }
      ],
      'router'
    )

    const parsed = parseModelJson(result.content)
    const commit = parsed.commitDetection
    if (
      typeof parsed.intent !== 'string' ||
      !Array.isArray(parsed.entities) ||
      !parsed.entities.every((entity) => typeof entity === 'string') ||
      !commit ||
      typeof commit.isCommit !== 'boolean' ||
      typeof commit.confidence !== 'number' ||
      !Number.isFinite(commit.confidence) ||
      (commit.extractedIdea != null && typeof commit.extractedIdea !== 'string') ||
      (commit.isCommit && !commit.extractedIdea?.trim())
    )
      fail('Invalid commit detection response', 502)

    // Validate and normalize
    return {
      resolvedMode,
      intent: parsed.intent || 'brainstorming',
      entities: Array.isArray(parsed.entities) ? parsed.entities : [],
      commitDetection: {
        isCommit: !!parsed.commitDetection?.isCommit,
        confidence: Math.max(0, Math.min(1, Number(parsed.commitDetection?.confidence) || 0)),
        extractedIdea: parsed.commitDetection?.extractedIdea ?? null,
        action: !parsed.commitDetection?.isCommit
          ? 'none'
          : Number(parsed.commitDetection?.confidence) >= 0.85
            ? 'show_modal'
            : Number(parsed.commitDetection?.confidence) >= 0.5
              ? 'ask_clarification'
              : 'none'
      }
    }
  } catch (err) {
    console.error('[routerAgent] Parse or call error:', err.message)
    // Safe fallback — never crash the main pipeline
    return {
      ...fallback,
      warnings: [
        'Commit detection was unavailable. Retry an explicit request to add the idea to the story bible.'
      ]
    }
  }
}

module.exports = { classifyIntent, buildClarificationMessage }
