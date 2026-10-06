'use strict'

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
  const sceneBreakRegex =
    /(?:\r?\n\s*){2,}(?:(?:\*\s*){3,}|(?:-\s*){3,}|(?:#\s*){3,}|~{3,}|_{3,})(?:\s*\r?\n){1,}/g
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
    const holder =
      typeof itemData === 'object'
        ? itemData.current_holder || itemData.holder || itemData.state || ''
        : String(itemData)
    for (const charName of Object.keys(slices.characters)) {
      if (typeof holder === 'string' && holder.toLowerCase().includes(charName.toLowerCase())) {
        slices.key_items[itemName] = itemData
      }
    }
  }

  // 2. Pull closely bound companions/relationships if mentioned or actively linked
  for (const [, charData] of Object.entries(slices.characters)) {
    if (Array.isArray(charData.relationships)) {
      for (const rel of charData.relationships) {
        for (const [otherName, otherData] of Object.entries(masterFile.characters || {})) {
          if (
            !slices.characters[otherName] &&
            typeof rel === 'string' &&
            rel.toLowerCase().includes(otherName.toLowerCase())
          ) {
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
function normalizeInventory(value) {
  return (value == null ? [] : Array.isArray(value) ? value.flat(Infinity) : [value]).filter(
    (item) => item != null && item !== ''
  )
}
function deepMergeEntity(existing, update) {
  if (!existing || typeof existing !== 'object') return update
  if (!update || typeof update !== 'object') return existing
  update = {
    ...update
  }
  const merged = {
    ...existing
  }

  // ── Death Safety Guard ──
  const DEATH_STATUSES = ['dead', 'deceased', 'killed', 'died', 'perished', 'slain']
  if (update.status && DEATH_STATUSES.includes(String(update.status).toLowerCase())) {
    if (!update.death_details && !update.death_confirmed) {
      console.warn(
        `[Consistency] Blocked implicit death status for "${existing.name || 'unknown'}".`
      )
      delete update.status
    }
  }
  for (const key of Object.keys(update)) {
    const val = update[key]
    if (val === undefined) continue
    if (val === null) {
      if (key !== 'active_injuries') delete merged[key]
      continue
    }
    const oldVal = merged[key]
    if (Array.isArray(val)) {
      if (
        Array.isArray(oldVal) &&
        ['aliases', 'themes', 'relationships', 'active_injuries'].includes(key)
      ) {
        merged[key] = deduplicateArray([...oldVal, ...val])
      } else {
        merged[key] = deduplicateArray(val)
      }
    } else if (
      typeof val === 'object' &&
      !Array.isArray(val) &&
      typeof oldVal === 'object' &&
      !Array.isArray(oldVal)
    ) {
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
  if (
    Array.isArray(update.healed_injuries) &&
    update.healed_injuries.length > 0 &&
    Array.isArray(merged.active_injuries)
  ) {
    const healedSet = new Set(update.healed_injuries.map((h) => String(h).toLowerCase()))
    merged.active_injuries = merged.active_injuries.filter(
      (inj) =>
        !healedSet.has(
          String(typeof inj === 'string' ? inj : inj.type || inj.injury_type || '').toLowerCase()
        ) &&
        !healedSet.has(
          String(
            typeof inj === 'object' && inj ? inj.location || inj.injury_location || '' : ''
          ).toLowerCase()
        )
    )
  }
  if (Object.hasOwn(update, 'inventory_and_weapons'))
    merged.inventory = merged.inventory_and_weapons = normalizeInventory(
      update.inventory_and_weapons
    )
  return merged
}
function mergeMasterFile(master, extractedData, { protectRules = false } = {}) {
  const target = {
    story_framework: {
      premise: extractedData.story_framework?.premise || master.story_framework?.premise || '',
      themes: deduplicateArray([
        ...(master.story_framework?.themes || []),
        ...(extractedData.story_framework?.themes || [])
      ]),
      tone_and_style:
        extractedData.story_framework?.tone_and_style ||
        master.story_framework?.tone_and_style ||
        '',
      setting_overview:
        extractedData.story_framework?.setting_overview ||
        master.story_framework?.setting_overview ||
        ''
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
    characters: {
      ...(master.characters || {})
    },
    locations: {
      ...(master.locations || master.locations_settings || {})
    },
    lore_rules: {
      ...(master.lore_rules || master.power_systems || {})
    },
    key_items: {
      ...(master.key_items || master.key_objects_items || {})
    },
    timeline: [...(master.timeline || [])]
  }

  // Merge new entities
  if (extractedData.new_entities) {
    const { characters, locations, lore_rules, key_items } = extractedData.new_entities
    if (characters) {
      for (const [name, data] of Object.entries(characters)) {
        target.characters[name] = deepMergeEntity(
          target.characters[name] || {
            name,
            status: 'unknown'
          },
          data
        )
      }
    }
    if (locations) {
      for (const [name, data] of Object.entries(locations)) {
        target.locations[name] = data
      }
    }
    if (lore_rules && !protectRules) {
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
    const { characters, locations, key_items, lore_rules } = extractedData.entity_updates
    if (characters) {
      for (const [name, data] of Object.entries(characters)) {
        target.characters[name] = deepMergeEntity(
          target.characters[name] || {
            name
          },
          data
        )
      }
    }
    if (locations) {
      for (const [name, data] of Object.entries(locations)) {
        target.locations[name] = deepMergeEntity(
          target.locations[name] || {
            name
          },
          data
        )
      }
    }
    if (lore_rules && !protectRules) {
      for (const [name, data] of Object.entries(lore_rules))
        target.lore_rules[name] = deepMergeEntity(target.lore_rules[name] || {}, data)
    }
    if (key_items) {
      for (const [name, data] of Object.entries(key_items)) {
        target.key_items[name] = deepMergeEntity(
          target.key_items[name] || {
            name
          },
          data
        )
      }
    }
  }
  const threadKey = (item) =>
    typeof item === 'string'
      ? item.trim().toLowerCase()
      : item.id ||
        (item.title || item.thread || item.description || JSON.stringify(item)).trim().toLowerCase()
  const resolved = new Set(target.plot_architecture.resolved_plot_threads.map(threadKey))
  target.plot_architecture.active_plot_threads =
    target.plot_architecture.active_plot_threads.filter((item) => !resolved.has(threadKey(item)))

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
function updateEntityLedger(ledger, extractedData, { protectRules = false } = {}) {
  const target = {
    ...ledger
  }

  // Index new entities
  if (extractedData.new_entities) {
    const { characters, locations, lore_rules, key_items } = extractedData.new_entities
    const addEntities = (group, type) => {
      if (!group) return
      for (const [name, data] of Object.entries(group)) {
        if (!target[name]) {
          target[name] = {
            canonical: name,
            type,
            aliases: data.aliases || []
          }
        }
        if (Array.isArray(data.aliases)) {
          for (const alias of data.aliases) {
            if (!target[alias]) {
              target[alias] = {
                canonical: name,
                type
              }
            }
          }
        }
      }
    }
    addEntities(characters, 'characters')
    addEntities(locations, 'locations')
    if (!protectRules) addEntities(lore_rules, 'lore_rules')
    addEntities(key_items, 'key_items')
  }

  // Index discovered aliases
  if (extractedData.alias_discoveries) {
    for (const [canonical, aliases] of Object.entries(extractedData.alias_discoveries)) {
      if (!Array.isArray(aliases)) continue
      if (target[canonical]) {
        target[canonical].aliases = deduplicateArray([
          ...(target[canonical].aliases || []),
          ...aliases
        ])
      }
      for (const alias of aliases) {
        if (!target[alias]) {
          const entityType = target[canonical]?.type || 'characters'
          target[alias] = {
            canonical,
            type: entityType
          }
        }
      }
    }
  }
  return target
}
module.exports = {
  scanEntities,
  segmentScenes,
  pullSlices,
  deepMergeEntity,
  normalizeInventory,
  deduplicateArray,
  mergeMasterFile,
  updateEntityLedger
}
