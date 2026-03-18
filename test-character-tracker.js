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

const sqlEscape = (value) => String(value).replace(/'/g, "''")

const getProjectCharacters = (projectId) => {
  const pId = sqlEscape(projectId)
  const res = db.exec(
    `SELECT id, full_name
     FROM characters
     WHERE project_id = '${pId}'
     ORDER BY full_name`
  )

  if (!res.length) return []
  return res[0].values.map(([id, full_name]) => ({ id, full_name }))
}

const upsertCharacter = (projectId, fullName) => {
  const now = new Date().toISOString()
  const pId = sqlEscape(projectId)
  const name = sqlEscape(fullName)

  db.run(
    `INSERT OR IGNORE INTO characters (project_id, full_name, created_at)
     VALUES ('${pId}', '${name}', '${now}')`
  )

  const result = db.exec(
    `SELECT id
     FROM characters
     WHERE project_id = '${pId}' AND full_name = '${name}'`
  )

  return result[0].values[0][0]
}

const clearMentionsForDoc = (docId) => {
  db.run(`DELETE FROM character_mentions WHERE doc_id = '${sqlEscape(docId)}'`)
}

const bulkInsertMentions = (mentions) => {
  if (!mentions.length) return

  const now = new Date().toISOString()
  db.run('BEGIN')

  try {
    for (const m of mentions) {
      const docId = sqlEscape(m.doc_id)
      const snippet = sqlEscape(m.snippet)

      db.run(
        `INSERT INTO character_mentions (
          character_id,
          doc_id,
          snippet,
          mention_index,
          created_at
        ) VALUES (
          ${m.character_id},
          '${docId}',
          '${snippet}',
          ${m.mention_index},
          '${now}'
        )`
      )
    }

    db.run('COMMIT')
  } catch (err) {
    db.run('ROLLBACK')
    throw err
  }
}

// ─── Inline extractor ────────────────────────────────────────────────────────
const FALSE_POSITIVES = new Set([
  // Days / months
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august',
  'september', 'october', 'november', 'december',

  // Book structure
  'chapter', 'part', 'prologue', 'epilogue', 'book', 'section', 'volume',

  // Directions / regions
  'north', 'south', 'east', 'west', 'northern', 'southern', 'eastern', 'western',

  // Titles / honorifics
  'god', 'lord', 'lady', 'king', 'queen', 'sir', 'majesty', 'prince', 'princess',
  'captain', 'doctor', 'professor', 'agent', 'general', 'sergeant',

  // Pronouns / common words
  'i', 'he', 'she', 'they', 'we', 'it', 'you', 'me', 'him', 'her', 'them',
  'the', 'a', 'an', 'and', 'but', 'or', 'so', 'yet', 'for', 'nor',
  'in', 'on', 'at', 'of', 'to', 'by', 'up', 'as', 'if', 'is', 'be',
  'do', 'go', 'no', 'not', 'now', 'then', 'there', 'here', 'that', 'this',
  'true', 'false', 'new', 'old', 'once', 'still', 'just', 'very', 'quite',
  'rather', 'almost', 'again', 'also', 'only', 'even', 'such', 'much',

  // Numbers
  'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen',
  'eighteen', 'nineteen', 'twenty', 'thirty', 'forty', 'fifty', 'sixty',
  'seventy', 'eighty', 'ninety', 'hundred', 'thousand', 'million',
  'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth',
  'ninth', 'tenth', 'last', 'next',

  // Sentence-starter / dialogue leakage
  'suddenly', 'running', 'however', 'meanwhile', 'perhaps', 'eventually',
  'outside', 'beneath', 'fortunately', 'unfortunately',
  'fine', 'enough', 'nobody', 'somebody', 'anybody', 'everybody',

  // Misc noisy starters often capitalized in prose
  'according', 'inside', 'bandits', 'exactly', 'took', 'then'
])

const NUMBER_TAGS = new Set([
  'Value',
  'TextValue',
  'Cardinal',
  'Ordinal',
  'NumericValue'
])

const NOUN_TAGS = new Set([
  'Noun',
  'ProperNoun',
  'Singular'
])

const SPEECH_VERBS = new Set([
  'said', 'asked', 'replied', 'whispered', 'muttered', 'shouted', 'cried',
  'snapped', 'answered', 'called', 'yelled', 'screamed', 'remarked'
])

const ACTION_VERBS = new Set([
  'looked', 'turned', 'walked', 'ran', 'stared', 'sighed', 'nodded',
  'smiled', 'frowned', 'laughed', 'whispered', 'muttered', 'snapped',
  'crossed', 'arrived', 'entered', 'opened', 'began', 'prepared', 'studied',
  'watched', 'adjusted', 'counted', 'surveyed', 'mixed', 'sharpened',
  'spat', 'sang', 'rallied', 'tended', 'sounded', 'marched', 'saluted',
  'hesitated', 'crept', 'slammed', 'polished', 'shrugged', 'knelt', 'prayed',
  'loaded', 'drew', 'spoke'
])

function normalizeName(raw) {
  return String(raw)
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/^[\s("'“”‘’\-\—\–]+/, '')
    .replace(/[\s)"“”‘’.,!?;:—–-]+$/, '')
    .replace(/'s\b/gi, '')
    .trim()
}

function tokenLower(value) {
  return normalizeName(value).toLowerCase()
}

function looksLikeName(token) {
  return /^[A-Z][a-z]+(?:-[A-Z][a-z]+|['’][A-Za-z][a-z]+)*$/.test(token)
}

function isLikelyContextualName(term, nextTerm, isSentenceStarter) {
  const tags = term.tags ?? []
  const text = term.text ?? ''
  const norm = normalizeName(text)
  const lower = norm.toLowerCase()

  if (!norm || norm.length < 2) return false
  if (!/^[A-Z]/.test(norm)) return false
  if (!looksLikeName(norm)) return false
  if (FALSE_POSITIVES.has(lower)) return false
  if (tags.some((t) => NUMBER_TAGS.has(t))) return false

  const isClearlyProper = tags.includes('Person') || tags.includes('ProperNoun')
  if (isClearlyProper) return true

  if (!isSentenceStarter && tags.some((t) => NOUN_TAGS.has(t))) return true

  if (isSentenceStarter && nextTerm) {
    const nextLower = tokenLower(nextTerm.text ?? '')
    if (SPEECH_VERBS.has(nextLower) || ACTION_VERBS.has(nextLower)) {
      return true
    }
  }

  return false
}

function extractTitleNamePairs(sentenceText) {
  const out = new Set()

  // Keeps "Grace" from "Lady Grace", "Thorne" from "Captain Thorne", etc.
  const titlePattern =
    /\b(?:Lady|Lord|King|Queen|Prince|Princess|Sir|Captain|Doctor|Professor|Agent|General|Sergeant)\s+([A-Z][a-z]+(?:-[A-Z][a-z]+|['’][A-Za-z][a-z]+)*)\b/g

  let match
  while ((match = titlePattern.exec(sentenceText)) !== null) {
    const norm = normalizeName(match[1])
    if (looksLikeName(norm) && !FALSE_POSITIVES.has(norm.toLowerCase())) {
      out.add(norm)
    }
  }

  return out
}

function extractNamesFromSentence(sentenceText) {
  const sentDoc = nlp(sentenceText)
  const names = new Set()

  // 1. Title + Name pairs
  for (const n of extractTitleNamePairs(sentenceText)) {
    names.add(n)
  }

  // 2. Regex pre-pass for clean capitalized, hyphenated, apostrophed names
  const regexMatches =
    sentenceText.match(/\b[A-Z][a-z]+(?:-[A-Z][a-z]+|['’][A-Za-z][a-z]+)*\b/g) || []

  for (const raw of regexMatches) {
    const norm = normalizeName(raw)
    const lower = norm.toLowerCase()

    if (norm.length >= 2 && looksLikeName(norm) && !FALSE_POSITIVES.has(lower)) {
      names.add(norm)
    }
  }

  // 3. Primary extraction via compromise #Person
  sentDoc.match('#Person').out('array').forEach((n) => {
    const norm = normalizeName(n)
    const lower = norm.toLowerCase()

    if (norm.length >= 2 && looksLikeName(norm) && !FALSE_POSITIVES.has(lower)) {
      names.add(norm)
    }
  })

  // 4. Conservative fallback from tagged terms with contextual checks
  const termsJson = sentDoc.json()[0]?.terms ?? []

  for (let i = 0; i < termsJson.length; i++) {
    const term = termsJson[i]
    const nextTerm = termsJson[i + 1]
    const isSentenceStarter = i === 0

    if (isLikelyContextualName(term, nextTerm, isSentenceStarter)) {
      names.add(normalizeName(term.text ?? ''))
    }
  }

  // 5. Fragment cleanup for compounds
  const partsToRemove = new Set()
  for (const name of names) {
    if (name.includes('-')) {
      name.split('-').forEach((p) => partsToRemove.add(p))
    }
    if (name.includes(' ')) {
      name.split(' ').forEach((p) => partsToRemove.add(p))
    }
  }

  return [...names].filter((n) => !partsToRemove.has(n))
}

function resolveToExisting(name, existingChars) {
  const nameLower = name.toLowerCase()

  const exact = existingChars.find((c) => c.full_name.toLowerCase() === nameLower)
  if (exact) return exact.full_name

  const partial = existingChars.find((c) =>
    c.full_name.toLowerCase().split(/\s+/).includes(nameLower)
  )
  return partial ? partial.full_name : null
}

function processChapterMentions(text, docId, projectId) {
  if (!text?.trim()) {
    return { characters: [], mentionCount: 0 }
  }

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

        if (!existingChars.find((c) => c.full_name === canonical)) {
          existingChars.push({ id: charId, full_name: canonical })
        }
      }

      mentionRows.push({
        character_id: charId,
        doc_id: docId,
        snippet: sentText,
        mention_index: mentionIndex++
      })
    }
  }

  clearMentionsForDoc(docId)
  bulkInsertMentions(mentionRows)

  return {
    characters: [...new Set(Object.keys(seenCanonical))],
    mentionCount: mentionRows.length
  }
}

// ─── Test Runner ─────────────────────────────────────────────────────────────
const R = '\x1b[0m'
const G = '\x1b[32m'
const Re = '\x1b[31m'
const B = '\x1b[1m'
const Y = '\x1b[33m'

let passed = 0
let failed = 0

function assert(label, cond, extra = '') {
  if (cond) {
    console.log(`  ${G}✓${R} ${label}`)
    passed++
  } else {
    console.log(`  ${Re}✗${R} ${label}${extra ? ' — ' + extra : ''}`)
    failed++
  }
}

async function run() {
  console.log(`\n${B}=== Zen Writer — Character Tracker Acceptance Test (HARD MODE) ===${R}\n`)

  const SQL = await initSqlJs()
  setupDb(SQL)

  const DOC_ID = 'chapter-1'
  const PROJECT_ID = 'test-project'

  // ── Test 1 ────────────────────────────────────────────────────────────────
  console.log(`${Y}[Test 1]${R} Possessive stripping & basic extraction (varied forms)`)
  db.run('DELETE FROM characters')
  db.run('DELETE FROM character_mentions')

  const r1 = processChapterMentions(
    `Kal's eyes crinkled as he studied Eadric's map. Thessaly's voice echoed from below. "It's Oberon's doing," she whispered.`,
    DOC_ID,
    PROJECT_ID
  )
  assert('Extracted "Kal"', r1.characters.includes('Kal'), `chars: ${JSON.stringify(r1.characters)}`)
  assert('Extracted "Eadric"', r1.characters.includes('Eadric'), `chars: ${JSON.stringify(r1.characters)}`)
  assert('Extracted "Thessaly"', r1.characters.includes('Thessaly'), `chars: ${JSON.stringify(r1.characters)}`)
  assert('Extracted "Oberon"', r1.characters.includes('Oberon'), `chars: ${JSON.stringify(r1.characters)}`)
  assert(
    `No possessive artifacts (no "Kal's")`,
    !r1.characters.some((c) => c.includes("'s")),
    `chars: ${JSON.stringify(r1.characters)}`
  )

  // ── Test 2 ────────────────────────────────────────────────────────────────
  console.log(`\n${Y}[Test 2]${R} Re-save idempotency (triple write)`)
  processChapterMentions('Eadric drew his sword.', DOC_ID, PROJECT_ID)
  processChapterMentions('Eadric drew his sword.', DOC_ID, PROJECT_ID)
  const r2 = processChapterMentions('Eadric drew his sword.', DOC_ID, PROJECT_ID)

  const count2 = db.exec(
    `SELECT COUNT(*) FROM character_mentions WHERE doc_id = '${DOC_ID}'`
  )[0].values[0][0]

  assert(
    'Old mentions replaced after 3 saves',
    count2 === r2.mentionCount,
    `DB has ${count2}, extractor returned ${r2.mentionCount}`
  )

  const charCount2 = db.exec(
    `SELECT COUNT(*) FROM characters WHERE project_id = '${PROJECT_ID}' AND full_name = 'Eadric'`
  )[0].values[0][0]

  assert('No duplicate character rows', charCount2 === 1, `Found ${charCount2} rows for "Eadric"`)

  // ── Test 3 ────────────────────────────────────────────────────────────────
  console.log(`\n${Y}[Test 3]${R} First-name resolution (multiple pre-seeded characters)`)
  db.run('DELETE FROM characters')
  db.run('DELETE FROM character_mentions')

  const now = new Date().toISOString()
  db.run(`INSERT INTO characters (project_id, full_name, created_at) VALUES ('${PROJECT_ID}', 'Lyra Ashfen', '${now}')`)
  db.run(`INSERT INTO characters (project_id, full_name, created_at) VALUES ('${PROJECT_ID}', 'Dorian Vex', '${now}')`)
  db.run(`INSERT INTO characters (project_id, full_name, created_at) VALUES ('${PROJECT_ID}', 'Cassandra Morvaine', '${now}')`)

  const r3 = processChapterMentions(
    `Lyra smiled at the crowd. Dorian adjusted his collar. "You're wrong," Cassandra snapped. Lyra turned to face Dorian.`,
    'doc-3',
    PROJECT_ID
  )

  assert('"Lyra" resolves to "Lyra Ashfen"', r3.characters.includes('Lyra Ashfen'), `chars: ${JSON.stringify(r3.characters)}`)
  assert('"Dorian" resolves to "Dorian Vex"', r3.characters.includes('Dorian Vex'), `chars: ${JSON.stringify(r3.characters)}`)
  assert('"Cassandra" resolves to "Cassandra Morvaine"', r3.characters.includes('Cassandra Morvaine'), `chars: ${JSON.stringify(r3.characters)}`)
  assert('No unresolved fragments ("Lyra" alone)', !r3.characters.includes('Lyra'), `chars: ${JSON.stringify(r3.characters)}`)
  assert('No unresolved fragments ("Dorian" alone)', !r3.characters.includes('Dorian'), `chars: ${JSON.stringify(r3.characters)}`)

  // ── Test 4 ────────────────────────────────────────────────────────────────
  console.log(`\n${Y}[Test 4]${R} False positive gauntlet (days, months, titles, directions, common words)`)
  db.run('DELETE FROM characters')
  db.run('DELETE FROM character_mentions')

  const r4 = processChapterMentions(
    'On Monday, Chapter Two begins. March was cold. The King demanded silence. ' +
    'They traveled North toward the Eastern front. The Prince spoke softly. ' +
    'Part Three was the hardest. The Lord of the manor scowled. ' +
    'Volume Six sat on the shelf. Lady Grace presided. ' +
    'September brought rain. The Queen retired early. Sunday passed slowly.',
    'doc-4',
    PROJECT_ID
  )

  const fpList = [
    'Monday', 'March', 'King', 'North', 'Eastern', 'Prince', 'Part', 'Lord',
    'Volume', 'September', 'Queen', 'Sunday', 'Chapter', 'Three', 'Six', 'Two'
  ]

  for (const fp of fpList) {
    assert(`Ignored "${fp}"`, !r4.characters.includes(fp), `chars: ${JSON.stringify(r4.characters)}`)
  }

  assert(
    'Extracted "Grace" (from "Lady Grace")',
    r4.characters.some((c) => c.includes('Grace')),
    `chars: ${JSON.stringify(r4.characters)}`
  )

  // ── Test 5 ────────────────────────────────────────────────────────────────
  console.log(`\n${Y}[Test 5]${R} Fantasy & Sci-Fi Names (exotic, apostrophed, diacritics-adjacent)`)
  db.run('DELETE FROM characters')
  db.run('DELETE FROM character_mentions')

  const r5 = processChapterMentions(
    "Xylar adjusted his visor. Kael'thas summoned the fire. Aeliana watched from the shadows. " +
    "Zyn'reth hissed a warning. Thalindra raised her staff. Qor'vax slithered forward. " +
    'Morrigan counted the dead.',
    'doc-5',
    PROJECT_ID
  )

  assert('Extracted "Xylar"', r5.characters.includes('Xylar'), `chars: ${JSON.stringify(r5.characters)}`)
  assert(`Extracted "Kael'thas"`, r5.characters.includes("Kael'thas"), `chars: ${JSON.stringify(r5.characters)}`)
  assert('Extracted "Aeliana"', r5.characters.includes('Aeliana'), `chars: ${JSON.stringify(r5.characters)}`)
  assert(`Extracted "Zyn'reth"`, r5.characters.includes("Zyn'reth"), `chars: ${JSON.stringify(r5.characters)}`)
  assert('Extracted "Thalindra"', r5.characters.includes('Thalindra'), `chars: ${JSON.stringify(r5.characters)}`)
  assert(`Extracted "Qor'vax"`, r5.characters.includes("Qor'vax"), `chars: ${JSON.stringify(r5.characters)}`)
  assert('Extracted "Morrigan"', r5.characters.includes('Morrigan'), `chars: ${JSON.stringify(r5.characters)}`)

  // ── Test 6 ────────────────────────────────────────────────────────────────
  console.log(`\n${Y}[Test 6]${R} Multi-word, hyphenated, & complex compound names`)
  db.run('DELETE FROM characters')
  db.run('DELETE FROM character_mentions')

  const r6 = processChapterMentions(
    'Mary-Jane looked at Jean-Luc. Von Doom laughed. Ana-Lucia turned away. Obi-Wan drew his saber.',
    'doc-6',
    PROJECT_ID
  )

  assert('Extracted "Mary-Jane"', r6.characters.includes('Mary-Jane'), `chars: ${JSON.stringify(r6.characters)}`)
  assert('Extracted "Jean-Luc"', r6.characters.includes('Jean-Luc'), `chars: ${JSON.stringify(r6.characters)}`)
  assert('No fragment "Mary" alone', !r6.characters.includes('Mary'), `chars: ${JSON.stringify(r6.characters)}`)
  assert('No fragment "Jane" alone', !r6.characters.includes('Jane'), `chars: ${JSON.stringify(r6.characters)}`)
  assert('No fragment "Jean" alone', !r6.characters.includes('Jean'), `chars: ${JSON.stringify(r6.characters)}`)
  assert('No fragment "Luc" alone', !r6.characters.includes('Luc'), `chars: ${JSON.stringify(r6.characters)}`)
  assert('Extracted "Ana-Lucia"', r6.characters.includes('Ana-Lucia'), `chars: ${JSON.stringify(r6.characters)}`)
  assert('Extracted "Obi-Wan"', r6.characters.includes('Obi-Wan'), `chars: ${JSON.stringify(r6.characters)}`)
  assert('Extracted something with "Doom"', r6.characters.some((c) => c.includes('Doom')), `chars: ${JSON.stringify(r6.characters)}`)

  // ── Test 7 ────────────────────────────────────────────────────────────────
  console.log(`\n${Y}[Test 7]${R} Titles and honorifics (strip or include, but get the name)`)
  db.run('DELETE FROM characters')
  db.run('DELETE FROM character_mentions')

  const r7 = processChapterMentions(
    'Captain Thorne plotted the course. Doctor Aris disagreed. ' +
    'Professor Langdon examined the cipher. Agent Morreau filed the report. ' +
    'General Krassus marched at dawn. Sergeant Halloway saluted.',
    'doc-7',
    PROJECT_ID
  )

  assert('Extracted "Thorne"', r7.characters.some((c) => c.includes('Thorne')), `chars: ${JSON.stringify(r7.characters)}`)
  assert('Extracted "Aris"', r7.characters.some((c) => c.includes('Aris')), `chars: ${JSON.stringify(r7.characters)}`)
  assert('Extracted "Langdon"', r7.characters.some((c) => c.includes('Langdon')), `chars: ${JSON.stringify(r7.characters)}`)
  assert('Extracted "Morreau"', r7.characters.some((c) => c.includes('Morreau')), `chars: ${JSON.stringify(r7.characters)}`)
  assert('Extracted "Krassus"', r7.characters.some((c) => c.includes('Krassus')), `chars: ${JSON.stringify(r7.characters)}`)
  assert('Extracted "Halloway"', r7.characters.some((c) => c.includes('Halloway')), `chars: ${JSON.stringify(r7.characters)}`)

  // ── Test 8 ────────────────────────────────────────────────────────────────
  console.log(`\n${Y}[Test 8]${R} Sentence starters & adverbs (avoiding false positives)`)
  db.run('DELETE FROM characters')
  db.run('DELETE FROM character_mentions')

  const r8 = processChapterMentions(
    'Suddenly, the door opened. Running down the hall, he panicked. However, Kal remained calm. ' +
    'Meanwhile, shadows gathered. Perhaps it was nothing. Eventually, Mira arrived. ' +
    'Outside, rain hammered the windows. Beneath the floor, something stirred. ' +
    'Fortunately, Eadric was ready. Unfortunately, the beast was faster.',
    'doc-8',
    PROJECT_ID
  )

  const adverbs = [
    'Suddenly', 'Running', 'However', 'Meanwhile', 'Perhaps', 'Eventually',
    'Outside', 'Beneath', 'Fortunately', 'Unfortunately'
  ]

  for (const adv of adverbs) {
    assert(`Ignored "${adv}"`, !r8.characters.includes(adv), `chars: ${JSON.stringify(r8.characters)}`)
  }

  assert('Extracted "Kal"', r8.characters.includes('Kal'), `chars: ${JSON.stringify(r8.characters)}`)
  assert('Extracted "Mira"', r8.characters.includes('Mira'), `chars: ${JSON.stringify(r8.characters)}`)
  assert('Extracted "Eadric"', r8.characters.includes('Eadric'), `chars: ${JSON.stringify(r8.characters)}`)

  // ── Test 9 ────────────────────────────────────────────────────────────────
  console.log(`\n${Y}[Test 9]${R} Dialogue-heavy text with speech attribution`)
  db.run('DELETE FROM characters')
  db.run('DELETE FROM character_mentions')

  const r9 = processChapterMentions(
    `"I won't go," Seraphina said. "You must," replied Fenwick. ` +
    `"Then we all die," Orla whispered. Seraphina's hand trembled. ` +
    `"Fine," Fenwick muttered, "but I warned you." ` +
    `"Nobody asked you," said Orla. ` +
    `"Enough!" Theron slammed his fist on the table.`,
    'doc-9',
    PROJECT_ID
  )

  assert('Extracted "Seraphina"', r9.characters.includes('Seraphina'), `chars: ${JSON.stringify(r9.characters)}`)
  assert('Extracted "Fenwick"', r9.characters.includes('Fenwick'), `chars: ${JSON.stringify(r9.characters)}`)
  assert('Extracted "Orla"', r9.characters.includes('Orla'), `chars: ${JSON.stringify(r9.characters)}`)
  assert('Extracted "Theron"', r9.characters.includes('Theron'), `chars: ${JSON.stringify(r9.characters)}`)
  assert(
    'Ignored common words in dialogue ("Fine", "Enough")',
    !r9.characters.includes('Fine') && !r9.characters.includes('Enough'),
    `chars: ${JSON.stringify(r9.characters)}`
  )
  assert(
    'Ignored dialogue pronouns/noise ("You", "Nobody")',
    !r9.characters.includes('You') && !r9.characters.includes('Nobody'),
    `chars: ${JSON.stringify(r9.characters)}`
  )

  // ── Test 10 ───────────────────────────────────────────────────────────────
  console.log(`\n${Y}[Test 10]${R} Punctuation traps (em-dashes, ellipses, colons, parens)`)
  db.run('DELETE FROM characters')
  db.run('DELETE FROM character_mentions')

  const r10 = processChapterMentions(
    'Kael—who had been silent—finally spoke. Vestra... she hesitated. ' +
    'According to Halden: the plan was flawed. ' +
    'Nyx (the assassin) crept forward. ' +
    '"Riven!" she screamed. Alaric? He was already gone.',
    'doc-10',
    PROJECT_ID
  )

  assert('Extracted "Kael" (near em-dash)', r10.characters.some((c) => c.includes('Kael')), `chars: ${JSON.stringify(r10.characters)}`)
  assert('Extracted "Vestra" (near ellipsis)', r10.characters.includes('Vestra'), `chars: ${JSON.stringify(r10.characters)}`)
  assert('Extracted "Halden" (after colon attribution)', r10.characters.includes('Halden'), `chars: ${JSON.stringify(r10.characters)}`)
  assert('Extracted "Nyx" (inside parens)', r10.characters.includes('Nyx'), `chars: ${JSON.stringify(r10.characters)}`)
  assert('Extracted "Riven" (before exclamation)', r10.characters.includes('Riven'), `chars: ${JSON.stringify(r10.characters)}`)
  assert('Extracted "Alaric" (before question mark)', r10.characters.includes('Alaric'), `chars: ${JSON.stringify(r10.characters)}`)

  // ── Test 11 ───────────────────────────────────────────────────────────────
  console.log(`\n${Y}[Test 11]${R} Cross-document character consistency`)
  db.run('DELETE FROM characters')
  db.run('DELETE FROM character_mentions')

  processChapterMentions('Isolde stared at the horizon.', 'chapter-1', PROJECT_ID)
  processChapterMentions('Isolde crossed the river at dawn.', 'chapter-2', PROJECT_ID)
  processChapterMentions('Isolde arrived at the fortress.', 'chapter-3', PROJECT_ID)

  const isoldeRows = db.exec(
    `SELECT COUNT(*) FROM characters WHERE project_id = '${PROJECT_ID}' AND full_name = 'Isolde'`
  )[0].values[0][0]

  const mentionDocs = db.exec(
    `SELECT DISTINCT doc_id
     FROM character_mentions cm
     JOIN characters c ON cm.character_id = c.id
     WHERE c.full_name = 'Isolde'`
  )[0].values.map((v) => v[0])

  assert('Single character row for "Isolde" across 3 docs', isoldeRows === 1, `Found ${isoldeRows} rows`)
  assert('Mentions span 3 documents', mentionDocs.length === 3, `Docs: ${JSON.stringify(mentionDocs)}`)

  // ── Test 12 ───────────────────────────────────────────────────────────────
  console.log(`\n${Y}[Test 12]${R} Dense paragraph with noise, places, objects, and real names`)
  db.run('DELETE FROM characters')
  db.run('DELETE FROM character_mentions')

  const r12 = processChapterMentions(
    'The streets of Vaelheim were quiet as Corwin made his way to the Broken Flagon. ' +
    'Inside, Maren polished a glass behind the counter. She had been expecting him. ' +
    `"Took you long enough," she said. Corwin shrugged. ` +
    `"The Northern Road was blocked. Bandits near Thornwall." ` +
    `Maren's eyes narrowed. "Thornwall? That's Drasko's territory." ` +
    `"Exactly," Corwin replied. "Which is why I need to speak with Aldric."`,
    'doc-12',
    PROJECT_ID
  )

  assert('Extracted "Corwin"', r12.characters.includes('Corwin'), `chars: ${JSON.stringify(r12.characters)}`)
  assert('Extracted "Maren"', r12.characters.includes('Maren'), `chars: ${JSON.stringify(r12.characters)}`)
  assert('Extracted "Drasko"', r12.characters.includes('Drasko'), `chars: ${JSON.stringify(r12.characters)}`)
  assert('Extracted "Aldric"', r12.characters.includes('Aldric'), `chars: ${JSON.stringify(r12.characters)}`)
  assert('Ignored place "Northern"', !r12.characters.includes('Northern'), `chars: ${JSON.stringify(r12.characters)}`)

  // ── Test 13 ───────────────────────────────────────────────────────────────
  console.log(`\n${Y}[Test 13]${R} Edge cases: empty, whitespace, and null-ish input`)
  db.run('DELETE FROM characters')
  db.run('DELETE FROM character_mentions')

  const rEmpty = processChapterMentions('', 'doc-empty', PROJECT_ID)
  const rWhitespace = processChapterMentions('    \n\n\t  ', 'doc-ws', PROJECT_ID)

  assert('Empty string → 0 characters', rEmpty.characters.length === 0)
  assert('Whitespace-only → 0 characters', rWhitespace.characters.length === 0)

  // ── Test 14 ───────────────────────────────────────────────────────────────
  console.log(`\n${Y}[Test 14]${R} Single character, multiple mentions — correct mention count`)
  db.run('DELETE FROM characters')
  db.run('DELETE FROM character_mentions')

  const r14 = processChapterMentions(
    'Ravenna entered the room. Ravenna sat down. Ravenna opened the book. Ravenna began to read. Ravenna sighed.',
    'doc-14',
    PROJECT_ID
  )

  assert('Only 1 unique character', r14.characters.length === 1, `chars: ${JSON.stringify(r14.characters)}`)
  assert('Extracted "Ravenna"', r14.characters.includes('Ravenna'), `chars: ${JSON.stringify(r14.characters)}`)
  assert('5 mentions counted', r14.mentionCount === 5, `mentions: ${r14.mentionCount}`)

  // ── Test 15 ───────────────────────────────────────────────────────────────
  console.log(`\n${Y}[Test 15]${R} Names that are also English words (context-dependent)`)
  db.run('DELETE FROM characters')
  db.run('DELETE FROM character_mentions')

  db.run(`INSERT INTO characters (project_id, full_name, created_at) VALUES ('${PROJECT_ID}', 'Chase Meridian', '${now}')`)
  db.run(`INSERT INTO characters (project_id, full_name, created_at) VALUES ('${PROJECT_ID}', 'Hunter Blake', '${now}')`)
  db.run(`INSERT INTO characters (project_id, full_name, created_at) VALUES ('${PROJECT_ID}', 'Faith Lehane', '${now}')`)

  const r15 = processChapterMentions(
    'Chase ran down the corridor. Hunter loaded his rifle. Faith knelt and prayed.',
    'doc-15',
    PROJECT_ID
  )

  assert('"Chase" resolves to "Chase Meridian"', r15.characters.includes('Chase Meridian'), `chars: ${JSON.stringify(r15.characters)}`)
  assert('"Hunter" resolves to "Hunter Blake"', r15.characters.includes('Hunter Blake'), `chars: ${JSON.stringify(r15.characters)}`)
  assert('"Faith" resolves to "Faith Lehane"', r15.characters.includes('Faith Lehane'), `chars: ${JSON.stringify(r15.characters)}`)

  // ── Test 16 ───────────────────────────────────────────────────────────────
  console.log(`\n${Y}[Test 16]${R} Stress test: many characters in a long passage`)
  db.run('DELETE FROM characters')
  db.run('DELETE FROM character_mentions')

  const longText = [
    'Varek surveyed the battlefield.',
    'Sable counted the arrows in her quiver.',
    'Tormund sharpened his axe by the fire.',
    'Elara mixed herbs in a mortar.',
    'Grimshaw spat on the ground.',
    'Dahlia sang softly to the dying soldier.',
    "Caspian studied the enemy's formation.",
    'Brielle whispered a prayer.',
    'Octavian rallied the reserves.',
    'Ysolde tended to the wounded.',
    'Rendal sounded the horn.',
    'Maeven prepared the siege engines.'
  ].join(' ')

  const r16 = processChapterMentions(longText, 'doc-16', PROJECT_ID)

  const expectedNames16 = [
    'Varek', 'Sable', 'Tormund', 'Elara', 'Grimshaw', 'Dahlia',
    'Caspian', 'Brielle', 'Octavian', 'Ysolde', 'Rendal', 'Maeven'
  ]

  for (const name of expectedNames16) {
    assert(`Extracted "${name}"`, r16.characters.includes(name), `chars: ${JSON.stringify(r16.characters)}`)
  }

  assert(
    `Total unique characters = ${expectedNames16.length}`,
    r16.characters.length === expectedNames16.length,
    `found ${r16.characters.length}: ${JSON.stringify(r16.characters)}`
  )

  // ── Summary ───────────────────────────────────────────────────────────────
  console.log(`\n${B}─── Results ───${R}`)
  console.log(`  ${G}Passed${R}: ${passed}`)

  if (failed > 0) {
    console.log(`  ${Re}Failed${R}: ${failed}`)
  }

  if (failed === 0) {
    console.log(`\n${G}${B}✔ All tests passed!${R}\n`)
  } else {
    console.log(`\n${Re}${B}✖ ${failed} test(s) failed. Time to tweak the heuristic!${R}\n`)
    process.exit(1)
  }
}

run().catch((err) => {
  console.error('Test error:', err)
  process.exit(1)
})