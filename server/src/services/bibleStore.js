'use strict'
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const EMPTY_BIBLE = {
  metadata: {
    title: '',
    genre: '',
    tone: '',
    themes: [],
    pov_style: '',
    narrative_tense: '',
    target_audience: ''
  },
  world: {
    setting: '',
    factions: [],
    lore: []
  },
  characters: [],
  plot: {
    premise: '',
    acts: [],
    chapter_log: [], // [{ ch, summary, themes[] }]
    open_threads: []
  },
  style_guide: {
    author_notes: '',
    motifs: [],
    tone_markers: []
  }
}

const { fail, assertSafeJson, assertIdentifier } = require('./validation')
const scalarFields = {
  metadata: ['title', 'genre', 'tone', 'pov_style', 'narrative_tense', 'target_audience'],
  world: ['setting'],
  plot: ['premise'],
  style_guide: ['author_notes']
}
const arrayFields = {
  metadata: ['themes'],
  world: ['factions', 'lore'],
  plot: ['open_threads', 'chapter_log'],
  style_guide: ['motifs', 'tone_markers']
}
const characterFields = new Set([
  'name',
  'age',
  'gender',
  'role',
  'motivation',
  'traits',
  'arc_status',
  'secret',
  'voice',
  'relationships',
  'backstory',
  'key_item',
  'appearance',
  'status',
  'aliases',
  'authorship'
])
const characterArrays = new Set(['traits', 'relationships', 'aliases'])

function validateBible(bible) {
  assertSafeJson(bible)
  if (!bible || Array.isArray(bible) || typeof bible !== 'object') fail('Invalid bible')
  for (const key of Object.keys(bible))
    if (!['metadata', 'world', 'characters', 'plot', 'style_guide', '_revision'].includes(key))
      fail(`Unknown bible field: ${key}`)
  for (const group of ['metadata', 'world', 'plot', 'style_guide']) {
    const obj = bible[group]
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) fail(`Invalid ${group}`)
    const allowed = [
      ...scalarFields[group],
      ...arrayFields[group],
      ...(group === 'plot' ? ['acts'] : [])
    ]
    for (const key of Object.keys(obj))
      if (!allowed.includes(key)) fail(`Unknown field: ${group}.${key}`)
    for (const key of scalarFields[group])
      if (obj[key] != null && typeof obj[key] !== 'string') fail(`${group}.${key} must be text`)
    for (const key of arrayFields[group])
      if (obj[key] != null && !Array.isArray(obj[key])) fail(`${group}.${key} must be an array`)
    if (
      group === 'plot' &&
      obj.acts != null &&
      typeof obj.acts !== 'string' &&
      !Array.isArray(obj.acts)
    )
      fail('plot.acts must be text or an array')
  }
  if (!Array.isArray(bible.characters)) fail('characters must be an array')
  for (const char of bible.characters) {
    if (!char || typeof char.name !== 'string' || !char.name.trim())
      fail('Character name is required')
    for (const [key, val] of Object.entries(char)) {
      if (!characterFields.has(key)) fail(`Unknown character field: ${key}`)
      if (
        characterArrays.has(key)
          ? !Array.isArray(val)
          : typeof val !== 'string' && !(key === 'age' && typeof val === 'number')
      )
        fail(`Invalid character ${key}`)
    }
  }
  return bible
}

function getProjectKey(projectId, ownerId) {
  assertIdentifier(projectId)
  assertIdentifier(ownerId, 'owner')
  return crypto
    .createHash('sha256')
    .update(JSON.stringify([ownerId, projectId]))
    .digest('hex')
}

function createBibleStore(root = path.join(__dirname, '..', '..', 'data', 'owned-bibles')) {
  const fileFor = (project, owner) => path.join(root, `${getProjectKey(project, owner)}.json`)
  function read(project, owner) {
    const file = fileFor(project, owner)
    if (!fs.existsSync(file))
      return { bible: { ...structuredClone(EMPTY_BIBLE), _revision: 0 }, log: [] }
    const record = JSON.parse(fs.readFileSync(file, 'utf8'))
    validateBible(record.bible)
    return record
  }
  function write(project, owner, record) {
    fs.mkdirSync(root, { recursive: true })
    const target = fileFor(project, owner)
    const temp = target + '.' + crypto.randomUUID() + '.tmp'
    let descriptor
    try {
      descriptor = fs.openSync(temp, 'wx', 0o600)
      fs.writeFileSync(descriptor, JSON.stringify(record, null, 2))
      fs.fsyncSync(descriptor)
      fs.closeSync(descriptor)
      descriptor = undefined
      fs.renameSync(temp, target)
      if (process.platform !== 'win32') {
        descriptor = fs.openSync(root, 'r')
        fs.fsyncSync(descriptor)
        fs.closeSync(descriptor)
        descriptor = undefined
      }
    } finally {
      if (descriptor !== undefined) fs.closeSync(descriptor)
      if (fs.existsSync(temp)) fs.unlinkSync(temp)
    }
  }
  function saveStoryBible(project, bible, owner, expectedRevision, patch = null) {
    validateBible(bible)
    const record = read(project, owner)
    if (!Number.isInteger(expectedRevision) || expectedRevision !== record.bible._revision)
      fail('Story bible changed. Reload it before saving.', 409)
    const saved = { ...structuredClone(bible), _revision: expectedRevision + 1 }
    const log = patch
      ? [{ patch, applied_at: new Date().toISOString() }, ...record.log].slice(0, 100)
      : record.log
    write(project, owner, { bible: saved, log })
    return saved
  }
  function applyBiblePatch(project, patch, owner, expectedRevision) {
    assertSafeJson(patch)
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) fail('Invalid patch')
    for (const key of Object.keys(patch))
      if (
        !['adding', 'modifying', 'removing', 'consequences', 'conflicts_with_bible'].includes(key)
      )
        fail('Unknown patch operation')
    const bible = structuredClone(read(project, owner).bible)
    function target(field, create) {
      if (typeof field !== 'string') fail('Patch field is required')
      const parts = field.split('.')
      if (parts.some((key) => !key || ['__proto__', 'constructor', 'prototype'].includes(key)))
        fail('Unsafe patch path')
      if (parts[0] === 'characters' && parts.length >= 2) {
        const rest = parts.slice(1).join('.')
        const existing = bible.characters
          .slice()
          .sort((a, b) => b.name.length - a.name.length)
          .find(
            (c) =>
              rest.toLowerCase() === c.name.toLowerCase() ||
              rest.toLowerCase().startsWith(c.name.toLowerCase() + '.')
          )
        const lastKey = parts.at(-1)
        const hasField = existing
          ? rest.length > existing.name.length
          : characterFields.has(lastKey) && parts.length >= 3
        const name = existing?.name || (hasField ? parts.slice(1, -1).join('.') : rest)
        const key = hasField ? (existing ? rest.slice(existing.name.length + 1) : lastKey) : null
        if (key && !characterFields.has(key)) fail('Unknown character field')
        let char = existing
        if (!char && create) {
          char = { name }
          bible.characters.push(char)
        }
        if (!key) return { char, name, wholeCharacter: true }
        return { object: char, key }
      }
      if (parts.length !== 2 || !Object.hasOwn(bible, parts[0]) || parts[0] === '_revision')
        fail('Invalid patch path')
      const allowed = [
        ...(scalarFields[parts[0]] || []),
        ...(arrayFields[parts[0]] || []),
        ...(parts[0] === 'plot' ? ['acts'] : [])
      ]
      if (!allowed.includes(parts[1])) fail('Unknown patch field')
      return { object: bible[parts[0]], key: parts[1] }
    }
    for (const operation of ['adding', 'modifying', 'removing']) {
      const entries = patch[operation] || []
      if (!Array.isArray(entries) || entries.length > 200) fail('Invalid patch entries')
      for (const raw of entries) {
        const item = typeof raw === 'string' ? { field: raw } : raw
        if (!item || typeof item !== 'object') fail('Invalid patch entry')
        const t = target(item.field, operation === 'adding')
        const value = operation === 'modifying' ? (item.updated ?? item.to) : item.value
        if (t.wholeCharacter) {
          if (operation === 'removing')
            bible.characters = bible.characters.filter((c) => c !== t.char)
          else if (value && typeof value === 'object' && !Array.isArray(value))
            Object.assign(t.char, value, { name: t.name })
          else fail('Whole-character additions and edits require an object')
          continue
        }
        if (!t.object) fail('Character not found')
        if (operation === 'removing') {
          if (Array.isArray(t.object[t.key])) {
            if (item.value == null) fail('An array removal must specify its value')
            t.object[t.key] = t.object[t.key].filter(
              (v) => JSON.stringify(v) !== JSON.stringify(item.value)
            )
          } else t.object[t.key] = ''
        } else if (operation === 'adding' && Array.isArray(t.object[t.key])) {
          for (const v of Array.isArray(value) ? value : [value]) {
            if (!t.object[t.key].some((old) => JSON.stringify(old) === JSON.stringify(v)))
              t.object[t.key].push(v)
          }
        } else t.object[t.key] = structuredClone(value)
      }
    }
    for (const consequence of patch.consequences || []) {
      const text = typeof consequence === 'string' ? consequence : consequence.description
      if (
        text &&
        (typeof consequence === 'string' ||
          consequence.action_required ||
          ['high', 'medium'].includes(consequence.severity)) &&
        !bible.plot.open_threads.includes(text)
      )
        bible.plot.open_threads.push(text)
    }
    return saveStoryBible(project, bible, owner, expectedRevision, patch)
  }
  return {
    getStoryBible: (project, owner) => read(project, owner).bible,
    saveStoryBible,
    applyBiblePatch,
    getChangeLog: (project, limit = 5, owner) => read(project, owner).log.slice(0, limit)
  }
}

module.exports = { EMPTY_BIBLE, validateBible, createBibleStore, ...createBibleStore() }
