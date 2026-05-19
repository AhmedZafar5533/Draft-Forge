'use strict';

/**
 * summarizeController.js
 * On-demand session summary compression.
 * Called by the client when turn_count % 6 === 0.
 *
 * POST /api/summarize
 * Body: { turns: [{role, content}], currentSummary: "" }
 * Response: { summary: "..." }
 */

const { generateSummary } = require('../services/summarizer');

class SummarizeController {
  async handleSummarize(req, res) {
    try {
      const { turns = [], currentSummary = '' } = req.body;

      if (!Array.isArray(turns) || turns.length === 0) {
        return res.json({ summary: currentSummary });
      }

      const summary = await generateSummary(turns, currentSummary);
      console.log(`[Summarize] Generated summary (${summary.length} chars)`);

      return res.json({ summary });

    } catch (error) {
      console.error('[SummarizeController] Error:', error);
      return res.status(500).json({ error: 'Failed to generate summary' });
    }
  }
}

module.exports = new SummarizeController();
