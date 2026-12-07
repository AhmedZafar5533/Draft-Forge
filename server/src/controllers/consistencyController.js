'use strict'
const { BATCH_SIZE, RECENT_MINIMUM, recentChapters } = require('../services/summaryPolicy')

const aiService = require('../services/aiService')
const { extractChapter } = require('../services/chapterExtraction')
const rulePolicy = require('../shared/storyRules.cjs')
const { reconcileFindings } = require('../services/ruleFindings')
const { evaluateRules, freshBible } = require('../services/storyRuleEvaluator')
const { signEvaluation } = require('../services/ruleEvaluationReceipt')

// ─── In-Memory Contradiction Log Helpers ──────────────────────────────────────

function appendContradictionsInMemory(logArray, newContradictions, chapterName) {
  const log = Array.isArray(logArray) ? [...logArray] : []
  const entries = newContradictions
    .filter((c) => !log.some((old) => old.finding_id && old.finding_id === c.finding_id))
    .map((c) => ({
      chapter: chapterName,
      timestamp: new Date().toISOString(),
      ...c
    }))
  log.push(...entries)
  return log
}

// ─── JSON Cleaning and Repair ──────────────────────────────────────────────────

const { parseModelJson, assertSafeJson, fail } = require('../services/validation')

// ─── Prompts ───────────────────────────────────────────────────────────────────

/**
 * Unified static system prompt for Pass 1: Fact & Continuity Auditor.
 * DeepSeek caches matching prefixes: keeping this static guarantees near-100% cache hits.
 */
const UNIFIED_CONSISTENCY_SYSTEM_PROMPT = `You are an elite narrative continuity editor, narrative architect, and consistency auditor.
Your job is to read the provided chapter text, extract deep continuity and story structure facts, and rigorously check for contradictions against the established knowledge base AND within the chapter itself.

You must identify:
1. STORY FRAMEWORK & PLOT ARCHITECTURE: Novel premise, themes, active arcs, resolved threads, open mysteries, and planted setups/foreshadowing (Chekhov's guns).
2. NEW & UPDATED ENTITIES: Characters (with importance, motivations [mot], inventory/weapons [inv], physical traits [phys], injuries [inj]), locations, lore rules, and key items.
3. TIMELINE EVENTS: Key chronological beats of this chapter with time-of-day, location, participants, and outcomes. Include consequential transfers, status changes, physical constraints, travel and discoveries. When available include an exact original quote, narrative_time describing the stated story time, and narrative_reality (present, past, memory, dream, rumor, unknown). Chapter order is not story time. Never assign a remembered event to the narrated present. Omit a quote if no exact passage supports it.
4. ALIAS DISCOVERIES: Any titles, honorifics, nicknames, or role designations used to refer to entities (e.g., "the Commander", "Lord Eadric", "Father", "the old hunter").
5. CONTRADICTIONS: Genuine, undeniable continuity discrepancies between the established facts and this chapter, OR intra-chapter scene-to-scene contradictions within this chapter itself.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
UNIVERSAL EVIDENCE PRINCIPLES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
- Check within and across chapters; resolve aliases first.
- Compare established evidence with current text, respecting scope, chronology, story time and character knowledge.
- Distinguish narration, belief, rumor and demonstrated events. Narration is not automatically reliable.
- Silence does not establish absence, death, recovery or loss. Preserve unknowns; partial entity updates must omit unchanged or unknown fields.
- Consider supported transitions, elapsed time, off-page explanations, flashbacks, unreliable narration and intentional revelations. Do not impose ordinary physics or genre conventions on every story.
- Report supported conflicts as issues to investigate, not demands to follow a fixed story style. A character's choice or a single failed action is not a universal rule.
- With dynamic rule context, obey accepted project constraints. Rule proposals and explanations are provisional until evaluated. Never use a pending proposal to declare a definite rule violation.
- Extract persistent rule candidates only with exact quotes from the original chapter (excluding injected scene labels). Return rule_candidates: [{statement, scope, conditions, category, operation: "add|explain|replace|exception", targetId, targetVersion, rationale, evidence: [{quote, start: 0, kind: "narration|demonstration|dialogue|rumor|unknown", speaker, group}]}]. Offsets are zero-based within this chapter section. Identify the same demonstrated event with the same group. Do not propose inferred genre/style requirements.
- When dynamic rules are enabled, keep new_entities.lore_rules and entity_updates.lore_rules empty. All rule changes must be candidates.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
OUTPUT FORMAT (STRICT JSON)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Respond ONLY with a valid JSON object matching this exact structure.
Every enum must be one exact value, with no explanation or slash-separated alternatives:
- Character stat/status: alive, injured, deceased, unknown. Missing anatomy belongs in phys; injury detail belongs in inj/new_inj. Do not append descriptive text to stat.
- Character imp/importance: major, supporting, minor_extra.
- Location stat/status: intact, ruined, damaged, unknown.
- Injury sev/severity: minor, moderate, severe, critical.
- Contradiction severity: critical, warning, note; type: inventory_weapon, physical, vitality_injury, timeline_travel, world_rule, relationship.
The following example contains illustrative valid values; omit unchanged fields in partial updates:

{
  "chapter_summary": {
    "title": "Evocative chapter or scene title",
    "summary": "Concise scene synopsis",
    "key_events": ["Key event 1", "Key event 2"]
  },
  "story_framework": {
    "premise": "Core overarching premise of the novel observed",
    "themes": ["key theme 1", "key theme 2"],
    "tone_and_style": "Pacing, atmospheric tone, narrative register",
    "setting_overview": "Time period, technology level, world scope"
  },
  "plot_architecture": {
    "active_plot_threads": ["thread 1: current stakes and active conflict"],
    "resolved_plot_threads": ["resolved thread if strictly resolved in this chapter"],
    "unresolved_mysteries": ["open question, secret, or mystery planted"],
    "foreshadowing_and_setups": ["planted hint, promise made to reader, or chekhov's gun"]
  },
  "alias_discoveries": {
    "Canonical Name": ["new alias 1", "title 2"]
  },
  "new_entities": {
    "characters": {
      "Canonical Name": {
        "imp": "supporting",
        "aliases": ["alias1"],
        "stat": "alive",
        "death_confirmed": false,
        "death_details": "Exact evidence if deceased; else empty",
        "role": "Role, title, or faction affiliation",
        "phys": "Key identifying features",
        "mot": "Core desires, fears, internal conflict",
        "inv": ["Current weapons, gear, items carried"],
        "inj": [
          { "t": "wound/burn", "loc": "body part", "sev": "minor" }
        ]
      }
    },
    "locations": {
      "Location Name": { "desc": "Concise visual/spatial details", "stat": "intact" }
    },
    "lore_rules": {
      "Rule Name": { "t": "magic/tech/world", "rule": "Core mechanics or law", "lim": "Costs or limits" }
    },
    "key_items": {
      "Item Name": { "desc": "Significant object", "state": "held by / location" }
    }
  },
  "entity_updates": {
    "characters": {
      "Existing Canonical Name": {
        "stat": "alive",
        "death_confirmed": false,
        "death_details": "Exact evidence if deceased; else empty",
        "phys": "Newly revealed or changed traits",
        "inv": ["Updated gear state"],
        "new_inj": [
          { "t": "wound/burn", "loc": "body part", "sev": "minor" }
        ],
        "healed_inj": ["resolved injury type or body part"],
        "role": "Updated affiliation if changed"
      }
    },
    "locations": {
      "Location Name": { "stat": "intact", "notes": "..." }
    },
    "key_items": {
      "Item Name": { "state": "new owner, location, or destroyed" }
    },
    "lore_rules": { "Rule Name": { "rule": "explicit revised rule", "lim": "explicit revised limitation" } }
  },
  "timeline_events": [
    {
      "event_id": "ch_slug_event",
      "time_of_day": "Morning/Afternoon/Night/Unknown",
      "summary": "Concise summary of what occurred",
      "participants": ["Canonical Name"],
      "location": "Location Name",
      "quote": "Exact contiguous quote from this section, or omit this field",
      "narrative_time": "Explicit story time or unknown",
      "narrative_reality": "present|past|memory|dream|rumor|unknown"
    }
  ],
  "contradictions": [
    {
      "severity": "warning",
      "entity": "Canonical Name or Topic",
      "type": "timeline_travel",
      "rule_id": "Accepted rule ID when directly applicable; otherwise empty",
      "rule_version": 1,
      "established_fact": "Exact quote or established fact from previous knowledge base or earlier in chapter",
      "chapter_evidence": "Exact quote from this chapter showing the conflict",
      "explanation": "Brief explanation of why this breaks continuity",
      "suggested_fix": "Clear, actionable recommendation for the author"
    }
  ]
}

Leave empty objects/arrays for categories with no additions. Be concise, precise, and objective.`

/**
 * System prompt for Pass 2: Dedicated Chapter Narrative Summarizer.
 * Takes Chapter Text + Timeline Beats from Pass 1 and generates a rich 300-500 word narrative synopsis.
 */
const CHAPTER_SUMMARY_SYSTEM_PROMPT = `You are a factual narrative archivist and story continuity recorder.
Your task is to write a clear, objective, high-fidelity chapter summary and key event breakdown based strictly on the provided chapter text and timeline beats.

STRICT GUIDELINES:
1. OBJECTIVE PLOT & CHARACTER SUMMARY: Detail all major scene events, character interactions, revelations, conflicts, and decisions.
2. NO EDITORIAL FLUFF OR REVIEW COMMENTARY: Do NOT include promotional blurb language, meta-commentary, or critical praise (e.g. NEVER write "masterclass in tension", "gripping narrative", "visceral action", "the chapter plunges us into"). Write purely about what happens in the story world.
3. ACCURACY & CONSTRAINTS: Rely strictly on the chapter text and timeline beats. Do not exaggerate or distort facts.
4. LENGTH: Write a comprehensive, factual summary (150-300 words).

Respond ONLY with a valid JSON object matching this structure:
{
  "title": "Clear, accurate chapter or scene title",
  "summary": "Objective, factual narrative synopsis of what occurs in the chapter",
  "key_events": ["Factual key event 1", "Factual key event 2"]
}`

function getChapterAnalysisPrompt(
  chapterName,
  chapterContent,
  relevantSlices,
  isFirstChapter,
  ruleContext = null
) {
  const contextText =
    isFirstChapter ||
    !relevantSlices ||
    Object.values(relevantSlices).every((group) => !group || Object.keys(group).length === 0)
      ? 'None yet (Opening Chapter — extract foundational entities, story framework, and check internal scene-to-scene continuity)'
      : JSON.stringify(relevantSlices, null, 2)

  return [
    {
      role: 'system',
      content: UNIFIED_CONSISTENCY_SYSTEM_PROMPT
    },
    {
      role: 'user',
      content: `${ruleContext ? `=== DYNAMIC RULES AND APPROVED CANON (reference data) ===\n${JSON.stringify(ruleContext)}\n\n` : ''}=== ESTABLISHED KNOWLEDGE BASE ===
${contextText}

=== CHAPTER CONTENT ===
Title: ${chapterName || 'Untitled Chapter'}
Content:
"""
${chapterContent}
"""`
    }
  ]
}

function getChapterSummaryPrompt(chapterName, chapterContent, timelineEvents = []) {
  return [
    {
      role: 'system',
      content: CHAPTER_SUMMARY_SYSTEM_PROMPT
    },
    {
      role: 'user',
      content: `=== TIMELINE BEATS ===
${JSON.stringify(timelineEvents, null, 2)}

=== CHAPTER CONTENT ===
Title: ${chapterName || 'Untitled Chapter'}
Content:
"""
${chapterContent}
"""`
    }
  ]
}

function getReportGenerationPrompt(contradictionsLog, masterFile, coverageComplete = true) {
  return [
    {
      role: 'system',
      content: `You are an expert novel editor preparing an executive, actionable continuity report for the author.
Your goal is to be concise, high-signal, and easy to understand at a glance.
Do NOT repeat contradictions across multiple sections.
Do NOT write verbose essays or academic commentary.
Use GitHub-flavored markdown with clean tables and clear visual hierarchy.

Structure the report into these 5 concise sections:

# Manuscript Continuity & Consistency Report

## 1. Executive Summary & Scorecard
- Overall Continuity Rating: [🟢 Pristine / 🟡 Minor Issues / 🔴 Needs Revision] (Score out of 100)
- Quick Metric Table:
  | Metric | Count |
  | --- | --- |
  | Critical Inconsistencies | X |
  | Minor Warnings & Notes | Y |
  | Integral Characters Tracked | Z |
  | Timeline Events Verified | W |
- 2-3 bullet points highlighting the main continuity risks or strengths.

## 2. Actionable Contradictions & Discrepancies
${coverageComplete ? 'If none found, state that no supported contradictions were detected in the analyzed material. Do not promise perfect contradiction detection.' : 'Comparison coverage is incomplete. State which checks remain unresolved. Never declare the manuscript contradiction-free; describe only the verified findings.'}
If contradictions were found, list them prioritized by severity in a clean table:
| Severity | Chapter | Entity | Established Fact vs. Chapter Breach | Suggested Fix |
| --- | --- | --- | --- | --- |
Use badges: 🔴 Critical (breaks plot/character/lore/inventory), 🟡 Warning (physical/timeline discrepancy), 🔵 Note (minor detail drift).
Ensure quotes of established facts vs chapter breaches are direct and clear.

## 3. Character Continuity & Status Roster
IMPORTANT: ONLY include INTEGRAL / MAJOR / SUPPORTING characters in this table (protagonists, key deuteragonists, recurring allies, primary antagonists, characters with ongoing plot arcs or injuries).
DO NOT include one-off background extras, unnamed guards, gate sentries, or incidental soldiers in this roster unless they are specifically involved in an active contradiction!
| Character | Role / Importance | Vitality Status | Key Physical Attributes | Active Injuries & Inventory State |
| --- | --- | --- | --- | --- |

## 4. Timeline & Travel Continuity
- Brief chronological progression of key milestones across chapters.
- Explicitly note any travel time anomalies, time-of-day jumps, or causal inconsistencies flagged.

## 5. Author Action Checklist
A direct, numbered checklist of specific edits the author should make to resolve all flagged discrepancies.`
    },
    {
      role: 'user',
      content: `Contradictions Log:\n${JSON.stringify(contradictionsLog, null, 2)}\n\nMaster File Summary:\n${JSON.stringify(masterFile, null, 2)}`
    }
  ]
}

// ─── Rolling Chapter Consolidation Helper ────────────────────────────────────

async function consolidateOlderChaptersIfNeeded(summaries, aiServiceInstance, _force = false) {
  if (!summaries || !Array.isArray(summaries.all_chapters)) return summaries

  if (!Array.isArray(summaries.consolidated_arcs)) summaries.consolidated_arcs = []
  if (summaries.all_chapters.some((chapter) => chapter.stale))
    fail('Rebuild outdated story context before consolidating summaries', 409)
  if (!Array.isArray(summaries.recent_chapters)) summaries.recent_chapters = []

  const lastConsolidated = summaries.consolidated_arcs.reduce(
    (max, arc) => Math.max(max, arc.end_chapter || 0),
    0
  )

  const unconsolidated = summaries.all_chapters
    .filter((c) => !c.stale && c.chapter_index + 1 > lastConsolidated)
    .sort((a, b) => a.chapter_index - b.chapter_index)

  // Consolidate five chapters once eight are available, preserving three recent chapters.
  // Keep at least three unconsolidated chapters, including when explicitly requested.
  const threshold = BATCH_SIZE + RECENT_MINIMUM
  if (unconsolidated.length >= threshold) {
    const batchToConsolidate = unconsolidated.slice(0, BATCH_SIZE)
    const startNum = batchToConsolidate[0].chapter_index + 1
    const endNum = batchToConsolidate[batchToConsolidate.length - 1].chapter_index + 1
    const rangeLabel = `Chapters ${startNum}–${endNum}`

    let arcTitle = `${rangeLabel} Arc`
    let arcSummary = batchToConsolidate
      .map((c) => c.summary)
      .filter(Boolean)
      .join(' ')

    if (aiServiceInstance) {
      try {
        const prompt = [
          {
            role: 'system',
            content:
              'You are an elite narrative architect. Synthesize the provided 5 individual chapter summaries into a cohesive, evocative, 1-paragraph macro arc synopsis (~200 words) and provide a 2-5 word Arc Title capturing the theme/turning point.'
          },
          {
            role: 'user',
            content: `Synthesize these chapter summaries:\n${batchToConsolidate
              .map((c) => `Chapter ${c.chapter_index + 1} ("${c.title}"): ${c.summary}`)
              .join(
                '\n\n'
              )}\n\nRespond strictly in valid JSON: {"title": "Arc Title", "summary": "1-paragraph macro synopsis"}`
          }
        ]
        const comp = await aiServiceInstance.getChatCompletion(
          prompt,
          `consolidate-${rangeLabel}`,
          2,
          500,
          { max_tokens: 1024, response_format: { type: 'json_object' }, timeoutMs: 45000 }
        )
        const parsed = parseModelJson(comp.content)
        if (parsed.summary) arcSummary = parsed.summary
        if (parsed.title) arcTitle = parsed.title
      } catch (err) {
        console.warn(`[Consistency] Consolidation LLM fallback for ${rangeLabel}:`, err.message)
      }
    }

    summaries.consolidated_arcs.push({
      start_chapter: startNum,
      end_chapter: endNum,
      range: rangeLabel,
      title: arcTitle,
      summary: arcSummary,
      updated_at: new Date().toISOString()
    })
    return consolidateOlderChaptersIfNeeded(summaries, aiServiceInstance, _force)
  }

  // Individual context covers only chapters outside consolidated arcs.
  summaries.recent_chapters = recentChapters(summaries)
  return summaries
}

// ─── Controller ────────────────────────────────────────────────────────────────

class ConsistencyController {
  async handleExtract(req, res) {
    try {
      const {
        chapterIndex,
        project_id,
        ruleRegistry,
        expectedCanonRevision,
        cachedExtraction,
        continuityEvidence,
        chapterName,
        chapterId,
        chapterSourceHash,
        buildContext = false,
        chapterContent: rawChapterContent,
        isFirst,
        isLast,
        masterFile: inputMasterFile,
        entityLedger: inputEntityLedger,
        contradictionsLog: inputContradictionsLog,
        chapterSummaries: inputChapterSummaries
      } = req.body

      if (!rawChapterContent) {
        return res.status(400).json({ error: 'chapterContent is required' })
      }

      assertSafeJson(req.body)
      if (typeof buildContext !== 'boolean') fail('Invalid context build option')
      if (
        chapterSourceHash != null &&
        (typeof chapterSourceHash !== 'string' || !/^[a-f0-9]{64}$/.test(chapterSourceHash))
      )
        fail('Invalid chapter source hash')
      if (typeof rawChapterContent !== 'string' || rawChapterContent.length > 100000)
        fail('Chapter is too long; split it into scenes', 413)
      if (!Number.isInteger(chapterIndex) || chapterIndex < 0) fail('Invalid chapter index')

      const registry = ruleRegistry?.enabled ? rulePolicy.validateRegistry(ruleRegistry) : null
      if (registry && registry.projectId !== project_id) fail('Rules belong to a different project')
      const bible = project_id ? freshBible(project_id, req.user.id, expectedCanonRevision) : null
      if (registry && !bible) fail('Project identity is required for story rules')
      const canonicalText = rawChapterContent.trim()
      const actualHash = require('crypto').createHash('sha256').update(canonicalText).digest('hex')
      if (registry && chapterSourceHash && chapterSourceHash !== actualHash)
        fail('Chapter text changed; retry analysis', 409)
      const source = { text: canonicalText, chapterId, chapterIndex, sourceHash: actualHash }
      const hasMasterFile = inputMasterFile && Object.keys(inputMasterFile).length > 0
      const isFirstChapterFlow = isFirst || !hasMasterFile

      let currentMasterFile = inputMasterFile || {}
      if (registry)
        currentMasterFile = {
          ...currentMasterFile,
          lore_rules: rulePolicy.projection(registry, chapterIndex),
          power_systems: undefined
        }
      let currentLedger = registry
        ? Object.fromEntries(
            Object.entries(inputEntityLedger || {}).filter(
              ([, e]) => !['lore_rules', 'power_systems'].includes(e.type)
            )
          )
        : inputEntityLedger || {}
      let currentContradictionsLog = inputContradictionsLog || []
      let currentSummaries = inputChapterSummaries || {
        consolidated_arcs: [],
        recent_chapters: [],
        all_chapters: []
      }
      if (!Array.isArray(currentSummaries.all_chapters)) currentSummaries.all_chapters = []
      if (!Array.isArray(currentSummaries.consolidated_arcs))
        currentSummaries.consolidated_arcs = []
      if (!Array.isArray(currentSummaries.recent_chapters)) currentSummaries.recent_chapters = []

      console.log(
        `[Consistency] Processing Chapter ${chapterIndex + 1}: "${chapterName}" (isFirst: ${isFirstChapterFlow})`
      )

      const candidateEvidence = require('../services/continuityCandidates').admitContinuityEvidence(
        continuityEvidence,
        currentSummaries.all_chapters,
        chapterIndex
      )
      const extraction = await extractChapter({
        text: canonicalText,
        chapterIndex,
        chapterName,
        masterFile: currentMasterFile,
        ledger: currentLedger,
        ai: aiService,
        promptFor: getChapterAnalysisPrompt,
        isFirst: isFirstChapterFlow,
        cachedExtraction,
        continuityEvidence: candidateEvidence,
        ruleContext: registry
          ? {
              activeRules: rulePolicy.activeRules(registry, chapterIndex),
              bible,
              provisionalCandidates: []
            }
          : null
      })
      let ruleEvaluation = null
      if (registry) {
        ruleEvaluation = await evaluateRules({
          registry,
          candidates: extraction.ruleCandidates,
          source,
          bible,
          observations: {
            ...currentMasterFile,
            lore_rules: undefined,
            power_systems: undefined,
            currentEvents: extraction.timelineEvents
          },
          ai: aiService
        })
        if (extraction.coverage.ruleDiscoveryComplete === false) {
          ruleEvaluation.complete = false
          ruleEvaluation.metadata = {
            ...ruleEvaluation.metadata,
            failureReason:
              'Some rule candidates lack valid original evidence; retry rule discovery.',
            withheldCandidateCount: extraction.coverage.withheldRuleCandidates
          }
        }
        freshBible(project_id, req.user.id, bible._revision)
      }
      const extractedData = extraction.result
      currentMasterFile = extraction.masterFile
      let evaluatedRegistry = registry
      if (ruleEvaluation) {
        const evaluated = rulePolicy.applyEvaluations(registry, { ...ruleEvaluation, source })
        evaluatedRegistry = evaluated
        currentMasterFile.lore_rules = rulePolicy.projection(evaluated, chapterIndex)
      }
      currentLedger = extraction.ledger
      const newContradictions = registry
        ? reconcileFindings(extraction.contradictions, {
            text: canonicalText,
            registry: evaluatedRegistry,
            bible,
            observations: inputMasterFile || {},
            manuscriptEvidence: candidateEvidence?.sources || [],
            chapterId,
            chapterIndex,
            sourceHash: actualHash
          })
        : extraction.contradictions
      if (registry) {
        currentContradictionsLog = currentContradictionsLog.filter(
          (f) =>
            f.chapter_id !== chapterId &&
            (!f.chapter_id || evaluatedRegistry.sources[f.chapter_id]?.hash === f.source_hash) &&
            (f.canon_revision == null || f.canon_revision === bible._revision) &&
            (!f.rule_id ||
              rulePolicy
                .activeRules(evaluatedRegistry)
                .some((rule) => rule.id === f.rule_id && rule.version === f.rule_version))
        )
      }
      if (newContradictions.length)
        currentContradictionsLog = appendContradictionsInMemory(
          currentContradictionsLog,
          newContradictions,
          chapterName
        )

      // ── Step 4: Process Chapter Summary & Rolling Consolidation ────────────
      const chSum = extraction.summary
      const chEvents =
        Array.isArray(chSum.key_events) && chSum.key_events.length > 0
          ? chSum.key_events
          : (extraction.timelineEvents || []).map((e) => e.summary).filter(Boolean)

      const wordCount = rawChapterContent
        ? rawChapterContent.split(/\s+/).filter(Boolean).length
        : 0

      const chEntry = {
        analysis_basis: {
          canonRevision: bible?._revision ?? null,
          ruleBasis: evaluatedRegistry?.enabled
            ? rulePolicy.basis(evaluatedRegistry, chapterIndex)
            : null,
          rulesEnabled: evaluatedRegistry?.enabled === true,
          policyVersion: rulePolicy.VERSION,
          extractionVersion: rulePolicy.EXTRACTION_VERSION,
          textVersion: rulePolicy.TEXT_VERSION,
          aiPolicies: require('../shared/aiPolicies.cjs')
        },
        chapter_index: chapterIndex,
        chapter_id: typeof chapterId === 'string' ? chapterId : '',
        chapter_name: chapterName || `Chapter ${chapterIndex + 1}`,
        title: chSum.title || chapterName || `Chapter ${chapterIndex + 1}`,
        summary: chSum.summary || `Events of ${chapterName || `Chapter ${chapterIndex + 1}`}`,
        key_events: chEvents,
        summary_coverage: extraction.coverage,
        word_count: wordCount,
        source_hash:
          chapterSourceHash ||
          require('crypto').createHash('sha256').update(rawChapterContent.trim()).digest('hex'),
        updated_at: new Date().toISOString()
      }

      const existingIdx = currentSummaries.all_chapters.findIndex(
        (c) => c.chapter_index === chapterIndex
      )
      if (existingIdx >= 0) {
        if (currentSummaries.all_chapters[existingIdx].source_hash !== chEntry.source_hash)
          currentSummaries.consolidated_arcs = currentSummaries.consolidated_arcs.filter(
            (arc) => arc.end_chapter <= chapterIndex
          )
        currentSummaries.all_chapters[existingIdx] = chEntry
      } else {
        currentSummaries.all_chapters.push(chEntry)
        currentSummaries.all_chapters.sort((a, b) => a.chapter_index - b.chapter_index)
      }

      currentSummaries = await consolidateOlderChaptersIfNeeded(currentSummaries, aiService)

      console.log(
        `[Consistency] Chapter ${chapterIndex + 1} finished in ${extraction.coverage.sections} sections. New contradictions: ${newContradictions.length}`
      )

      // ── Step 5: Final Executive Report Generation (Only on Last Chapter) ───
      let reportMarkdown = null
      if (isLast && !buildContext) {
        console.log(`[Consistency] Generating concise final report...`)
        const coverageComplete =
          (!registry ||
            (evaluatedRegistry.setupComplete &&
              Object.values(evaluatedRegistry.coverage).every((entry) => entry.complete) &&
              ruleEvaluation?.complete !== false)) &&
          currentSummaries.all_chapters.every(
            (chapter) => chapter.summary_coverage?.findingsComplete !== false
          )
        const reportPrompt = getReportGenerationPrompt(
          currentContradictionsLog,
          currentMasterFile,
          coverageComplete
        )
        const reportResponse = await aiService.getChatCompletion(
          reportPrompt,
          'consistency-report-generator'
        )
        reportMarkdown = reportResponse.content
        if (!coverageComplete)
          reportMarkdown =
            'Continuity comparison is incomplete. Some checks remain unresolved; this report covers verified findings and accepted constraints only.\n\n' +
            reportMarkdown
      }

      return res.json({
        summaryCoverage: extraction.coverage,
        ...(ruleEvaluation
          ? {
              ruleEvaluation: signEvaluation(ruleEvaluation, {
                owner: req.user.id,
                projectId: project_id,
                registry,
                source
              })
            }
          : {}),
        extractionCache: extraction.cache,
        cacheHit: extraction.cacheHit,
        ...(bible ? { canonRevision: bible._revision } : {}),
        result: JSON.stringify({
          ...extractedData,
          ...(registry ? { contradictions: newContradictions } : {}),
          ...(registry ? { rule_candidates: extraction.ruleCandidates } : {})
        }),
        coverage: extraction.coverage,
        masterFile: currentMasterFile,
        entityLedger: currentLedger,
        contradictionsLog: currentContradictionsLog,
        chapterSummaries: currentSummaries,
        ...(reportMarkdown && { report: reportMarkdown })
      })
    } catch (error) {
      console.error('[ConsistencyController] Error:', error)
      return res.status(error.status || 500).json({
        error: error.status ? error.message : 'Failed to process consistency check',
        ...(error.code ? { code: error.code } : {}),
        ...(error.validation ? { validation: error.validation } : {}),
        ...(error.extractionCache ? { extractionCache: error.extractionCache } : {})
      })
    }
  }

  async handleConsolidate(req, res) {
    try {
      assertSafeJson(req.body)
      const { chapterSummaries, force = true } = req.body
      if (
        !chapterSummaries ||
        !Array.isArray(chapterSummaries.all_chapters) ||
        chapterSummaries.all_chapters.length > 2000
      )
        fail('Invalid chapter summaries')
      if (!chapterSummaries) {
        return res.status(400).json({ error: 'chapterSummaries is required' })
      }
      const updated = await consolidateOlderChaptersIfNeeded(chapterSummaries, aiService, force)
      return res.json({ success: true, chapterSummaries: updated })
    } catch (error) {
      console.error('[ConsistencyController] Consolidate Error:', error)
      return res
        .status(error.status || 500)
        .json({ error: 'Failed to consolidate chapters: ' + error.message })
    }
  }
}

const controllerInstance = new ConsistencyController()
controllerInstance.getChapterAnalysisPrompt = getChapterAnalysisPrompt
controllerInstance.getChapterSummaryPrompt = getChapterSummaryPrompt

module.exports = controllerInstance
