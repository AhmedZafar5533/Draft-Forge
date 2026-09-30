'use strict'

/**
 * bibleDiffAgent.js
 * Given the current story bible and a confirmed idea, generates a
 * conservative structured JSON diff of what would change in the bible.
 *
 * Output schema:
 * {
 *   adding:               [{ field, value, authorship }],
 *   modifying:            [{ field, previous, updated }],
 *   removing:             [{ field, reason }],
 *   consequences:         [{ severity, description, action_required }],
 *   conflicts_with_bible: [{ field, conflict, resolution_options[] }]
 * }
 */

const aiService = require('./aiService')
const { parseModelJson, fail } = require('./validation')
const { compressBibleFull } = require('./contextBuilder')

const DIFF_SYSTEM = `You are a story bible patch generator. Your only job is to analyze a confirmed idea and produce a precise, minimal JSON diff describing what would change in the story bible if this idea is committed. You do not brainstorm. You do not suggest. You do not add flavor or elaboration. You only patch.

OUTPUT RULES:

Output ONLY valid JSON. No preamble. No explanation. No markdown fences. No trailing text. Raw JSON only.

Follow this exact schema:
{
  "adding": [
    {
      "field": "dot.path.to.field",
      "value": "exact value being added, no embellishment",
      "authorship": "model_suggested_user_selected"
    }
  ],
  "modifying": [
    {
      "field": "dot.path.to.field",
      "previous": "exact current value from bible",
      "updated": "exact new value, no embellishment"
    }
  ],
  "removing": [
    {
      "field": "dot.path.to.field",
      "reason": "why this is being removed"
    }
  ],
  "consequences": [
    {
      "severity": "high | medium | low",
      "description": "specific structural implication of this commit",
      "action_required": true
    }
  ],
  "conflicts_with_bible": [
    {
      "field": "dot.path.to.conflicting.bible.entry",
      "conflict": "exact description of the contradiction",
      "resolution_options": [
        "option 1",
        "option 2"
      ]
    }
  ]
}

STRICT RULES:

1. EXACT DETAILS ONLY
   If the confirmed idea is a character name, only add the name.
   Do not add age, appearance, personality, or backstory.
   If the confirmed idea is a setting name, only add the name.
   Do not add geography, culture, or history.
   Patch only what was explicitly confirmed. Nothing more.

2. BE CONSERVATIVE ON CONSEQUENCES
   Only flag consequences that are direct, unambiguous structural
   implications of the confirmed idea. Do not speculate about
   second-order effects or thematic implications. If you are
   not certain a consequence follows directly, omit it.

3. FLAG ALL CONFLICTS WITHOUT EXCEPTION
   If any part of the confirmed idea contradicts any locked
   bible entry, it must appear in conflicts_with_bible.
   Do not silently resolve conflicts. Do not omit them because
   they seem minor. Surface everything and let the user decide.

4. EMPTY ARRAYS ARE CORRECT
   If nothing is being removed, "removing": [] is correct.
   Do not omit any top-level fields from the schema.

5. NO CREATIVE ADDITIONS
   Do not add suggestions, alternatives, or improvements to
   the confirmed idea. Do not reframe or interpret it. Patch
   exactly what was confirmed, in exactly the words confirmed.

Values MUST retain JSON types: traits, relationships, aliases and tag lists are arrays, ages may be numbers. Array removals MUST include a value field.

6. DOT PATH FIELDS MUST BE CONSISTENT
   Use consistent dot notation that matches the story bible structure. Examples:
     characters.protagonist.name
     plot.open_threads
     world.setting
     style_guide.tone_markers
     metadata.genre
   If a field does not yet exist in the bible, the dot path
   should reflect where it logically belongs in the structure.`

/**
 * Generate a structured bible diff for a confirmed idea.
 *
 * @param {object} bible          - Current story bible object
 * @param {string} confirmedIdea  - The idea the user committed to (may contain resolved facts or just a short phrase)
 * @param {string} authorship     - Authorship classification for added items
 * @param {Array}  recentTurns    - Recent conversation turns for pronoun/context resolution
 * @param {string} userMessage    - The raw user message that triggered the commit
 * @returns {Promise<object>}  { adding, modifying, removing, consequences, conflicts_with_bible }
 */
async function generateBibleDiff(
  bible,
  confirmedIdea,
  authorship = 'model_suggested_user_selected',
  recentTurns = [],
  userMessage = ''
) {
  const bibleText = compressBibleFull(bible)

  // Build a conversation context snippet so the LLM can resolve what was actually confirmed
  const contextSnippet = recentTurns
    .slice(-8)
    .map((t) => `${t.role === 'assistant' ? 'AI' : 'User'}: ${String(t.content).slice(-6000)}`)
    .join('\n\n')

  const userPrompt = [
    `Current Bible:\n${bibleText}`,
    contextSnippet
      ? `\nRecent Conversation (use to resolve what was confirmed):\n${contextSnippet}`
      : '',
    `\nUser's commit message: "${userMessage}"`,
    `\nExtracted commit summary: "${confirmedIdea}"`,
    `\nAuthorship for any added items: "${authorship}"`,
    `\nUsing all the context above, generate the minimal JSON diff for everything the user confirmed. Resolve any pronouns (e.g. "these", "they", "it") using the conversation context. Every explicitly confirmed fact (name, age, backstory, world rule, setting detail, etc.) should appear as a separate entry in the patch.`
  ]
    .filter(Boolean)
    .join('')

  try {
    const result = await aiService.getChatCompletion(
      [
        { role: 'system', content: DIFF_SYSTEM },
        { role: 'user', content: userPrompt }
      ],
      'bible-diff'
    )

    const parsed = parseModelJson(result.content)
    if (
      !['adding', 'modifying', 'removing', 'consequences'].every((key) =>
        Array.isArray(parsed[key])
      )
    )
      fail('Incomplete bible diff', 502)

    // Normalize and validate the new schema fields
    return {
      adding: Array.isArray(parsed.adding)
        ? parsed.adding.map((item) => ({
            field: String(item.field || ''),
            value: item.value ?? '',
            authorship: String(item.authorship || authorship)
          }))
        : [],

      modifying: Array.isArray(parsed.modifying)
        ? parsed.modifying.map((item) => ({
            field: String(item.field || ''),
            previous: item.previous ?? item.from ?? '',
            updated: item.updated ?? item.to ?? ''
          }))
        : [],

      removing: Array.isArray(parsed.removing)
        ? parsed.removing.map((item) =>
            typeof item === 'string'
              ? { field: item, reason: 'Removed by confirmed patch' }
              : {
                  field: String(item.field || ''),
                  reason: String(item.reason || ''),
                  ...(item.value !== undefined ? { value: item.value } : {})
                }
          )
        : [],

      consequences: Array.isArray(parsed.consequences)
        ? parsed.consequences.map((item) =>
            typeof item === 'string'
              ? { severity: 'medium', description: item, action_required: false }
              : {
                  severity: item.severity || 'medium',
                  description: item.description || '',
                  action_required: item.action_required ?? false
                }
          )
        : [],

      conflicts_with_bible: Array.isArray(parsed.conflicts_with_bible)
        ? parsed.conflicts_with_bible.map((item) => ({
            field: String(item.field || ''),
            conflict: String(item.conflict || ''),
            resolution_options: Array.isArray(item.resolution_options)
              ? item.resolution_options
              : []
          }))
        : []
    }
  } catch (err) {
    console.error('[bibleDiffAgent] Error:', err.message)
    throw err
  }
}

module.exports = { generateBibleDiff }
