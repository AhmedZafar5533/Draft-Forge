/**
 * StoryBrainManager.js
 * Embedded SQLite Story Brain engine for novel continuity, character tracking,
 * temporal delta snapshots, and relation-aware alias matching.
 * Uses sql.js (pure JavaScript/WASM SQLite).
 */

import initSqlJs from 'sql.js'
import { join } from 'path'
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync } from 'fs'
import { writeAtomicFile } from '../../shared/atomicFile.js'

let SQL = null
const openDbs = new Map() // projectId -> SQL.Database

/**
 * Lazy-load sql.js engine
 */
async function getSql() {
  if (!SQL) {
    SQL = await initSqlJs()
  }
  return SQL
}

// ── File Path Helpers ────────────────────────────────────────────────────────

const getConsistencyDir = (projectId) => join(projectId, '.consistency')
const getDbPath = (projectId) => join(getConsistencyDir(projectId), 'story_brain.db')
const getBakPath = (projectId) => join(getConsistencyDir(projectId), 'story_brain.db.bak')
const getMasterFilePath = (projectId) => join(getConsistencyDir(projectId), 'master_file.json')
const getLedgerPath = (projectId) => join(getConsistencyDir(projectId), 'entity_ledger.json')
const getContradictionsPath = (projectId) =>
  join(getConsistencyDir(projectId), 'contradictions_log.json')
const getSummariesPath = (projectId) => join(getConsistencyDir(projectId), 'chapter_summaries.json')

// ── Schema Initialization ────────────────────────────────────────────────────

function initSchema(db) {
  db.run(`PRAGMA foreign_keys = ON;`)
  db.run(
    'CREATE TABLE IF NOT EXISTS chapter_states (chapter_index INTEGER PRIMARY KEY, state_json TEXT NOT NULL);'
  )

  // 1. Story Framework / High-Level Metadata
  db.run(`
    CREATE TABLE IF NOT EXISTS story_framework (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      premise TEXT,
      themes TEXT,
      tone_and_style TEXT,
      setting_overview TEXT,
      genre TEXT,
      pov TEXT,
      narrative_tense TEXT,
      updated_at TEXT
    );
  `)

  // 2. Canonical Entities Directory
  db.run(`
    CREATE TABLE IF NOT EXISTS entities (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      role TEXT,
      importance TEXT,
      physical_traits TEXT,
      psychology_and_motivation TEXT,
      current_status TEXT DEFAULT 'alive',
      inventory TEXT,
      active_injuries TEXT,
      details_json TEXT,
      created_at TEXT,
      updated_at TEXT
    );
  `)

  // 3. Entity Aliases (for whole-word matching)
  db.run(`
    CREATE TABLE IF NOT EXISTS entity_aliases (
      alias TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL,
      confidence REAL DEFAULT 1.0,
      created_at TEXT,
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
    );
  `)

  // 4. Temporal Chapter State Deltas (Time-Travel per Chapter)
  db.run(`
    CREATE TABLE IF NOT EXISTS entity_state_deltas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity_id TEXT NOT NULL,
      chapter_index INTEGER NOT NULL,
      chapter_name TEXT,
      scene_index INTEGER DEFAULT 0,
      status TEXT,
      location TEXT,
      active_injuries TEXT,
      inventory TEXT,
      motivation TEXT,
      delta_summary TEXT,
      timestamp TEXT,
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
    );
  `)

  // 5. Plot Threads & Arcs
  db.run(`
    CREATE TABLE IF NOT EXISTS plot_threads (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT,
      status TEXT DEFAULT 'active',
      urgency TEXT,
      clues_and_payoffs TEXT,
      introduced_chapter TEXT,
      resolved_chapter TEXT,
      updated_at TEXT
    );
  `)

  // 6. Timeline Beats
  db.run(`
    CREATE TABLE IF NOT EXISTS timeline_beats (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chapter_index INTEGER,
      chapter_name TEXT,
      order_index INTEGER,
      event_id TEXT,
      time_of_day TEXT,
      location TEXT,
      participants TEXT,
      event_summary TEXT NOT NULL,
      timestamp TEXT
    );
  `)

  // 7. Contradictions Log
  db.run(`
    CREATE TABLE IF NOT EXISTS contradictions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chapter_name TEXT,
      severity TEXT NOT NULL,
      category TEXT,
      entity TEXT,
      established_fact TEXT,
      chapter_evidence TEXT,
      explanation TEXT,
      suggested_fix TEXT,
      resolved_status TEXT DEFAULT 'unresolved',
      timestamp TEXT
    );
  `)

  // 8. Individual Chapter Summaries
  db.run(`
    CREATE TABLE IF NOT EXISTS chapter_summaries (
      chapter_index INTEGER PRIMARY KEY,
      chapter_name TEXT,
      title TEXT,
      summary TEXT NOT NULL,
      key_events TEXT,
      word_count INTEGER DEFAULT 0,
      consolidated_into INTEGER DEFAULT NULL,
      updated_at TEXT
    );
  `)

  // 9. Consolidated Macro Arcs (e.g. Chapters 1–5)
  db.run(`
    CREATE TABLE IF NOT EXISTS consolidated_arcs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      start_chapter INTEGER NOT NULL,
      end_chapter INTEGER NOT NULL,
      range_label TEXT NOT NULL,
      title TEXT,
      summary TEXT NOT NULL,
      updated_at TEXT
    );
  `)

  try {
    db.run('ALTER TABLE entity_state_deltas ADD COLUMN details_json TEXT')
  } catch {
    /* Optional operation; failure leaves the current state unchanged. */
  }
  try {
    db.run('ALTER TABLE chapter_summaries ADD COLUMN chapter_id TEXT')
  } catch {
    /* Existing databases already include this column. */
  }
  try {
    db.run('ALTER TABLE chapter_summaries ADD COLUMN source_hash TEXT')
  } catch {
    /* Optional operation; failure leaves the current state unchanged. */
  }
  try {
    db.run('ALTER TABLE chapter_summaries ADD COLUMN summary_coverage TEXT')
  } catch {
    /* Existing databases already include this column. */
  }
  try {
    db.run('ALTER TABLE chapter_summaries ADD COLUMN analysis_basis TEXT')
  } catch {
    /* Existing databases already include this column. */
  }

  try {
    db.run('ALTER TABLE timeline_beats ADD COLUMN details_json TEXT')
  } catch {
    /* Existing databases already include source-backed timeline details. */
  }

  try {
    db.run('ALTER TABLE contradictions ADD COLUMN details_json TEXT')
  } catch {
    /* Already migrated. */
  }

  // Indices
  db.run(`CREATE INDEX IF NOT EXISTS idx_entity_type ON entities(type);`)
  db.run(`CREATE INDEX IF NOT EXISTS idx_alias_entity ON entity_aliases(entity_id);`)
  db.run(
    `CREATE INDEX IF NOT EXISTS idx_deltas_entity ON entity_state_deltas(entity_id, chapter_index);`
  )
  db.run(`CREATE INDEX IF NOT EXISTS idx_timeline_ch ON timeline_beats(chapter_index);`)
  db.run(`CREATE INDEX IF NOT EXISTS idx_contradictions_sev ON contradictions(severity);`)
  db.run(`CREATE INDEX IF NOT EXISTS idx_summaries_idx ON chapter_summaries(chapter_index);`)
  db.run(
    `CREATE INDEX IF NOT EXISTS idx_arcs_range ON consolidated_arcs(start_chapter, end_chapter);`
  )
}

// ── Persistence Helpers ──────────────────────────────────────────────────────

function saveDbSync(projectId, db) {
  try {
    const consistencyDir = getConsistencyDir(projectId)
    if (!existsSync(consistencyDir)) {
      mkdirSync(consistencyDir, { recursive: true })
    }

    const dbPath = getDbPath(projectId)
    const bakPath = getBakPath(projectId)

    if (existsSync(dbPath)) {
      try {
        writeFileSync(bakPath, readFileSync(dbPath))
      } catch (e) {
        console.warn('[StoryBrain] Backup write error:', e.message)
      }
    }

    const data = db.export()
    const buffer = Buffer.from(data)
    try {
      writeAtomicFile(dbPath, buffer)
    } finally {
      db.run('PRAGMA foreign_keys = ON;')
    }
  } catch (err) {
    console.error('[StoryBrain] saveDbSync error:', err)
    throw err
  }
}

function resolveOrEnsureEntity(
  db,
  canonicalId,
  type = 'characters',
  now = new Date().toISOString()
) {
  if (!canonicalId || typeof canonicalId !== 'string') return null
  const target = canonicalId.trim()
  if (!target) return null

  // 1. Direct ID match
  const idStmt = db.prepare('SELECT id FROM entities WHERE id = ?;')
  idStmt.bind([target])
  if (idStmt.step()) {
    const id = idStmt.getAsObject().id
    idStmt.free()
    return id
  }
  idStmt.free()

  // 2. Case-insensitive name match
  const nameStmt = db.prepare('SELECT id FROM entities WHERE LOWER(name) = LOWER(?);')
  nameStmt.bind([target])
  if (nameStmt.step()) {
    const id = nameStmt.getAsObject().id
    nameStmt.free()
    return id
  }
  nameStmt.free()

  // 3. Auto-insert stub entity if missing so foreign key constraint is satisfied
  db.run(
    `INSERT OR IGNORE INTO entities
     (id, name, type, role, importance, current_status, created_at, updated_at)
     VALUES (?, ?, ?, 'supporting', 'supporting', 'alive', ?, ?)`,
    [target, target, type, now, now]
  )
  return target
}

// ── Seed from existing master_file.json (Auto-Migration) ──────────────────────

function seedFromMasterFile(projectId, db) {
  const masterFilePath = getMasterFilePath(projectId)
  const ledgerPath = getLedgerPath(projectId)
  const contradictionsPath = getContradictionsPath(projectId)

  if (!existsSync(masterFilePath)) return false

  console.log(
    `[StoryBrain] Migrating legacy master_file.json into SQLite for project: ${projectId}`
  )
  let masterFile = {}
  let entityLedger = {}
  let contradictionsLog = []

  try {
    masterFile = JSON.parse(readFileSync(masterFilePath, 'utf-8'))
  } catch (e) {
    console.error('[StoryBrain] Failed to read master_file.json for migration:', e)
    return false
  }

  if (existsSync(ledgerPath)) {
    try {
      entityLedger = JSON.parse(readFileSync(ledgerPath, 'utf-8'))
    } catch {
      /* Optional operation; failure leaves the current state unchanged. */
    }
  }
  if (existsSync(contradictionsPath)) {
    try {
      contradictionsLog = JSON.parse(readFileSync(contradictionsPath, 'utf-8'))
    } catch {
      /* Optional operation; failure leaves the current state unchanged. */
    }
  }

  const now = new Date().toISOString()

  let committed = false
  db.run('BEGIN TRANSACTION;')
  try {
    // 1. Framework
    const sf = masterFile.story_framework || {}
    db.run(
      `INSERT OR REPLACE INTO story_framework 
       (id, premise, themes, tone_and_style, setting_overview, genre, pov, narrative_tense, updated_at)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        sf.premise || '',
        JSON.stringify(sf.themes || []),
        sf.tone_and_style || '',
        sf.setting_overview || '',
        sf.genre || '',
        sf.pov || '',
        sf.narrative_tense || '',
        now
      ]
    )

    // 2. Entities
    const insertEntity = (id, name, type, role, imp, phys, psych, status, inv, inj, details) => {
      db.run(
        `INSERT INTO entities
         (id, name, type, role, importance, physical_traits, psychology_and_motivation, current_status, inventory, active_injuries, details_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          name,
          type,
          role || '',
          imp || 'supporting',
          phys || '',
          psych || '',
          status || 'alive',
          typeof inv === 'object' ? JSON.stringify(inv) : inv || '',
          typeof inj === 'object' ? JSON.stringify(inj) : inj || '',
          JSON.stringify(details || {}),
          now,
          now
        ]
      )
    }

    if (masterFile.characters) {
      for (const [name, c] of Object.entries(masterFile.characters)) {
        insertEntity(
          name,
          c.name || name,
          'characters',
          c.role || c.role_or_faction,
          c.importance,
          c.physical_traits,
          c.psychology_and_motivation || c.motivation,
          c.status,
          c.inventory || c.inventory_and_weapons,
          c.active_injuries,
          c
        )
      }
    }

    const locations = masterFile.locations || masterFile.locations_settings || {}
    for (const [name, loc] of Object.entries(locations)) {
      insertEntity(
        name,
        loc.name || name,
        'locations',
        'location',
        'supporting',
        '',
        '',
        loc.status || 'intact',
        '',
        '',
        loc
      )
    }

    const lore = masterFile.lore_rules || masterFile.power_systems || {}
    for (const [name, rule] of Object.entries(lore)) {
      insertEntity(
        name,
        rule.name || name,
        'lore_rules',
        rule.type || 'lore',
        'supporting',
        '',
        '',
        'established',
        '',
        '',
        rule
      )
    }

    const items = masterFile.key_items || masterFile.key_objects_items || {}
    for (const [name, item] of Object.entries(items)) {
      insertEntity(
        name,
        item.name || name,
        'key_items',
        'item',
        'supporting',
        '',
        '',
        item.state || 'intact',
        '',
        '',
        item
      )
    }

    // 3. Aliases
    for (const [alias, data] of Object.entries(entityLedger)) {
      if (data && data.canonical) {
        const validEntityId = resolveOrEnsureEntity(
          db,
          data.canonical,
          data.type || 'characters',
          now
        )
        if (validEntityId) {
          db.run(
            `INSERT OR REPLACE INTO entity_aliases (alias, entity_id, confidence, created_at) VALUES (?, ?, 1.0, ?)`,
            [alias, validEntityId, now]
          )
        }
      }
    }

    // 4. Plot Threads
    const pa = masterFile.plot_architecture || {}
    const addThreads = (arr, status) => {
      if (!Array.isArray(arr)) return
      arr.forEach((item, idx) => {
        const id = `${status}_${idx}_${Date.now()}`
        const title =
          typeof item === 'string'
            ? item
            : item.title || item.setup || item.question || `Thread ${idx + 1}`
        const desc = typeof item === 'object' ? JSON.stringify(item) : ''
        db.run(
          `INSERT OR REPLACE INTO plot_threads (id, title, description, status, updated_at) VALUES (?, ?, ?, ?, ?)`,
          [id, title, desc, status, now]
        )
      })
    }
    addThreads(pa.active_plot_threads, 'active')
    addThreads(pa.resolved_plot_threads, 'resolved')
    addThreads(pa.unresolved_mysteries || pa.open_mysteries, 'mystery')
    addThreads(pa.foreshadowing_and_setups, 'foreshadowing')

    // 5. Timeline Beats
    if (Array.isArray(masterFile.timeline)) {
      masterFile.timeline.forEach((ev, idx) => {
        const summary = typeof ev === 'string' ? ev : ev.summary || ev.event || ev.description || ''
        const eventId = typeof ev === 'object' ? ev.event_id || '' : ''
        const timeOfDay = typeof ev === 'object' ? ev.time_of_day || '' : ''
        const loc = typeof ev === 'object' ? ev.location || '' : ''
        const parts =
          typeof ev === 'object' && Array.isArray(ev.participants)
            ? JSON.stringify(ev.participants)
            : '[]'
        db.run(
          `INSERT INTO timeline_beats (chapter_index, chapter_name, order_index, event_id, time_of_day, location, participants, event_summary, timestamp, details_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            ev.chapter_index ?? idx,
            ev.chapter || '',
            idx,
            eventId,
            timeOfDay,
            loc,
            parts,
            summary,
            now,
            JSON.stringify(typeof ev === 'object' ? ev : {})
          ]
        )
      })
    }

    // 6. Contradictions
    if (Array.isArray(contradictionsLog)) {
      contradictionsLog.forEach((c) => {
        db.run(
          `INSERT INTO contradictions (chapter_name, severity, category, entity, established_fact, chapter_evidence, explanation, suggested_fix, resolved_status, timestamp)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'unresolved', ?)`,
          [
            c.chapter || '',
            c.severity || 'warning',
            c.type || '',
            c.entity || '',
            c.established_fact || '',
            c.chapter_evidence || '',
            c.explanation || '',
            c.suggested_fix || '',
            c.timestamp || now,
            JSON.stringify(c)
          ]
        )
      })
    }

    db.run('COMMIT;')
    committed = true
    console.log('[StoryBrain] Successfully migrated master_file.json to SQLite story_brain.db!')
    saveDbSync(projectId, db)
    return true
  } catch (err) {
    if (!committed) db.run('ROLLBACK;')
    console.error('[StoryBrain] Migration failed, rolling back:', err)
    return false
  }
}

// ── Open Database Connection ─────────────────────────────────────────────────

export async function open(projectId) {
  if (openDbs.has(projectId)) {
    return openDbs.get(projectId)
  }

  const SQL = await getSql()
  const consistencyDir = getConsistencyDir(projectId)
  if (!existsSync(consistencyDir)) {
    mkdirSync(consistencyDir, { recursive: true })
  }

  const dbPath = getDbPath(projectId)
  const bakPath = getBakPath(projectId)
  let db = null

  if (existsSync(dbPath)) {
    try {
      const buffer = readFileSync(dbPath)
      db = new SQL.Database(buffer)
      db.exec('SELECT count(*) FROM sqlite_master;')
    } catch (err) {
      console.warn('[StoryBrain] Primary DB failed, attempting .bak restore:', err.message)
      if (existsSync(bakPath)) {
        try {
          const bakBuffer = readFileSync(bakPath)
          db = new SQL.Database(bakBuffer)
          db.exec('SELECT count(*) FROM sqlite_master;')
          writeFileSync(dbPath, bakBuffer)
        } catch (bakErr) {
          throw new Error(
            'Story Brain and its backup are unreadable. Existing files were preserved.',
            { cause: bakErr }
          )
        }
      } else {
        throw new Error('Story Brain is unreadable. Existing files were preserved.', { cause: err })
      }
    }
  } else {
    db = new SQL.Database()
  }

  initSchema(db)

  // An entity-free database may still contain a complete timeline/checkpoint.
  // Reimporting its legacy mirror would append duplicate events on every reopen.
  const populated = [
    'entities',
    'chapter_states',
    'timeline_beats',
    'story_framework',
    'plot_threads',
    'contradictions',
    'chapter_summaries',
    'consolidated_arcs',
    'entity_aliases',
    'entity_state_deltas'
  ].some((table) => db.exec(`SELECT 1 FROM ${table} LIMIT 1;`).length > 0)
  if (!populated && existsSync(getMasterFilePath(projectId))) {
    seedFromMasterFile(projectId, db)
  }

  openDbs.set(projectId, db)
  return db
}

// ── Export Projections (Synchronized JSON files) ─────────────────────────────

export function exportProjections(projectId, db) {
  try {
    const consistencyDir = getConsistencyDir(projectId)
    if (!existsSync(consistencyDir)) {
      mkdirSync(consistencyDir, { recursive: true })
    }

    const state = getStateFromDb(db)

    writeFileSync(getMasterFilePath(projectId), JSON.stringify(state.masterFile, null, 2), 'utf-8')
    writeFileSync(getLedgerPath(projectId), JSON.stringify(state.entityLedger, null, 2), 'utf-8')
    writeFileSync(
      getContradictionsPath(projectId),
      JSON.stringify(state.contradictionsLog, null, 2),
      'utf-8'
    )
    writeFileSync(
      getSummariesPath(projectId),
      JSON.stringify(getSummariesFromDb(db), null, 2),
      'utf-8'
    )
  } catch (err) {
    console.error('[StoryBrain] exportProjections error:', err)
    throw err
  }
}

// ── Chapter Summaries Helpers ────────────────────────────────────────────────

export function getSummariesFromDb(db) {
  const consolidated_arcs = []
  const arcStmt = db.prepare('SELECT * FROM consolidated_arcs ORDER BY start_chapter ASC, id ASC;')
  while (arcStmt.step()) {
    const a = arcStmt.getAsObject()
    consolidated_arcs.push({
      id: a.id,
      start_chapter: a.start_chapter,
      end_chapter: a.end_chapter,
      range: a.range_label || `Chapters ${a.start_chapter}–${a.end_chapter}`,
      title: a.title || '',
      summary: a.summary || '',
      updated_at: a.updated_at || ''
    })
  }
  arcStmt.free()

  const all_chapters = []
  const chStmt = db.prepare('SELECT * FROM chapter_summaries ORDER BY chapter_index ASC;')
  while (chStmt.step()) {
    const c = chStmt.getAsObject()
    let keyEvents = []
    let basis = null
    try {
      keyEvents = c.key_events ? JSON.parse(c.key_events) : []
    } catch {
      keyEvents = []
    }
    try {
      basis = c.analysis_basis ? JSON.parse(c.analysis_basis) : null
    } catch {
      /* An unverifiable legacy basis must be refreshed. */
    }
    all_chapters.push({
      chapter_index: c.chapter_index,
      chapter_name: c.chapter_name || `Chapter ${c.chapter_index + 1}`,
      title: c.title || '',
      summary: c.summary || '',
      key_events: keyEvents,
      word_count: c.word_count || 0,
      consolidated_into: c.consolidated_into,
      source_hash: c.source_hash || '',
      chapter_id: c.chapter_id || '',
      analysis_basis: basis,
      summary_coverage: (() => {
        try {
          return c.summary_coverage ? JSON.parse(c.summary_coverage) : null
        } catch {
          return null
        }
      })(),
      updated_at: c.updated_at || ''
    })
  }
  chStmt.free()

  const lastCovered = Math.max(0, ...consolidated_arcs.map((arc) => arc.end_chapter))
  const recent_chapters = all_chapters.filter((chapter) => chapter.chapter_index + 1 > lastCovered)

  return {
    consolidated_arcs,
    recent_chapters,
    all_chapters
  }
}

export function saveSummariesToDb(db, summariesData, _projectId) {
  const now = new Date().toISOString()
  if (!summariesData || typeof summariesData !== 'object') return

  // 1. Chapter summaries
  const chapters = summariesData.all_chapters || summariesData.recent_chapters || []
  if (Array.isArray(chapters)) {
    chapters.forEach((ch) => {
      const idx = typeof ch.chapter_index === 'number' ? ch.chapter_index : 0
      const name = ch.chapter_name || `Chapter ${idx + 1}`
      const title = ch.title || ''
      const summary = ch.summary || ''
      const keyEvents = Array.isArray(ch.key_events) ? JSON.stringify(ch.key_events) : '[]'
      const wordCount = typeof ch.word_count === 'number' ? ch.word_count : 0
      const consolidatedInto = ch.consolidated_into || null

      db.run(
        `INSERT OR REPLACE INTO chapter_summaries
         (chapter_index, chapter_name, title, summary, key_events, word_count, consolidated_into, updated_at, source_hash, chapter_id, analysis_basis, summary_coverage)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          idx,
          name,
          title,
          summary,
          keyEvents,
          wordCount,
          consolidatedInto,
          now,
          ch.source_hash || '',
          ch.chapter_id || '',
          ch.analysis_basis ? JSON.stringify(ch.analysis_basis) : null,
          ch.summary_coverage ? JSON.stringify(ch.summary_coverage) : null
        ]
      )
    })
  }

  // 2. Consolidated Arcs
  if (Array.isArray(summariesData.consolidated_arcs)) {
    db.run('DELETE FROM consolidated_arcs;')
    summariesData.consolidated_arcs.forEach((arc) => {
      const start = typeof arc.start_chapter === 'number' ? arc.start_chapter : 1
      const end = typeof arc.end_chapter === 'number' ? arc.end_chapter : 5
      const range = arc.range || `Chapters ${start}–${end}`
      const title = arc.title || ''
      const summary = arc.summary || ''

      db.run(
        `INSERT INTO consolidated_arcs (start_chapter, end_chapter, range_label, title, summary, updated_at)
         VALUES (?, ?, ?, ?, ?, ?);`,
        [start, end, range, title, summary, now]
      )
    })
  }
}

export async function getChapterSummaries(projectId) {
  const db = await open(projectId)
  let summaries = getSummariesFromDb(db)
  if (summaries.all_chapters.length === 0 && summaries.consolidated_arcs.length === 0) {
    const diskPath = getSummariesPath(projectId)
    if (existsSync(diskPath)) {
      try {
        const raw = readFileSync(diskPath, 'utf-8')
        const parsed = JSON.parse(raw)
        if (parsed && (parsed.all_chapters || parsed.recent_chapters || parsed.consolidated_arcs)) {
          saveSummariesToDb(db, parsed, projectId)
          saveDbSync(projectId, db)
          summaries = getSummariesFromDb(db)
        }
      } catch (err) {
        console.error('[StoryBrain] Failed to read disk chapter_summaries.json:', err)
      }
    }
  }
  return summaries
}

export async function saveChapterSummaries(projectId, summariesData) {
  const db = await open(projectId)
  let committed = false
  db.run('BEGIN TRANSACTION;')
  try {
    saveSummariesToDb(db, summariesData, projectId)
    db.run('COMMIT;')
    committed = true
    saveDbSync(projectId, db)
    exportProjections(projectId, db)
    return { success: true }
  } catch (err) {
    if (!committed) db.run('ROLLBACK;')
    console.error('[StoryBrain] saveChapterSummaries failed:', err)
    throw err
  }
}

// ── Get State from SQLite ───────────────────────────────────────────────────

function getStateFromDb(db) {
  // 1. Framework
  let story_framework = {
    premise: '',
    themes: [],
    tone_and_style: '',
    setting_overview: '',
    genre: '',
    pov: '',
    narrative_tense: ''
  }

  const fwRes = db.exec('SELECT * FROM story_framework WHERE id = 1;')
  if (fwRes.length && fwRes[0].values.length) {
    const cols = fwRes[0].columns
    const row = fwRes[0].values[0]
    const fwObj = {}
    cols.forEach((c, i) => (fwObj[c] = row[i]))
    try {
      fwObj.themes = fwObj.themes ? JSON.parse(fwObj.themes) : []
    } catch {
      fwObj.themes = []
    }
    story_framework = { ...story_framework, ...fwObj }
  }

  // 2. Entities
  const characters = {}
  const locations = {}
  const lore_rules = {}
  const key_items = {}

  const entityStmt = db.prepare('SELECT * FROM entities;')
  while (entityStmt.step()) {
    const e = entityStmt.getAsObject()
    let details = {}
    try {
      details = e.details_json ? JSON.parse(e.details_json) : {}
    } catch {
      /* Optional operation; failure leaves the current state unchanged. */
    }

    let injuries = []
    try {
      injuries = e.active_injuries ? JSON.parse(e.active_injuries) : []
    } catch {
      injuries = e.active_injuries ? [e.active_injuries] : []
    }

    let inventory = []
    try {
      inventory = e.inventory ? JSON.parse(e.inventory) : []
    } catch {
      inventory = e.inventory ? [e.inventory] : []
    }

    if (e.type === 'characters') {
      characters[e.name] = {
        name: e.name,
        role: e.role,
        importance: e.importance,
        status: e.current_status,
        physical_traits: e.physical_traits,
        motivation: e.psychology_and_motivation,
        inventory,
        active_injuries: injuries,
        ...details
      }
    } else if (e.type === 'locations') {
      locations[e.name] = {
        name: e.name,
        status: e.current_status,
        ...details
      }
    } else if (e.type === 'lore_rules') {
      lore_rules[e.name] = {
        name: e.name,
        type: e.role,
        ...details
      }
    } else if (e.type === 'key_items') {
      key_items[e.name] = {
        name: e.name,
        state: e.current_status,
        ...details
      }
    }
  }
  entityStmt.free()

  // 3. Aliases -> Entity Ledger & Character Aliases
  const entityLedger = {}
  const aliasStmt = db.prepare(
    'SELECT a.alias, a.entity_id, e.type FROM entity_aliases a JOIN entities e ON a.entity_id = e.id;'
  )
  while (aliasStmt.step()) {
    const a = aliasStmt.getAsObject()
    entityLedger[a.alias] = { canonical: a.entity_id, type: a.type }
    if (a.type === 'characters' && characters[a.entity_id]) {
      if (!Array.isArray(characters[a.entity_id].aliases)) {
        characters[a.entity_id].aliases = []
      }
      if (!characters[a.entity_id].aliases.includes(a.alias) && a.alias !== a.entity_id) {
        characters[a.entity_id].aliases.push(a.alias)
      }
    }
  }
  aliasStmt.free()

  // Ensure canonical names are in entityLedger
  for (const name of Object.keys(characters)) {
    if (!entityLedger[name])
      entityLedger[name] = {
        canonical: name,
        type: 'characters',
        aliases: characters[name].aliases || []
      }
  }
  for (const name of Object.keys(locations)) {
    if (!entityLedger[name]) entityLedger[name] = { canonical: name, type: 'locations' }
  }
  for (const name of Object.keys(lore_rules)) {
    if (!entityLedger[name]) entityLedger[name] = { canonical: name, type: 'lore_rules' }
  }
  for (const name of Object.keys(key_items)) {
    if (!entityLedger[name]) entityLedger[name] = { canonical: name, type: 'key_items' }
  }

  // 4. Plot Threads
  const plot_architecture = {
    active_plot_threads: [],
    resolved_plot_threads: [],
    unresolved_mysteries: [],
    foreshadowing_and_setups: []
  }

  const threadStmt = db.prepare('SELECT * FROM plot_threads;')
  while (threadStmt.step()) {
    const t = threadStmt.getAsObject()
    if (t.status === 'active') plot_architecture.active_plot_threads.push(t.title)
    else if (t.status === 'resolved') plot_architecture.resolved_plot_threads.push(t.title)
    else if (t.status === 'mystery') plot_architecture.unresolved_mysteries.push(t.title)
    else if (t.status === 'foreshadowing') plot_architecture.foreshadowing_and_setups.push(t.title)
  }
  threadStmt.free()

  // 5. Timeline
  const timeline = []
  const timeStmt = db.prepare(
    'SELECT * FROM timeline_beats ORDER BY chapter_index ASC, order_index ASC, id ASC;'
  )
  while (timeStmt.step()) {
    const b = timeStmt.getAsObject()
    let participants = []
    try {
      participants = b.participants ? JSON.parse(b.participants) : []
    } catch {
      /* Optional operation; failure leaves the current state unchanged. */
    }
    let details = {}
    try {
      details = JSON.parse(b.details_json || '{}')
    } catch {
      /* Legacy timeline row. */
    }
    timeline.push({
      ...details,
      event_id: b.event_id,
      chapter_index: b.chapter_index,
      chapter: b.chapter_name,
      time_of_day: b.time_of_day,
      location: b.location,
      participants,
      summary: b.event_summary
    })
  }
  timeStmt.free()

  // 6. Contradictions
  const contradictionsLog = []
  const contStmt = db.prepare('SELECT * FROM contradictions ORDER BY id ASC;')
  while (contStmt.step()) {
    const c = contStmt.getAsObject()
    let details = {}
    try {
      details = JSON.parse(c.details_json || '{}')
    } catch {
      /* Legacy finding. */
    }
    contradictionsLog.push({
      ...details,
      id: c.id,
      chapter: c.chapter_name,
      severity: c.severity,
      type: c.category,
      entity: c.entity,
      established_fact: c.established_fact,
      chapter_evidence: c.chapter_evidence,
      explanation: c.explanation,
      suggested_fix: c.suggested_fix,
      resolved_status: c.resolved_status,
      timestamp: c.timestamp
    })
  }
  contStmt.free()

  const masterFile = {
    story_framework,
    plot_architecture,
    characters,
    locations,
    lore_rules,
    key_items,
    timeline
  }

  return { masterFile, entityLedger, contradictionsLog }
}

// ── Public State Read API ────────────────────────────────────────────────────

export async function getState(projectId, chapterIndex = null) {
  if (chapterIndex != null && (!Number.isSafeInteger(chapterIndex) || chapterIndex < 0))
    throw new Error('Invalid historical chapter boundary')
  const db = await open(projectId)
  if (Number.isInteger(chapterIndex) && chapterIndex >= 0) {
    const checkpoint = db.exec('SELECT state_json FROM chapter_states WHERE chapter_index = ?', [
      chapterIndex
    ])
    if (checkpoint[0]?.values[0]) {
      const state = JSON.parse(checkpoint[0].values[0][0])
      return { ...state, chapterIndex, stateStatus: 'complete' }
    }
    return {
      masterFile: null,
      entityLedger: {},
      contradictionsLog: [],
      chapterIndex,
      stateStatus: 'unavailable',
      unavailable:
        'A complete historical checkpoint is missing. Refresh story context; current aggregate state cannot reconstruct every historical field.'
    }
  }
  return getStateFromDb(db)
}

// ── Public State Commit API ──────────────────────────────────────────────────

export async function commitState(
  projectId,
  { masterFile, entityLedger, contradictionsLog, chapterInfo }
) {
  const db = await open(projectId)
  const now = new Date().toISOString()

  let committed = false
  db.run('BEGIN TRANSACTION;')
  try {
    // 1. Update Framework
    if (masterFile?.story_framework) {
      const sf = masterFile.story_framework
      db.run(
        `INSERT OR REPLACE INTO story_framework 
         (id, premise, themes, tone_and_style, setting_overview, genre, pov, narrative_tense, updated_at)
         VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          sf.premise || '',
          JSON.stringify(sf.themes || []),
          sf.tone_and_style || '',
          sf.setting_overview || '',
          sf.genre || '',
          sf.pov || '',
          sf.narrative_tense || '',
          now
        ]
      )
    }

    // 2. Upsert Entities
    const upsertEntity = (id, name, type, role, imp, phys, psych, status, inv, inj, details) => {
      db.run(
        `INSERT INTO entities
         (id, name, type, role, importance, physical_traits, psychology_and_motivation, current_status, inventory, active_injuries, details_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE((SELECT created_at FROM entities WHERE id = ?), ?), ?)
         ON CONFLICT(id) DO UPDATE SET name=excluded.name, type=excluded.type, role=excluded.role, importance=excluded.importance, physical_traits=excluded.physical_traits, psychology_and_motivation=excluded.psychology_and_motivation, current_status=excluded.current_status, inventory=excluded.inventory, active_injuries=excluded.active_injuries, details_json=excluded.details_json, updated_at=excluded.updated_at`,
        [
          id,
          name,
          type,
          role || '',
          imp || 'supporting',
          phys || '',
          psych || '',
          status || 'alive',
          typeof inv === 'object' ? JSON.stringify(inv) : inv || '',
          typeof inj === 'object' ? JSON.stringify(inj) : inj || '',
          JSON.stringify(details || {}),
          id,
          now,
          now
        ]
      )
    }

    if (masterFile?.characters) {
      for (const [name, c] of Object.entries(masterFile.characters)) {
        upsertEntity(
          name,
          c.name || name,
          'characters',
          c.role || c.role_or_faction,
          c.importance,
          c.physical_traits,
          c.psychology_and_motivation || c.motivation,
          c.status,
          c.inventory || c.inventory_and_weapons,
          c.active_injuries,
          c
        )
      }
    }

    const locations = masterFile?.locations || masterFile?.locations_settings || {}
    for (const [name, loc] of Object.entries(locations)) {
      upsertEntity(
        name,
        loc.name || name,
        'locations',
        'location',
        'supporting',
        '',
        '',
        loc.status || 'intact',
        '',
        '',
        loc
      )
    }

    const lore = masterFile?.lore_rules || masterFile?.power_systems || {}
    for (const [name, rule] of Object.entries(lore)) {
      upsertEntity(
        name,
        rule.name || name,
        'lore_rules',
        rule.type || 'lore',
        'supporting',
        '',
        '',
        'established',
        '',
        '',
        rule
      )
    }

    const items = masterFile?.key_items || masterFile?.key_objects_items || {}
    for (const [name, item] of Object.entries(items)) {
      upsertEntity(
        name,
        item.name || name,
        'key_items',
        'item',
        'supporting',
        '',
        '',
        item.state || 'intact',
        '',
        '',
        item
      )
    }

    // 3. Upsert Aliases
    if (entityLedger && typeof entityLedger === 'object') {
      for (const [alias, data] of Object.entries(entityLedger)) {
        if (data && data.canonical) {
          const validEntityId = resolveOrEnsureEntity(
            db,
            data.canonical,
            data.type || 'characters',
            now
          )
          if (validEntityId) {
            db.run(
              `INSERT OR REPLACE INTO entity_aliases (alias, entity_id, confidence, created_at) VALUES (?, ?, 1.0, ?)`,
              [alias, validEntityId, now]
            )
          }
        }
      }
    }

    // 4. Temporal Chapter State Deltas
    // Record temporal snapshot for entities when chapterInfo is present
    if (chapterInfo && masterFile?.characters) {
      const chIdx = chapterInfo.chapterIndex ?? 0
      const chName = chapterInfo.chapterName || `Chapter ${chIdx + 1}`

      for (const [name, c] of Object.entries(masterFile.characters)) {
        const validEntityId = resolveOrEnsureEntity(db, name, 'characters', now)
        if (!validEntityId) continue

        const inventory = c.inventory ?? c.inventory_and_weapons ?? []
        const invStr = JSON.stringify(
          Array.isArray(inventory) ? inventory : inventory ? [inventory] : []
        )
        const injStr =
          typeof c.active_injuries === 'object'
            ? JSON.stringify(c.active_injuries)
            : c.active_injuries || ''
        const loc = c.current_location || ''
        const mot = c.psychology_and_motivation || c.motivation || ''

        // Delete previous delta for same entity & chapter to keep deltas idempotent
        db.run('DELETE FROM entity_state_deltas WHERE entity_id = ? AND chapter_index = ?;', [
          validEntityId,
          chIdx
        ])

        db.run(
          `INSERT INTO entity_state_deltas 
           (entity_id, chapter_index, chapter_name, scene_index, status, location, active_injuries, inventory, motivation, delta_summary, timestamp, details_json)
           VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            validEntityId,
            chIdx,
            chName,
            c.status || 'alive',
            loc,
            injStr,
            invStr,
            mot,
            c.delta_summary || '',
            now,
            JSON.stringify(c)
          ]
        )
      }
    }

    // 5. Plot Threads
    if (masterFile?.plot_architecture) {
      db.run('DELETE FROM plot_threads;')
      const pa = masterFile.plot_architecture
      const upsertThreads = (arr, status) => {
        if (!Array.isArray(arr)) return
        arr.forEach((item, idx) => {
          const title =
            typeof item === 'string'
              ? item
              : item.title || item.setup || item.question || `Thread ${idx + 1}`
          const id =
            typeof item === 'object' && item.id
              ? item.id
              : `${status}_${title
                  .slice(0, 30)
                  .toLowerCase()
                  .replace(/[^a-z0-9]+/g, '_')}`
          const desc = typeof item === 'object' ? JSON.stringify(item) : ''
          db.run(
            `INSERT OR REPLACE INTO plot_threads (id, title, description, status, updated_at) VALUES (?, ?, ?, ?, ?)`,
            [id, title, desc, status, now]
          )
        })
      }
      upsertThreads(pa.active_plot_threads, 'active')
      upsertThreads(pa.resolved_plot_threads, 'resolved')
      upsertThreads(pa.unresolved_mysteries || pa.open_mysteries, 'mystery')
      upsertThreads(pa.foreshadowing_and_setups, 'foreshadowing')
    }

    // 6. Timeline Beats
    if (Array.isArray(masterFile?.timeline)) {
      db.run('DELETE FROM timeline_beats;')
      masterFile.timeline.forEach((ev, idx) => {
        const summary = typeof ev === 'string' ? ev : ev.summary || ev.event || ev.description || ''
        const eventId = typeof ev === 'object' ? ev.event_id || '' : ''
        const timeOfDay = typeof ev === 'object' ? ev.time_of_day || '' : ''
        const loc = typeof ev === 'object' ? ev.location || '' : ''
        const parts =
          typeof ev === 'object' && Array.isArray(ev.participants)
            ? JSON.stringify(ev.participants)
            : '[]'
        db.run(
          `INSERT INTO timeline_beats (chapter_index, chapter_name, order_index, event_id, time_of_day, location, participants, event_summary, timestamp, details_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            ev.chapter_index ?? chapterInfo?.chapterIndex ?? idx,
            ev.chapter || chapterInfo?.chapterName || '',
            idx,
            eventId,
            timeOfDay,
            loc,
            parts,
            summary,
            now,
            JSON.stringify(typeof ev === 'object' ? ev : {})
          ]
        )
      })
    }

    // 7. Contradictions
    if (Array.isArray(contradictionsLog)) {
      db.run('DELETE FROM contradictions;')
      contradictionsLog.forEach((c) => {
        db.run(
          `INSERT INTO contradictions (chapter_name, severity, category, entity, established_fact, chapter_evidence, explanation, suggested_fix, resolved_status, timestamp, details_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            c.chapter || '',
            c.severity || 'warning',
            c.type || '',
            c.entity || '',
            c.established_fact || '',
            c.chapter_evidence || '',
            c.explanation || '',
            c.suggested_fix || '',
            c.resolved_status || 'unresolved',
            c.timestamp || now,
            JSON.stringify(c)
          ]
        )
      })
    }

    if (chapterInfo) {
      db.run('INSERT OR REPLACE INTO chapter_states (chapter_index, state_json) VALUES (?, ?)', [
        chapterInfo.chapterIndex,
        JSON.stringify({ masterFile, entityLedger, contradictionsLog, chapterInfo })
      ])
    }
    db.run('COMMIT;')
    committed = true

    // Persist SQLite DB and export synchronized projections
    saveDbSync(projectId, db)
    exportProjections(projectId, db)

    return { success: true }
  } catch (err) {
    if (!committed) db.run('ROLLBACK;')
    console.error('[StoryBrain] commitState failed, rolling back:', err)
    throw err
  }
}

// Rewind a staged copy to a complete chapter checkpoint. Every later chapter
// must then be replayed, including changes to lore, items and plot threads.
export async function rewind(projectId, startIndex) {
  if (!Number.isInteger(startIndex) || startIndex < 0) throw new Error('Invalid replay index')
  if (startIndex === 0) {
    await wipe(projectId)
    return 0
  }
  const db = await open(projectId)
  const result = db.exec('SELECT state_json FROM chapter_states WHERE chapter_index = ?', [
    startIndex - 1
  ])
  if (!result[0]?.values[0]) {
    await wipe(projectId)
    return 0
  }
  const state = JSON.parse(result[0].values[0][0])
  const names = new Set(
    ['characters', 'locations', 'lore_rules', 'key_items'].flatMap((group) =>
      Object.keys(state.masterFile[group] || {})
    )
  )
  db.run('BEGIN;')
  try {
    for (const [id] of db.exec('SELECT id FROM entities')[0]?.values || []) {
      if (!names.has(id)) db.run('DELETE FROM entities WHERE id = ?', [id])
    }
    for (const table of [
      'story_framework',
      'entity_aliases',
      'plot_threads',
      'timeline_beats',
      'contradictions'
    ])
      db.run(`DELETE FROM ${table}`)
    for (const table of ['chapter_states', 'entity_state_deltas', 'chapter_summaries'])
      db.run(`DELETE FROM ${table} WHERE chapter_index >= ?`, [startIndex])
    db.run('DELETE FROM consolidated_arcs WHERE end_chapter > ?', [startIndex])
    db.run('COMMIT;')
  } catch (error) {
    db.run('ROLLBACK;')
    throw error
  }
  await commitState(projectId, state)
  return startIndex
}

// ── Query Temporal History (Time-Travel Audit) ───────────────────────────────

export async function queryHistory(projectId, entityIdOrName) {
  const db = await open(projectId)

  // Resolve alias if needed
  let canonicalId = entityIdOrName
  const aliasStmt = db.prepare('SELECT entity_id FROM entity_aliases WHERE alias = ?;')
  aliasStmt.bind([entityIdOrName])
  if (aliasStmt.step()) {
    canonicalId = aliasStmt.getAsObject().entity_id
  }
  aliasStmt.free()

  const history = []
  const stmt = db.prepare(
    `SELECT d.*, e.name, e.type, e.role 
     FROM entity_state_deltas d 
     JOIN entities e ON d.entity_id = e.id 
     WHERE d.entity_id = ? 
     ORDER BY d.chapter_index ASC, d.id ASC;`
  )
  stmt.bind([canonicalId])
  while (stmt.step()) {
    const row = stmt.getAsObject()
    try {
      row.active_injuries = row.active_injuries ? JSON.parse(row.active_injuries) : []
    } catch {
      /* Optional operation; failure leaves the current state unchanged. */
    }
    try {
      row.inventory = row.inventory ? JSON.parse(row.inventory) : []
    } catch {
      /* Optional operation; failure leaves the current state unchanged. */
    }
    history.push(row)
  }
  stmt.free()

  return history
}

// ── Query Dynamic Needle (On-demand Targeted Context) ─────────────────────────

export async function queryDynamicNeedle(projectId, entityNames = []) {
  if (!Array.isArray(entityNames) || entityNames.length === 0) {
    return { entities: [] }
  }

  const db = await open(projectId)
  const canonicalSet = new Set()

  // Match canonical IDs directly or via aliases
  for (const token of entityNames) {
    if (!token || typeof token !== 'string') continue
    const trimmed = token.trim()

    // 1. Direct entity match
    const entStmt = db.prepare('SELECT id FROM entities WHERE id = ? OR name = ?;')
    entStmt.bind([trimmed, trimmed])
    if (entStmt.step()) {
      canonicalSet.add(entStmt.getAsObject().id)
    }
    entStmt.free()

    // 2. Alias match
    const aliasStmt = db.prepare('SELECT entity_id FROM entity_aliases WHERE alias = ?;')
    aliasStmt.bind([trimmed])
    if (aliasStmt.step()) {
      canonicalSet.add(aliasStmt.getAsObject().entity_id)
    }
    aliasStmt.free()
  }

  const needleResults = []
  for (const id of canonicalSet) {
    const entStmt = db.prepare('SELECT * FROM entities WHERE id = ?;')
    entStmt.bind([id])
    if (entStmt.step()) {
      const e = entStmt.getAsObject()
      let injuries = []
      try {
        injuries = e.active_injuries ? JSON.parse(e.active_injuries) : []
      } catch {
        /* Optional operation; failure leaves the current state unchanged. */
      }
      let inventory = []
      try {
        inventory = e.inventory ? JSON.parse(e.inventory) : []
      } catch {
        /* Optional operation; failure leaves the current state unchanged. */
      }
      let details = {}
      try {
        details = e.details_json ? JSON.parse(e.details_json) : {}
      } catch {
        /* Optional operation; failure leaves the current state unchanged. */
      }

      // Get latest delta if available
      let latestDelta = null
      const deltaStmt = db.prepare(
        'SELECT * FROM entity_state_deltas WHERE entity_id = ? ORDER BY chapter_index DESC, id DESC LIMIT 1;'
      )
      deltaStmt.bind([id])
      if (deltaStmt.step()) {
        latestDelta = deltaStmt.getAsObject()
        try {
          latestDelta.active_injuries = latestDelta.active_injuries
            ? JSON.parse(latestDelta.active_injuries)
            : []
        } catch {
          /* Optional operation; failure leaves the current state unchanged. */
        }
        try {
          latestDelta.inventory = latestDelta.inventory ? JSON.parse(latestDelta.inventory) : []
        } catch {
          /* Optional operation; failure leaves the current state unchanged. */
        }
      }
      deltaStmt.free()

      needleResults.push({
        id: e.id,
        name: e.name,
        type: e.type,
        role: e.role,
        importance: e.importance,
        current_status: e.current_status,
        physical_traits: e.physical_traits,
        psychology_and_motivation: e.psychology_and_motivation,
        active_injuries: injuries,
        inventory,
        details,
        latest_chapter_delta: latestDelta
      })
    }
    entStmt.free()
  }

  return { entities: needleResults }
}

export function close(projectId) {
  const db = openDbs.get(projectId)
  if (db) {
    db.close()
    openDbs.delete(projectId)
  }
}

// ── Wipe Consistency Data ────────────────────────────────────────────────────

export async function wipe(projectId) {
  if (openDbs.has(projectId)) {
    const db = openDbs.get(projectId)
    try {
      db.close()
    } catch {
      /* Optional operation; failure leaves the current state unchanged. */
    }
    openDbs.delete(projectId)
  }

  const dir = getConsistencyDir(projectId)
  if (existsSync(dir)) {
    rmSync(dir, { recursive: true, force: true })
  }

  return { success: true }
}

export default {
  rewind,
  close,
  open,
  getState,
  commitState,
  queryHistory,
  queryDynamicNeedle,
  wipe,
  exportProjections,
  getChapterSummaries,
  saveChapterSummaries
}
