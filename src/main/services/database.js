/**
 * Database Service - SQLite for project tracking
 * Uses sql.js (pure JavaScript SQLite) for Electron compatibility
 */
import initSqlJs from 'sql.js';
import { app } from 'electron';
import { join } from 'path';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';

let db = null;

// Get database file path in user data directory
const getDbPath = () => {
  const userDataPath = app.getPath('userData');
  const dbDir = join(userDataPath, 'data');
  
  // Ensure directory exists
  if (!existsSync(dbDir)) {
    mkdirSync(dbDir, { recursive: true });
  }
  
  return join(dbDir, 'projects.db');
};

// Initialize database
export const initDatabase = async () => {
  try {
    const SQL = await initSqlJs();
    const dbPath = getDbPath();
    
    // Load existing database or create new one
    if (existsSync(dbPath)) {
      const fileBuffer = readFileSync(dbPath);
      db = new SQL.Database(fileBuffer);
    } else {
      db = new SQL.Database();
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
    `);
    
    // Save after creating tables
    saveDatabase();
    
    console.log('[Database] Initialized successfully at:', dbPath);
    return true;
  } catch (error) {
    console.error('[Database] Initialization error:', error);
    return false;
  }
};

// Save database to file
const saveDatabase = () => {
  if (!db) return;
  
  try {
    const data = db.export();
    const buffer = Buffer.from(data);
    writeFileSync(getDbPath(), buffer);
  } catch (error) {
    console.error('[Database] Save error:', error);
  }
};

// Get all recent projects (sorted by last opened)
export const getRecentProjects = () => {
  if (!db) return [];
  
  try {
    const result = db.exec(`
      SELECT id, name, path, last_opened, created 
      FROM recent_projects 
      ORDER BY datetime(last_opened) DESC 
      LIMIT 10
    `);
    
    if (result.length === 0) return [];
    
    const columns = result[0].columns;
    const values = result[0].values;
    
    return values.map(row => {
      const obj = {};
      columns.forEach((col, i) => {
        obj[col] = row[i];
      });
      return obj;
    });
  } catch (error) {
    console.error('[Database] Get recent projects error:', error);
    return [];
  }
};

// Add or update a project in recent list
export const addRecentProject = (name, path) => {
  if (!db) return false;
  
  try {
    const now = new Date().toISOString();
    
    // Check if project already exists
    const existing = db.exec(`SELECT id FROM recent_projects WHERE path = '${path.replace(/'/g, "''")}'`);
    
    if (existing.length > 0 && existing[0].values.length > 0) {
      // Update existing project
      db.run(`
        UPDATE recent_projects 
        SET name = '${name.replace(/'/g, "''")}', last_opened = '${now}' 
        WHERE path = '${path.replace(/'/g, "''")}'
      `);
    } else {
      // Insert new project
      db.run(`
        INSERT INTO recent_projects (name, path, last_opened, created) 
        VALUES ('${name.replace(/'/g, "''")}', '${path.replace(/'/g, "''")}', '${now}', '${now}')
      `);
    }
    
    saveDatabase();
    return true;
  } catch (error) {
    console.error('[Database] Add recent project error:', error);
    return false;
  }
};

// Remove a project from recent list
export const removeRecentProject = (path) => {
  if (!db) return false;
  
  try {
    db.run(`DELETE FROM recent_projects WHERE path = '${path.replace(/'/g, "''")}'`);
    saveDatabase();
    return true;
  } catch (error) {
    console.error('[Database] Remove recent project error:', error);
    return false;
  }
};

// Close database connection
export const closeDatabase = () => {
  if (db) {
    db.close();
    db = null;
  }
};

export default {
  initDatabase,
  getRecentProjects,
  addRecentProject,
  removeRecentProject,
  closeDatabase
};
