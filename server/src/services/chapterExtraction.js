const { parseModelJson, fail } = require('./validation')
const {
  scanEntities,
  pullSlices,
  mergeMasterFile,
  updateEntityLedger,
  segmentScenes
} = require('./continuityState')

function splitChapter(text, maxChars = 12000) {
  const parts = []
  let offset = 0
  while (offset < text.length) {
    let end = Math.min(offset + maxChars, text.length)
    if (end < text.length) {
      const boundary = text.lastIndexOf('\n', end - 1)
      if (boundary > offset + maxChars / 2) end = boundary + 1
      else if (end > offset && /[\uD800-\uDBFF]/.test(text[end - 1])) end--
    }
    parts.push({ start: offset, end, text: text.slice(offset, end) })
    offset = end
  }
  return parts
}

function normalizeCharacter(c) {
  if (!c || typeof c !== 'object') return c
  return {
    ...c,
    importance: c.importance || c.imp || 'supporting',
    status: c.status || c.stat || 'alive',
    role_or_faction: c.role_or_faction || c.role || '',
    physical_traits: c.physical_traits || c.phys || '',
    psychology_and_motivation: c.psychology_and_motivation || c.mot || '',
    inventory_and_weapons: c.inventory_and_weapons || c.inv || [],
    active_injuries: (c.active_injuries || c.inj || []).map((i) =>
      typeof i === 'object' && i
        ? {
            type: i.type || i.t || '',
            location: i.location || i.loc || '',
            severity: i.severity || i.sev || 'minor'
          }
        : i
    ),
    new_injuries: (c.new_injuries || c.new_inj || []).map((i) =>
      typeof i === 'object' && i
        ? {
            type: i.type || i.t || '',
            location: i.location || i.loc || '',
            severity: i.severity || i.sev || 'minor'
          }
        : i
    ),
    healed_injuries: c.healed_injuries || c.healed_inj || []
  }
}

function normalizeExtraction(data) {
  if (!data || typeof data !== 'object') return data
  const normalized = { ...data }

  if (normalized.new_entities?.characters) {
    for (const [name, charObj] of Object.entries(normalized.new_entities.characters)) {
      normalized.new_entities.characters[name] = normalizeCharacter(charObj)
    }
  }

  if (normalized.new_entities?.locations) {
    for (const [name, locObj] of Object.entries(normalized.new_entities.locations)) {
      if (locObj && typeof locObj === 'object') {
        normalized.new_entities.locations[name] = {
          ...locObj,
          description: locObj.description || locObj.desc || '',
          status: locObj.status || locObj.stat || 'intact'
        }
      }
    }
  }

  if (normalized.new_entities?.lore_rules) {
    for (const [name, ruleObj] of Object.entries(normalized.new_entities.lore_rules)) {
      if (ruleObj && typeof ruleObj === 'object') {
        normalized.new_entities.lore_rules[name] = {
          ...ruleObj,
          type: ruleObj.type || ruleObj.t || 'lore',
          rule: ruleObj.rule || '',
          limitation: ruleObj.limitation || ruleObj.lim || ''
        }
      }
    }
  }

  if (normalized.new_entities?.key_items) {
    for (const [name, itemObj] of Object.entries(normalized.new_entities.key_items)) {
      if (itemObj && typeof itemObj === 'object') {
        normalized.new_entities.key_items[name] = {
          ...itemObj,
          description: itemObj.description || itemObj.desc || '',
          state: itemObj.state || 'intact'
        }
      }
    }
  }

  if (normalized.entity_updates?.characters) {
    for (const [name, charObj] of Object.entries(normalized.entity_updates.characters)) {
      normalized.entity_updates.characters[name] = normalizeCharacter(charObj)
    }
  }

  if (!normalized.chapter_summary || typeof normalized.chapter_summary !== 'object') {
    normalized.chapter_summary = {
      title: 'Chapter',
      summary: '',
      key_events: []
    }
  }

  return normalized
}

function validateExtraction(data) {
  if (
    !data.chapter_summary ||
    typeof data.chapter_summary.summary !== 'string' ||
    !Array.isArray(data.contradictions) ||
    !data.new_entities ||
    !data.entity_updates ||
    !Array.isArray(data.timeline_events)
  )
    fail('Incomplete continuity response', 502)
  return normalizeExtraction(data)
}

async function extractChapter({
  text,
  chapterIndex,
  chapterName,
  masterFile = {},
  ledger = {},
  ai,
  promptFor,
  isFirst = false
}) {
  const queue = splitChapter(text)
  const completed = []
  let currentMaster = structuredClone(masterFile),
    currentLedger = structuredClone(ledger)
  let calls = 0

  // ── Pass 1: Forensic Fact & Continuity Auditor ─────────────────────────────
  while (queue.length) {
    const part = queue.shift()
    if (++calls > 24)
      fail(
        'Chapter extraction exceeds the section limit; split this chapter into smaller chapters',
        413
      )
    const slices = pullSlices(scanEntities(part.text, currentLedger), currentMaster)
    const prompt = promptFor(
      chapterName,
      segmentScenes(part.text),
      slices,
      isFirst && completed.length === 0
    )
    if (part.text.length !== text.length)
      prompt[prompt.length - 1].content +=
        `\n[CHAPTER SECTION: characters ${part.start + 1}–${part.end} of ${text.length}. Extract only this section; the knowledge base includes earlier completed sections.]`
    let data
    try {
      const response = await ai.getChatCompletion(
        prompt,
        `consistency-ch-${chapterIndex + 1}-section`,
        2,
        500,
        {
          max_tokens: 4096,
          timeoutMs: 60000,
          response_format: { type: 'json_object' }
        }
      )
      data = validateExtraction(parseModelJson(response.content))
    } catch (error) {
      if (error.code !== 'AI_OUTPUT_TRUNCATED' || part.text.length <= 2000) throw error
      const smaller = splitChapter(part.text, Math.ceil(part.text.length / 2)).map((piece) => ({
        ...piece,
        start: piece.start + part.start,
        end: piece.end + part.start
      }))
      queue.unshift(...smaller)
      continue
    }
    data.timeline_events = data.timeline_events.map((event) => ({
      ...event,
      chapter_index: chapterIndex,
      chapter: chapterName
    }))
    currentMaster = mergeMasterFile(currentMaster, data)
    currentLedger = updateEntityLedger(currentLedger, data)
    completed.push({ ...part, data })
  }

  const timelineEvents = completed.flatMap((part) => part.data.timeline_events)
  let summary = completed[0].data.chapter_summary

  // ── Pass 2: Dedicated Chapter Narrative Summarizer (300-500 words) ─────────
  const consistencyController = require('../controllers/consistencyController')
  const getSummaryPrompt = consistencyController?.getChapterSummaryPrompt
  if (getSummaryPrompt) {
    try {
      const summaryResponse = await ai.getChatCompletion(
        getSummaryPrompt(chapterName, text, timelineEvents),
        `consistency-ch-${chapterIndex + 1}-narrative-summary`,
        2,
        500,
        {
          max_tokens: 1536,
          timeoutMs: 60000,
          response_format: { type: 'json_object' }
        }
      )
      const parsedSummary = parseModelJson(summaryResponse.content)
      if (
        parsedSummary &&
        typeof parsedSummary.summary === 'string' &&
        parsedSummary.summary.trim()
      ) {
        summary = {
          title: parsedSummary.title || chapterName || `Chapter ${chapterIndex + 1}`,
          summary: parsedSummary.summary.trim(),
          key_events: Array.isArray(parsedSummary.key_events)
            ? parsedSummary.key_events
            : timelineEvents.map((e) => e.summary).filter(Boolean)
        }
      }
    } catch (err) {
      console.warn(
        `[Consistency] Pass 2 narrative summary fallback for Chapter ${chapterIndex + 1}:`,
        err.message
      )
    }
  }

  return {
    masterFile: currentMaster,
    ledger: currentLedger,
    summary,
    contradictions: completed.flatMap((part) => part.data.contradictions),
    timelineEvents,
    result:
      completed.length === 1
        ? { ...completed[0].data, chapter_summary: summary }
        : {
            chapter_summary: summary,
            sections: completed.map((part) => part.data),
            contradictions: completed.flatMap((part) => part.data.contradictions)
          },
    coverage: {
      characters: text.length,
      sections: completed.length,
      ranges: completed.map(({ start, end }) => ({ start, end }))
    }
  }
}
module.exports = { splitChapter, validateExtraction, extractChapter }
