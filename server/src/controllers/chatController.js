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
const { extractTopic, checkContradictions, hasBibleContent } = require('../services/postProcessor')
const { getStoryBible, EMPTY_BIBLE } = require('../services/bibleStore')
const { assertSafeJson, fail } = require('../services/validation')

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
        mode = 'auto',
        project_id = '',
        messageHistory = [],
        turnCount = 0,
        isReturningSession = false,
        snapshots = [],
        latestSnapshot = null,
        pinnedContext = '',
        sessionMemory = {},
        includeProjectMemory = true,
        includeStoryFacts = includeProjectMemory,
        includeNarrativeSummaries = includeProjectMemory,
        activeDocument = null,
        projectContext = null,
        analysisContext = '',
        stream = true
      } = req.body

      assertSafeJson(req.body)
      if (
        [includeProjectMemory, includeStoryFacts, includeNarrativeSummaries].some(
          (value) => typeof value !== 'boolean'
        )
      )
        fail('Invalid story context preferences')
      if (typeof userMessage !== 'string' || userMessage.length > 60000)
        fail('Message must be text under 60,000 characters', 413)
      if (
        !Array.isArray(messageHistory) ||
        messageHistory.length > 4000 ||
        !messageHistory.every(
          (turn) =>
            turn && ['user', 'assistant'].includes(turn.role) && typeof turn.content === 'string'
        )
      )
        fail('Invalid conversation history')
      if (
        !Number.isInteger(turnCount) ||
        turnCount < 0 ||
        !Array.isArray(snapshots) ||
        snapshots.length > 1000
      )
        fail('Invalid conversation metadata')
      if (
        typeof pinnedContext !== 'string' ||
        typeof analysisContext !== 'string' ||
        !sessionMemory ||
        typeof sessionMemory !== 'object'
      )
        fail('Invalid conversation context')
      if (activeDocument?.content && typeof activeDocument.content !== 'string')
        fail('Invalid manuscript content')
      if (!userMessage?.trim()) {
        return res.status(400).json({ error: 'userMessage is required' })
      }

      if (activeDocument && activeDocument.content) {
        console.log(
          `[Chat] Attached active manuscript draft: "${activeDocument.name || 'Untitled'}" (${activeDocument.content.length} chars)`
        )
      }

      // ── 1. Fetch bible (server-side) ────────────────────────────────────────
      const storedBible = getStoryBible(project_id, req.user.id)
      const bible = includeStoryFacts
        ? storedBible
        : { ...structuredClone(EMPTY_BIBLE), _revision: storedBible._revision }
      const contextWarnings = []

      // ── 1b. Load Story Brain from Master File (Two-Tier: Crown + Needle) ─────
      let storyCrownText = ''
      let dynamicNeedleText = ''
      let narrativeRecapText = ''
      let cachedMasterFile = null
      let cachedChapterSummaries = null
      if ((includeStoryFacts || includeNarrativeSummaries) && projectContext) {
        cachedMasterFile =
          includeStoryFacts && !projectContext.factsStale ? projectContext.masterFile || null : null
        cachedChapterSummaries = includeNarrativeSummaries
          ? projectContext.chapterSummaries || null
          : null
        if (projectContext.coverage && !projectContext.coverage.complete)
          contextWarnings.push(
            'Story context is partial or outdated. Build story context to refresh it; unavailable chapters are not assumed known.'
          )
        if (cachedMasterFile) storyCrownText = contextBuilder.formatStoryCrown(cachedMasterFile)
      }
      const routerResult = await classifyIntent(userMessage, mode, messageHistory, latestSnapshot)

      const { resolvedMode, commitDetection } = routerResult
      console.log(
        `[Chat] mode=${resolvedMode} | intent=${routerResult.intent} | commit=${commitDetection.action}`
      )

      // ── 2b. Extract Dynamic Needle from Master File for Mentioned Entities ──
      if (cachedMasterFile) {
        dynamicNeedleText = contextBuilder.extractDynamicNeedle(
          cachedMasterFile,
          userMessage,
          routerResult.entities,
          messageHistory
            .slice(-4)
            .map((m) => m.content || '')
            .join(' ')
            .slice(-6000)
        )
      }

      // ── 2c. Selective Narrative Recap Ingestion ────────────────────────────
      if (cachedChapterSummaries) {
        narrativeRecapText = contextBuilder.formatNarrativeRecap(
          cachedChapterSummaries,
          userMessage
        )
      }

      if (includeNarrativeSummaries && projectContext?.relevantPassages?.length) {
        const passages = projectContext.relevantPassages.slice(0, 2)
        if (
          !passages.every(
            (passage) =>
              Number.isInteger(passage.chapter_index) && typeof passage.excerpt === 'string'
          )
        )
          fail('Invalid retrieved manuscript passages')
        narrativeRecapText +=
          '\n[RETRIEVED MANUSCRIPT EXCERPTS — partial passages, not entire chapters]\n' +
          passages
            .map(
              (passage) => `Chapter ${passage.chapter_index + 1}: ${passage.excerpt.slice(0, 2000)}`
            )
            .join('\n\n')
      }
      if (contextWarnings.length)
        narrativeRecapText += '\n[CONTEXT LIMITATION]: ' + contextWarnings.join(' ')
      let contradictionPromise = null
      // ── 4. Start Bible Diff (non-blocking, fired early) ─────────────────────
      let diffPromise = null
      if (commitDetection.action === 'show_modal' && commitDetection.extractedIdea) {
        const recentTurnsForDiff = messageHistory
          .slice(-8)
          .map((m) => ({ role: m.role, content: m.content }))

        diffPromise = generateBibleDiff(
          storedBible,
          commitDetection.extractedIdea,
          'model_suggested_user_selected',
          recentTurnsForDiff,
          userMessage
        ).catch((err) => {
          console.error('[Chat] bibleDiff failed:', err.message)
          return { error: 'Bible changes could not be generated. Retry the commit.' }
        })
      }

      // ── 5. Non-streaming path ───────────────────────────────────────────────
      if (!stream) {
        const { messages, finalUserContent, contextCoverage } = contextBuilder.buildCreativePrompt({
          mode: resolvedMode,
          messageHistory,
          isReturningSession,
          snapshots,
          bible,
          userMessage,
          pinnedContext,
          sessionMemory,
          entities: routerResult.entities,
          storyCrownText,
          dynamicNeedleText,
          narrativeRecapText,
          activeDocument,
          analysisContext: includeStoryFacts && !projectContext?.factsStale ? analysisContext : ''
        })

        if (commitDetection.action === 'show_modal') {
          messages[messages.length - 1].content +=
            `\n\n[SYSTEM NOTICE: The user has chosen to commit details to the Story Bible. The system is opening the Story Bible Diff modal automatically right now. Acknowledge the commit, briefly list the facts you've extracted from their confirmation (e.g., Leo, age 18, shipwreck survivor), and tell them they can review and approve them in the window below. Do NOT tell them that you cannot edit the bible or that a formal commit step is needed, because the system is opening the modal right now.]`
        }

        const result =
          commitDetection.action === 'ask_clarification'
            ? { content: buildClarificationMessage(commitDetection.extractedIdea) }
            : await aiService.getChatCompletion(messages, resolvedMode)
        if (hasBibleContent(bible))
          contradictionPromise = checkContradictions(bible, result.content).catch((error) => ({
            contradictions: [],
            warnings: [error.message]
          }))
        let contradictions = []
        if (contradictionPromise) {
          const checkResult = await contradictionPromise
          contradictions = checkResult?.contradictions || []
        }
        const needsTitle =
          turnCount === 0 ||
          !req.body.title ||
          req.body.title === 'New Conversation' ||
          req.body.title === 'New Chat'
        const topic = needsTitle ? await extractTopic(result.content, userMessage) : null
        return res.json({
          content: result.content,
          topic,
          finalUserContent,
          turnCount: turnCount + 1,
          lastActiveAt: Date.now(),
          resumeContext: isReturningSession
            ? contextBuilder.buildResumeContext(bible, snapshots, sessionMemory, pinnedContext)
            : null,
          contradictions,
          warnings: [
            ...contextWarnings,
            ...(routerResult.warnings || []),
            ...(contradictionPromise ? (await contradictionPromise).warnings || [] : [])
          ],
          bibleRevision: bible._revision,
          contextCoverage,
          resolvedMode,
          ...(diffPromise ? { diff: await diffPromise } : {})
        })
      }

      setupSSE(res)

      // ── 6. Handle clarification action (skip main LLM) ──────────────────────
      if (commitDetection.action === 'ask_clarification') {
        const clarification = buildClarificationMessage(commitDetection.extractedIdea)
        sseWrite(res, { status: 'streaming' })
        const words = clarification.split(' ')
        for (const word of words) {
          sseWrite(res, { content: word + ' ' })
          await new Promise((r) => setTimeout(r, 20))
        }
        const needsTitle =
          turnCount === 0 ||
          !req.body.title ||
          req.body.title === 'New Conversation' ||
          req.body.title === 'New Chat'
        const topic = needsTitle ? await extractTopic(clarification, userMessage) : null
        sseWrite(res, {
          type: 'metadata',
          topic,
          turnCount: turnCount + 1,
          lastActiveAt: Date.now(),
          contradictions: [],
          warnings: routerResult.warnings || []
        })
        sseWrite(res, { status: 'done' })
        res.write('data: [DONE]\n\n')
        res.end()
        return
      }

      // ── 7. Build Message Array (Optimized for DeepSeek Prompt Caching) ──────
      sseWrite(res, { status: 'building_context' })
      if (isReturningSession) {
        const resumeContext = contextBuilder.buildResumeContext(
          bible,
          snapshots,
          sessionMemory,
          pinnedContext
        )
        sseWrite(res, { type: 'resume_context', resumeContext })
      }
      const { messages, finalUserContent, contextCoverage } = contextBuilder.buildCreativePrompt({
        mode: resolvedMode,
        messageHistory,
        isReturningSession,
        snapshots,
        bible,
        userMessage,
        pinnedContext,
        sessionMemory,
        entities: routerResult.entities,
        storyCrownText,
        dynamicNeedleText,
        narrativeRecapText,
        activeDocument,
        analysisContext: includeStoryFacts && !projectContext?.factsStale ? analysisContext : ''
      })

      if (commitDetection.action === 'show_modal') {
        messages[messages.length - 1].content +=
          `\n\n[SYSTEM NOTICE: The user has chosen to commit details to the Story Bible. The system is opening the Story Bible Diff modal automatically right now. Acknowledge the commit, briefly list the facts you've extracted from their confirmation (e.g., Leo, age 18, shipwreck survivor), and tell them they can review and approve them in the window below. Do NOT tell them that you cannot edit the bible or that a formal commit step is needed, because the system is opening the modal right now.]`
      }

      // ── 8. Run Streaming Creative Response (Pass 2) ─────────────────────────
      sseWrite(res, { status: 'reasoning' })
      const streamResponse = await aiService.getChatStream(messages)
      let fullContent = ''
      let finishReason = null
      let statusUpdatedToStreaming = false

      for await (const chunk of streamResponse) {
        if (chunk.choices?.[0]?.finish_reason) finishReason = chunk.choices[0].finish_reason
        if (chunk.usage) {
          aiService.trackUsage(chunk.usage)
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

      if (finishReason !== 'stop' || !fullContent.trim())
        fail('AI response was interrupted or incomplete', 502)
      if (hasBibleContent(bible))
        contradictionPromise = checkContradictions(bible, fullContent).catch((error) => ({
          contradictions: [],
          warnings: [`Continuity check unavailable: ${error.message}`]
        }))

      // ── 9. Await Bible Diff & Contradictions (parallel promises) ─────────────
      let diff = null
      if (diffPromise) {
        diff = await diffPromise
      }

      let contradictions = []
      if (contradictionPromise) {
        const checkResult = await contradictionPromise
        contradictions = checkResult?.contradictions || []
      }

      // ── 10. Emit commit_detected if applicable ──────────────────────────────
      if (diff?.error) sseWrite(res, { type: 'warning', warning: diff.error })
      if (diff && !diff.error && commitDetection.action === 'show_modal') {
        sseWrite(res, {
          type: 'commit_detected',
          extractedIdea: commitDetection.extractedIdea,
          diff,
          bibleRevision: bible._revision
        })
      }

      // ── 11. Topic Extraction (AI Title Generator with Fallback) ─────────────
      const needsTitle =
        turnCount === 0 ||
        !req.body.title ||
        req.body.title === 'New Conversation' ||
        req.body.title === 'New Chat'
      const topic = needsTitle ? await extractTopic(fullContent, userMessage) : null

      // ── 12. Send SSE metadata packet to frontend ────────────────────────────
      sseWrite(res, {
        type: 'metadata',
        topic,
        resolvedMode,
        finalUserContent,
        turnCount: turnCount + 1,
        lastActiveAt: Date.now(),
        contradictions,
        warnings: [
          ...contextWarnings,
          ...(routerResult.warnings || []),
          ...(contradictionPromise ? (await contradictionPromise).warnings || [] : [])
        ],
        bibleRevision: bible._revision,
        contextCoverage: {
          ...contextCoverage,
          storyBrainIncluded: !!cachedMasterFile,
          manuscriptIncluded: !!activeDocument,
          manuscriptTruncated: activeDocument?.content?.length > 12000
        }
      })

      // ── 13. Done ────────────────────────────────────────────────────────────
      res.write('data: [DONE]\n\n')
      res.end()
    } catch (error) {
      console.error('[ChatController] Error:', error)
      if (!res.headersSent) {
        res
          .status(error.status || 500)
          .json({ error: error.status ? error.message : 'Failed to process chat request' })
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
