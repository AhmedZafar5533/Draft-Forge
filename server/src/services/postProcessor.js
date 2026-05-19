'use strict';

/**
 * postProcessor.js
 * Async, non-blocking post-processing after every main LLM response.
 *
 * Provides:
 *   extractTopic(content)                    → string topic label
 *   checkContradictions(bible, content)      → { contradictions[], warnings[] }
 */

const aiService = require('./aiService');
const { compressBibleFull } = require('./contextBuilder');

// ── Topic Extraction ──────────────────────────────────────────────────────────

const TOPIC_SYSTEM = `You are a topic labeler. Given a short text, return ONLY a 2-5 word topic label suitable for a chat conversation title. No punctuation, no quotes, no explanation. Just the label.`;

/**
 * Extract a concise topic/title from the AI response content.
 * Falls back to null if the call fails.
 *
 * @param {string} content - Full assistant response text
 * @returns {Promise<string|null>}
 */
async function extractTopic(content) {
  if (!content || content.length < 20) return null;

  // Use the first 600 chars to keep this call cheap
  const snippet = content.slice(0, 600);
  try {
    const result = await aiService.getChatCompletion(
      [
        { role: 'system', content: TOPIC_SYSTEM },
        { role: 'user',   content: `Label this text: "${snippet}"` },
      ],
      'topic-extractor'
    );
    const topic = result.content.trim().replace(/['"]/g, '').slice(0, 50);
    return topic || null;
  } catch (err) {
    console.error('[postProcessor] extractTopic error:', err.message);
    return null;
  }
}

// ── Contradiction Check ───────────────────────────────────────────────────────

const CONTRADICTION_SYSTEM = `You are a continuity checker for a story bible. Given a bible and a piece of generated text, check if the text contradicts any established facts.

Output ONLY valid JSON (no markdown):
{
  "contradictions": ["<description of direct contradiction>"],
  "warnings": ["<description of potential inconsistency that needs review>"]
}

Be conservative — only flag clear, direct contradictions. If nothing is wrong, return empty arrays.`;

/**
 * Check generated text for contradictions against the story bible.
 * This is called async and should not block the user-facing response.
 *
 * @param {object} bible   - Story bible object
 * @param {string} content - Generated text to check
 * @returns {Promise<{ contradictions: string[], warnings: string[] }>}
 */
async function checkContradictions(bible, content) {
  if (!bible || !content) return { contradictions: [], warnings: [] };

  // Only check writing_asst and consistency-checker output (skip brainstorm chatter)
  const bibleText = compressBibleFull(bible);
  const snippet   = content.slice(0, 1200); // Keep prompt tight

  try {
    const result = await aiService.getChatCompletion(
      [
        { role: 'system', content: CONTRADICTION_SYSTEM },
        { role: 'user',   content: `Bible:\n${bibleText}\n\nGenerated text:\n"${snippet}"` },
      ],
      'contradiction-check'
    );

    const raw    = result.content.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(raw);

    return {
      contradictions: Array.isArray(parsed.contradictions) ? parsed.contradictions : [],
      warnings:       Array.isArray(parsed.warnings)       ? parsed.warnings       : [],
    };
  } catch (err) {
    console.error('[postProcessor] checkContradictions error:', err.message);
    return { contradictions: [], warnings: [] };
  }
}

module.exports = { extractTopic, checkContradictions };
