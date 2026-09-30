'use strict'

const aiService = require('../services/aiService')

// ─── In-Memory Contradiction Log Helpers ──────────────────────────────────────

function appendContradictionsInMemory(logArray, newContradictions, chapterName) {
  const log = Array.isArray(logArray) ? [...logArray] : []
  const entries = newContradictions.map((c) => ({
    chapter: chapterName,
    timestamp: new Date().toISOString(),
    ...c
  }))
  log.push(...entries)
  return log
}

// ─── JSON Cleaning and Repair ──────────────────────────────────────────────────

const { parseModelJson, assertSafeJson, fail } = require('../services/validation')

const {
  scanEntities,
  segmentScenes,
  pullSlices,
  mergeMasterFile,
  updateEntityLedger
} = require('../services/continuityState')

// ─── Prompts ───────────────────────────────────────────────────────────────────

/**
 * Unified static system prompt shared across ALL chapters.
 * DeepSeek caches matching prefixes: keeping this static guarantees near-100% cache hits.
 */
const UNIFIED_CONSISTENCY_SYSTEM_PROMPT = `You are an elite narrative continuity editor, narrative architect, and consistency auditor.
Your job is to read the provided chapter text, extract deep continuity and story structure facts, and rigorously check for contradictions against the established knowledge base AND within the chapter itself.

You must identify:
1. STORY FRAMEWORK & PLOT ARCHITECTURE: Novel premise, themes, active arcs, resolved threads, open mysteries, and planted setups/foreshadowing (Chekhov's guns).
2. NEW & UPDATED ENTITIES: Characters (with importance, motivations, inventory/weapons, physical traits, injuries), locations, lore rules, and key items.
3. TIMELINE EVENTS: Key chronological beats of this chapter with time-of-day, location, participants, and outcomes.
4. ALIAS DISCOVERIES: Any titles, honorifics, nicknames, or role designations used to refer to entities (e.g., "the Commander", "Lord Eadric", "Father", "the old hunter").
5. CONTRADICTIONS: Genuine, undeniable continuity discrepancies between the established facts and this chapter, OR intra-chapter scene-to-scene contradictions within this chapter itself.
6. CHAPTER SUMMARY: A concise 2-4 sentence narrative synopsis of the core dramatic developments of this chapter, with an evocative scene or chapter title.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
VITAL CONTINUITY RULES (READ WITH EXTREME CARE)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

1. INTRA-CHAPTER & INVENTORY / WEAPON RIGOR (CRITICAL):
- Check consistency BOTH across chapters AND WITHIN THE SAME CHAPTER (scene-to-scene).
- WEAPON & INVENTORY STATE: Rigorously track weapon possession, confiscation, and searches.
  * If characters are searched, disarmed, confiscated, or established as unarmed (e.g. at a city gate, security checkpoint, port inspection, or upon arrest), and they subsequently draw, produce, wield, or possess a weapon without an explicit on-page scene showing how they smuggled, retrieved, bought, or received it, YOU MUST FLAG THIS IMMEDIATELY AS A CRITICAL/WARNING CONTRADICTION under "inventory_weapon".
  * If an item, weapon, or tool was lost, spent, sold, or destroyed, it cannot magically reappear in hand without explanation.

2. LIFE STATUS SAFETY GUARD:
- NEVER mark any character as "dead" or "deceased" unless the chapter text EXPLICITLY and UNAMBIGUOUSLY confirms their death (e.g. narrator declares them dead, POV witnesses their lifeless body, or an eyewitness definitively confirms it).
- Disappearance, severe injury, cliffhangers, rumors, fears, or absence from a scene do NOT indicate death. If unconfirmed, status remains "alive", "injured", or "status_unknown".

3. INJURY PERSISTENCE GUARD:
- Injuries and physical impairments persist across chapters until EXPLICITLY healed or treated in the text.
- If a character with an active broken arm swings a two-handed weapon, or a severely poisoned character runs a marathon without treatment, FLAG THIS AS A CONTRADICTION.
- Do NOT clear active injuries simply because a chapter fails to mention them.

4. ALIAS RESOLUTION FIRST:
- Before flagging a name difference as a contradiction or new entity, check if it is an alias, title, or honorific for an established entity.
- Resolved aliases are NOT contradictions.

5. CONTRADICTION DETECTION RIGOR:
Flag genuine continuity violations across these categories:
- INVENTORY & WEAPONS: Disarmed/searched characters wielding weapons; lost/destroyed items reappearing.
- PHYSICAL: Eye color, hair, scars, dominant hand, tattoos, height changing without magical or narrative explanation.
- STATUS & VITALITY: Dead characters acting; ignored severe injuries; impossible physical feats given active conditions.
- TIMELINE & TRAVEL: Impossible travel speeds between distant locations; events occurring in impossible order; time of day jumping backwards.
- WORLD & LORE RULES: Magic/powers bypassing established limits or costs; technology appearing outside established era; lore contradictions.
- RELATIONSHIPS: Characters treating strangers as old friends without meeting, or acting with unearned knowledge.

DO NOT FLAG:
- Intentional character lies, deceit, or sarcasm.
- Genuine character growth or deliberate plot surprises.
- Author stylistic choices or subtle tone variations.
- Silence/Absence (if the knowledge base didn't specify eye color, revealing eye color now is an UPDATE, not a contradiction).

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
OUTPUT FORMAT (STRICT JSON)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Respond ONLY with a valid JSON object matching this exact structure:
{
  "chapter_summary": {
    "title": "Evocative chapter or scene title",
    "summary": "2-4 sentence narrative summary of key plot developments and character choices in this chapter",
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
        "importance": "major/supporting/minor_extra",
        "aliases": ["alias1"],
        "status": "alive/injured/deceased/unknown",
        "death_confirmed": false,
        "death_details": "Exact on-page evidence if deceased; otherwise empty",
        "role_or_faction": "Role, title, or faction affiliation",
        "physical_traits": "Key identifying features (eyes, hair, build, marks)",
        "psychology_and_motivation": "Core desires, fears, internal conflict",
        "inventory_and_weapons": "Current weapons, gear, and items carried or concealed",
        "active_injuries": [
          { "type": "wound/burn/etc", "location": "body part", "severity": "minor/moderate/severe/critical" }
        ]
      }
    },
    "locations": {
      "Location Name": { "description": "Concise visual/spatial details", "status": "intact/ruined/etc" }
    },
    "lore_rules": {
      "Rule Name": { "type": "magic/tech/world", "rule": "Core mechanics or law", "limitation": "Costs or limits" }
    },
    "key_items": {
      "Item Name": { "description": "Significant object", "state": "held by / location" }
    }
  },
  "entity_updates": {
    "characters": {
      "Existing Canonical Name": {
        "status": "alive/injured/deceased/unknown",
        "death_confirmed": false,
        "death_details": "Exact on-page evidence if deceased; otherwise empty",
        "physical_traits": "Any newly revealed or changed traits",
        "inventory_and_weapons": "Updated gear state (e.g. 'unarmed after gate search' or 'armed with dagger')",
        "new_injuries": [
          { "type": "wound/burn/etc", "location": "body part", "severity": "minor/moderate/severe/critical" }
        ],
        "healed_injuries": ["resolved injury type or body part"],
        "role_or_faction": "Updated affiliation if changed"
      }
    },
    "locations": {
      "Location Name": { "status": "updated status if changed", "notes": "..." }
    },
    "key_items": {
      "Item Name": { "state": "new owner, location, or destroyed" }
    },
    "lore_rules": { "Rule Name": { "rule": "explicit revised rule", "limitation": "explicit revised limitation" } }
  },
  "timeline_events": [
    {
      "event_id": "ch_slug_event",
      "time_of_day": "Morning/Afternoon/Night/Unknown",
      "summary": "Concise summary of what occurred",
      "participants": ["Canonical Name"],
      "location": "Location Name"
    }
  ],
  "contradictions": [
    {
      "severity": "critical/warning/note",
      "entity": "Canonical Name or Topic",
      "type": "inventory_weapon/physical/vitality_injury/timeline_travel/world_rule/relationship",
      "established_fact": "Exact quote or established fact from previous knowledge base or earlier in chapter",
      "chapter_evidence": "Direct quote or detail from this chapter showing the conflict",
      "explanation": "Brief explanation of why this breaks continuity",
      "suggested_fix": "Clear, actionable recommendation for the author"
    }
  ]
}

Leave empty objects/arrays for categories with no additions. Be concise, precise, and objective.`

function getChapterAnalysisPrompt(chapterName, chapterContent, relevantSlices, isFirstChapter) {
  const contextText =
    isFirstChapter || !relevantSlices || Object.keys(relevantSlices.characters || {}).length === 0
      ? 'None yet (Opening Chapter — extract foundational entities, story framework, and check internal scene-to-scene continuity)'
      : JSON.stringify(relevantSlices, null, 2)

  return [
    {
      role: 'system',
      content: UNIFIED_CONSISTENCY_SYSTEM_PROMPT
    },
    {
      role: 'user',
      content: `=== ESTABLISHED KNOWLEDGE BASE ===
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

function getReportGenerationPrompt(contradictionsLog, masterFile) {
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
(If none found, clearly state: "✅ No continuity contradictions detected! The manuscript maintains consistent continuity.")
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

async function consolidateOlderChaptersIfNeeded(summaries, aiServiceInstance, force = false) {
  if (!summaries || !Array.isArray(summaries.all_chapters)) return summaries

  if (!Array.isArray(summaries.consolidated_arcs)) summaries.consolidated_arcs = []
  if (!Array.isArray(summaries.recent_chapters)) summaries.recent_chapters = []

  const lastConsolidated = summaries.consolidated_arcs.reduce(
    (max, arc) => Math.max(max, arc.end_chapter || 0),
    0
  )

  const unconsolidated = summaries.all_chapters
    .filter((c) => c.chapter_index + 1 > lastConsolidated)
    .sort((a, b) => a.chapter_index - b.chapter_index)

  // Trigger consolidation when we have at least 6 unconsolidated chapters (moving past a 5-chapter batch),
  // OR if force=true and we have at least 5 unconsolidated chapters.
  const threshold = force ? 5 : 6
  if (unconsolidated.length >= threshold) {
    const batchToConsolidate = unconsolidated.slice(0, 5)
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
              'You are an elite narrative architect. Synthesize the provided 5 individual chapter summaries into a cohesive, evocative, 1-paragraph macro arc synopsis (~100-150 words) and provide a 2-5 word Arc Title capturing the theme/turning point.'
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
          3,
          400,
          { response_format: { type: 'json_object' } }
        )
        const parsed = JSON.parse(comp.content)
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
    return consolidateOlderChaptersIfNeeded(summaries, aiServiceInstance, force)
  }

  // Trailing recent chapters (up to 5)
  summaries.recent_chapters = summaries.all_chapters.slice(-5)
  return summaries
}

// ─── Controller ────────────────────────────────────────────────────────────────

class ConsistencyController {
  async handleExtract(req, res) {
    try {
      const {
        chapterIndex,
        chapterName,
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
      if (typeof rawChapterContent !== 'string' || rawChapterContent.length > 100000)
        fail('Chapter is too long; split it into scenes', 413)
      if (!Number.isInteger(chapterIndex) || chapterIndex < 0) fail('Invalid chapter index')
      const chapterContent = segmentScenes(rawChapterContent)

      const hasMasterFile = inputMasterFile && Object.keys(inputMasterFile).length > 0
      const isFirstChapterFlow = isFirst || !hasMasterFile

      let currentMasterFile = inputMasterFile || {}
      let currentLedger = inputEntityLedger || {}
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

      // ── Step 1: Scan for relevant entity slices ────────────────────────────
      let relevantSlices = {}
      if (!isFirstChapterFlow) {
        const hits = scanEntities(chapterContent, currentLedger)
        relevantSlices = pullSlices(hits, currentMasterFile)
      }

      // ── Step 2: Unified Single-Pass Chapter Analysis ───────────────────────
      // Shares the 100% identical UNIFIED_CONSISTENCY_SYSTEM_PROMPT for prefix cache hitting
      const prompt = getChapterAnalysisPrompt(
        chapterName,
        chapterContent,
        relevantSlices,
        isFirstChapterFlow
      )

      const response = await aiService.getChatCompletion(
        prompt,
        `consistency-ch-${chapterIndex + 1}`,
        3,
        1500,
        { response_format: { type: 'json_object' } }
      )

      const extractedData = parseModelJson(response.content)

      if (
        !extractedData.chapter_summary ||
        typeof extractedData.chapter_summary.summary !== 'string' ||
        !Array.isArray(extractedData.contradictions) ||
        !extractedData.new_entities ||
        !extractedData.entity_updates ||
        !Array.isArray(extractedData.timeline_events)
      )
        fail('Incomplete continuity response', 502)

      // ── Step 3: Fast Deterministic In-Memory Merging (Zero 2nd LLM Call!) ───
      extractedData.timeline_events = extractedData.timeline_events.map((event) => ({
        ...event,
        chapter_index: chapterIndex,
        chapter: chapterName
      }))
      currentMasterFile = mergeMasterFile(currentMasterFile, extractedData)
      currentLedger = updateEntityLedger(currentLedger, extractedData)

      const newContradictions = extractedData.contradictions || []
      if (newContradictions.length > 0) {
        currentContradictionsLog = appendContradictionsInMemory(
          currentContradictionsLog,
          newContradictions,
          chapterName
        )
      }

      // ── Step 4: Process Chapter Summary & Rolling Consolidation ────────────
      const chSum = extractedData.chapter_summary || {}
      const chEvents =
        Array.isArray(chSum.key_events) && chSum.key_events.length > 0
          ? chSum.key_events
          : (extractedData.timeline_events || []).map((e) => e.summary).filter(Boolean)

      const wordCount = rawChapterContent
        ? rawChapterContent.split(/\s+/).filter(Boolean).length
        : 0

      const chEntry = {
        chapter_index: chapterIndex,
        chapter_name: chapterName || `Chapter ${chapterIndex + 1}`,
        title: chSum.title || chapterName || `Chapter ${chapterIndex + 1}`,
        summary: chSum.summary || `Events of ${chapterName || `Chapter ${chapterIndex + 1}`}`,
        key_events: chEvents,
        word_count: wordCount,
        source_hash: require('crypto').createHash('sha256').update(rawChapterContent).digest('hex'),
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
        `[Consistency] Chapter ${chapterIndex + 1} finished in 1 pass. New contradictions: ${newContradictions.length}`
      )

      // ── Step 5: Final Executive Report Generation (Only on Last Chapter) ───
      let reportMarkdown = null
      if (isLast) {
        console.log(`[Consistency] Generating concise final report...`)
        const reportPrompt = getReportGenerationPrompt(currentContradictionsLog, currentMasterFile)
        const reportResponse = await aiService.getChatCompletion(
          reportPrompt,
          'consistency-report-generator'
        )
        reportMarkdown = reportResponse.content
      }

      return res.json({
        result: JSON.stringify(extractedData),
        masterFile: currentMasterFile,
        entityLedger: currentLedger,
        contradictionsLog: currentContradictionsLog,
        chapterSummaries: currentSummaries,
        ...(reportMarkdown && { report: reportMarkdown })
      })
    } catch (error) {
      console.error('[ConsistencyController] Error:', error)
      return res
        .status(error.status || 500)
        .json({ error: error.status ? error.message : 'Failed to process consistency check' })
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
      return res.status(500).json({ error: 'Failed to consolidate chapters: ' + error.message })
    }
  }
}

module.exports = new ConsistencyController()
