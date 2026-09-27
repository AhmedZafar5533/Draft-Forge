'use strict'

/**
 * postProcessor.js
 * Async, non-blocking post-processing after every main LLM response.
 *
 * Provides:
 *   extractTopic(content)                    → string topic label
 *   checkContradictions(bible, content)      → { contradictions[], warnings[] }
 */

const aiService = require('./aiService')
const { compressBibleFull } = require('./contextBuilder')

// ── Topic Extraction (Instant Heuristic — 0 LLM Tokens, 0ms Latency) ──────────

/**
 * Extract a concise 2-5 word topic/title suitable for a chat conversation tab.
 * Heuristic-based: extracts key subject from first non-empty line of user message or assistant response.
 * Completely eliminates the extra LLM request that previously burned ~263 tokens on turn 0.
 *
 * @param {string} content     - Assistant response or user message text
 * @param {string} userMessage - Optional original user prompt
 * @returns {string|null}
 */
function extractTopic(content, userMessage = '') {
  const source = (userMessage && userMessage.trim().length > 0) ? userMessage : content
  if (!source || typeof source !== 'string') return 'New Chat'

  let text = source.trim()
    .replace(/```[\s\S]*?```/g, '')
    .replace(/<[^>]*>/g, '')
    .replace(/^#+\s*/gm, '')
    .replace(/[*_~`>]/g, '')
    .trim()

  const firstLine = text.split('\n').map((l) => l.trim()).filter(Boolean)[0] || ''
  if (!firstLine) return 'New Chat'

  let cleaned = firstLine
  cleaned = cleaned.replace(/^(hey|hi|hello|dear ai|muse|so|okay|ok)\b[\s,!]*/i, '').trim()

  const fillerRegex = /^(can you|could you|would you|please|kindly|i want to|i'd like to|i would like to|let's|help me|tell me about|give me|write a|write|create a|create|generate a|generate|draft a|draft|critique my|critique|check my|check|review my|review|analyze my|analyze|how to|how do i|what is a|what is|what are|which one of them|which one of|why is|why does|why did|reason for|cause of|can we|can i)\s+/i

  let prev = ''
  while (cleaned !== prev) {
    prev = cleaned
    cleaned = cleaned.replace(fillerRegex, '').trim()
  }

  cleaned = cleaned.replace(/^[^a-zA-Z0-9]+/, '').replace(/[^a-zA-Z0-9]+$/, '')

  const stopWords = new Set(['a', 'an', 'the', 'in', 'on', 'at', 'of', 'to', 'for', 'with', 'by', 'about', 'and', 'or', 'is', 'are', 'was', 'were', 'my', 'your', 'his', 'her', 'their', 'our', 'this', 'that', 'as', 'from', 'it', 'could', 'be'])

  let words = cleaned.split(/\s+/).filter(Boolean)

  while (words.length > 1 && stopWords.has(words[0].toLowerCase())) {
    words.shift()
  }

  if (!words.length) {
    words = firstLine.replace(/[^a-zA-Z0-9\s]/g, '').split(/\s+/).filter(Boolean)
  }
  if (!words.length) return 'New Chat'

  let titleWords = words.slice(0, 5)

  while (titleWords.length > 1 && stopWords.has(titleWords[titleWords.length - 1].toLowerCase())) {
    titleWords.pop()
  }

  let title = titleWords
    .map((w) => {
      const cleanWord = w.replace(/[^a-zA-Z0-9'\-]/g, '')
      if (!cleanWord) return ''
      return cleanWord.charAt(0).toUpperCase() + cleanWord.slice(1)
    })
    .filter(Boolean)
    .join(' ')

  if (title.length > 45) {
    title = title.slice(0, 42).trim() + '...'
  }

  return title || 'New Chat'
}

// ── Contradiction Check ───────────────────────────────────────────────────────

const CONTRADICTION_SYSTEM = `You are a continuity checker for a story bible. Given a bible and a piece of generated text, check if the text contradicts any established facts.

Output ONLY valid JSON (no markdown):
{
  "contradictions": ["<description of direct contradiction>"],
  "warnings": ["<description of potential inconsistency that needs review>"]
}

Be conservative — only flag clear, direct contradictions. If nothing is wrong, return empty arrays.`

/**
 * Helper to determine if a story bible has any established content.
 */
function hasBibleContent(bible) {
  if (!bible) return false
  const hasChars = Array.isArray(bible.characters) && bible.characters.length > 0
  const hasWorld = bible.world && (bible.world.setting || (bible.world.factions && bible.world.factions.length > 0) || (bible.world.lore && bible.world.lore.length > 0))
  const hasPlot = bible.plot && (bible.plot.premise || (bible.plot.chapter_log && bible.plot.chapter_log.length > 0) || (bible.plot.open_threads && bible.plot.open_threads.length > 0))
  const hasStyle = bible.style_guide && (bible.style_guide.author_notes || (bible.style_guide.motifs && bible.style_guide.motifs.length > 0))
  const hasMeta = bible.metadata && (bible.metadata.title || bible.metadata.genre || bible.metadata.tone)
  return !!(hasChars || hasWorld || hasPlot || hasStyle || hasMeta)
}

/**
 * Check generated text for contradictions against the story bible.
 * Fast-path: If the bible is empty, returns immediately without making an LLM call.
 *
 * @param {object} bible   - Story bible object
 * @param {string} content - Generated text to check
 * @returns {Promise<{ contradictions: string[], warnings: string[] }>}
 */
async function checkContradictions(bible, content) {
  // Fast-path: Never call LLM if bible has no entries or content is missing
  if (!bible || !content || !hasBibleContent(bible)) {
    return { contradictions: [], warnings: [] }
  }

  const bibleText = compressBibleFull(bible)
  const snippet = content.slice(0, 1200) // Keep prompt tight

  try {
    const result = await aiService.getChatCompletion(
      [
        { role: 'system', content: CONTRADICTION_SYSTEM },
        { role: 'user', content: `Bible:\n${bibleText}\n\nGenerated text:\n"${snippet}"` }
      ],
      'contradiction-check'
    )

    const raw = result.content.replace(/```json|```/g, '').trim()
    const parsed = JSON.parse(raw)

    return {
      contradictions: Array.isArray(parsed.contradictions) ? parsed.contradictions : [],
      warnings: Array.isArray(parsed.warnings) ? parsed.warnings : []
    }
  } catch (err) {
    console.error('[postProcessor] checkContradictions error:', err.message)
    return { contradictions: [], warnings: [] }
  }
}

module.exports = { extractTopic, checkContradictions, hasBibleContent }
