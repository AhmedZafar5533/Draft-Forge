/**
 * Database Service - SQLite for project tracking
 * Uses sql.js (pure JavaScript SQLite) for Electron compatibility
 */
import initSqlJs from 'sql.js'
import { normalizeConversationHistory } from '../../shared/conversationHistory.js'
import { app } from 'electron'
import { join } from 'path'
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs'
import { writeAtomicFile } from '../../shared/atomicFile.js'
let db = null

// Get database file path in user data directory
const getDbPath = () => {
  const userDataPath = app.getPath('userData')
  const dbDir = join(userDataPath, 'data')

  // Ensure directory exists
  if (!existsSync(dbDir)) {
    mkdirSync(dbDir, {
      recursive: true
    })
  }
  return join(dbDir, 'projects.db')
}

// Initialize database
export const initDatabase = async () => {
  try {
    const SQL = await initSqlJs()
    const dbPath = getDbPath()
    const bakPath = dbPath + '.bak'

    // Load existing database or recover from .bak if corrupted
    if (existsSync(dbPath)) {
      try {
        const fileBuffer = readFileSync(dbPath)
        db = new SQL.Database(fileBuffer)
        db.exec('SELECT count(*) FROM sqlite_master;')
      } catch (dbErr) {
        console.warn(
          '[Database] Primary database file unreadable. Attempting recovery from .bak...',
          dbErr.message
        )
        if (existsSync(bakPath)) {
          try {
            const bakBuffer = readFileSync(bakPath)
            db = new SQL.Database(bakBuffer)
            db.exec('SELECT count(*) FROM sqlite_master;')
            console.log('[Database] Successfully recovered database from .bak!')
            writeFileSync(dbPath, bakBuffer)
          } catch (bakErr) {
            throw new Error(
              'Project database and its backup are unreadable. Files were preserved.',
              {
                cause: bakErr
              }
            )
          }
        } else {
          throw new Error('Project database is unreadable. Files were preserved.', {
            cause: dbErr
          })
        }
      }
    } else if (existsSync(bakPath)) {
      try {
        const bakBuffer = readFileSync(bakPath)
        db = new SQL.Database(bakBuffer)
        console.log('[Database] Restored missing database from .bak!')
        writeFileSync(dbPath, bakBuffer)
      } catch (e) {
        throw new Error('Project database backup is unreadable. Files were preserved.', {
          cause: e
        })
      }
    } else {
      db = new SQL.Database()
    }

    // Create tables if they don't exist
    db.run(`
      CREATE TABLE IF NOT EXISTS recent_projects (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        path TEXT UNIQUE NOT NULL,
        last_opened TEXT NOT NULL,
        created TEXT NOT NULL
      )
    `)

    // Character Tracker tables
    db.run(`
      CREATE TABLE IF NOT EXISTS characters (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id TEXT NOT NULL,
        full_name TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE(project_id, full_name)
      )
    `)
    db.run(`
      CREATE TABLE IF NOT EXISTS character_mentions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        character_id INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
        doc_id TEXT NOT NULL,
        snippet TEXT NOT NULL,
        mention_index INTEGER NOT NULL,
        created_at TEXT NOT NULL
      )
    `)
    db.run(`CREATE INDEX IF NOT EXISTS idx_char_project ON characters(project_id)`)
    db.run(`CREATE INDEX IF NOT EXISTS idx_mention_char ON character_mentions(character_id)`)
    db.run(`CREATE INDEX IF NOT EXISTS idx_mention_doc ON character_mentions(doc_id)`)

    // AI Chat tables
    db.run(
      `CREATE TABLE IF NOT EXISTS author_preferences (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, entry TEXT NOT NULL)`
    )
    db.run(`
      CREATE TABLE IF NOT EXISTS chat_sessions (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        project_id TEXT,
        summary TEXT,
        message_history TEXT,
        turn_count INTEGER DEFAULT 0,
        last_active_at INTEGER,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `)

    // Upgrade existing table if summary column is missing
    try {
      db.run('ALTER TABLE chat_sessions ADD COLUMN summary TEXT')
      console.log('[Database] Migrated chat_sessions table: added summary column')
    } catch {
      // Column already exists, safe to ignore
    }
    try {
      db.run('ALTER TABLE chat_sessions ADD COLUMN message_history TEXT')
      console.log('[Database] Migrated chat_sessions table: added message_history column')
    } catch {
      /* Optional operation; failure leaves the current state unchanged. */
    }
    try {
      db.run('ALTER TABLE chat_sessions ADD COLUMN turn_count INTEGER DEFAULT 0')
      console.log('[Database] Migrated chat_sessions table: added turn_count column')
    } catch {
      /* Optional operation; failure leaves the current state unchanged. */
    }
    try {
      db.run('ALTER TABLE chat_sessions ADD COLUMN last_active_at INTEGER')
      console.log('[Database] Migrated chat_sessions table: added last_active_at column')
    } catch {
      /* Optional operation; failure leaves the current state unchanged. */
    }
    try {
      db.run('ALTER TABLE chat_sessions ADD COLUMN settings TEXT')
    } catch {
      /* Optional operation; failure leaves the current state unchanged. */
    }

    // Create snapshots table
    db.run(`
      CREATE TABLE IF NOT EXISTS snapshots (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
        chunk_index INTEGER,
        turns_covered TEXT,
        snapshot TEXT,
        created_at INTEGER
      )
    `)
    db.run(`CREATE INDEX IF NOT EXISTS idx_snapshot_session ON snapshots(session_id)`)
    db.run(`
      CREATE TABLE IF NOT EXISTS chat_messages (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        timestamp INTEGER NOT NULL,
        type TEXT,
        custom_data TEXT
      )
    `)
    db.run(`CREATE INDEX IF NOT EXISTS idx_chat_session ON chat_messages(session_id)`)

    // Migrate existing databases: Add type and custom_data columns if they don't exist
    try {
      db.run('ALTER TABLE chat_messages ADD COLUMN type TEXT')
      console.log('[Database] Migrated chat_messages table: added type column')
    } catch {
      /* Optional operation; failure leaves the current state unchanged. */
    }
    try {
      db.run('ALTER TABLE chat_messages ADD COLUMN custom_data TEXT')
      console.log('[Database] Migrated chat_messages table: added custom_data column')
    } catch {
      /* Optional operation; failure leaves the current state unchanged. */
    }

    // Enable foreign keys
    db.run(`PRAGMA foreign_keys = ON;`)

    // Save after creating tables
    saveDatabase()
    console.log('[Database] Initialized successfully at:', dbPath)
    return true
  } catch (error) {
    console.error('[Database] Initialization error:', error)
    return false
  }
}
let saveTimeout = null
export const saveDatabaseSync = () => {
  if (!db) return
  if (saveTimeout) {
    clearTimeout(saveTimeout)
    saveTimeout = null
  }
  const buffer = Buffer.from(db.export())
  const dbPath = getDbPath()
  try {
    if (existsSync(dbPath)) writeAtomicFile(dbPath + '.bak', readFileSync(dbPath))
    writeAtomicFile(dbPath, buffer)
  } finally {
    db.run('PRAGMA foreign_keys = ON;')
  }
}

// One persistence path prevents stale async exports overwriting a close-time save.
export const saveDatabase = () => {
  if (saveTimeout) clearTimeout(saveTimeout)
  saveTimeout = setTimeout(() => {
    saveTimeout = null
    try {
      saveDatabaseSync()
    } catch (error) {
      console.error('[Database] Save failed:', error)
    }
  }, 500)
}

// Get all recent projects (sorted by last opened)
export const getRecentProjects = () => {
  if (!db) return []
  try {
    const result = db.exec(`
      SELECT id, name, path, last_opened, created 
      FROM recent_projects 
      ORDER BY datetime(last_opened) DESC 
      LIMIT 10
    `)
    if (result.length === 0) return []
    const columns = result[0].columns
    const values = result[0].values
    return values.map((row) => {
      const obj = {}
      columns.forEach((col, i) => {
        obj[col] = row[i]
      })
      return obj
    })
  } catch (error) {
    console.error('[Database] Get recent projects error:', error)
    return []
  }
}

// Add or update a project in recent list
export const addRecentProject = (name, path) => {
  if (!db) return false
  try {
    const now = new Date().toISOString()

    // Check if project already exists
    const existing = db.exec(
      `SELECT id FROM recent_projects WHERE path = '${path.replace(/'/g, "''")}'`
    )
    if (existing.length > 0 && existing[0].values.length > 0) {
      // Update existing project
      db.run(`
        UPDATE recent_projects 
        SET name = '${name.replace(/'/g, "''")}', last_opened = '${now}' 
        WHERE path = '${path.replace(/'/g, "''")}'
      `)
    } else {
      // Insert new project
      db.run(`
        INSERT INTO recent_projects (name, path, last_opened, created) 
        VALUES ('${name.replace(/'/g, "''")}', '${path.replace(/'/g, "''")}', '${now}', '${now}')
      `)
    }
    saveDatabase()
    return true
  } catch (error) {
    console.error('[Database] Add recent project error:', error)
    return false
  }
}

// Remove a project from recent list
export const removeRecentProject = (path) => {
  if (!db) return false
  try {
    db.run(`DELETE FROM recent_projects WHERE path = '${path.replace(/'/g, "''")}'`)
    saveDatabase()
    return true
  } catch (error) {
    console.error('[Database] Remove recent project error:', error)
    return false
  }
}

// ─── Character Tracker Queries ─────────────────────────────────────────────

/**
 * Returns all characters for a project as [{ id, full_name }].
 */
export const getProjectCharacters = (projectId) => {
  if (!db) return []
  try {
    const pId = projectId.replace(/'/g, "''")
    const result = db.exec(
      `SELECT id, full_name FROM characters WHERE project_id = '${pId}' ORDER BY full_name`
    )
    if (!result.length) return []
    return result[0].values.map(([id, full_name]) => ({
      id,
      full_name
    }))
  } catch (err) {
    console.error('[Database] getProjectCharacters error:', err)
    return []
  }
}

/**
 * Insert a new character or return the existing id.
 */
export const upsertCharacter = (projectId, fullName) => {
  if (!db) throw new Error('DB not ready')
  const now = new Date().toISOString()
  const pId = projectId.replace(/'/g, "''")
  const name = fullName.replace(/'/g, "''")
  db.run(
    `INSERT OR IGNORE INTO characters (project_id, full_name, created_at) VALUES ('${pId}', '${name}', '${now}')`
  )
  const result = db.exec(
    `SELECT id FROM characters WHERE project_id = '${pId}' AND full_name = '${name}'`
  )
  if (!result.length || !result[0].values.length)
    throw new Error(`upsertCharacter: not found after insert for "${fullName}"`)
  return result[0].values[0][0]
}

/**
 * Delete all mention rows for a given docId (called before re-inserting).
 */
export const clearMentionsForDoc = (docId) => {
  if (!db) return
  db.run(`DELETE FROM character_mentions WHERE doc_id = '${docId.replace(/'/g, "''")}'`)
}

/**
 * Bulk insert an array of mention objects inside a single transaction.
 * mentions = [{ character_id, doc_id, snippet, mention_index }]
 */
export const bulkInsertMentions = (mentions) => {
  if (!db || !mentions.length) return
  const now = new Date().toISOString()
  db.run('BEGIN')
  try {
    for (const m of mentions) {
      db.run(
        `INSERT INTO character_mentions (character_id, doc_id, snippet, mention_index, created_at)
         VALUES (?, ?, ?, ?, ?)`,
        [m.character_id, m.doc_id, m.snippet, m.mention_index, now]
      )
    }
    db.run('COMMIT')
    saveDatabase()
  } catch (err) {
    db.run('ROLLBACK')
    console.error('[Database] bulkInsertMentions error:', err)
    throw err
  }
}

/**
 * Returns characters with their most-recent mention for a project.
 * Shape: [{ id, full_name, last_doc_id, last_snippet }]
 */
export const getCharactersWithMentions = (projectId) => {
  if (!db) return []
  try {
    const pId = projectId.replace(/'/g, "''")
    const result = db.exec(`
      SELECT c.id, c.full_name,
             m.doc_id  AS last_doc_id,
             m.snippet AS last_snippet
      FROM characters c
      LEFT JOIN (
        SELECT character_id,
               doc_id,
               snippet,
               MAX(id) AS max_id
        FROM character_mentions
        GROUP BY character_id
      ) m ON m.character_id = c.id
      WHERE c.project_id = '${pId}'
      ORDER BY c.full_name
    `)
    if (!result.length) return []
    return result[0].values.map(([id, full_name, last_doc_id, last_snippet]) => ({
      id,
      full_name,
      last_doc_id,
      last_snippet
    }))
  } catch (err) {
    console.error('[Database] getCharactersWithMentions error:', err)
    return []
  }
}

// Close database connection
export const closeDatabase = () => {
  if (saveTimeout) {
    clearTimeout(saveTimeout)
    saveTimeout = null
  }
  saveDatabaseSync() // Ensure final state is written synchronously on close
  if (db) {
    db.close()
    db = null
  }
}
export const saveChatSession = (session) => {
  if (!db) return false
  try {
    const now = new Date().toISOString()
    const settings = JSON.stringify({
      pinnedContext: session.pinnedContext || '',
      sessionMemory: session.sessionMemory || {},
      isMemoryEnabled: session.isMemoryEnabled !== false,
      useStoryFacts: session.useStoryFacts ?? session.isMemoryEnabled !== false,
      useNarrativeSummaries: session.useNarrativeSummaries ?? session.isMemoryEnabled !== false,
      attachActiveDocument: session.attachActiveDocument !== false,
      resolvedMode: session.resolvedMode || null,
      project_uuid: session.project_uuid || null,
      useCrossChatMemory: session.useCrossChatMemory !== false,
      chapterWorkflow: session.chapterWorkflow || null
    })
    db.run('BEGIN')
    db.run(
      `INSERT INTO chat_sessions
      (id, title, project_id, summary, message_history, turn_count, last_active_at, created_at, updated_at, settings)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET title=excluded.title, project_id=excluded.project_id,
      summary=excluded.summary, message_history=excluded.message_history, turn_count=excluded.turn_count,
      last_active_at=excluded.last_active_at, updated_at=excluded.updated_at, settings=excluded.settings`,
      [
        session.id,
        session.title || 'New Conversation',
        session.project_id || '',
        session.summary || '',
        JSON.stringify(session.messageHistory || []),
        session.turnCount || 0,
        session.lastActiveAt || Date.now(),
        now,
        now,
        settings
      ]
    )
    db.run('DELETE FROM chat_messages WHERE session_id = ?', [session.id])
    for (const msg of session.messages || []) {
      const { id, role, content, timestamp, type, ...custom } = msg
      delete custom.reasoning
      db.run(
        `INSERT INTO chat_messages (id, session_id, role, content, timestamp, type, custom_data)
        VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          String(id).startsWith(session.id + ':') ? String(id) : `${session.id}:${id}`,
          session.id,
          role,
          typeof content === 'string' ? content : JSON.stringify(content || ''),
          timestamp || Date.now(),
          type || null,
          JSON.stringify(custom)
        ]
      )
    }
    db.run('COMMIT')
    saveDatabaseSync()
    return true
  } catch (err) {
    try {
      db.run('ROLLBACK')
    } catch {
      /* Optional operation; failure leaves the current state unchanged. */
    }
    console.error('[Database] saveChatSession error:', err)
    return false
  }
}
export function getAuthorPreferences(ownerId) {
  if (!db || !ownerId) return []
  const result = db.exec('SELECT entry FROM author_preferences WHERE owner_id = ?', [ownerId])
  return (result[0]?.values || []).map(([entry]) => JSON.parse(entry))
}
export function saveAuthorPreference(ownerId, entry) {
  if (!db || !ownerId) throw new Error('Sign in to save preferences across books')
  db.run(
    'INSERT INTO author_preferences (id, owner_id, entry) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET entry=excluded.entry WHERE owner_id=excluded.owner_id',
    [entry.id, ownerId, JSON.stringify(entry)]
  )
  saveDatabaseSync()
  return entry
}
export function forgetAuthorPreference(ownerId, id) {
  if (!db || !ownerId) return
  db.run('DELETE FROM author_preferences WHERE owner_id = ? AND id = ?', [ownerId, id])
  saveDatabaseSync()
}
export const getChatSessions = (projectId) => {
  if (!db) {
    console.error('[Database] Cannot get chats: DB not initialized')
    return {}
  }
  try {
    const hasProjectFilter = typeof projectId === 'string' && projectId.trim() !== ''
    if (hasProjectFilter) {
      console.log(`[Database] Fetching chat sessions for project: ${projectId}`)
    } else {
      console.log('[Database] Fetching all chat sessions...')
    }
    const query = hasProjectFilter
      ? `SELECT id, title, project_id, summary, message_history, turn_count, last_active_at, settings FROM chat_sessions WHERE project_id = '${projectId.replace(/'/g, "''")}' ORDER BY updated_at DESC`
      : `SELECT id, title, project_id, summary, message_history, turn_count, last_active_at, settings FROM chat_sessions ORDER BY updated_at DESC`
    const result = db.exec(query)
    if (!result.length) {
      console.log('[Database] No chat sessions found in DB.')
      return {}
    }
    const sessions = {}
    let migrated = false
    for (const [
      id,
      title,
      project_id,
      summary,
      message_history,
      turn_count,
      last_active_at,
      settings
    ] of result[0].values) {
      const msgResult = db.exec(
        'SELECT id, role, content, timestamp, type, custom_data FROM chat_messages WHERE session_id = ? ORDER BY timestamp ASC',
        [id]
      )
      const messages = msgResult.length
        ? msgResult[0].values.map(([mid, role, content, timestamp, type, custom_data]) => {
            const msgObj = {
              id: mid,
              role,
              content,
              timestamp
            }
            if (type) msgObj.type = type
            if (custom_data) {
              try {
                const parsedCustom = JSON.parse(custom_data)
                Object.assign(msgObj, parsedCustom)
              } catch (e) {
                console.error('[Database] Failed to parse custom_data for message:', mid, e)
              }
            }
            return msgObj
          })
        : []
      let messageHistory = []
      try {
        messageHistory = message_history ? JSON.parse(message_history) : []
      } catch (e) {
        console.error('[Database] Failed to parse message_history:', e)
      }
      const normalizedHistory = normalizeConversationHistory(messageHistory)
      if (normalizedHistory.length !== messageHistory.length) {
        db.run('UPDATE chat_sessions SET message_history = ?, turn_count = ? WHERE id = ?', [
          JSON.stringify(normalizedHistory),
          Math.floor(normalizedHistory.length / 2),
          id
        ])
        db.run('DELETE FROM snapshots WHERE session_id = ?', [id])
        migrated = true
      }
      let savedSettings = {}
      try {
        savedSettings = settings ? JSON.parse(settings) : {}
      } catch {
        /* Optional operation; failure leaves the current state unchanged. */
      }
      sessions[id] = {
        ...savedSettings,
        id,
        title,
        project_id,
        summary: summary || '',
        messageHistory: normalizedHistory,
        turnCount:
          normalizedHistory.length !== messageHistory.length
            ? Math.floor(normalizedHistory.length / 2)
            : turn_count || 0,
        lastActiveAt: last_active_at || Date.now(),
        messages
      }
    }
    if (migrated) saveDatabaseSync()
    console.log(`[Database] Loaded ${Object.keys(sessions).length} chat sessions from DB.`)
    return sessions
  } catch (err) {
    console.error('[Database] getChatSessions error:', err)
    return {}
  }
}
export const deleteChatSession = (sessionId) => {
  if (!db) return false
  try {
    // Explicitly delete messages first — sql.js does not reliably cascade via FK constraints
    db.run('DELETE FROM chat_messages WHERE session_id = ?', [sessionId])
    db.run('DELETE FROM snapshots WHERE session_id = ?', [sessionId])
    db.run('DELETE FROM chat_sessions WHERE id = ?', [sessionId])
    saveDatabase()
    console.log(`[Database] Deleted session ${sessionId} and all its messages & snapshots`)
    return true
  } catch (err) {
    console.error('[Database] deleteChatSession error:', err)
    return false
  }
}
export const saveSnapshot = (sessionId, chunkIndex, turnsCovered, snapshot) => {
  if (!db) {
    console.error('[Database] Cannot save snapshot: DB not initialized')
    return false
  }
  try {
    const id = `${sessionId}-${chunkIndex}`
    const turnsCoveredStr = JSON.stringify(turnsCovered)
    const snapshotStr = JSON.stringify(snapshot)
    const now = Date.now()
    if (!Number.isInteger(chunkIndex) || chunkIndex < 0) throw new Error('Invalid snapshot index')
    db.run(
      'INSERT OR REPLACE INTO snapshots (id, session_id, chunk_index, turns_covered, snapshot, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [id, sessionId, chunkIndex, turnsCoveredStr, snapshotStr, now]
    )
    saveDatabaseSync()
    console.log(`[Database] Saved snapshot chunk ${chunkIndex} for session ${sessionId}`)
    return true
  } catch (err) {
    console.error('[Database] saveSnapshot error:', err)
    return false
  }
}
export const getSnapshots = (sessionId) => {
  if (!db) {
    console.error('[Database] Cannot get snapshots: DB not initialized')
    return []
  }
  try {
    console.log(`[Database] Fetching snapshots for session ${sessionId}...`)
    const result = db.exec(
      `
      SELECT session_id, chunk_index, turns_covered, snapshot, created_at
      FROM snapshots
      WHERE session_id = ?
      ORDER BY chunk_index ASC
    `,
      [sessionId]
    )
    if (!result.length) return []
    return result[0].values.map(
      ([session_id, chunk_index, turns_covered, snapshot, created_at]) => ({
        session_id,
        chunk_index,
        turns_covered: JSON.parse(turns_covered),
        snapshot: JSON.parse(snapshot),
        created_at
      })
    )
  } catch (err) {
    console.error('[Database] getSnapshots error:', err)
    return []
  }
}

// Run raw query (DEVELOPMENT ONLY)
export const runRawQuery = (sql) => {
  if (!db)
    return {
      success: false,
      error: 'Database not initialized'
    }
  try {
    const result = db.exec(sql)
    if (result.length === 0) {
      return {
        success: true,
        columns: [],
        rows: []
      }
    }
    const columns = result[0].columns
    const values = result[0].values
    const rows = values.map((row) => {
      const obj = {}
      columns.forEach((col, i) => {
        obj[col] = row[i]
      })
      return obj
    })
    return {
      success: true,
      columns,
      rows
    }
  } catch (error) {
    console.error('[Database] Raw query error:', error)
    return {
      success: false,
      error: error.message
    }
  }
}
export default {
  initDatabase,
  getRecentProjects,
  addRecentProject,
  removeRecentProject,
  closeDatabase,
  bulkInsertMentions,
  getCharactersWithMentions,
  saveChatSession,
  getChatSessions,
  deleteChatSession,
  saveSnapshot,
  getSnapshots,
  runRawQuery
}
