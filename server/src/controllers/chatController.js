'use strict'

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

const aiService = require('../services/aiService')
const contextBuilder = require('../services/contextBuilder')
const { classifyIntent, buildClarificationMessage } = require('../services/routerAgent')
const { generateBibleDiff } = require('../services/bibleDiffAgent')
const { extractTopic, checkContradictions } = require('../services/postProcessor')
const { getStoryBible } = require('../services/bibleStore')

// ── SSE Helpers ───────────────────────────────────────────────────────────────

function sseWrite(res, payload) {
  res.write(`data: ${JSON.stringify(payload)}\n\n`)
}

function setupSSE(res) {
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
}

// ── Controller ────────────────────────────────────────────────────────────────

class ChatController {
  async handleChat(req, res) {
    try {
      const {
        userMessage,
        mode = 'brainstormer',
        project_id = '',
        messageHistory = [],
        turnCount = 0,
        isReturningSession = false,
        snapshots = [],
        latestSnapshot = null,
        pinnedContext = '',
        sessionMemory = {},
        stream = true
      } = req.body

      if (!userMessage?.trim()) {
        return res.status(400).json({ error: 'userMessage is required' })
      }

      // ── 1. Fetch bible (server-side) ────────────────────────────────────────
      const bible = getStoryBible(project_id)

      // ── 2. Run Pass 1 (Router/Reasoning Agent) ─────────────────────────────────
      let routerResult
      try {
        routerResult = await classifyIntent(userMessage, mode, messageHistory, latestSnapshot)
      } catch (err) {
        console.error('[Chat] classifyIntent failed:', err)
        routerResult = {
          resolvedMode: mode,
          intent: 'general',
          entities: [],
          commitDetection: { isCommit: false, confidence: 0, extractedIdea: null, action: 'none' }
        }
      }

      const { resolvedMode, commitDetection } = routerResult
      console.log(
        `[Chat] mode=${resolvedMode} | intent=${routerResult.intent} | commit=${commitDetection.action}`
      )

      // Run contradiction check as part of Pass 1 output
      let contradictions = []
      try {
        const checkResult = await checkContradictions(bible, userMessage)
        contradictions = checkResult.contradictions || []
      } catch (err) {
        console.error('[Chat] Pass 1 contradiction check failed:', err)
      }

      const pass1Output = {
        userIntent: routerResult.intent,
        contradictions,
        delta: routerResult.commitDetection
      }

      // ── 3. Start Bible Diff (non-blocking, fired early) ─────────────────────
      let diffPromise = null
      if (commitDetection.action === 'show_modal' && commitDetection.extractedIdea) {
        const recentTurnsForDiff = messageHistory
          .slice(-8)
          .map((m) => ({ role: m.role, content: m.content }))

        diffPromise = generateBibleDiff(
          bible,
          commitDetection.extractedIdea,
          'model_suggested_user_selected',
          recentTurnsForDiff,
          userMessage
        ).catch((err) => {
          console.error('[Chat] bibleDiff failed:', err.message)
          return null
        })
      }

      // ── 4. Non-streaming path ───────────────────────────────────────────────
      if (!stream) {
        const { messages, finalUserContent } = contextBuilder.buildCreativePrompt({
          mode: resolvedMode,
          messageHistory,
          isReturningSession,
          snapshots,
          bible,
          userMessage,
          pass1Output,
          pinnedContext,
          sessionMemory,
          entities: routerResult.entities
        })

        if (commitDetection.action === 'show_modal') {
          messages[messages.length - 1].content +=
            `\n\n[SYSTEM NOTICE: The user has chosen to commit details to the Story Bible. The system is opening the Story Bible Diff modal automatically right now. Acknowledge the commit, briefly list the facts you've extracted from their confirmation (e.g., Leo, age 18, shipwreck survivor), and tell them they can review and approve them in the window below. Do NOT tell them that you cannot edit the bible or that a formal commit step is needed, because the system is opening the modal right now.]`
        }

        const result = await aiService.getChatCompletion(messages, resolvedMode)
        const topic = turnCount === 0 ? await extractTopic(result.content).catch(() => null) : null
        return res.json({
          content: result.content,
          topic,
          finalUserContent,
          turnCount: turnCount + 1,
          lastActiveAt: Date.now(),
          resumeContext: isReturningSession
            ? contextBuilder.buildResumeContext(bible, snapshots, sessionMemory, pinnedContext)
            : null,
          contradictions: pass1Output.contradictions,
          warnings: []
        })
      }

      setupSSE(res)

      // ── 5. Handle clarification action (skip main LLM) ──────────────────────
      if (commitDetection.action === 'ask_clarification') {
        const clarification = buildClarificationMessage(commitDetection.extractedIdea)
        sseWrite(res, { status: 'streaming' })
        const words = clarification.split(' ')
        for (const word of words) {
          sseWrite(res, { content: word + ' ' })
          await new Promise((r) => setTimeout(r, 20))
        }
        const topic = turnCount === 0 ? await extractTopic(clarification).catch(() => null) : null
        sseWrite(res, {
          type: 'metadata',
          topic,
          turnCount: turnCount + 1,
          lastActiveAt: Date.now(),
          contradictions: pass1Output.contradictions,
          warnings: []
        })
        sseWrite(res, { status: 'done' })
        res.write('data: [DONE]\n\n')
        res.end()
        return
      }

      // ── 6. Build Pass 2 Message Array ──────────────────────────────────────
      sseWrite(res, { status: 'building_context' })
      if (isReturningSession) {
        const resumeContext = contextBuilder.buildResumeContext(bible, snapshots, sessionMemory, pinnedContext)
        sseWrite(res, { type: 'resume_context', resumeContext })
      }
      const { messages, finalUserContent } = contextBuilder.buildCreativePrompt({
        mode: resolvedMode,
        messageHistory,
        isReturningSession,
        snapshots,
        bible,
        userMessage,
        pass1Output,
        pinnedContext,
        sessionMemory,
        entities: routerResult.entities
      })

      if (commitDetection.action === 'show_modal') {
        messages[messages.length - 1].content +=
          `\n\n[SYSTEM NOTICE: The user has chosen to commit details to the Story Bible. The system is opening the Story Bible Diff modal automatically right now. Acknowledge the commit, briefly list the facts you've extracted from their confirmation (e.g., Leo, age 18, shipwreck survivor), and tell them they can review and approve them in the window below. Do NOT tell them that you cannot edit the bible or that a formal commit step is needed, because the system is opening the modal right now.]`
      }

      // ── 7. Run Pass 2 (Streaming Creative Response) ──────────────────────────
      sseWrite(res, { status: 'reasoning' })
      const streamResponse = await aiService.getChatStream(messages)
      let fullContent = ''
      let statusUpdatedToStreaming = false

      for await (const chunk of streamResponse) {
        if (chunk.usage) {
          const usage = chunk.usage
          console.log(`\n─── Token Usage (${resolvedMode}) ───`)
          console.log(`Prompt tokens      : ${usage.prompt_tokens}`)
          console.log(`Completion tokens  : ${usage.completion_tokens}`)
          console.log(`Total tokens       : ${usage.total_tokens}`)
          if (usage.prompt_cache_hit_tokens !== undefined)
            console.log(`Cache HIT tokens   : ${usage.prompt_cache_hit_tokens}`)
          if (usage.prompt_cache_miss_tokens !== undefined)
            console.log(`Cache MISS tokens  : ${usage.prompt_cache_miss_tokens}`)
          console.log('─────────────────────────────\n')
        }

        const reasoningDelta = chunk.choices?.[0]?.delta?.reasoning_content || ''
        if (reasoningDelta) {
          sseWrite(res, { reasoning: reasoningDelta })
        }

        const delta = chunk.choices?.[0]?.delta?.content || ''
        if (delta) {
          if (!statusUpdatedToStreaming) {
            sseWrite(res, { status: 'streaming' })
            statusUpdatedToStreaming = true
          }
          fullContent += delta
          sseWrite(res, { content: delta })
        }
      }

      console.log(`\n─── Response (${resolvedMode}) ───\n${fullContent.slice(0, 300)}...\n`)

      // ── 8. Await Bible Diff ──────────────────────────────────────────────────
      let diff = null
      if (diffPromise) {
        diff = await diffPromise
      }

      // ── 9. Emit commit_detected ─────────────────────────────────────────────
      if (diff && commitDetection.action === 'show_modal') {
        sseWrite(res, {
          type: 'commit_detected',
          extractedIdea: commitDetection.extractedIdea,
          diff
        })
      }

      // ── 10. Topic extraction ─────────────────────────────────────────────────
      const topic = turnCount === 0 ? await extractTopic(fullContent).catch(() => null) : null

      // ── 11. Send SSE metadata packet to frontend ─────────────────────────────
      sseWrite(res, {
        type: 'metadata',
        topic,
        resolvedMode,
        finalUserContent,
        turnCount: turnCount + 1,
        lastActiveAt: Date.now(),
        contradictions: pass1Output.contradictions,
        warnings: []
      })

      // ── 12. Done ─────────────────────────────────────────────────────────────
      res.write('data: [DONE]\n\n')
      res.end()
    } catch (error) {
      console.error('[ChatController] Error:', error)
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed to process chat request' })
      } else {
        try {
          res.write('data: ' + JSON.stringify({ error: 'Stream error' }) + '\n\n')
          res.write('data: [DONE]\n\n')
          res.end()
        } catch (e) {
          void e
        }
      }
    }
  }
}

module.exports = new ChatController()
