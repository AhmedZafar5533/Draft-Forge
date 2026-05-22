'use strict';

/**
 * chatController.js — Full pipeline orchestration.
 *
 * Per-request flow:
 *  1. Parse payload
 *  2. Fetch bible from bibleStore
 *  3. Router Agent (intent + commit detection)
 *  4. If commit & brainstormer → fire bibleDiffAgent promise (non-blocking)
 *  5. If action=ask_clarification → stream clarification message, skip main LLM
 *  6. Context Builder → assemble messages[]
 *  7. Stream main LLM response to client
 *  8. Await diff promise (if started, usually already done)
 *  9. Emit commit_detected SSE event (if applicable)
 * 10. Fire memory extraction (non-blocking) → emit memory_update SSE
 * 11. Emit metadata (topic) SSE event
 * 12. Emit [DONE]
 */

const aiService     = require('../services/aiService');
const contextBuilder = require('../services/contextBuilder');
const { classifyIntent, buildClarificationMessage } = require('../services/routerAgent');
const { generateBibleDiff } = require('../services/bibleDiffAgent');
const { extractTopic } = require('../services/postProcessor');
const { getStoryBible } = require('../services/bibleStore');
const { extractMemory, mergeMemory } = require('../services/memoryExtractor');

// ── SSE Helpers ───────────────────────────────────────────────────────────────

function sseWrite(res, payload) {
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function setupSSE(res) {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
}

// ── Controller ────────────────────────────────────────────────────────────────

class ChatController {
  async handleChat(req, res) {
    try {
      const {
        userMessage,
        mode           = 'brainstormer',
        project_id     = '',
        session_summary = '',
        session_memory = {},
        recent_turns   = [],
        turn_count     = 0,
        pinned_context = '',
        stream         = true,
      } = req.body;

      if (!userMessage?.trim()) {
        return res.status(400).json({ error: 'userMessage is required' });
      }

      // ── 1. Fetch bible (server-side) ────────────────────────────────────────
      const bible = getStoryBible(project_id);

      // ── 2. Router Agent ─────────────────────────────────────────────────────
      let routerResult;
      try {
        routerResult = await classifyIntent(userMessage, mode, recent_turns);
      } catch {
        routerResult = {
          resolvedMode: mode,
          intent: 'general',
          entities: [],
          commitDetection: { isCommit: false, confidence: 0, extractedIdea: null, action: 'none' },
        };
      }

      const { resolvedMode, entities, commitDetection } = routerResult;
      console.log(`[Chat] mode=${resolvedMode} | intent=${routerResult.intent} | commit=${commitDetection.action}`);

      // ── 3. Start Bible Diff (non-blocking, fired early) ─────────────────────
      let diffPromise = null;
      if (commitDetection.action === 'show_modal' && commitDetection.extractedIdea) {
        diffPromise = generateBibleDiff(bible, commitDetection.extractedIdea, 'model_suggested_user_selected', recent_turns, userMessage).catch(err => {
          console.error('[Chat] bibleDiff failed:', err.message);
          return null;
        });
      }

      // ── 4. SSE Setup ────────────────────────────────────────────────────────
      if (!stream) {
        // Non-streaming path (used by critique controller internally)
        const messages = contextBuilder.buildMessages({
          mode: resolvedMode, bible, sessionSummary: session_summary,
          sessionMemory: session_memory,
          recentTurns: recent_turns, userMessage, entities, pinnedContext: pinned_context,
        });
        const result = await aiService.getChatCompletion(messages, 'chat');
        const topic  = await extractTopic(result.content).catch(() => null);
        return res.json({ content: result.content, topic, contradictions: [], warnings: [] });
      }

      setupSSE(res);

      // ── 5. Handle clarification action (skip main LLM) ──────────────────────
      if (commitDetection.action === 'ask_clarification') {
        const clarification = buildClarificationMessage(commitDetection.extractedIdea);
        sseWrite(res, { status: 'streaming' });
        // Stream it word-by-word for smooth UX
        const words = clarification.split(' ');
        for (const word of words) {
          sseWrite(res, { content: word + ' ' });
          await new Promise(r => setTimeout(r, 20));
        }
        const topic = await extractTopic(clarification).catch(() => null);
        sseWrite(res, { type: 'metadata', topic, contradictions: [], warnings: [] });
        sseWrite(res, { status: 'done' });
        res.write('data: [DONE]\n\n');
        res.end();
        return;
      }

      // ── 6. Context Builder ──────────────────────────────────────────────────
      sseWrite(res, { status: 'routing' });
      const messages = contextBuilder.buildMessages({
        mode: resolvedMode,
        bible,
        sessionSummary: session_summary,
        sessionMemory: session_memory,
        recentTurns: recent_turns,
        userMessage,
        entities,
        pinnedContext: pinned_context,
      });

      if (commitDetection.action === 'show_modal') {
        messages[0].content += `\n\n[SYSTEM NOTICE: The user has chosen to commit details to the Story Bible. The system is opening the Story Bible Diff modal automatically right now. Acknowledge the commit, briefly list the facts you've extracted from their confirmation (e.g., Leo, age 18, shipwreck survivor), and tell them they can review and approve them in the window below. Do NOT tell them that you cannot edit the bible or that a formal commit step is needed, because the system is opening the modal right now.]`;
      } else if (commitDetection.action === 'ask_clarification') {
        messages[0].content += `\n\n[SYSTEM NOTICE: The user might want to commit some details. Ask for clarification on whether they want to add them to the story bible, or if they are still exploring.]`;
      }

      sseWrite(res, { status: 'building_context' });

      // ── 7. Main LLM Stream ──────────────────────────────────────────────────
      sseWrite(res, { status: 'reasoning' });
      const streamResponse = await aiService.getChatStream(messages);
      let fullContent = '';
      let statusUpdatedToStreaming = false;

      for await (const chunk of streamResponse) {
        const reasoningDelta = chunk.choices?.[0]?.delta?.reasoning_content || '';
        if (reasoningDelta) {
          sseWrite(res, { reasoning: reasoningDelta });
        }

        const delta = chunk.choices?.[0]?.delta?.content || '';
        if (delta) {
          if (!statusUpdatedToStreaming) {
            sseWrite(res, { status: 'streaming' });
            statusUpdatedToStreaming = true;
          }
          fullContent += delta;
          sseWrite(res, { content: delta });
        }
      }

      console.log(`\n─── Response (${resolvedMode}) ───\n${fullContent.slice(0, 300)}...\n`);

      // ── 8. Await diff (usually already done while streaming) ────────────────
      let diff = null;
      if (diffPromise) {
        diff = await diffPromise;
      }

      // ── 9. Emit commit_detected ─────────────────────────────────────────────
      if (diff && commitDetection.action === 'show_modal') {
        sseWrite(res, {
          type: 'commit_detected',
          extractedIdea: commitDetection.extractedIdea,
          diff,
        });
      }

      // ── 10. Memory extraction (non-blocking — runs while topic extracts) ────
      const memoryPromise = extractMemory(userMessage, fullContent, session_memory)
        .then(patch => {
          if (patch && Object.keys(patch).length > 0) {
            const updatedMemory = mergeMemory(session_memory, patch);
            console.log(`[Chat] Memory extracted: ${Object.keys(patch).filter(k => patch[k]).length} sections updated`);
            return updatedMemory;
          }
          return null;
        })
        .catch(err => {
          console.error('[Chat] Memory extraction failed:', err.message);
          return null;
        });

      // ── 11. Topic extraction (fast call) ─────────────────────────────────────
      const [topic, updatedMemory] = await Promise.all([
        extractTopic(fullContent).catch(() => null),
        memoryPromise,
      ]);

      // Emit memory update if extraction produced results
      if (updatedMemory) {
        sseWrite(res, { type: 'memory_update', memory: updatedMemory });
      }

      sseWrite(res, { type: 'metadata', topic, contradictions: [], warnings: [] });

      // ── 12. Done ──────────────────────────────────────────────────────────────
      res.write('data: [DONE]\n\n');
      res.end();

    } catch (error) {
      console.error('[ChatController] Error:', error);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed to process chat request' });
      } else {
        try {
          res.write(`data: ${JSON.stringify({ error: 'Stream error' })}\n\n`);
          res.write('data: [DONE]\n\n');
          res.end();
        } catch {}
      }
    }
  }
}

module.exports = new ChatController();