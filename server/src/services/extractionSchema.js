'use strict'
const { assertSafeJson } = require('./validation')
const object = (value) => value && typeof value === 'object' && !Array.isArray(value)
const invalid = (path = '$', expected = 'valid continuity schema', allowed) => {
  throw Object.assign(
    new Error(`Invalid nested continuity response at ${path}: expected ${expected}`),
    {
      status: 502,
      code: 'AI_EXTRACTION_SCHEMA_INVALID',
      retryable: false,
      validation: { path, expected, ...(allowed ? { allowed } : {}) }
    }
  )
}
function bounded(value, depth = 0) {
  if (depth > 10) invalid()
  if (typeof value === 'string' && value.length > 12000) invalid()
  if (Array.isArray(value) && value.length > 200) invalid()
  if (object(value) && Object.keys(value).length > 300) invalid()
  if (value && typeof value === 'object')
    for (const item of Object.values(value)) bounded(item, depth + 1)
}
function strings(value) {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) invalid()
}
function scalarFields(record, fields) {
  for (const field of fields)
    if (record[field] != null && typeof record[field] !== 'string') invalid()
}
function keys(record, allowed) {
  const unknown = Object.keys(record).find((key) => !allowed.includes(key))
  if (unknown) invalid(`$.${unknown}`, 'a recognized field', allowed)
}
function choice(record, keys, choices, path = '$') {
  for (const key of keys)
    if (record[key] != null && !choices.includes(record[key]))
      invalid(`${path}.${key}`, 'one allowed enum value', choices)
}
function validateNestedExtraction(data, sectionText) {
  if (!object(data)) invalid()
  try {
    assertSafeJson(data)
  } catch {
    invalid()
  }
  bounded(data)
  keys(data, [
    'chapter_summary',
    'story_framework',
    'plot_architecture',
    'alias_discoveries',
    'new_entities',
    'entity_updates',
    'timeline_events',
    'contradictions',
    'rule_candidates'
  ])
  if (!object(data.chapter_summary) || typeof data.chapter_summary.summary !== 'string') invalid()
  scalarFields(data.chapter_summary, ['title'])
  keys(data.chapter_summary, ['title', 'summary', 'key_events'])
  if (data.chapter_summary.key_events != null) strings(data.chapter_summary.key_events)
  for (const field of ['new_entities', 'entity_updates']) {
    if (!object(data[field])) invalid()
    for (const [group, records] of Object.entries(data[field])) {
      if (
        !['characters', 'locations', 'key_items', 'lore_rules'].includes(group) ||
        !object(records)
      )
        invalid()
      for (const [name, record] of Object.entries(records)) {
        if (!name.trim() || name.length > 200 || !object(record)) invalid()
        keys(record, [
          'name',
          'importance',
          'imp',
          'aliases',
          'status',
          'stat',
          'role',
          'role_or_faction',
          'phys',
          'physical_traits',
          'mot',
          'psychology_and_motivation',
          'death_confirmed',
          'death_details',
          'inv',
          'inventory',
          'inventory_and_weapons',
          'inj',
          'active_injuries',
          'new_inj',
          'new_injuries',
          'healed_inj',
          'healed_injuries',
          'description',
          'desc',
          'notes',
          'state',
          'type',
          't',
          'rule',
          'lim',
          'limitation'
        ])
        scalarFields(record, [
          'name',
          'role',
          'role_or_faction',
          'phys',
          'physical_traits',
          'mot',
          'psychology_and_motivation',
          'death_details',
          'desc',
          'description',
          'state',
          'notes',
          'rule',
          'lim',
          'limitation',
          'type',
          't',
          'stat',
          'status'
        ])
        if (record.aliases != null) strings(record.aliases)
        if (group !== 'characters') continue
        choice(
          record,
          ['status', 'stat'],
          ['alive', 'injured', 'deceased', 'unknown'],
          `${field}.${group}.${name}`
        )
        choice(
          record,
          ['importance', 'imp'],
          ['major', 'supporting', 'minor_extra'],
          `${field}.${group}.${name}`
        )
        if (record.death_confirmed != null && typeof record.death_confirmed !== 'boolean') invalid()
        for (const key of [
          'inv',
          'inventory',
          'inventory_and_weapons',
          'healed_inj',
          'healed_injuries'
        ])
          if (record[key] != null) strings(record[key])
        for (const key of ['inj', 'active_injuries', 'new_inj', 'new_injuries']) {
          if (record[key] == null) continue
          if (!Array.isArray(record[key])) invalid()
          for (const injury of record[key]) {
            if (!object(injury)) invalid()
            keys(injury, ['type', 't', 'location', 'loc', 'severity', 'sev'])
            scalarFields(injury, ['type', 't', 'location', 'loc'])
            choice(injury, ['severity', 'sev'], ['minor', 'moderate', 'severe', 'critical'])
          }
        }
      }
    }
  }
  if (!Array.isArray(data.timeline_events) || !Array.isArray(data.contradictions)) invalid()
  for (const event of data.timeline_events) {
    if (!object(event) || typeof event.summary !== 'string') invalid()
    keys(event, [
      'event_id',
      'time_of_day',
      'summary',
      'participants',
      'location',
      'chapter',
      'chapter_index',
      'quote',
      'source_start',
      'source_end',
      'narrative_time',
      'narrative_reality'
    ])
    scalarFields(event, [
      'event_id',
      'time_of_day',
      'location',
      'chapter',
      'quote',
      'narrative_time'
    ])
    choice(event, ['narrative_reality'], ['present', 'past', 'memory', 'dream', 'rumor', 'unknown'])
    if (
      event.quote != null &&
      (event.quote.length < 4 || (sectionText != null && !sectionText.includes(event.quote)))
    )
      invalid('timeline_events.quote', 'exact quote from this section')
    for (const field of ['source_start', 'source_end'])
      if (event[field] != null && (!Number.isSafeInteger(event[field]) || event[field] < 0))
        invalid(`timeline_events.${field}`, 'nonnegative source offset')
    if (event.participants != null) strings(event.participants)
  }
  for (const conflict of data.contradictions) {
    if (!object(conflict)) invalid()
    keys(conflict, [
      'severity',
      'entity',
      'type',
      'rule_id',
      'rule_version',
      'established_fact',
      'chapter_evidence',
      'explanation',
      'suggested_fix'
    ])
    choice(conflict, ['severity'], ['critical', 'warning', 'note'])
    choice(
      conflict,
      ['type'],
      [
        'inventory_weapon',
        'physical',
        'vitality_injury',
        'timeline_travel',
        'world_rule',
        'relationship'
      ]
    )
    scalarFields(conflict, [
      'entity',
      'rule_id',
      'established_fact',
      'chapter_evidence',
      'explanation',
      'suggested_fix'
    ])
    if (typeof conflict.chapter_evidence !== 'string' || !conflict.chapter_evidence.trim())
      invalid()
    if (sectionText != null && !sectionText.includes(conflict.chapter_evidence))
      invalid(
        'contradictions.chapter_evidence',
        'an exact contiguous quote from the current original section, without added quote marks or ellipses'
      )
    if (
      conflict.rule_version != null &&
      (!Number.isInteger(conflict.rule_version) || conflict.rule_version < 1)
    )
      invalid()
  }
  for (const field of ['story_framework', 'plot_architecture', 'alias_discoveries']) {
    if (data[field] == null) continue
    if (!object(data[field])) invalid()
    for (const value of Object.values(data[field])) {
      if (Array.isArray(value)) strings(value)
      else if (typeof value !== 'string') invalid()
    }
  }
  if (data.rule_candidates != null) validateRuleCandidates(data.rule_candidates, sectionText)
}
function validateRuleCandidates(candidates, sectionText, path = '$.rule_candidates') {
  if (!Array.isArray(candidates)) invalid(path, 'an array of rule proposals')
  if (candidates.length > 200) invalid(path, 'at most 200 rule proposals')
  assertSafeJson(candidates)
  bounded(candidates)
  for (const [index, candidate] of candidates.entries()) {
    const candidatePath = `${path}[${index}]`
    if (!object(candidate)) invalid(candidatePath, 'a rule proposal object')
    for (const field of ['statement', 'scope', 'conditions', 'category', 'targetId']) {
      if (candidate[field] != null && typeof candidate[field] !== 'string')
        invalid(`${candidatePath}.${field}`, 'text')
    }
    choice(candidate, ['operation'], ['add', 'explain', 'replace', 'exception'], candidatePath)
    if (typeof candidate.statement !== 'string' || !candidate.statement.trim())
      invalid(`${candidatePath}.statement`, 'a nonempty rule statement')
    if (!Array.isArray(candidate.evidence))
      invalid(`${candidatePath}.evidence`, 'an array of source quotes')
    for (const [evidenceIndex, evidence] of candidate.evidence.entries()) {
      const evidencePath = `${candidatePath}.evidence[${evidenceIndex}]`
      if (!object(evidence)) invalid(evidencePath, 'a source evidence object')
      if (typeof evidence.quote !== 'string' || !evidence.quote.trim())
        invalid(`${evidencePath}.quote`, 'a nonempty source quote')
      choice(
        evidence,
        ['kind'],
        ['narration', 'demonstration', 'dialogue', 'rumor', 'unknown'],
        evidencePath
      )
      if (sectionText != null && !sectionText.includes(evidence.quote))
        invalid(
          `${evidencePath}.quote`,
          'an exact contiguous quote from the original section, without paraphrasing, ellipses, or added quote marks'
        )
      for (const offset of ['start', 'end'])
        if (
          evidence[offset] != null &&
          (!Number.isInteger(evidence[offset]) || evidence[offset] < 0)
        )
          invalid(`${evidencePath}.${offset}`, 'a nonnegative section offset')
    }
  }
}
module.exports = { validateNestedExtraction, validateRuleCandidates }
