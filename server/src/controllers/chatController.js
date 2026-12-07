'use strict'
const evidencePolicy = require('../shared/evidencePlan.cjs')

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
const contextLoop = require('../services/contextLoop')
const chapterWorkflow = require('../services/chapterWorkflow')
const { ToolCallStream } = require('../services/toolCallStream')
const { canonPreviewSources, sourceExcerpts } = require('../services/evidenceReview')

// ── SSE Helpers ───────────────────────────────────────────────────────────────

const { completedStream, writeSSE: sseWrite, streamError } = require('../services/responseStream')

function setupSSE(res) {
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
}

// ── Controller ────────────────────────────────────────────────────────────────

class ChatController {
  async handleChat(req, res) {
    let heartbeat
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
        activeDocument: suppliedActiveDocument = null,
        projectContext = null,
        analysisContext = '',
        projectMemoryContext: suppliedMemoryContext = '',
        projectIndexContext: suppliedProjectIndex = '',
        workflow = null,
        writingStyle: suppliedWritingStyle = null,
        stream = true
      } = req.body
      const sourcePermissions = require('../shared/contextSources.cjs').permissions(req.body)
      const projectIndexContext =
        sourcePermissions.manuscript ||
        sourcePermissions.summaries ||
        sourcePermissions.observations
          ? suppliedProjectIndex
          : ''
      const activeDocument = sourcePermissions.draft ? suppliedActiveDocument : null
      const projectMemoryContext = sourcePermissions.projectMemory ? suppliedMemoryContext : ''
      const writingStyle = sourcePermissions.summaries ? suppliedWritingStyle : null
      if (typeof projectIndexContext !== 'string' || projectIndexContext.length > 12000)
        fail('Invalid project source index')

      assertSafeJson(req.body)
      if (typeof projectMemoryContext !== 'string' || projectMemoryContext.length > 12000)
        fail('Invalid project memory context')
      if (
        workflow &&
        (!['chat', 'outline', 'write'].includes(workflow.stage) ||
          (workflow.outline &&
            (typeof workflow.outline.text !== 'string' || workflow.outline.text.length > 30000)))
      )
        fail('Invalid chapter workflow')
      if (writingStyle && JSON.stringify(writingStyle).length > 16000)
        fail('Writing style context is too large', 413)
      const workflowText = chapterWorkflow.instructions(workflow, writingStyle)
      if (
        workflow?.request != null &&
        (typeof workflow.request !== 'string' || workflow.request.length > 60000)
      )
        fail('Invalid original chapter request')
      const extraContext = [projectMemoryContext, projectIndexContext, workflowText]
        .filter(Boolean)
        .join('\n\n')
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
      const resumedRun = req.body.contextContinuation
        ? contextLoop.begin(req, [], { canonRevision: storedBible._revision })
        : null
      const retrievalEnabled = req.body.contextTools === true && stream
      if (stream) {
        setupSSE(res)
        heartbeat = setInterval(() => {
          if (!res.destroyed && !res.writableEnded && !(res.writableLength > 65536))
            res.write(': heartbeat\n\n')
        }, 15000)
        heartbeat.unref()
        if (!resumedRun) await sseWrite(res, { status: 'routing' })
      }
      const bible = sourcePermissions.canon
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
      const routerResult =
        resumedRun?.routerResult ||
        (await classifyIntent(userMessage, mode, messageHistory, latestSnapshot))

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
      // Generate the optional diff only after retrieval is complete, so one
      // author request cannot launch it again on each tool continuation.
      let diffPromise = null
      const startBibleDiff = () => {
        if (commitDetection.action === 'show_modal' && commitDetection.extractedIdea) {
          const recentTurnsForDiff = messageHistory
            .slice(-8)
            .map((m) => ({ role: m.role, content: m.content }))

          return generateBibleDiff(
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
        return null
      }

      // ── 5. Non-streaming path ───────────────────────────────────────────────
      if (!stream) {
        diffPromise = startBibleDiff()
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
          draftOnDemand: sourcePermissions.manuscript,
          analysisContext: includeStoryFacts && !projectContext?.factsStale ? analysisContext : '',
          extraContext,
          workflowStage: workflow?.stage || 'chat',
          workflowOutline: workflow?.outline?.text || ''
        })

        if (commitDetection.action === 'show_modal') {
          messages[messages.length - 1].content +=
            `\n\n[SYSTEM NOTICE: The user has chosen to commit details to the Story Bible. The system is opening the Story Bible Diff modal automatically right now. Acknowledge the commit, briefly list the facts you've extracted from their confirmation (e.g., Leo, age 18, shipwreck survivor), and tell them they can review and approve them in the window below. Do NOT tell them that you cannot edit the bible or that a formal commit step is needed, because the system is opening the modal right now.]`
        }

        const plan = evidencePolicy.evidencePlan(userMessage, req.body)
        const factualInstruction = evidencePolicy.synthesisInstruction(plan, false)
        if (factualInstruction) messages.push({ role: 'system', content: factualInstruction })
        const result =
          commitDetection.action === 'ask_clarification'
            ? { content: buildClarificationMessage(commitDetection.extractedIdea) }
            : await aiService.getChatCompletion(messages, resolvedMode)
        if (workflow?.stage !== 'write' && resolvedMode === 'critique' && hasBibleContent(bible))
          contradictionPromise = checkContradictions(bible, result.content, userMessage).catch(
            (error) => ({
              contradictions: [],
              warnings: [error.message]
            })
          )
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
        let review = []
        const reviewCoverage = chapterWorkflow.evidenceCoverage({
          workflow,
          bible,
          activeDocument,
          messages: [],
          suppliedFacts: !!(storyCrownText || dynamicNeedleText),
          suppliedNarrative: !!narrativeRecapText,
          includeFacts: includeStoryFacts,
          includeNarrative: includeNarrativeSummaries,
          reviewStatus: workflow?.stage === 'write' ? 'pending' : 'not_requested'
        })
        if (workflow?.stage === 'write') {
          try {
            const reviewResult = await chapterWorkflow.reviewDetailed(
              result.content,
              workflow.outline,
              [
                canonPreviewSources(bible),
                { sourceType: 'story_state', sourceId: 'story-crown', text: storyCrownText },
                { sourceType: 'story_state', sourceId: 'story-needle', text: dynamicNeedleText },
                { sourceType: 'chapter_summary', sourceId: 'recap', text: narrativeRecapText },
                {
                  sourceType: 'project_memory',
                  sourceId: 'project-memory',
                  text: projectMemoryContext
                },
                {
                  sourceType: 'attached_manuscript',
                  sourceId: activeDocument?.id || 'attachment',
                  text: activeDocument?.content?.slice(0, 12000) || ''
                },
                {
                  sourceType: 'style',
                  sourceId: 'style-guidance',
                  text: writingStyle?.guidance || ''
                },
                (writingStyle?.examples || []).map((example) => ({
                  ...example,
                  sourceType: 'style_sample'
                }))
              ],
              userMessage
            )
            review = reviewResult.findings
            Object.assign(reviewCoverage, reviewResult, { findings: undefined, usage: undefined })
            reviewCoverage.reviewStatus =
              reviewResult.coverage?.complete === false ||
              reviewResult.rejected.length ||
              reviewResult.outlineCoverage.some((unit) => unit.status === 'uncertain')
                ? 'partial'
                : 'complete'
          } catch {
            reviewCoverage.reviewStatus = 'unavailable'
            reviewCoverage.unavailable.push('Chapter review failed')
            contextWarnings.push('Chapter review could not be completed. The draft is preserved.')
          }
        }
        return res.json({
          content: result.content,
          responseStatus: 'complete',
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
          evidencePlan: plan,
          resolvedMode,
          chapterReview: review,
          reviewCoverage: workflow?.stage === 'write' ? reviewCoverage : null,
          workflowStage: workflow?.stage || 'chat',
          ...(diffPromise ? { diff: await diffPromise } : {})
        })
      }

      // ── 6. Handle clarification action (skip main LLM) ──────────────────────
      if (commitDetection.action === 'ask_clarification') {
        const clarification = buildClarificationMessage(commitDetection.extractedIdea)
        await sseWrite(res, { status: 'streaming' })
        const words = clarification.split(' ')
        for (const word of words) {
          await sseWrite(res, { content: word + ' ' })
          await new Promise((r) => setTimeout(r, 20))
        }
        const needsTitle =
          turnCount === 0 ||
          !req.body.title ||
          req.body.title === 'New Conversation' ||
          req.body.title === 'New Chat'
        const topic = needsTitle ? await extractTopic(clarification, userMessage) : null
        await sseWrite(res, {
          type: 'metadata',
          topic,
          turnCount: turnCount + 1,
          lastActiveAt: Date.now(),
          contradictions: [],
          warnings: routerResult.warnings || []
        })
        await sseWrite(res, { status: 'done' })
        await sseWrite(res, { type: 'completion', responseStatus: 'complete' })
        res.write('data: [DONE]\n\n')
        res.end()
        return
      }

      // ── 7. Build Message Array (Optimized for DeepSeek Prompt Caching) ──────
      await sseWrite(res, { status: 'building_context' })
      if (isReturningSession) {
        const resumeContext = contextBuilder.buildResumeContext(
          bible,
          snapshots,
          sessionMemory,
          pinnedContext
        )
        await sseWrite(res, { type: 'resume_context', resumeContext })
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
        draftOnDemand: sourcePermissions.manuscript,
        analysisContext: includeStoryFacts && !projectContext?.factsStale ? analysisContext : '',
        extraContext,
        retrievalEnabled,
        workflowStage: workflow?.stage || 'chat',
        workflowOutline: workflow?.outline?.text || ''
      })

      if (commitDetection.action === 'show_modal') {
        messages[messages.length - 1].content +=
          `\n\n[SYSTEM NOTICE: The user has chosen to commit details to the Story Bible. The system is opening the Story Bible Diff modal automatically right now. Acknowledge the commit, briefly list the facts you've extracted from their confirmation (e.g., Leo, age 18, shipwreck survivor), and tell them they can review and approve them in the window below. Do NOT tell them that you cannot edit the bible or that a formal commit step is needed, because the system is opening the modal right now.]`
      }

      // ── 8. Run Streaming Creative Response (Pass 2) ─────────────────────────
      await sseWrite(res, { status: 'reasoning' })
      const contextRun = resumedRun || contextLoop.begin(req, messages)
      contextRun.routerResult = routerResult
      contextRun.sourceBible = storedBible
      const factualInstruction = evidencePolicy.synthesisInstruction(contextRun.evidencePlan)
      if (
        factualInstruction &&
        !contextRun.messages.some((message) => message.content === factualInstruction)
      )
        contextRun.messages.push({ role: 'system', content: factualInstruction })
      if (
        contextRun.tools.length &&
        !contextRun.messages[0].content.includes(
          'Use context tools only for missing evidence needed by this request'
        )
      ) {
        contextRun.messages[0].content +=
          '\nUse context tools only for missing evidence needed by this request. Initial context is a small index, not complete memory. Choose the narrowest sources; avoid searching every memory category. Search results are previews: expand only the passage, memory ID or canon path needed to resolve a consequential detail. Batch independent lookups and stop once sufficient evidence is available. At most two lookup rounds are available. Call tools through the API tool_calls field; never print DSML, XML or tool-call markup. Conversation suggestions and outline plans are not established events. Do not claim recall without evidence; ask a focused question if an essential fact remains unknown.'
      } else if (!contextRun.tools.length && contextRun.rounds >= 2) {
        contextRun.messages.push({
          role: 'system',
          content:
            'All context retrieval rounds are complete. Do not call any tools or output tool-call markup. Synthesize your final response directly now based on the above evidence.'
        })
      }
      const streamResponse = await aiService.getChatStream(
        contextRun.messages,
        'chat',
        contextRun.tools.length ? { tools: contextRun.tools, tool_choice: 'auto' } : {}
      )
      let fullContent = ''
      let toolReasoning = ''
      let finishReason = null
      let statusUpdatedToStreaming = false
      const toolCalls = []
      const toolText = new ToolCallStream()
      const emitContent = async (delta) => {
        if (!delta) return
        if (!statusUpdatedToStreaming) {
          await sseWrite(res, { status: 'streaming' })
          statusUpdatedToStreaming = true
        }
        fullContent += delta
        await sseWrite(res, { content: delta })
      }

      for await (const chunk of completedStream(streamResponse, { allowTools: true })) {
        contextLoop.appendToolDeltas(toolCalls, chunk.choices?.[0]?.delta?.tool_calls)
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
          toolReasoning += reasoningDelta
          await sseWrite(res, { reasoning: reasoningDelta })
        }

        await emitContent(toolText.push(chunk.choices?.[0]?.delta?.content || ''))
      }

      const decoded = toolText.finish(toolCalls.some(Boolean))
      await emitContent(decoded.content)
      const calls = toolCalls.some(Boolean) ? toolCalls.filter(Boolean) : decoded.calls
      if (calls.length && contextRun.tools.length > 0 && contextRun.rounds < 2) {
        const checkpoint = contextLoop.pause(contextRun, calls, fullContent, toolReasoning)
        await sseWrite(res, {
          type: 'context_request',
          status: 'retrieving_context',
          resetContent: true,
          ...checkpoint
        })
        res.end()
        return
      }

      // If the model emitted tool calls after the limit was reached, or when tools are disabled:
      if (calls.length || finishReason === 'tool_calls') {
        console.warn(
          `[ChatController] Tool calls (${calls.length}) ignored because lookup limit was reached (rounds: ${contextRun.rounds}).`
        )
        {
          const synthesisMessages = [
            ...contextRun.messages,
            {
              role: 'user',
              content:
                'All context retrieval rounds are complete. Please provide your full response now using the evidence retrieved above. Do not output tool calls or tool markup.'
            }
          ]
          const fallbackStream = await aiService.getChatStream(synthesisMessages, 'chat', {})
          const fallbackText = new ToolCallStream()
          for await (const chunk of completedStream(fallbackStream)) {
            if (chunk.usage) {
              aiService.trackUsage(chunk.usage)
            }
            const delta = fallbackText.push(chunk.choices?.[0]?.delta?.content || '')
            if (delta) {
              await emitContent(delta)
            }
          }
          const decodedFallback = fallbackText.finish(false)
          if (decodedFallback.calls.length) throw streamError('tool_calls')
          await emitContent(decodedFallback.content)
        }
      }
      if (!fullContent.trim()) throw streamError(null)
      diffPromise = startBibleDiff()
      let review = []
      const reviewCoverage = chapterWorkflow.evidenceCoverage({
        workflow,
        bible,
        activeDocument: !retrievalEnabled || !sourcePermissions.manuscript ? activeDocument : null,
        messages: contextRun.messages,
        suppliedFacts: !retrievalEnabled && !!(storyCrownText || dynamicNeedleText),
        suppliedNarrative: !retrievalEnabled && !!narrativeRecapText,
        includeFacts: includeStoryFacts,
        includeNarrative: includeNarrativeSummaries,
        reviewStatus: workflow?.stage === 'write' ? 'pending' : 'not_requested'
      })
      if (workflow?.stage === 'write') {
        await sseWrite(res, { status: 'reviewing_chapter' })
        try {
          const evidence = retrievalEnabled
            ? [
                canonPreviewSources(bible),
                {
                  sourceType: 'attached_manuscript',
                  sourceId: activeDocument?.id || 'attachment',
                  text: !sourcePermissions.manuscript
                    ? activeDocument?.content?.slice(0, 12000) || ''
                    : ''
                },
                {
                  sourceType: 'project_memory',
                  sourceId: 'project-memory',
                  text: projectMemoryContext
                },
                {
                  sourceType: 'style',
                  sourceId: 'style-guidance',
                  text: writingStyle?.guidance || ''
                },
                (writingStyle?.examples || []).map((example) => ({
                  ...example,
                  sourceType: 'style_sample'
                })),
                ...contextRun.messages.filter((m) => m.role === 'tool').map((m) => m.content)
              ]
            : [
                canonPreviewSources(bible),
                { sourceType: 'story_state', sourceId: 'story-crown', text: storyCrownText },
                { sourceType: 'story_state', sourceId: 'story-needle', text: dynamicNeedleText },
                { sourceType: 'chapter_summary', sourceId: 'recap', text: narrativeRecapText },
                {
                  sourceType: 'project_memory',
                  sourceId: 'project-memory',
                  text: projectMemoryContext
                },
                {
                  sourceType: 'attached_manuscript',
                  sourceId: activeDocument?.id || 'attachment',
                  text: activeDocument?.content?.slice(0, 12000) || ''
                },
                {
                  sourceType: 'style',
                  sourceId: 'style-guidance',
                  text: writingStyle?.guidance || ''
                },
                (writingStyle?.examples || []).map((example) => ({
                  ...example,
                  sourceType: 'style_sample'
                })),
                ...contextRun.messages.filter((m) => m.role === 'tool').map((m) => m.content)
              ]
          const reviewResult = await chapterWorkflow.reviewDetailed(
            fullContent,
            workflow.outline,
            evidence,
            userMessage
          )
          review = reviewResult.findings
          Object.assign(reviewCoverage, reviewResult, { findings: undefined, usage: undefined })
          reviewCoverage.reviewStatus =
            reviewResult.coverage?.complete === false ||
            reviewResult.rejected.length ||
            reviewResult.outlineCoverage.some((unit) => unit.status === 'uncertain')
              ? 'partial'
              : 'complete'
        } catch {
          reviewCoverage.reviewStatus = 'unavailable'
          reviewCoverage.unavailable.push('Chapter review failed')
          contextWarnings.push('Chapter review could not be completed. The draft is preserved.')
        }
      }
      if (workflow?.stage !== 'write' && resolvedMode === 'critique' && hasBibleContent(bible))
        contradictionPromise = checkContradictions(bible, fullContent, userMessage).catch(
          (error) => ({
            contradictions: [],
            warnings: [`Continuity check unavailable: ${error.message}`]
          })
        )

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
      if (diff?.error) await sseWrite(res, { type: 'warning', warning: diff.error })
      if (diff && !diff.error && commitDetection.action === 'show_modal') {
        await sseWrite(res, {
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
      await sseWrite(res, {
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
        chapterReview: review,
        evidenceSources: sourceExcerpts(contextRun.messages),
        evidencePlan: contextRun.evidencePlan,
        synthesisEvidence: contextRun.deliveryEvidence,
        reviewCoverage: workflow?.stage === 'write' ? reviewCoverage : null,
        workflowStage: workflow?.stage || 'chat',
        contextCoverage: {
          ...contextCoverage,
          retrievalRounds: contextRun.rounds,
          retrievalCharacters: contextRun.retrievalCharacters,
          storyBrainIncluded: !retrievalEnabled && !!cachedMasterFile,
          manuscriptIncluded:
            (!retrievalEnabled || !sourcePermissions.manuscript) && !!activeDocument,
          manuscriptAvailable: !!activeDocument,
          manuscriptTruncated:
            (!retrievalEnabled || !sourcePermissions.manuscript) &&
            activeDocument?.content?.length > 12000
        }
      })

      // ── 13. Done ────────────────────────────────────────────────────────────
      await sseWrite(res, { type: 'completion', responseStatus: 'complete' })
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
          await sseWrite(res, {
            error: error.status ? error.message : 'Stream error',
            code: error.code,
            responseStatus: error.responseStatus || 'failed'
          })
          res.end()
        } catch (e) {
          void e
        }
      }
    } finally {
      clearInterval(heartbeat)
    }
  }
}

module.exports = new ChatController()
