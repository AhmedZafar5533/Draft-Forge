/**
 * test-character-tracker.js
 *
 * Standalone acceptance test for the character extraction pipeline.
 * Runs directly in Node — no Electron or browser context required.
 *
 * Usage:
 * node test-character-tracker.js
 */

import initSqlJs from 'sql.js'
import nlp from 'compromise'

// ─── Inline DB helpers (in-memory sql.js) ───────────────────────────────────
let db = null

function setupDb(SQL) {
  db = new SQL.Database()
  db.run(`CREATE TABLE IF NOT EXISTS characters (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id TEXT NOT NULL,
    full_name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(project_id, full_name)
  )`)
  db.run(`CREATE TABLE IF NOT EXISTS character_mentions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id INTEGER NOT NULL,
    doc_id TEXT NOT NULL,
    snippet TEXT NOT NULL,
    mention_index INTEGER NOT NULL,
    created_at TEXT NOT NULL
  )`)
}

const getProjectCharacters = (projectId) => {
  const pId = projectId.replace(/'/g, "''")
  const res = db.exec(`SELECT id, full_name FROM characters WHERE project_id = '${pId}' ORDER BY full_name`)
  if (!res.length) return []
  return res[0].values.map(([id, full_name]) => ({ id, full_name }))
}
const upsertCharacter = (projectId, fullName) => {
  const now = new Date().toISOString()
  const pId = projectId.replace(/'/g, "''")
  const name = fullName.replace(/'/g, "''")
  db.run(`INSERT OR IGNORE INTO characters (project_id, full_name, created_at) VALUES ('${pId}', '${name}', '${now}')`)
  return db.exec(`SELECT id FROM characters WHERE project_id = '${pId}' AND full_name = '${name}'`)[0].values[0][0]
}
const clearMentionsForDoc = (docId) => {
  db.run(`DELETE FROM character_mentions WHERE doc_id = '${docId.replace(/'/g, "''")}'`)
}
const bulkInsertMentions = (mentions) => {
  if (!mentions.length) return
  const now = new Date().toISOString()
  db.run('BEGIN')
  for (const m of mentions) {
    const docId = m.doc_id.replace(/'/g, "''")
    const snippet = m.snippet.replace(/'/g, "''")
    db.run(`INSERT INTO character_mentions (character_id, doc_id, snippet, mention_index, created_at)
            VALUES (${m.character_id}, '${docId}', '${snippet}', ${m.mention_index}, '${now}')`)
  }
  db.run('COMMIT')
}

// ─── Inline extractor ────────────────────────────────────────────────────────
const FALSE_POSITIVES = new Set([
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december',
  'chapter', 'part', 'prologue', 'epilogue', 'book', 'section', 'volume',
  'north', 'south', 'east', 'west', 'northern', 'southern', 'eastern', 'western',
  'god', 'lord', 'lady', 'king', 'queen', 'sir', 'majesty', 'prince', 'princess',
  'i', 'he', 'she', 'they', 'we', 'it',
  'the', 'a', 'an', 'and', 'but', 'or', 'so', 'yet', 'for', 'nor',
  'in', 'on', 'at', 'of', 'to', 'by', 'up', 'as', 'if', 'is', 'be',
  'do', 'go', 'no', 'not', 'now', 'then', 'there', 'here', 'that', 'this',
  'true', 'false', 'new', 'old', 'once', 'still', 'just', 'very', 'quite',
  'rather', 'almost', 'again', 'also', 'only', 'even', 'such', 'much',
  'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen',
  'eighteen', 'nineteen', 'twenty', 'thirty', 'forty', 'fifty', 'sixty',
  'seventy', 'eighty', 'ninety', 'hundred', 'thousand', 'million',
  'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth',
  'ninth', 'tenth', 'last', 'next'
])
const NUMBER_TAGS = new Set(['Value', 'TextValue', 'Cardinal', 'Ordinal', 'NumericValue'])
const NOUN_TAGS = new Set(['Noun', 'ProperNoun', 'Adjective', 'Singular'])

function normalizeName(raw) {
  // We added a hyphen (-) to the trailing strip regex so dangling "Mary-" becomes "Mary"
  return raw.replace(/'s\b/gi, '').replace(/['".,!?;:-]+$/, '').replace(/^['"-]+/, '').trim()
}

function extractNamesFromSentence(sentenceText) {
  const sentDoc = nlp(sentenceText)
  const names = new Set()

  // 1. Regex Pre-pass for Hyphenated Names (Fixes Test 6)
  // Matches "Mary-Jane", "Jean-Luc", etc.
  const hyphenated = sentenceText.match(/\b[A-Z][a-z]+-[A-Z][a-z]+\b/g) || []
  hyphenated.forEach(n => names.add(n))

  // 2. Primary extraction (#Person)
  sentDoc.match('#Person').out('array').forEach(n => {
    const norm = normalizeName(n)
    if (norm.length >= 2 && !FALSE_POSITIVES.has(norm.toLowerCase())) names.add(norm)
  })

  // 3. Aggressive Fallback
  const termsJson = sentDoc.json()[0]?.terms ?? []
  for (const term of termsJson) {
    const tags = term.tags ?? []
    const text = term.text ?? ''
    if (!/^[A-Z]/.test(text)) continue

    const norm = normalizeName(text)
    const lower = norm.toLowerCase()

    if (norm.length < 2) continue
    if (FALSE_POSITIVES.has(lower)) continue
    if (tags.some(t => NUMBER_TAGS.has(t))) continue

    if (tags.includes('Possessive') || tags.some(t => NOUN_TAGS.has(t))) {
      names.add(norm)
    }
  }

  // 4. Fragment Cleanup (The Magic Trick)
  // If we found "Mary-Jane", remove the loose "Mary" and "Jane" fragments
  // If we found "Lyra Ashfen", remove the loose "Lyra" and "Ashfen" fragments
  const partsToRemove = new Set()
  for (const name of names) {
    if (name.includes('-')) name.split('-').forEach(p => partsToRemove.add(p))
    if (name.includes(' ')) name.split(' ').forEach(p => partsToRemove.add(p))
  }

  return [...names].filter(n => !partsToRemove.has(n))
}
function resolveToExisting(name, existingChars) {
  const nameLower = name.toLowerCase()
  const exact = existingChars.find(c => c.full_name.toLowerCase() === nameLower)
  if (exact) return exact.full_name
  const partial = existingChars.find(c => c.full_name.toLowerCase().split(/\s+/).includes(nameLower))
  return partial ? partial.full_name : null
}



function processChapterMentions(text, docId, projectId) {
  if (!text?.trim()) return { characters: [], mentionCount: 0 }
  const existingChars = getProjectCharacters(projectId)
  const sentences = nlp(text).sentences().json()
  const mentionRows = []
  const seenCanonical = {}
  let mentionIndex = 0

  for (const sentObj of sentences) {
    const sentText = sentObj.text?.trim()
    if (!sentText) continue
    const rawNames = extractNamesFromSentence(sentText)
    if (!rawNames.length) continue
    for (const name of rawNames) {
      const canonical = resolveToExisting(name, existingChars) ?? name
      let charId = seenCanonical[canonical]
      if (charId === undefined) {
        charId = upsertCharacter(projectId, canonical)
        seenCanonical[canonical] = charId
        if (!existingChars.find(c => c.full_name === canonical)) existingChars.push({ id: charId, full_name: canonical })
      }
      mentionRows.push({ character_id: charId, doc_id: docId, snippet: sentText, mention_index: mentionIndex++ })
    }
  }
  clearMentionsForDoc(docId)
  bulkInsertMentions(mentionRows)
  return { characters: [...new Set(Object.keys(seenCanonical))], mentionCount: mentionRows.length }
}

// ─── Test Runner ─────────────────────────────────────────────────────────────
const R = '\x1b[0m', G = '\x1b[32m', Re = '\x1b[31m', B = '\x1b[1m', Y = '\x1b[33m'
let passed = 0, failed = 0
function assert(label, cond, extra = '') {
  if (cond) { console.log(`  ${G}✓${R} ${label}`); passed++ }
  else { console.log(`  ${Re}✗${R} ${label}${extra ? ' — ' + extra : ''}`); failed++ }
}

async function run() {
  console.log(`\n${B}=== Zen Writer — Character Tracker Acceptance Test ===${R}\n`)
  const SQL = await initSqlJs()
  setupDb(SQL)
  const DOC_ID = 'chapter-1', PROJECT_ID = 'test-project'

  // ── Test 1: Basic extraction + possessive stripping ──────────────────────
  console.log(`${Y}[Test 1]${R} Possessive stripping & basic extraction`)
  db.run('DELETE FROM characters'); db.run('DELETE FROM character_mentions')
  const r1 = processChapterMentions("Kal's eyes crinkled. Eadric followed him.", DOC_ID, PROJECT_ID)
  assert('Extracted "Kal"', r1.characters.includes('Kal'), `chars: ${JSON.stringify(r1.characters)}`)
  assert('Extracted "Eadric"', r1.characters.includes('Eadric'), `chars: ${JSON.stringify(r1.characters)}`)

  // ── Test 2: Idempotency (re-save replaces mentions) ──────────────────────
  console.log(`\n${Y}[Test 2]${R} Re-save idempotency`)
  const r2 = processChapterMentions("Eadric drew his sword.", DOC_ID, PROJECT_ID)
  const count2 = db.exec(`SELECT COUNT(*) FROM character_mentions WHERE doc_id = '${DOC_ID}'`)[0].values[0][0]
  assert('Old mentions replaced', count2 === r2.mentionCount, `DB has ${count2}, extractor returned ${r2.mentionCount}`)

  // ── Test 3: First-name → full-name alias resolution ──────────────────────
  console.log(`\n${Y}[Test 3]${R} First-name resolution`)
  db.run('DELETE FROM characters'); db.run('DELETE FROM character_mentions')
  const now = new Date().toISOString()
  db.run(`INSERT INTO characters (project_id, full_name, created_at) VALUES ('${PROJECT_ID}', 'Lyra Ashfen', '${now}')`)
  const r3 = processChapterMentions("Lyra smiled at the crowd.", 'doc-3', PROJECT_ID)
  assert('"Lyra" resolves to "Lyra Ashfen"', r3.characters.includes('Lyra Ashfen'), `chars: ${JSON.stringify(r3.characters)}`)

  // ── Test 4: False positive filter ────────────────────────────────────────
  console.log(`\n${Y}[Test 4]${R} Standard False positive filter`)
  db.run('DELETE FROM characters'); db.run('DELETE FROM character_mentions')
  const r4 = processChapterMentions("On Monday, Chapter Two begins. March was cold.", 'doc-4', PROJECT_ID)
  assert('Ignored days/months', !r4.characters.includes('Monday') && !r4.characters.includes('March'), `chars: ${JSON.stringify(r4.characters)}`)

  // ── NEW TESTS BEGIN HERE ─────────────────────────────────────────────────

  // ── Test 5: Fantasy, Sci-Fi, and Non-Standard Names ──────────────────────
  console.log(`\n${Y}[Test 5]${R} Fantasy & Sci-Fi Names`)
  db.run('DELETE FROM characters'); db.run('DELETE FROM character_mentions')
  const r5 = processChapterMentions("Xylar adjusted his visor. Kael'thas summoned the fire. Aeliana watched from the shadows.", 'doc-5', PROJECT_ID)
  assert('Extracted "Xylar"', r5.characters.includes('Xylar'), `chars: ${JSON.stringify(r5.characters)}`)
  assert('Extracted "Kael\'thas" (handles inner apostrophe)', r5.characters.includes("Kael'thas"), `chars: ${JSON.stringify(r5.characters)}`)
  assert('Extracted "Aeliana"', r5.characters.includes('Aeliana'), `chars: ${JSON.stringify(r5.characters)}`)

  // ── Test 6: Multi-word and Hyphenated Names ──────────────────────────────
  console.log(`\n${Y}[Test 6]${R} Multi-word & Hyphenated Names`)
  db.run('DELETE FROM characters'); db.run('DELETE FROM character_mentions')
  const r6 = processChapterMentions("Mary-Jane looked at Jean-Luc. Von Doom laughed.", 'doc-6', PROJECT_ID)
  assert('Extracted "Mary-Jane"', r6.characters.includes('Mary-Jane'), `chars: ${JSON.stringify(r6.characters)}`)
  assert('Extracted "Jean-Luc"', r6.characters.includes('Jean-Luc'), `chars: ${JSON.stringify(r6.characters)}`)
  // Note: compromise often splits "Von Doom", this tests if your logic captures the whole name or at least the parts.
  assert('Extracted "Von Doom" (or parts)', r6.characters.some(c => c.includes('Doom')), `chars: ${JSON.stringify(r6.characters)}`)

  // ── Test 7: Titles and Honorifics ────────────────────────────────────────
  console.log(`\n${Y}[Test 7]${R} Titles and Honorifics`)
  db.run('DELETE FROM characters'); db.run('DELETE FROM character_mentions')
  const r7 = processChapterMentions("Captain Thorne plotted the course. Doctor Aris disagreed.", 'doc-7', PROJECT_ID)
  // Ideally it extracts "Captain Thorne" or just "Thorne". We assert "Thorne" is found.
  assert('Extracted "Thorne"', r7.characters.some(c => c.includes('Thorne')), `chars: ${JSON.stringify(r7.characters)}`)
  assert('Extracted "Aris"', r7.characters.some(c => c.includes('Aris')), `chars: ${JSON.stringify(r7.characters)}`)

  // ── Test 8: Aggressive Sentence Starters (The Danger Zone) ───────────────
  console.log(`\n${Y}[Test 8]${R} Sentence Starters (Avoiding False Positives)`)
  db.run('DELETE FROM characters'); db.run('DELETE FROM character_mentions')
  const r8 = processChapterMentions("Suddenly, the door opened. Running down the hall, he panicked. However, Kal remained calm.", 'doc-8', PROJECT_ID)
  assert('Ignored "Suddenly"', !r8.characters.includes('Suddenly'), `chars: ${JSON.stringify(r8.characters)}`)
  assert('Ignored "Running"', !r8.characters.includes('Running'), `chars: ${JSON.stringify(r8.characters)}`)
  assert('Ignored "However"', !r8.characters.includes('However'), `chars: ${JSON.stringify(r8.characters)}`)
  assert('Extracted "Kal"', r8.characters.includes('Kal'), `chars: ${JSON.stringify(r8.characters)}`)

  // ── Summary ───────────────────────────────────────────────────────────────
  console.log(`\n${B}─── Results ───${R}`)
  console.log(`  ${G}Passed${R}: ${passed}`)
  if (failed > 0) console.log(`  ${Re}Failed${R}: ${failed}`)
  if (failed === 0) console.log(`\n${G}${B}✔ All tests passed!${R}\n`)
  else { console.log(`\n${Re}${B}✖ ${failed} test(s) failed. Time to tweak the heuristic!${R}\n`); process.exit(1) }
}

run().catch(err => { console.error('Test error:', err); process.exit(1) })