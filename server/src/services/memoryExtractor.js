'use strict'

/**
 * memoryExtractor.js
 *
 * Runs after every assistant response (non-blocking).
 * Extracts structured facts from the latest exchange and merges them
 * into the session's memory ledger — a JSON object of discrete,
 * named facts that never gets paraphrased or truncated.
 *
 * Cost: ~700 input tokens + ~200 output tokens per call.
 */

const aiService = require('./aiService')

const EXTRACTOR_SYSTEM = `You are a memory extraction engine for a creative writing brainstorming tool.

Your job: read the latest user message and assistant response, then output a JSON object of NEW or CHANGED facts to merge into the session memory.

RULES:
1. Only extract CONCRETE facts — names, traits, decisions, world rules, plot points, relationships, tone choices
2. Skip pleasantries, meta-discussion, and vague statements
3. For each fact, assign a status:
   - "locked" — user explicitly confirmed/committed to this (e.g. "let's go with that", "yes", "add that")
   - "exploring" — actively being discussed/developed but not committed
   - "set_aside" — explicitly rejected or shelved by the user
4. If a fact already exists in the current memory (provided below), only include it if its status changed or details were added
5. Be EXACT with names, spellings, and details — never paraphrase

OUTPUT FORMAT (strict JSON, no markdown fences):
{
  "characters": [
    { "name": "ExactName", "role": "their role", "traits": ["trait1"], "notes": "key detail", "status": "exploring" }
  ],
  "world": [
    { "fact": "concise world rule or setting detail", "status": "exploring" }
  ],
  "plot": [
    { "fact": "plot point or premise detail", "status": "exploring" }
  ],
  "decisions": [
    { "what": "specific decision or choice made", "status": "exploring" }
  ],
  "tone": "genre/tone if discussed, or null",
  "title": "working title if mentioned, or null",
  "open_questions": ["any unresolved question raised"]
}

Omit any section that has no new entries (e.g. if no characters were mentioned, omit "characters" entirely).
If nothing new was established, return: {}`

/**
 * Extract structured facts from the latest exchange.
 *
 * @param {string} userMessage    - The user's latest message
 * @param {string} assistantReply - The assistant's full response
 * @param {object} currentMemory  - The existing session memory ledger
 * @returns {Promise<object>}     - A JSON patch of new/changed facts
 */
async function extractMemory(userMessage, assistantReply, currentMemory = {}) {
  // Build a compact representation of current memory for delta detection
  const currentMemoryStr =
    Object.keys(currentMemory).length > 0
      ? `\nCURRENT SESSION MEMORY (only include changes/additions):\n${JSON.stringify(currentMemory, null, 0)}`
      : '\nCURRENT SESSION MEMORY: (empty — extract everything relevant)'

  const userPrompt = [
    `USER MESSAGE:\n${userMessage.slice(0, 3000)}`,
    `\nASSISTANT RESPONSE:\n${assistantReply.slice(0, 4000)}`,
    currentMemoryStr,
    `\nExtract NEW or CHANGED facts as JSON:`
  ].join('\n')

  try {
    const result = await aiService.getChatCompletion(
      [
        { role: 'system', content: EXTRACTOR_SYSTEM },
        { role: 'user', content: userPrompt }
      ],
      'memory-extract'
    )

    // Parse the JSON response — strip markdown fences if present
    let jsonStr = result.content.trim()
    jsonStr = jsonStr.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '')

    const patch = JSON.parse(jsonStr)
    return patch
  } catch (err) {
    console.error('[memoryExtractor] Error:', err.message)
    return {} // Return empty patch on failure — never break the flow
  }
}

/**
 * Merge a memory patch into the existing session memory ledger.
 * Additive — never removes existing facts, only adds or updates.
 *
 * @param {object} existing - Current session memory
 * @param {object} patch    - New facts to merge in
 * @returns {object}        - Merged memory ledger
 */
function mergeMemory(existing, patch) {
  if (!patch || Object.keys(patch).length === 0) return existing

  const merged = JSON.parse(JSON.stringify(existing || {}))

  // ── Characters ──────────────────────────────────────────────────────────────
  if (patch.characters?.length) {
    if (!merged.characters) merged.characters = []
    for (const newChar of patch.characters) {
      const idx = merged.characters.findIndex(
        (c) => c.name?.toLowerCase() === newChar.name?.toLowerCase()
      )
      if (idx >= 0) {
        // Update existing character — merge traits, update fields
        const existing = merged.characters[idx]
        merged.characters[idx] = {
          ...existing,
          ...newChar,
          traits: [...new Set([...(existing.traits || []), ...(newChar.traits || [])])],
          notes: newChar.notes || existing.notes
        }
      } else {
        merged.characters.push(newChar)
      }
    }
  }

  // ── World facts ─────────────────────────────────────────────────────────────
  if (patch.world?.length) {
    if (!merged.world) merged.world = []
    for (const newFact of patch.world) {
      const exists = merged.world.some((w) => w.fact?.toLowerCase() === newFact.fact?.toLowerCase())
      if (!exists) merged.world.push(newFact)
    }
  }

  // ── Plot facts ──────────────────────────────────────────────────────────────
  if (patch.plot?.length) {
    if (!merged.plot) merged.plot = []
    for (const newFact of patch.plot) {
      const exists = merged.plot.some((p) => p.fact?.toLowerCase() === newFact.fact?.toLowerCase())
      if (!exists) merged.plot.push(newFact)
    }
  }

  // ── Decisions ───────────────────────────────────────────────────────────────
  if (patch.decisions?.length) {
    if (!merged.decisions) merged.decisions = []
    for (const newDec of patch.decisions) {
      const exists = merged.decisions.some(
        (d) => d.what?.toLowerCase() === newDec.what?.toLowerCase()
      )
      if (!exists) merged.decisions.push(newDec)
    }
  }

  // ── Scalar fields ───────────────────────────────────────────────────────────
  if (patch.tone) merged.tone = patch.tone
  if (patch.title) merged.title = patch.title

  // ── Open questions ──────────────────────────────────────────────────────────
  if (patch.open_questions?.length) {
    if (!merged.open_questions) merged.open_questions = []
    for (const q of patch.open_questions) {
      if (!merged.open_questions.includes(q)) merged.open_questions.push(q)
    }
  }

  return merged
}

/**
 * Compress the memory ledger into a dense text block for injection
 * into the system prompt. Designed for maximum scannability.
 *
 * @param {object} memory - Session memory ledger
 * @returns {string}      - Formatted text block (~200-400 tokens)
 */
function formatMemoryForPrompt(memory) {
  if (!memory || Object.keys(memory).length === 0) {
    return '(No session memory yet — this is a fresh conversation.)'
  }

  const lines = ['═══ SESSION MEMORY (structured facts from this conversation) ═══']

  // Title & Tone
  if (memory.title) lines.push(`Working Title: ${memory.title}`)
  if (memory.tone) lines.push(`Tone/Genre: ${memory.tone}`)

  // Characters
  if (memory.characters?.length) {
    lines.push('\nCHARACTERS DISCUSSED:')
    for (const c of memory.characters) {
      const status =
        c.status === 'locked'
          ? '[LOCKED]'
          : c.status === 'set_aside'
            ? '[SET ASIDE]'
            : '[EXPLORING]'
      const traits = c.traits?.length ? ` [${c.traits.join(', ')}]` : ''
      const role = c.role ? ` — ${c.role}` : ''
      const notes = c.notes ? ` — ${c.notes}` : ''
      lines.push(`  ${status} ${c.name}${role}${traits}${notes}`)
    }
  }

  // World
  if (memory.world?.length) {
    lines.push('\nWORLD RULES/SETTING:')
    for (const w of memory.world) {
      const status =
        w.status === 'locked'
          ? '[LOCKED]'
          : w.status === 'set_aside'
            ? '[SET ASIDE]'
            : '[EXPLORING]'
      lines.push(`  ${status} ${w.fact}`)
    }
  }

  // Plot
  if (memory.plot?.length) {
    lines.push('\nPLOT POINTS:')
    for (const p of memory.plot) {
      const status =
        p.status === 'locked'
          ? '[LOCKED]'
          : p.status === 'set_aside'
            ? '[SET ASIDE]'
            : '[EXPLORING]'
      lines.push(`  ${status} ${p.fact}`)
    }
  }

  // Decisions
  if (memory.decisions?.length) {
    lines.push('\nDECISIONS:')
    for (const d of memory.decisions) {
      const status =
        d.status === 'locked'
          ? '[LOCKED]'
          : d.status === 'set_aside'
            ? '[SET ASIDE]'
            : '[EXPLORING]'
      lines.push(`  ${status} ${d.what}`)
    }
  }

  // Open questions
  if (memory.open_questions?.length) {
    lines.push('\nOPEN QUESTIONS:')
    for (const q of memory.open_questions) {
      lines.push(`  [?] ${q}`)
    }
  }

  lines.push('═══════════════════════════════════════════════════════════════════')
  return lines.join('\n')
}

module.exports = { extractMemory, mergeMemory, formatMemoryForPrompt }
