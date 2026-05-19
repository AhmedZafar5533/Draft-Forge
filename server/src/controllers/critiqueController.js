'use strict';

/**
 * critiqueController.js
 * 3-pass chunked critique pipeline (non-streaming).
 * Avoids blowing the context window with many chapters at once.
 *
 * POST /api/critique
 * Body: {
 *   chapters: [{ num, title, text }],
 *   project_id: "",
 *   session_summary: ""
 * }
 * Response: { content: "holistic critique text" }
 *
 * Pipeline:
 *   1. Split chapters into batches of 3
 *   2. For each batch: mini-critique call → mini-critique JSON
 *   3. Final synthesis call: all mini-critiques + bible → holistic critique
 */

const aiService   = require('../services/aiService');
const { getStoryBible } = require('../services/bibleStore');
const { compressBibleFull } = require('../services/contextBuilder');

const BATCH_SIZE = 3;

const MINI_CRITIQUE_SYSTEM = `You are an expert fiction editor. Analyze the provided chapters and return a JSON mini-critique.
Output ONLY valid JSON (no markdown):
{
  "chapters_covered": [],
  "strengths": [],
  "weaknesses": [],
  "continuity_issues": [],
  "pacing_notes": "",
  "character_observations": []
}`;

const SYNTHESIS_SYSTEM = `You are an expert fiction editor writing a holistic manuscript critique.
Given a series of mini-critiques from chapter batches plus the story bible, synthesize a comprehensive critique.
Structure your response with clear sections: Overview, Strengths, Areas for Improvement, Character Analysis, Pacing & Structure, Continuity Issues, and Recommendations.
Be specific, honest, and constructive. Reference specific chapters and characters by name.`;

class CritiqueController {
  async handleCritique(req, res) {
    try {
      const {
        chapters       = [],
        project_id     = '',
        session_summary = '',
      } = req.body;

      if (!chapters.length) {
        return res.status(400).json({ error: 'No chapters provided for critique' });
      }

      const bible    = getStoryBible(project_id);
      const bibleText = compressBibleFull(bible);

      console.log(`[Critique] Starting ${chapters.length} chapters in batches of ${BATCH_SIZE}`);

      // ── Pass 1–N: Mini-critiques per batch ──────────────────────────────────
      const miniCritiques = [];

      for (let i = 0; i < chapters.length; i += BATCH_SIZE) {
        const batch      = chapters.slice(i, i + BATCH_SIZE);
        const batchLabel = batch.map(c => `Ch${c.num}`).join(', ');

        const chapterText = batch.map(ch => {
          const title = ch.title ? ` — ${ch.title}` : '';
          const text  = ch.text?.slice(0, 4000) || '(No text provided)';
          return `CHAPTER ${ch.num}${title}:\n${text}`;
        }).join('\n\n---\n\n');

        console.log(`[Critique] Analyzing batch: ${batchLabel}`);

        try {
          const result = await aiService.getChatCompletion(
            [
              { role: 'system', content: MINI_CRITIQUE_SYSTEM },
              {
                role: 'user',
                content: `Story bible context:\n${bibleText}\n\n${chapterText}\n\nProvide a mini-critique JSON for these chapters.`,
              },
            ],
            `critique-batch-${i / BATCH_SIZE + 1}`
          );

          const raw    = result.content.replace(/```json|```/g, '').trim();
          const parsed = JSON.parse(raw);
          miniCritiques.push({ batch: batchLabel, ...parsed });
        } catch (err) {
          console.error(`[Critique] Batch ${batchLabel} failed:`, err.message);
          miniCritiques.push({ batch: batchLabel, error: err.message });
        }
      }

      // ── Final synthesis ─────────────────────────────────────────────────────
      console.log('[Critique] Running synthesis pass...');

      const miniCritiquesText = miniCritiques
        .map((mc, i) => `Batch ${i + 1} (${mc.batch}):\n${JSON.stringify(mc, null, 2)}`)
        .join('\n\n');

      const synthesisResult = await aiService.getChatCompletion(
        [
          { role: 'system', content: SYNTHESIS_SYSTEM },
          {
            role: 'user',
            content: [
              `Story Bible:\n${bibleText}`,
              session_summary ? `Session Context:\n${session_summary}` : '',
              `\nChapter Mini-Critiques:\n${miniCritiquesText}`,
              `\nWrite the holistic critique now.`,
            ].filter(Boolean).join('\n\n'),
          },
        ],
        'critique-synthesis'
      );

      console.log('[Critique] Complete.');

      return res.json({
        content:      synthesisResult.content,
        miniCritiques,
        chaptersAnalyzed: chapters.length,
      });

    } catch (error) {
      console.error('[CritiqueController] Error:', error);
      return res.status(500).json({ error: 'Failed to generate critique' });
    }
  }
}

module.exports = new CritiqueController();
