'use strict'

const fs = require('fs')
const path = require('path')
const aiService = require('../services/aiService')

// ─── File Utilities ────────────────────────────────────────────────────────────

function writeJsonAtomic(filePath, data) {
  const dir = path.dirname(filePath)
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }
  const tempPath = filePath + '.tmp'
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf-8')
  fs.renameSync(tempPath, filePath)
}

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

function cleanJsonString(str) {
  let cleaned = str.trim()
  if (cleaned.charCodeAt(0) === 0xfeff) cleaned = cleaned.slice(1)
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*\n?/i, '').replace(/\n?```\s*$/i, '')
  }
  cleaned = cleaned.replace(/,(?=\s*[\}\]])/g, '')
  return cleaned.trim()
}

function repairTruncatedJson(str) {
  let cleaned = str.trim()
  cleaned = cleaned.replace(/,(?=\s*[\}\]])/g, '')

  let inString = false
  let escape = false
  const stack = []

  for (let i = 0; i < cleaned.length; i++) {
    const char = cleaned[i]
    if (escape) { escape = false; continue }
    if (char === '\\') { escape = true; continue }
    if (char === '"') { inString = !inString; continue }
    if (!inString) {
      if (char === '{' || char === '[') stack.push(char)
      else if (char === '}' && stack[stack.length - 1] === '{') stack.pop()
      else if (char === ']' && stack[stack.length - 1] === '[') stack.pop()
    }
  }

  if (inString) cleaned += '"'
  cleaned = cleaned.replace(/,\s*$/, '').replace(/:\s*$/, '')

  while (stack.length > 0) {
    const last = stack.pop()
    cleaned = cleaned.replace(/,\s*$/, '')
    cleaned += last === '{' ? '}' : ']'
  }

  return cleaned
}

function safeParseJson(str, fallback = {}) {
  const cleaned = cleanJsonString(str)
  try {
    return JSON.parse(cleaned)
  } catch (e) {
    console.warn('[Consistency] Standard JSON parse failed, attempting auto-repair...', e.message)
    try {
      return JSON.parse(repairTruncatedJson(cleaned))
    } catch (repairError) {
      console.error('[Consistency] Auto-repair also failed:', repairError.message)
      try {
        const compact = cleaned.replace(/\s+/g, ' ').trim()
        return JSON.parse(repairTruncatedJson(compact))
      } catch (finalError) {
        console.error('[Consistency] All JSON repair attempts failed.')
        return fallback
      }
    }
  }
}

// ─── Entity Scanning ───────────────────────────────────────────────────────────

function escapeRegExp(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function scanEntities(chapterText, entityLedger) {
  const hits = new Set()
  const lowerText = chapterText.toLowerCase()

  for (const [name, info] of Object.entries(entityLedger)) {
    const regex = new RegExp(`\\b${escapeRegExp(name)}\\b`, 'i')
    if (regex.test(lowerText)) hits.add(info.canonical)
    if (info.aliases && Array.isArray(info.aliases)) {
      for (const alias of info.aliases) {
        const aliasRegex = new RegExp(`\\b${escapeRegExp(alias)}\\b`, 'i')
        if (aliasRegex.test(lowerText)) hits.add(info.canonical)
      }
    }
  }
  return Array.from(hits)
}

function segmentScenes(chapterText) {
  if (!chapterText || typeof chapterText !== 'string') return chapterText

  // Common scene break patterns: ***, * * *, ---, - - -, ###, ~~~, or multi-newlines with divider symbols
  const sceneBreakRegex = /(?:\r?\n\s*){2,}(?:(?:\*\s*){3,}|(?:-\s*){3,}|(?:#\s*){3,}|~{3,}|_{3,})(?:\s*\r?\n){1,}/g

  if (sceneBreakRegex.test(chapterText)) {
    let sceneIndex = 1
    const segmented = chapterText.replace(sceneBreakRegex, () => {
      sceneIndex += 1
      return `\n\n[SCENE ${sceneIndex}]\n\n`
    })
    return `[SCENE 1]\n\n${segmented}`
  }

  return chapterText
}

function pullSlices(hits, masterFile) {
  const slices = {
    characters: {},
    locations: {},
    lore_rules: {},
    key_items: {},
    recent_timeline: []
  }

  if (!masterFile || typeof masterFile !== 'object') return slices

  // Pull only the entities that actually matched this chapter's text
  for (const canonical of hits) {
    if (masterFile.characters && masterFile.characters[canonical]) {
      slices.characters[canonical] = masterFile.characters[canonical]
    }
    if (masterFile.locations && masterFile.locations[canonical]) {
      slices.locations[canonical] = masterFile.locations[canonical]
    }
    if (masterFile.locations_settings && masterFile.locations_settings[canonical]) {
      slices.locations[canonical] = masterFile.locations_settings[canonical]
    }
    if (masterFile.lore_rules && masterFile.lore_rules[canonical]) {
      slices.lore_rules[canonical] = masterFile.lore_rules[canonical]
    }
    if (masterFile.power_systems && masterFile.power_systems[canonical]) {
      slices.lore_rules[canonical] = masterFile.power_systems[canonical]
    }
    if (masterFile.key_items && masterFile.key_items[canonical]) {
      slices.key_items[canonical] = masterFile.key_items[canonical]
    }
    if (masterFile.key_objects_items && masterFile.key_objects_items[canonical]) {
      slices.key_items[canonical] = masterFile.key_objects_items[canonical]
    }
  }

  // ── Co-Presence Expansion ──────────────────────────────────────────────────
  // 1. Pull key items held by or associated with any matched character
  const allItems = masterFile.key_items || masterFile.key_objects_items || {}
  for (const [itemName, itemData] of Object.entries(allItems)) {
    if (slices.key_items[itemName]) continue
    const holder = typeof itemData === 'object'
      ? (itemData.current_holder || itemData.holder || itemData.state || '')
      : String(itemData)
    for (const charName of Object.keys(slices.characters)) {
      if (typeof holder === 'string' && holder.toLowerCase().includes(charName.toLowerCase())) {
        slices.key_items[itemName] = itemData
      }
    }
  }

  // 2. Pull closely bound companions/relationships if mentioned or actively linked
  for (const [charName, charData] of Object.entries(slices.characters)) {
    if (Array.isArray(charData.relationships)) {
      for (const rel of charData.relationships) {
        for (const [otherName, otherData] of Object.entries(masterFile.characters || {})) {
          if (!slices.characters[otherName] && typeof rel === 'string' && rel.toLowerCase().includes(otherName.toLowerCase())) {
            slices.characters[otherName] = otherData
          }
        }
      }
    }
  }

  // If no characters matched, include the first 2 known main characters for anchor context
  if (Object.keys(slices.characters).length === 0 && masterFile.characters) {
    const charEntries = Object.entries(masterFile.characters).slice(0, 2)
    for (const [name, data] of charEntries) {
      slices.characters[name] = data
    }
  }

  // Include recent timeline events (last 5) for immediate chronological and travel continuity
  const fullTimeline = masterFile.timeline || []
  slices.recent_timeline = fullTimeline.slice(-5)

  return slices
}

// ─── Deep Merge & Deduplication ────────────────────────────────────────────────

function deduplicateArray(arr) {
  if (!Array.isArray(arr)) return arr
  const seen = new Set()
  return arr.filter((item) => {
    const key = typeof item === 'object' ? JSON.stringify(item) : String(item)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/**
 * Deep merge two entity objects.
 * Rules:
 * - null value = explicit removal of a field
 * - Arrays are MERGED and deduplicated (not replaced), EXCEPT for 'aliases'
 *   which are union-merged to avoid losing known aliases.
 * - Nested objects are recursively merged.
 * - Scalars: new value wins UNLESS the new value is undefined/empty and the old is not.
 * - SAFETY: A character is NEVER marked as dead unless the update explicitly contains
 *   status: "dead" or alive: false with a non-empty death_details field.
 */
function deepMergeEntity(existing, update) {
  if (!existing || typeof existing !== 'object') return update
  if (!update || typeof update !== 'object') return existing

  const merged = { ...existing }

  // ── Death Safety Guard ──
  const DEATH_STATUSES = ['dead', 'deceased', 'killed', 'died', 'perished', 'slain']
  if (update.status && DEATH_STATUSES.includes(String(update.status).toLowerCase())) {
    if (!update.death_details && !update.death_confirmed) {
      console.warn(`[Consistency] Blocked implicit death status for "${existing.name || 'unknown'}".`)
      delete update.status
    }
  }

  for (const key of Object.keys(update)) {
    const val = update[key]
    if (val === null || val === undefined) continue

    const oldVal = merged[key]

    if (Array.isArray(val)) {
      if (Array.isArray(oldVal)) {
        merged[key] = deduplicateArray([...oldVal, ...val])
      } else {
        merged[key] = deduplicateArray(val)
      }
    } else if (typeof val === 'object' && !Array.isArray(val) && typeof oldVal === 'object' && !Array.isArray(oldVal)) {
      merged[key] = deepMergeEntity(oldVal, val)
    } else {
      if (val !== '' && val !== undefined) {
        merged[key] = val
      }
    }
  }

  // ── Injury Persistence Guard ──
  if (Array.isArray(update.new_injuries) && update.new_injuries.length > 0) {
    const currentInjuries = Array.isArray(merged.active_injuries) ? merged.active_injuries : []
    merged.active_injuries = deduplicateArray([...currentInjuries, ...update.new_injuries])
  }
  if (Array.isArray(update.healed_injuries) && update.healed_injuries.length > 0 && Array.isArray(merged.active_injuries)) {
    const healedSet = new Set(update.healed_injuries.map((h) => String(h).toLowerCase()))
    merged.active_injuries = merged.active_injuries.filter(
      (inj) => !healedSet.has(String(inj.type || inj.injury_type || '').toLowerCase()) &&
               !healedSet.has(String(inj.location || inj.injury_location || '').toLowerCase())
    )
  }

  return merged
}

function mergeMasterFile(master, extractedData) {
  const target = {
    story_framework: {
      premise: extractedData.story_framework?.premise || master.story_framework?.premise || '',
      themes: deduplicateArray([...(master.story_framework?.themes || []), ...(extractedData.story_framework?.themes || [])]),
      tone_and_style: extractedData.story_framework?.tone_and_style || master.story_framework?.tone_and_style || '',
      setting_overview: extractedData.story_framework?.setting_overview || master.story_framework?.setting_overview || ''
    },
    plot_architecture: {
      active_plot_threads: deduplicateArray([
        ...(master.plot_architecture?.active_plot_threads || []),
        ...(extractedData.plot_architecture?.active_plot_threads || [])
      ]),
      resolved_plot_threads: deduplicateArray([
        ...(master.plot_architecture?.resolved_plot_threads || []),
        ...(extractedData.plot_architecture?.resolved_plot_threads || [])
      ]),
      unresolved_mysteries: deduplicateArray([
        ...(master.plot_architecture?.unresolved_mysteries || []),
        ...(extractedData.plot_architecture?.unresolved_mysteries || [])
      ]),
      foreshadowing_and_setups: deduplicateArray([
        ...(master.plot_architecture?.foreshadowing_and_setups || []),
        ...(extractedData.plot_architecture?.foreshadowing_and_setups || [])
      ])
    },
    characters: { ...(master.characters || {}) },
    locations: { ...(master.locations || master.locations_settings || {}) },
    lore_rules: { ...(master.lore_rules || master.power_systems || {}) },
    key_items: { ...(master.key_items || master.key_objects_items || {}) },
    timeline: [...(master.timeline || [])]
  }

  // Merge new entities
  if (extractedData.new_entities) {
    const { characters, locations, lore_rules, key_items } = extractedData.new_entities
    if (characters) {
      for (const [name, data] of Object.entries(characters)) {
        target.characters[name] = data
      }
    }
    if (locations) {
      for (const [name, data] of Object.entries(locations)) {
        target.locations[name] = data
      }
    }
    if (lore_rules) {
      for (const [name, data] of Object.entries(lore_rules)) {
        target.lore_rules[name] = data
      }
    }
    if (key_items) {
      for (const [name, data] of Object.entries(key_items)) {
        target.key_items[name] = data
      }
    }
  }

  // Merge entity updates
  if (extractedData.entity_updates) {
    const { characters, locations, key_items } = extractedData.entity_updates
    if (characters) {
      for (const [name, data] of Object.entries(characters)) {
        target.characters[name] = deepMergeEntity(target.characters[name] || { name }, data)
      }
    }
    if (locations) {
      for (const [name, data] of Object.entries(locations)) {
        target.locations[name] = deepMergeEntity(target.locations[name] || { name }, data)
      }
    }
    if (key_items) {
      for (const [name, data] of Object.entries(key_items)) {
        target.key_items[name] = deepMergeEntity(target.key_items[name] || { name }, data)
      }
    }
  }

  // Merge timeline events
  if (Array.isArray(extractedData.timeline_events)) {
    target.timeline = deduplicateArray([...target.timeline, ...extractedData.timeline_events])
  }

  // Merge alias discoveries directly into canonical characters / entities
  if (extractedData.alias_discoveries) {
    for (const [canonical, aliases] of Object.entries(extractedData.alias_discoveries)) {
      if (Array.isArray(aliases) && target.characters[canonical]) {
        const existingAliases = target.characters[canonical].aliases || []
        target.characters[canonical].aliases = deduplicateArray([...existingAliases, ...aliases])
      }
    }
  }

  return target
}

function updateEntityLedger(ledger, extractedData) {
  const target = { ...ledger }

  // Index new entities
  if (extractedData.new_entities) {
    const { characters, locations, lore_rules, key_items } = extractedData.new_entities
    const addEntities = (group, type) => {
      if (!group) return
      for (const [name, data] of Object.entries(group)) {
        if (!target[name]) {
          target[name] = { canonical: name, type, aliases: data.aliases || [] }
        }
        if (Array.isArray(data.aliases)) {
          for (const alias of data.aliases) {
            if (!target[alias]) {
              target[alias] = { canonical: name, type }
            }
          }
        }
      }
    }
    addEntities(characters, 'characters')
    addEntities(locations, 'locations')
    addEntities(lore_rules, 'lore_rules')
    addEntities(key_items, 'key_items')
  }

  // Index discovered aliases
  if (extractedData.alias_discoveries) {
    for (const [canonical, aliases] of Object.entries(extractedData.alias_discoveries)) {
      if (!Array.isArray(aliases)) continue
      if (target[canonical]) {
        target[canonical].aliases = deduplicateArray([...(target[canonical].aliases || []), ...aliases])
      }
      for (const alias of aliases) {
        if (!target[alias]) {
          const entityType = target[canonical]?.type || 'characters'
          target[alias] = { canonical, type: entityType }
        }
      }
    }
  }

  return target
}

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
    }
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
  const contextText = isFirstChapter || !relevantSlices || Object.keys(relevantSlices.characters || {}).length === 0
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
        contradictionsLog: inputContradictionsLog
      } = req.body

      if (!rawChapterContent) {
        return res.status(400).json({ error: 'chapterContent is required' })
      }

      const chapterContent = segmentScenes(rawChapterContent)

      const hasMasterFile = inputMasterFile && Object.keys(inputMasterFile).length > 0
      const isFirstChapterFlow = isFirst || !hasMasterFile

      let currentMasterFile = inputMasterFile || {}
      let currentLedger = inputEntityLedger || {}
      let currentContradictionsLog = inputContradictionsLog || []

      console.log(`[Consistency] Processing Chapter ${chapterIndex + 1}: "${chapterName}" (isFirst: ${isFirstChapterFlow})`)

      // ── Step 1: Scan for relevant entity slices ────────────────────────────
      let relevantSlices = {}
      if (!isFirstChapterFlow) {
        const hits = scanEntities(chapterContent, currentLedger)
        relevantSlices = pullSlices(hits, currentMasterFile)
      }

      // ── Step 2: Unified Single-Pass Chapter Analysis ───────────────────────
      // Shares the 100% identical UNIFIED_CONSISTENCY_SYSTEM_PROMPT for prefix cache hitting
      const prompt = getChapterAnalysisPrompt(chapterName, chapterContent, relevantSlices, isFirstChapterFlow)

      const response = await aiService.getChatCompletion(
        prompt,
        `consistency-ch-${chapterIndex + 1}`,
        3,
        1500,
        { response_format: { type: 'json_object' } }
      )

      const extractedData = safeParseJson(response.content, {
        alias_discoveries: {},
        new_entities: {},
        entity_updates: {},
        timeline_events: [],
        contradictions: []
      })

      // ── Step 3: Fast Deterministic In-Memory Merging (Zero 2nd LLM Call!) ───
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

      console.log(
        `[Consistency] Chapter ${chapterIndex + 1} finished in 1 pass. New contradictions: ${newContradictions.length}`
      )

      // ── Step 4: Final Executive Report Generation (Only on Last Chapter) ───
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
        ...(reportMarkdown && { report: reportMarkdown })
      })

    } catch (error) {
      console.error('[ConsistencyController] Error:', error)
      return res.status(500).json({ error: 'Failed to process consistency check: ' + error.message })
    }
  }
}

module.exports = new ConsistencyController()