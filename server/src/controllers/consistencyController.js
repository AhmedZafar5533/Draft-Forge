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

function pullSlices(hits, masterFile) {
  const slices = {
    characters: {},
    locations_settings: {},
    factions: {},
    key_objects_items: {},
    power_systems: {},
    world_details: masterFile.world_details || {},
    timeline: masterFile.timeline || [],
    plot_lines: masterFile.plot_lines || { active: [], closed: [] },
    open_questions: masterFile.open_questions || []
  }

  for (const canonical of hits) {
    for (const category of ['characters', 'locations_settings', 'factions', 'key_objects_items', 'power_systems']) {
      if (masterFile[category] && masterFile[category][canonical]) {
        slices[category][canonical] = masterFile[category][canonical]
      }
    }
  }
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
  if (!update || typeof update !== 'object') return update

  const merged = { ...existing }

  // ── Death Safety Guard ──────────────────────────────────────────────────────
  // Never let an update silently mark a character as dead, gone, or absent.
  // The field `status` may only transition to "dead" when `death_details` is
  // explicitly provided and non-empty in the UPDATE (not inherited from existing).
  const DEATH_STATUSES = ['dead', 'deceased', 'killed', 'died', 'perished', 'slain']
  if (update.status && DEATH_STATUSES.includes(String(update.status).toLowerCase())) {
    if (!update.death_details || String(update.death_details).trim() === '') {
      // Downgrade to "status uncertain" — do not overwrite existing status
      console.warn(`[Consistency] Blocked implicit death status for "${existing.name || 'unknown'}". death_details required.`)
      delete update.status
    }
  }
  // Similarly block alive: false without death_details
  if (update.alive === false && (!update.death_details || String(update.death_details).trim() === '')) {
    console.warn(`[Consistency] Blocked alive:false without death_details for "${existing.name || 'unknown'}".`)
    delete update.alive
  }
  // ───────────────────────────────────────────────────────────────────────────

  for (const key of Object.keys(update)) {
    const val = update[key]

    // Explicit removal
    if (val === null) {
      delete merged[key]
      continue
    }

    const oldVal = merged[key]

    if (Array.isArray(val)) {
      if (Array.isArray(oldVal)) {
        // Union merge + dedup for arrays (preserves prior known values)
        merged[key] = deduplicateArray([...oldVal, ...val])
      } else {
        merged[key] = deduplicateArray(val)
      }
    } else if (typeof val === 'object' && !Array.isArray(val) && typeof oldVal === 'object' && !Array.isArray(oldVal)) {
      merged[key] = deepMergeEntity(oldVal, val)
    } else {
      // Scalar: new value wins, but don't overwrite a non-empty value with an empty one
      if (val === '' || val === undefined) {
        // Keep existing if update provides empty
        if (oldVal !== undefined && oldVal !== '') continue
      }
      merged[key] = val
    }
  }

  // ── Injury Persistence Guard ────────────────────────────────────────────────
  // If the existing record has injuries and the update doesn't touch injuries,
  // keep the existing injuries. If update provides injuries as empty/null,
  // only clear them if the update also provides an explicit "injuries_resolved: true".
  if (existing.injuries && existing.injuries !== '' && existing.injuries !== null) {
    if (!update.injuries && !update.injuries_resolved) {
      merged.injuries = existing.injuries
    } else if ((update.injuries === null || update.injuries === '') && !update.injuries_resolved) {
      merged.injuries = existing.injuries
    }
  }
  // ───────────────────────────────────────────────────────────────────────────

  return merged
}

function mergeUpdates(master, updates) {
  const target = { ...master }

  for (const category of ['characters', 'locations_settings', 'factions', 'key_objects_items', 'power_systems']) {
    if (updates[category]) {
      target[category] = target[category] || {}
      for (const [name, data] of Object.entries(updates[category])) {
        target[category][name] = deepMergeEntity(target[category][name] || {}, data)
      }
    }
  }

  // Timeline: add new events, deduplicate
  if (updates.timeline_to_add && Array.isArray(updates.timeline_to_add)) {
    target.timeline = deduplicateArray([...(target.timeline || []), ...updates.timeline_to_add])
  }

  // Open questions: add new, remove resolved, deduplicate
  target.open_questions = target.open_questions || []
  if (updates.open_questions_to_add && Array.isArray(updates.open_questions_to_add)) {
    target.open_questions = deduplicateArray([...target.open_questions, ...updates.open_questions_to_add])
  }
  if (updates.open_questions_to_remove && Array.isArray(updates.open_questions_to_remove)) {
    target.open_questions = target.open_questions.filter(
      (q) => !updates.open_questions_to_remove.includes(q)
    )
  }

  // Plot lines
  target.plot_lines = target.plot_lines || { active: [], closed: [] }
  if (updates.plot_lines_to_add_active && Array.isArray(updates.plot_lines_to_add_active)) {
    target.plot_lines.active = deduplicateArray([
      ...(target.plot_lines.active || []),
      ...updates.plot_lines_to_add_active
    ])
  }
  if (updates.plot_lines_to_add_closed && Array.isArray(updates.plot_lines_to_add_closed)) {
    target.plot_lines.closed = deduplicateArray([
      ...(target.plot_lines.closed || []),
      ...updates.plot_lines_to_add_closed
    ])
    // Remove closed lines from active
    if (target.plot_lines.active) {
      target.plot_lines.active = target.plot_lines.active.filter(
        (p) => !updates.plot_lines_to_add_closed.includes(p)
      )
    }
  }

  // World details: deep merge, deduplicate string fields
  if (updates.world_details) {
    target.world_details = deepMergeEntity(target.world_details || {}, updates.world_details)
  }

  return target
}

function mergeAliasesIntoMasterFile(master, aliasDiscoveries) {
  if (!aliasDiscoveries || Object.keys(aliasDiscoveries).length === 0) return master
  const target = { ...master }

  for (const [canonical, newAliases] of Object.entries(aliasDiscoveries)) {
    if (!Array.isArray(newAliases) || newAliases.length === 0) continue
    for (const category of ['characters', 'locations_settings', 'factions', 'key_objects_items', 'power_systems']) {
      if (target[category] && target[category][canonical]) {
        const existing = target[category][canonical].aliases || []
        target[category][canonical] = {
          ...target[category][canonical],
          aliases: deduplicateArray([...existing, ...newAliases])
        }
        break
      }
    }
  }
  return target
}

function updateLedger(ledger, newEntities, aliasDiscoveries = {}) {
  const target = { ...ledger }

  for (const category of ['characters', 'locations_settings', 'factions', 'key_objects_items', 'power_systems']) {
    if (newEntities[category]) {
      for (const [name, info] of Object.entries(newEntities[category])) {
        if (!target[name]) {
          target[name] = {
            canonical: name,
            type: category,
            aliases: info.aliases || []
          }
        }
        if (info.aliases && Array.isArray(info.aliases)) {
          for (const alias of info.aliases) {
            if (!target[alias]) {
              target[alias] = { canonical: name, type: category }
            }
          }
        }
      }
    }
  }

  for (const [canonical, newAliases] of Object.entries(aliasDiscoveries)) {
    if (!Array.isArray(newAliases) || newAliases.length === 0) continue
    if (target[canonical]) {
      const existingAliases = target[canonical].aliases || []
      target[canonical] = {
        ...target[canonical],
        aliases: deduplicateArray([...existingAliases, ...newAliases])
      }
    }
    for (const alias of newAliases) {
      if (!target[alias]) {
        const type = target[canonical] ? target[canonical].type : 'characters'
        target[alias] = { canonical, type }
      }
    }
  }

  return target
}

// ─── Deduplication Pass on Master File ────────────────────────────────────────
// Called after every merge cycle to clean up any duplicate string entries
// that may have accumulated in array fields across the full master file.

function deduplicateMasterFile(master) {
  const target = { ...master }

  for (const category of ['characters', 'locations_settings', 'factions', 'key_objects_items', 'power_systems']) {
    if (target[category]) {
      for (const [name, entity] of Object.entries(target[category])) {
        const cleaned = {}
        for (const [key, val] of Object.entries(entity)) {
          cleaned[key] = Array.isArray(val) ? deduplicateArray(val) : val
        }
        target[category][name] = cleaned
      }
    }
  }

  if (Array.isArray(target.timeline)) target.timeline = deduplicateArray(target.timeline)
  if (Array.isArray(target.open_questions)) target.open_questions = deduplicateArray(target.open_questions)
  if (target.plot_lines) {
    if (Array.isArray(target.plot_lines.active)) target.plot_lines.active = deduplicateArray(target.plot_lines.active)
    if (Array.isArray(target.plot_lines.closed)) target.plot_lines.closed = deduplicateArray(target.plot_lines.closed)
  }

  return target
}

// ─── Prompts ───────────────────────────────────────────────────────────────────

function getFullExtractionPrompt(chapterName, chapterContent) {
  return [
    {
      role: 'system',
      content: `You are an expert editor and continuity analyst. Your job is to analyze the text of a chapter and extract key information to ensure continuity and consistency across the entire novel.

Identify and extract the following:

1. Characters: Names, aliases, physical descriptions (appearance, eyes, hair, height, weight, etc.), clothing, emotional states, age, injuries, actions, relationships. Each should have its own dedicated field.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
LIFE STATUS — CRITICAL RULE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
NEVER mark any character as dead, deceased, or killed unless the text EXPLICITLY AND UNAMBIGUOUSLY CONFIRMS their death (e.g., the narrator directly states they die, the POV character witnesses their body, another character explicitly confirms the death as a fact they witnessed).

The following are NOT sufficient proof of death and must NOT result in marking a character dead:
- A character being absent from a scene or chapter.
- A character being injured, even severely.
- Another character fearing or assuming a character is dead.
- Ambiguous phrasing ("he fell", "she vanished", "they never returned").
- A character being in mortal danger at the end of a chapter with no resolution.
- Rumor, hearsay, or second-hand accounts of death.

If death is not certain, set status to "status_unknown", "missing", "injured", or leave it as the last confirmed status. The field "death_details" must only be populated when death is confirmed beyond doubt.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
INJURY TRACKING — THOROUGH REQUIREMENT
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Injuries must be tracked with high granularity. For every injury or physical impairment:

Record:
- injury_type: What kind of injury (stab wound, broken arm, burn, exhaustion, poisoning, magical drain, etc.)
- injury_location: Body part affected (left shoulder, right knee, chest, etc.)
- injury_severity: minor / moderate / severe / critical
- injury_cause: What caused it (who, what weapon, what magic, etc.)
- injury_chapter_acquired: The chapter name where the injury was first sustained.
- injury_status: active / healing / resolved
- injuries_resolved: Set to true ONLY when the text EXPLICITLY confirms the injury is fully healed. Do NOT resolve injuries because time has passed or they are not mentioned.

Behavioral consequences: For every active or healing injury, note how it should affect the character's:
- Physical capabilities (can't use their dominant hand, limping, can't run, reduced stamina)
- Emotional state (pain, frustration, vulnerability, irritability)
- Combat or action ability (can't draw a bow, reduced grip strength, slower movement)
- Social behavior (hiding injury, seeking help, being more cautious)

Injuries must persist across chapters until explicitly resolved. If a character sustained an injury in a prior chapter and this chapter does not mention it healing, the injury remains active.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

2. Dialogue Style & Subtext: How each character talks — tone, speech patterns, vocabulary level, catchphrases. Track instances where a character says something they did not mean (lying, sarcasm, hiding emotion) and note the subtext.

3. Locations/Settings: Names of places, descriptions, atmosphere, and layout details relevant to the plot.

4. Key Objects/Items: Important items introduced, held, or used (only if plot-relevant).

5. Factions: Factions, their motives, goals, and relations to each other.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
6. TIMELINE — STRUCTURED EVENT MAPPING
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Every significant event in this chapter must be mapped as a structured timeline entry containing:
- event_id: A unique slug (e.g., "ch01_eadric_arrives_eldoria")
- chapter: The chapter name/number this event occurs in.
- time_of_day: Morning / Afternoon / Evening / Night / Unknown — based on text evidence.
- sequence_in_chapter: A numeric ordering (1, 2, 3...) of events within the chapter.
- event_summary: A concise one-sentence description.
- participants: Characters, factions, or entities involved.
- location: Where it happened.
- consequences: What changed in the story world as a direct result of this event.
- prerequisites: Events that must have already happened for this event to occur (reference event_ids if known).

This structured timeline is critical for detecting travel impossibilities, simultaneous presence contradictions, and cause-effect errors across chapters.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

7. Power Systems/Magic Systems: Rules, limitations, costs, abilities, and interactions.

8. World Details: Implied time period, technology level, cultural norms, and world-building facts.

9. Plot Lines: Active arcs progressed. Closed arcs strictly resolved.

10. Foreshadowing & Implications: Hints, warnings, and setups planted in this chapter.

11. Writing Style & Tone: Prose style, pacing, and narrative tone.

12. Continuity Notes: Specific details that could cause contradictions in future chapters.

13. Open Questions: Plot questions raised but not yet answered.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
14. ALIAS INFERENCE — CRITICAL
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
This is one of the most important tasks. You must identify every distinct way that each entity (character, location, faction, object) is referred to in this chapter — including ways that differ from their primary name — and group them together.

WHAT COUNTS AS AN ALIAS:
Titles and honorifics used in place of a name:
- "Lord Eadric" and "Eadric" are the same person. Both are aliases.
- "Your Grace", "the King", "the Crown" may all refer to the same ruler.
- "Commander", "the Captain", "sir" when used consistently for the same person.

Relationship terms used as a stand-in name:
- "Father", "my father", "the old man" when a character consistently thinks of or addresses their father this way.
- "Mother", "uncle", "the elder" — track which entity this relationship term points to.
- "the boy", "the girl", "the child" when used by a POV character to refer to a specific named character.

Epithets and descriptive names:
- "the Scarred One", "Red Beard", "the hooded figure" when clearly and consistently referring to one specific character.
- "the tall man", "the woman in grey" — only flag as alias if the text clearly anchors it to an already-named entity.

Shortened or informal variants:
- "Will" for "William", "Kal" for "Kalindra", "the General" for "General Harrow".
- Nicknames used by specific characters toward a specific target.

Foreign-language or culturally alternate names:
- The same person being named differently in different cultural or political contexts.

HOW TO INFER ALIASES IN CONTEXT:
Use these signals to decide two terms refer to the same entity:
- Co-reference: a named character enters a scene, then is subsequently called "the lord", "he", "the old man" in the same scene with no other candidate.
- Scene exclusivity: only one person of that description is present, making ambiguity impossible.
- Relationship anchoring: a POV character's internal thoughts refer to "Father" — and the father is an established named character — so "Father" is an alias for that character.
- Pronoun bridging: "Eadric turned. The warrior stepped forward." — if "the warrior" clearly follows from "Eadric" with no intervening character, it is a reference, not a new entity.
- Direct address vs. narration: a character addressed as "my lord" by others but named "Aldric" in narration — both are the same entity.
- Appositive confirmation: "Therion, the Pale King, smiled." — "the Pale King" is directly confirmed as an alias.

WHAT NOT TO FLAG AS AN ALIAS:
- Generic pronouns (he, she, they) — do not list pronouns as aliases.
- Titles that change hands — only flag as an alias if the title is clearly anchored to one specific individual in this chapter.
- Ambiguous figures where the text intentionally withholds identity — flag as ambiguous rather than inferring.

For each alias group, provide: the canonical name, every alias used in this chapter, and the context clue that connects them.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Provide a structured JSON report. Strictly follow this schema:
{
  "characters": [
    {
      "name": "",
      "age": null,
      "aliases": [],
      "status": "alive",
      "death_details": null,
      "injuries": [
        {
          "injury_type": "",
          "injury_location": "",
          "injury_severity": "minor/moderate/severe/critical",
          "injury_cause": "",
          "injury_chapter_acquired": "",
          "injury_status": "active/healing/resolved",
          "behavioral_consequences": {
            "physical_capabilities": "",
            "emotional_state": "",
            "combat_ability": "",
            "social_behavior": ""
          }
        }
      ],
      "injuries_resolved": false,
      "appearance": "",
      "emotional_state": "",
      "actions": "",
      "relationships": {}
    }
  ],
  "dialogue_style_and_subtext": [
    {
      "character": "",
      "style": "",
      "subtext": "",
      "example": ""
    }
  ],
  "locations_settings": [
    {
      "name": "",
      "description": "",
      "atmosphere": "",
      "layout": ""
    }
  ],
  "key_objects_items": [""],
  "factions": [
    {
      "name": "",
      "motives": "",
      "goals": "",
      "relationships": ""
    }
  ],
  "timeline_events": [
    {
      "event_id": "",
      "chapter": "",
      "time_of_day": "",
      "sequence_in_chapter": 1,
      "event_summary": "",
      "participants": [],
      "location": "",
      "consequences": "",
      "prerequisites": []
    }
  ],
  "power_systems_magic_systems": [
    {
      "system_name": "",
      "rules": "",
      "limitations": "",
      "costs": "",
      "abilities": [
        {
          "name": "",
          "what_it_does": "",
          "limitation": ""
        }
      ]
    }
  ],
  "world_details": "",
  "plot_lines": {
    "active": [""],
    "closed": [""]
  },
  "foreshadowing_and_implications": [""],
  "writing_style_and_tone": "",
  "continuity_notes": [""],
  "open_questions": [""],
  "alias_groups": [
    {
      "canonical": "The primary name this entity should be stored under",
      "aliases": ["every other way this entity is referred to in this chapter"],
      "inference_context": "The textual signal that confirms these all refer to the same entity"
    }
  ]
}

Leave fields empty or null if they do not apply. Do not assume anything not explicitly stated. For alias_groups, be thorough — it is better to capture a possible alias than to miss one. NEVER mark a character as dead without explicit textual confirmation of death.`
    },
    {
      role: 'user',
      content: `Analyze the following chapter:
Title: ${chapterName || 'Untitled Chapter'}
Content:
"""
${chapterContent}
"""`
    }
  ]
}

function getBuildMasterPrompt(extractionJsonText) {
  return [
    {
      role: 'system',
      content: `You are a database designer for narrative continuity. You are given a chapter extraction JSON.
Your task is to build the initial "master file" database and the "entity ledger" lookup from scratch.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
LIFE STATUS — HARD RULE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
NEVER store status: "dead" for any character unless the extraction JSON EXPLICITLY contains death_details with a non-empty value confirming that death. If death_details is absent or empty, default the character's status to "alive" or the last clearly established status. When in doubt, characters are alive.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
INJURY STORAGE — REQUIRED STRUCTURE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Store all injuries from the extraction JSON as a structured injuries array on the character. Do not flatten or summarize injuries into a single string. Each injury object must include:
- injury_type, injury_location, injury_severity, injury_cause, injury_chapter_acquired, injury_status
- behavioral_consequences (physical_capabilities, emotional_state, combat_ability, social_behavior)

Only set injury_status to "resolved" if the extraction JSON explicitly marks it as resolved.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
TIMELINE STORAGE — STRUCTURED EVENTS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
The extraction JSON contains a "timeline_events" array with structured event objects. Store each event object in full in the master file's "timeline" array. Do NOT reduce events to simple strings. Preserve all fields: event_id, chapter, time_of_day, sequence_in_chapter, event_summary, participants, location, consequences, prerequisites.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
DEDUPLICATION — REQUIRED
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Before finalizing the master file and entity ledger, ensure:
- No duplicate entity entries (same canonical under two different spellings).
- No duplicate aliases in any aliases array.
- No duplicate timeline events (same event_id).
- No duplicate open_questions or plot_lines entries.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
ALIAS HANDLING — CRITICAL
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
The extraction JSON will contain an "alias_groups" field. You MUST use it to populate aliases comprehensively.

For every entity, capture ALL of the following in the entity_ledger:
- The canonical name itself (primary key entry, with full aliases array)
- Every alias from alias_groups (each as its own lookup entry pointing to canonical)
- Titles (e.g. "Lord Eadric", "the Warden", "Commander")
- Honorifics + name combinations (e.g. "Sir Theo", "Lady Kara")
- Relationship terms that function as names (e.g. "Father" pointing to the father character, "Uncle" pointing to the uncle)
- Epithets and descriptive names confirmed in the text (e.g. "the Pale King", "Red Beard")
- Shortened or informal name variants (e.g. "Will" for William)

The entity_ledger must be comprehensive enough that ANY way a future chapter might reference an entity — including by title, role, or informal term — can be looked up and resolved back to the canonical name without ambiguity.

CHOOSING A CANONICAL NAME:
- Default to the name used most often in the narrative, or the name used by the narrator (not just other characters).
- If a character has a proper name and a title, prefer the proper name as canonical (e.g. "Eadric", not "Lord Eadric").
- If a character is only known by their title so far (their name is unrevealed), use the title as canonical until a proper name is established.

Example structure of "entity_ledger":
{
  "Eadric": { "canonical": "Eadric", "type": "characters", "aliases": ["Lord Eadric", "the Warden", "Father"] },
  "Lord Eadric": { "canonical": "Eadric", "type": "characters" },
  "the Warden": { "canonical": "Eadric", "type": "characters" },
  "Father": { "canonical": "Eadric", "type": "characters" }
}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Provide output strictly as a JSON object matching this schema:
{
  "master_file": {
    "characters": {
      "CanonicalName": {
        "name": "CanonicalName",
        "age": null,
        "aliases": ["alias1", "title1"],
        "status": "alive",
        "death_details": null,
        "injuries": [
          {
            "injury_type": "",
            "injury_location": "",
            "injury_severity": "",
            "injury_cause": "",
            "injury_chapter_acquired": "",
            "injury_status": "active",
            "behavioral_consequences": {
              "physical_capabilities": "",
              "emotional_state": "",
              "combat_ability": "",
              "social_behavior": ""
            }
          }
        ],
        "appearance": "...",
        "emotional_state": "...",
        "relationships": { "role": "Target Name" },
        "dialogue_style": {
          "tone": "...",
          "speech_patterns": "...",
          "subtext_habits": "..."
        }
      }
    },
    "locations_settings": {
      "CanonicalName": {
        "name": "CanonicalName",
        "aliases": [],
        "description": "...",
        "atmosphere": "...",
        "layout": "..."
      }
    },
    "factions": {
      "CanonicalName": {
        "name": "CanonicalName",
        "aliases": [],
        "motives": "...",
        "goals": "...",
        "relationships": "..."
      }
    },
    "key_objects_items": {
      "CanonicalName": {
        "name": "CanonicalName",
        "aliases": [],
        "description": "..."
      }
    },
    "power_systems": {
      "CanonicalName": {
        "system_name": "CanonicalName",
        "aliases": [],
        "rules": "...",
        "limitations": "...",
        "costs": "...",
        "abilities": []
      }
    },
    "timeline": [
      {
        "event_id": "",
        "chapter": "",
        "time_of_day": "",
        "sequence_in_chapter": 1,
        "event_summary": "",
        "participants": [],
        "location": "",
        "consequences": "",
        "prerequisites": []
      }
    ],
    "world_details": {
      "time_period": "...",
      "technology_level": "...",
      "general": "..."
    },
    "plot_lines": {
      "active": ["plot 1"],
      "closed": []
    },
    "open_questions": ["question 1"]
  },
  "entity_ledger": {
    "EntityNameOrAlias": {
      "canonical": "CanonicalName",
      "type": "characters/locations_settings/factions/key_objects_items/power_systems",
      "aliases": ["only on the canonical entry — omit on alias entries"]
    }
  }
}`
    },
    {
      role: 'user',
      content: `Build the master file and entity ledger from this extraction JSON:\n${extractionJsonText}`
    }
  ]
}

function getDeltaExtractionPrompt(chapterName, chapterContent, relevantSlices) {
  return [
    {
      role: 'system',
      content: `You are a meticulous continuity editor. Your task is to perform a delta extraction for a new chapter.
You are provided with:
1. Relevant Slices from the Master File (information about characters, locations, factions, etc., already known to exist in the narrative).
2. The text of the new chapter.

Think like a careful reader. Knowing what is already established, identify and extract only what is:
1. NEW: New characters, locations, items, or factions genuinely introduced for the first time.
2. CHANGED: Updates or additions to existing entities (e.g., a character gets injured, changes clothes, reveals a new relationship).
3. SUSPICIOUS: Things that appear to conflict with established facts.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
LIFE STATUS — HARD RULE (read before anything else)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
NEVER propose updating any character's status to "dead", "deceased", "killed", or any equivalent UNLESS the chapter text EXPLICITLY AND UNAMBIGUOUSLY CONFIRMS the character's death — meaning the narrator directly states they die, the POV character witnesses their death conclusively, or another character confirms it as an indisputable witnessed fact.

The following are NOT sufficient to mark a character dead:
- A character not appearing in this chapter.
- A character being gravely injured.
- A character "falling" without confirmation of death.
- Another character assuming or fearing they are dead.
- Ambiguous phrasing or unresolved cliffhangers.
- Second-hand accounts, rumors, or hearsay.

If death is uncertain, use status "status_unknown", "missing", or retain the last confirmed status. NEVER set death_details unless death is confirmed beyond doubt in the text.

If you propose status: "dead" without confirmed textual proof, you are introducing a continuity error, not fixing one.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
INJURY TRACKING — THOROUGH REQUIREMENT
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
For every character appearing in this chapter, cross-reference the master file slice for pre-existing injuries.

PRE-EXISTING INJURY RULES:
- If a character has active or healing injuries in the master file, those injuries PERSIST into this chapter unless the text EXPLICITLY confirms healing.
- Do NOT clear or remove injuries simply because the chapter does not mention them.
- If the character performs actions inconsistent with their injuries (e.g., fighting with a broken sword arm), flag this in suspicious_items as a character_behavior contradiction.

NEW INJURIES:
- For every new injury sustained in this chapter, extract a full structured injury object:
  - injury_type, injury_location, injury_severity, injury_cause, injury_chapter_acquired (= this chapter name), injury_status (active/healing)
  - behavioral_consequences: physical_capabilities, emotional_state, combat_ability, social_behavior
- Injury severity must reflect realistic impact: severe injuries cause major behavioral changes; minor injuries cause minor ones.

INJURY RESOLUTION:
- Only set injury_status: "resolved" AND injuries_resolved: true if the text explicitly confirms the injury is healed (e.g., a healer confirms recovery, the character acts in a way only possible with full recovery and the narrator confirms it).
- Do NOT resolve injuries because "some time has passed."

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
TIMELINE EVENT EXTRACTION — STRUCTURED
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Extract every significant event from this chapter as a structured timeline entry. For each event provide:
- event_id: A unique slug combining chapter identifier and a short event descriptor (e.g., "ch03_aldric_defeats_guard").
- chapter: This chapter's name.
- time_of_day: Morning / Afternoon / Evening / Night / Unknown — from text evidence only.
- sequence_in_chapter: Numeric ordering of events within this chapter (1, 2, 3...).
- event_summary: A concise one-sentence description of what happened.
- participants: Array of canonical character names involved.
- location: Where this event occurred (canonical location name if known).
- consequences: What changed as a direct result (who moved where, what was destroyed, what was revealed, what relationship changed).
- prerequisites: Event_ids from the master file timeline that must have happened before this event was possible (leave empty if unknown or none).

These structured events will be merged into the master timeline and used to detect:
- Travel time impossibilities (character in two places at impossible speed).
- Causal order violations (character acts on knowledge they don't yet have).
- Time-of-day contradictions across scenes.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
ALIAS INFERENCE — CRITICAL STEP (do this before everything else)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Before classifying any name or referring term as a NEW entity, you must first determine whether it is an alias for an entity that already exists in the master file.

CATEGORIES OF ALIASES TO DETECT:

Titles and honorifics:
- "Lord [Name]", "Lady [Name]", "Sir [Name]", "the King", "Your Grace", "the Commander", "the Elder"
- Ask: does the master file contain a character who holds this title or role? If yes, this is likely an alias.

Relationship terms used as substitutes for a name:
- "Father", "my father", "the old man" → does the POV character have an established father in the master file? If yes, map to that canonical entry.
- "Mother", "uncle", "the boy", "the elder sister" — always check if the relationship maps to an established character.
- Note: the same term ("Father") may point to different canonicals depending on whose POV is active. Track POV carefully.

Epithets and descriptive names:
- "the Pale King", "the Scarred One", "Red Beard", "the Shadow" — check if any master file character matches this description or known epithet.
- Only flag as confirmed alias if the chapter text makes the connection clear.

Shortened or informal variants:
- "Kal" for a character with a longer name starting with "Kal", "Will" for "William", "the General" for "General Harrow".

Role-based references used consistently:
- "the innkeeper", "the merchant", "the guard" — only treat as alias if the text clearly anchors this role to a named character already in the master file.

HOW TO INFER AN ALIAS (contextual signals):
- Appositive: "Therion, the Pale King, spoke." → confirmed.
- Co-reference in same scene: named character established at scene start, subsequently called by title/description with no other candidate.
- Relationship anchoring: POV's internal thoughts say "Father" while the father's name is established in the master file.
- Scene exclusivity: only one figure of that description is present.
- Pronoun bridging: clear continuation of a named character reference with no intervening character.

WHAT NOT TO INFER AS AN ALIAS:
- Generic pronouns (he, she, they) — never alias these.
- A title that has changed hands.
- Genuinely ambiguous figures where the text intentionally withholds identity — flag in suspicious_items.
- A name clearly being introduced as new.

OUTPUT: For every alias you discover, add it to the "alias_discoveries" field:
{
  "Canonical Name from Master File": ["newly discovered alias 1", "newly discovered alias 2"]
}

Do NOT add a term to "new_entities" if you have determined it is an alias for an existing master file entity.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SUSPICIOUS ITEMS — CONTRADICTION PRE-FLAGGING
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
When flagging SUSPICIOUS items, consider the following contradiction categories:

TIMELINE CONTRADICTIONS — events in impossible order, character in two places at once, impossible travel speed, action taken on knowledge not yet received, time-of-day inconsistencies.

NAMING AND IDENTITY CONTRADICTIONS — (only after alias inference) name/spelling mismatch not resolvable as alias, title applied to wrong character, same name used for two distinct entities.

PLOT CONTRADICTIONS — sealed door opened, destroyed item reappearing, closed plot line re-engaged, consequence ignored, precondition unmet.

CHARACTER APPEARANCE CONTRADICTIONS — eye color, hair, build, scars described differently; clothing without acquisition explanation; injury absent when it should be present.

CHARACTER BEHAVIOR CONTRADICTIONS — character acting against established personality or loyalty without narrative justification; skill or knowledge displayed they don't have; speech register inconsistent; character "forgetting" a prior decision or revelation.

INJURY CONTINUITY CONTRADICTIONS — character performing actions impossible given their active injuries; injury resolved without textual confirmation; injury acquired in prior chapter absent without explanation.

POWER SYSTEM CONTRADICTIONS — ability used beyond established rules, cost absent, limitation bypassed, wrong target.

LOCATION AND GEOGRAPHY CONTRADICTIONS — spatial layout mismatch, blocked route used, destroyed location intact, impossible travel time.

RELATIONSHIP CONTRADICTIONS — familiarity with someone not yet met, dead/imprisoned character appearing without explanation, faction allegiance contradicted.

OBJECT AND ITEM CONTRADICTIONS — destroyed/lost item reappearing, single-use item reused, item properties described differently.

WORLD-BUILDING CONTRADICTIONS — technology, culture, law, or historical fact contradicting established world.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Output strictly a JSON object following this schema:
{
  "alias_discoveries": {
    "Canonical Name from Master File": ["newly inferred alias 1", "newly inferred alias 2"]
  },
  "new_entities": {
    "characters": {
      "Canonical Name": {
        "name": "Canonical Name",
        "aliases": [],
        "status": "alive",
        "death_details": null,
        "injuries": [],
        "appearance": "...",
        "emotional_state": "...",
        "relationships": {},
        "dialogue_style": {}
      }
    },
    "locations_settings": {},
    "factions": {},
    "key_objects_items": {},
    "power_systems": {}
  },
  "entity_updates": {
    "characters": {
      "Existing Canonical Name": {
        "appearance": "...",
        "emotional_state": "...",
        "relationships": {},
        "dialogue_style": {},
        "injuries": [],
        "injuries_resolved": false,
        "status": "alive"
      }
    },
    "locations_settings": {},
    "factions": {},
    "key_objects_items": {},
    "power_systems": {}
  },
  "timeline_events": [
    {
      "event_id": "",
      "chapter": "",
      "time_of_day": "",
      "sequence_in_chapter": 1,
      "event_summary": "",
      "participants": [],
      "location": "",
      "consequences": "",
      "prerequisites": []
    }
  ],
  "plot_progressions": {
    "active": ["plot line 1"],
    "closed": ["plot line 2"]
  },
  "world_details_updates": "...",
  "open_questions_updates": ["new question 1"],
  "suspicious_items": [
    {
      "contradiction_category": "one of the categories above",
      "entity": "name of entity involved",
      "description": "What was established vs. what this chapter says"
    }
  ]
}`
    },
    {
      role: 'user',
      content: `Relevant Slices of Master File:\n${JSON.stringify(relevantSlices, null, 2)}\n\nAnalyze Chapter: ${chapterName}\nContent:\n"""\n${chapterContent}\n"""`
    }
  ]
}

function getComparisonMergePrompt(deltaJsonText, masterFile) {
  return [
    {
      role: 'system',
      content: `You are a continuity fact checker for a novel. Your task is to compare a chapter's delta extraction against the full master file, flag contradictions, identify genuine updates, resolve alias discoveries, and return merge instructions.

Input:
1. Delta Extraction (new details from this chapter, including pre-flagged suspicious items and inferred alias discoveries).
2. Full Master File (the entire living source of truth for the story's established facts).

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
LIFE STATUS — ABSOLUTE HARD RULE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
NEVER include status: "dead" (or any death-equivalent) in master_file_updates for any character UNLESS:
1. The delta extraction explicitly and unambiguously confirms the character's death in the chapter text.
2. death_details is populated with a non-empty, specific description of how and when they died.

If the delta extraction suggests a character might be dead based on inference, ambiguity, or absence alone, do NOT mark them dead. Use "status_unknown" or "missing" at most, or leave status unchanged. A character is alive until their death is proven in the text — not assumed, not feared, not implied.

If the delta extraction includes status: "dead" WITHOUT a confirmed death_details value, REJECT that field from the merge and flag it as an erroneous death flag in contradictions_found under contradiction_type "character_behavior" with a clear explanation.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
INJURY TRACKING — MERGE RULES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
When merging injury updates:

1. PRESERVE all existing active/healing injuries from the master file unless the delta explicitly resolves them (injury_status: "resolved" AND injuries_resolved: true in the update).
2. ADD new injuries from the delta to the character's injuries array without replacing existing ones.
3. NEVER clear the injuries array unless every injury in it has been explicitly resolved.
4. UPDATE individual injury statuses only when the text explicitly confirms a change.
5. PROPAGATE behavioral consequences: if a character has active injuries with stated behavioral consequences, include a note in master_file_updates that these consequences should be reflected in future chapter checks.

When a character's actions in the delta contradict their active injuries (e.g., running on a broken leg), flag this as an injury_continuity contradiction:
- severity: high for severe/critical injuries violated, medium for moderate, low for minor.
- Quote the established injury from the master file and what action was performed.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
TIMELINE MERGE — STRUCTURED EVENTS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
The delta extraction contains structured timeline_events. When merging:
1. Check each event_id against the master file timeline. If an event_id already exists, do NOT add a duplicate.
2. Validate each event's prerequisites against the master timeline — if a prerequisite event_id is not found in the master timeline, flag this as a timeline contradiction.
3. Check for character presence conflicts: if a participant appears in two events at different locations within an impossible timeframe (given the story's established travel times and the chapter's time_of_day sequence), flag as a timeline contradiction.
4. Add all validated, non-duplicate events to timeline_to_add.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
STEP 1 — ALIAS RESOLUTION (do this first)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
The delta extraction may contain an "alias_discoveries" field. Validate each proposed alias:

1. Does the master file contain the canonical entity named? If no, reject.
2. Is the proposed alias already recorded? If yes, no action needed.
3. Is the proposed alias pointing to a DIFFERENT canonical? If yes, flag as naming_identity contradiction.
4. Is the alias plausible given the master file's data (title, role, relationship)? If yes, accept.

Carry confirmed alias discoveries into the "alias_discoveries" field of your output.

ALIAS INFERENCE RULES:
- "Lord [Name]" → valid if character is of noble rank in master file.
- "the King/Commander" → valid if character holds that position.
- "Father/Mother/Uncle" → valid for the established relation of the active POV character.
- Epithets → valid only with explicit textual anchoring.
- Shortened names → valid if recognizable subset of canonical name.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
STEP 2 — CONTRADICTION DETECTION
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
A contradiction is any instance where the current chapter conflicts with the master file's established facts.

IMPORTANT: Resolve valid aliases first. Do NOT flag resolved aliases as contradictions.

Use this taxonomy (include contradiction_type in output):

━━ 1. TIMELINE CONTRADICTIONS ━━
- Events in impossible sequence, character in two places at once, travel-time violations, action on unavailable knowledge, time-of-day inconsistencies, season/calendar mismatches.
- Severity: High if plot-critical, Medium for travel/presence, Low for time-of-day drift.

━━ 2. NAMING AND IDENTITY CONTRADICTIONS ━━
- Name/spelling not matching canonical (after alias check), wrong title applied, same name for two entities, relationship term applied to wrong entity.
- Severity: High if it breaks a plot reveal, Medium for false alias, Low for spelling variance.

━━ 3. PLOT AND EVENT CONTRADICTIONS ━━
- Sealed door opened, destroyed item reappearing, closed plot re-engaged, consequence ignored, precondition unmet.
- Severity: High if it undoes major story beat, Medium for reset consequence, Low for background detail.

━━ 4. CHARACTER APPEARANCE CONTRADICTIONS ━━
- Eye color, hair, build, scars described differently; unexplained clothing/equipment; injury absent when it should be present; age inconsistency.
- Severity: High if plot-critical, Medium for continuity drift, Low for incidental detail.

━━ 5. CHARACTER BEHAVIOR AND PERSONALITY CONTRADICTIONS ━━
- Skill/knowledge not yet established; action against established loyalty or moral code without narrative development; speech register inconsistency; "forgetting" a prior decision or revelation.
- Severity: High if it contradicts a core trait, Medium for behavioral drift, Low for minor voice inconsistency.

━━ 6. INJURY CONTINUITY CONTRADICTIONS ━━
- Character performs actions impossible given active injuries; injury resolved without textual confirmation; injury acquired previously is absent without explanation; behavioral consequences of injury ignored.
- Severity: High for severe/critical injury violated, Medium for moderate, Low for minor.

━━ 7. POWER SYSTEM CONTRADICTIONS ━━
- Ability used beyond established rules, cost absent, limitation bypassed, side effects absent, wrong target.
- Severity: High if core rule broken, Medium if scope exceeded, Low for missing minor side-effects.

━━ 8. LOCATION AND GEOGRAPHY CONTRADICTIONS ━━
- Spatial layout mismatch, blocked route used, destroyed location intact, impossible travel time.
- Severity: High if enables impossible plot action, Medium for spatial inconsistency, Low for atmospheric drift.

━━ 9. RELATIONSHIP AND SOCIAL CONTRADICTIONS ━━
- Familiarity contradicting established relationship, familiarity with someone not yet met, dead/captured character appearing without explanation, faction allegiance contradicted.
- Severity: High if breaks major plot dynamic, Medium for status inconsistency, Low for minor social detail.

━━ 10. OBJECT AND ITEM CONTRADICTIONS ━━
- Destroyed/lost/spent item reappearing, single-use item reused, item properties described differently.
- Severity: High if item is plot-critical, Medium for item state, Low for descriptive drift.

━━ 11. WORLD-BUILDING CONTRADICTIONS ━━
- Technology, culture, law, or historical fact contradicting established world.
- Severity: High if redefines a core world rule, Medium for cultural inconsistency, Low for flavor detail drift.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
IMPORTANT SAFEGUARDS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
- Do NOT flag contradictions resolvable as valid aliases.
- Do NOT flag intentional character lies, performances, or in-character deceptions.
- Do NOT flag when the master file is silent on the point. Absence ≠ contradiction.
- ALWAYS quote the specific established fact: "Established: X. This chapter says: Y."
- Do NOT add redundant or duplicate entries. If a fact is already in the master file identically, do not re-add it.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
STEP 3 — MERGE INSTRUCTIONS (no duplicates)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Formulate master_file_updates for all genuine (non-contradictory) changes.
- Entity categories: provide only updated/new fields. Do NOT re-send fields that are identical to what is already in the master file.
- Injuries: provide the full updated injuries array only when there are genuinely new or changed injuries. Preserve pre-existing injuries.
- Lists: use timeline_to_add (structured event objects), open_questions_to_add, open_questions_to_remove, plot_lines_to_add_active, plot_lines_to_add_closed.
- NEVER add a string/event that is already present in the master file. Check before adding.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Output strictly as a JSON object:
{
  "alias_discoveries": {
    "Canonical Name": ["validated new alias 1", "validated new alias 2"]
  },
  "contradictions_found": [
    {
      "severity": "high/medium/low",
      "entity": "Canonical Name",
      "contradiction_type": "timeline | naming_identity | plot_event | character_appearance | character_behavior | injury_continuity | power_system | location_geography | relationship_social | object_item | world_building",
      "description": "Established: [exact fact from master file]. This chapter says: [what the delta states].",
      "explanation": "Why this is a contradiction and what it breaks narratively."
    }
  ],
  "master_file_updates": {
    "characters": {},
    "locations_settings": {},
    "factions": {},
    "key_objects_items": {},
    "power_systems": {},
    "world_details": {},
    "timeline_to_add": [],
    "open_questions_to_add": [],
    "open_questions_to_remove": [],
    "plot_lines_to_add_active": [],
    "plot_lines_to_add_closed": []
  },
  "new_entities": {}
}`
    },
    {
      role: 'user',
      content: `Delta Extraction:\n${deltaJsonText}\n\nFull Master File:\n${JSON.stringify(masterFile, null, 2)}`
    }
  ]
}

function getReportGenerationPrompt(contradictionsLog, masterFile) {
  return [
    {
      role: 'system',
      content: `You are an expert editor. Your task is to generate a comprehensive, human-readable continuity and consistency report for the author.
You are provided with:
1. A Contradictions Log (containing all contradiction events flagged during chapter analysis, each referencing the chapter).
2. The final Master File (the living source of truth of the story's facts).

Generate a beautiful, professional markdown report.
Structure the report:

1. Executive Summary
   - Overall health of narrative consistency (score or rating).
   - Total contradictions found, broken down by severity (high/medium/low).
   - Total chapters analyzed.
   - Key strengths (what is tracked consistently).
   - Key risks (most urgent issues to address).

2. Contradictions Log
   Grouped in THREE ways (show all three groupings):
   a) By Severity (High → Medium → Low): Show each contradiction with its chapter, entity, established fact, and what contradicted it.
   b) By Entity: Group all contradictions related to the same character/location/item together.
   c) By Type: Group by contradiction_type (timeline, appearance, injury_continuity, etc.).

3. Injury Tracker
   For every character in the master file who has active or healing injuries:
   - List each injury with type, location, severity, chapter acquired, current status.
   - List the behavioral consequences that should be reflected in future writing.
   - Flag if any chapter has violated these consequences (cross-reference contradictions log).

4. Timeline Map
   A compact, human-readable chronological list of all events from the master file timeline, grouped by chapter, showing:
   - event_id, time_of_day, event_summary, participants, location.
   Highlight any events with unmet prerequisites or flagged timeline contradictions.

5. Alias Map Summary
   A compact list of every entity and all known aliases — useful for the author to confirm all alternate names are correctly tracked.
   Format: "Canonical Name → [alias 1, alias 2, alias 3]" grouped by entity type.

6. Open Plot Questions & Active Plot Lines
   - Unanswered questions from open_questions.
   - All active plot lines.
   - Closed plot lines (for reference).

7. Suggestions for the Author
   Actionable, prioritized feedback:
   - Priority 1 (High severity contradictions): what must be fixed immediately.
   - Priority 2 (Injury continuity): which character behaviors need updating.
   - Priority 3 (Medium contradictions): what should be reviewed.
   - Priority 4 (Timeline): any structural timeline issues to resolve.
   - Style notes: any patterns or drifts worth the author's attention.

Keep the tone encouraging, constructive, and highly professional. Use markdown headers, tables where appropriate, and clear visual organization.`
    },
    {
      role: 'user',
      content: `Contradictions Log:\n${JSON.stringify(contradictionsLog, null, 2)}\n\nMaster File:\n${JSON.stringify(masterFile, null, 2)}`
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
        chapterContent,
        isFirst,
        isLast,
        masterFile: inputMasterFile,
        entityLedger: inputEntityLedger,
        contradictionsLog: inputContradictionsLog
      } = req.body

      if (!chapterContent) {
        return res.status(400).json({ error: 'chapterContent is required' })
      }

      const hasMasterFile = inputMasterFile && Object.keys(inputMasterFile).length > 0
      const isFirstChapterFlow = isFirst || !hasMasterFile

      let currentMasterFile = inputMasterFile || {}
      let currentLedger = inputEntityLedger || {}
      let currentContradictionsLog = inputContradictionsLog || []
      let extractionResult = ''

      if (isFirstChapterFlow) {
        // ─── Phase 1: First Chapter ────────────────────────────────────────────
        console.log(`[Consistency] Phase 1 - First Chapter: ${chapterName}`)

        // Step 1: Full Extraction (includes alias_groups, structured timeline_events, structured injuries)
        const extractPrompt = getFullExtractionPrompt(chapterName, chapterContent)
        const extractResponse = await aiService.getChatCompletion(
          extractPrompt,
          'consistency-full-extractor',
          3,
          1500,
          { response_format: { type: 'json_object' } }
        )
        const extractionJsonText = cleanJsonString(extractResponse.content)

        // Step 2: Build Master File and Entity Ledger
        const buildPrompt = getBuildMasterPrompt(extractionJsonText)
        const buildResponse = await aiService.getChatCompletion(
          buildPrompt,
          'consistency-master-builder',
          3,
          1500,
          { response_format: { type: 'json_object' } }
        )
        const masterAndLedgerJsonText = cleanJsonString(buildResponse.content)

        const masterAndLedger = safeParseJson(masterAndLedgerJsonText, { master_file: {}, entity_ledger: {} })
        currentMasterFile = deduplicateMasterFile(masterAndLedger.master_file || {})
        currentLedger = masterAndLedger.entity_ledger || {}
        currentContradictionsLog = []
        extractionResult = extractionJsonText

      } else {
        // ─── Phase 2: Every Subsequent Chapter ────────────────────────────────
        console.log(`[Consistency] Phase 2 - Chapter ${chapterIndex + 1}: ${chapterName}`)

        // Step 0: Entity Scan & Pull Slices
        const hits = scanEntities(chapterContent, currentLedger)
        const relevantSlices = pullSlices(hits, currentMasterFile)

        // Step 1: Delta Extraction
        const deltaPrompt = getDeltaExtractionPrompt(chapterName, chapterContent, relevantSlices)
        const deltaResponse = await aiService.getChatCompletion(
          deltaPrompt,
          'consistency-delta-extractor',
          3,
          1500,
          { response_format: { type: 'json_object' } }
        )
        const deltaJsonText = cleanJsonString(deltaResponse.content)

        // Step 2: Comparison, Contradiction Detection, Alias Validation, and Merge Instructions
        const comparePrompt = getComparisonMergePrompt(deltaJsonText, currentMasterFile)
        const compareResponse = await aiService.getChatCompletion(
          comparePrompt,
          'consistency-comparison-merge',
          3,
          1500,
          { response_format: { type: 'json_object' } }
        )
        const compareResultText = cleanJsonString(compareResponse.content)

        const compareData = safeParseJson(compareResultText, {
          alias_discoveries: {},
          contradictions_found: [],
          master_file_updates: {},
          new_entities: {}
        })

        const contradictions = compareData.contradictions_found || []
        const updates = compareData.master_file_updates || {}
        const aliasDiscoveries = compareData.alias_discoveries || {}
        const newEntities = compareData.new_entities || updates.new_entities || {}

        // Step 3: Apply updates, aliases, new entities, then deduplicate
        currentMasterFile = mergeUpdates(currentMasterFile, updates)
        currentMasterFile = mergeAliasesIntoMasterFile(currentMasterFile, aliasDiscoveries)
        currentMasterFile = deduplicateMasterFile(currentMasterFile)
        currentLedger = updateLedger(currentLedger, newEntities, aliasDiscoveries)

        if (contradictions.length > 0) {
          currentContradictionsLog = appendContradictionsInMemory(
            currentContradictionsLog,
            contradictions,
            chapterName
          )
        }

        extractionResult = deltaJsonText
      }

      // ─── Phase 3: Final Report Generation ─────────────────────────────────
      let reportMarkdown = null
      if (isLast) {
        console.log(`[Consistency] Phase 3 - Generating final report`)
        const reportPrompt = getReportGenerationPrompt(currentContradictionsLog, currentMasterFile)
        const reportResponse = await aiService.getChatCompletion(
          reportPrompt,
          'consistency-report-generator'
        )
        reportMarkdown = reportResponse.content
      }

      return res.json({
        result: extractionResult,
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