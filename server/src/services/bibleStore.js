'use strict';

/**
 * bibleStore.js
 * Server-side JSON file store for project story bibles and change logs.
 * Bible is keyed by a hash of the project_id (project path).
 * No external dependencies — uses only Node built-ins.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR      = path.join(__dirname, '..', '..', 'data', 'bibles');
const CHANGELOG_DIR = path.join(__dirname, '..', '..', 'data', 'changelogs');

const EMPTY_BIBLE = {
  metadata: {
    title: '',
    genre: '',
    tone: '',
    themes: [],
    pov_style: '',
    narrative_tense: '',
    target_audience: '',
  },
  world: {
    setting: '',
    factions: [],
    lore: [],
  },
  characters: [],
  plot: {
    premise: '',
    acts: [],
    chapter_log: [],   // [{ ch, summary, themes[] }]
    open_threads: [],
  },
  style_guide: {
    author_notes: '',
    motifs: [],
    tone_markers: [],
  },
};

// ── Helpers ──────────────────────────────────────────────────────────────────

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

/**
 * Derive a short, filesystem-safe key from the project path.
 * We take the last segment of the path + a short hash to avoid collisions.
 */
function getProjectKey(projectId) {
  if (!projectId) return 'default';
  const hash = crypto
    .createHash('sha256')
    .update(String(projectId))
    .digest('hex')
    .slice(0, 12);
  return hash;
}

// ── Dot-path Traversal Helpers ────────────────────────────────────────────────

/**
 * Read a value from an object by dot-path.
 * e.g. getByPath(obj, 'plot.open_threads') → []
 */
function getByPath(obj, dotPath) {
  return dotPath.split('.').reduce((acc, key) => (acc != null ? acc[key] : undefined), obj)
}

/**
 * Set a value in an object by dot-path, creating intermediate objects as needed.
 * e.g. setByPath(obj, 'metadata.genre', 'fantasy')
 */
function setByPath(obj, dotPath, value) {
  const parts = dotPath.split('.')
  let cursor = obj
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i]
    if (cursor[key] == null || typeof cursor[key] !== 'object') cursor[key] = {}
    cursor = cursor[key]
  }
  cursor[parts[parts.length - 1]] = value
}

/**
 * Delete a field from an object by dot-path.
 * e.g. deleteByPath(obj, 'world.factions')
 */
function deleteByPath(obj, dotPath) {
  const parts = dotPath.split('.')
  const parent = parts.slice(0, -1).reduce((acc, key) => (acc != null ? acc[key] : undefined), obj)
  if (parent != null) delete parent[parts[parts.length - 1]]
}

// ── Bible CRUD ────────────────────────────────────────────────────────────────

/**
 * Retrieve the story bible for a project.
 * Returns a deep copy of EMPTY_BIBLE if none exists yet.
 */
function getStoryBible(projectId) {
  ensureDir(DATA_DIR);
  const filePath = path.join(DATA_DIR, `${getProjectKey(projectId)}.json`);
  if (!fs.existsSync(filePath)) return JSON.parse(JSON.stringify(EMPTY_BIBLE));
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch (err) {
    console.error('[bibleStore] Failed to read bible:', err.message);
    return JSON.parse(JSON.stringify(EMPTY_BIBLE));
  }
}

/**
 * Persist the story bible for a project.
 */
function saveStoryBible(projectId, bible) {
  ensureDir(DATA_DIR);
  const filePath = path.join(DATA_DIR, `${getProjectKey(projectId)}.json`);
  try {
    fs.writeFileSync(filePath, JSON.stringify(bible, null, 2), 'utf-8');
    return true;
  } catch (err) {
    console.error('[bibleStore] Failed to save bible:', err.message);
    return false;
  }
}

/**
 * Apply a JSON merge patch to the existing bible and save.
 * patch = { adding[], modifying[], removing[], consequences[] }
 * This function applies the semantic changes to the bible structure.
 */
function applyBiblePatch(projectId, patch) {
  const bible = getStoryBible(projectId);

  // ── adding[] ────────────────────────────────────────────────────────────────
  // Each item: { field, value, authorship }
  if (patch.adding?.length) {
    patch.adding.forEach(item => {
      const field = item.field || '';
      const value = item.value;
      if (!field || value == null) return;

      // Special case: characters array — upsert by name
      if (field.startsWith('characters.')) {
        const parts = field.split('.');
        const charName = parts[1];
        const subField = parts.slice(2).join('.');
        let char = bible.characters.find(c => c.name?.toLowerCase() === charName.toLowerCase());
        if (!char) {
          // New character — create shell and push
          char = { name: charName };
          bible.characters.push(char);
        }
        if (subField) {
          setByPath(char, subField, value);
        } else {
          // field = "characters.<name>" — merge value object if object, else set name
          if (typeof value === 'object' && !Array.isArray(value)) {
            Object.assign(char, value);
          } else {
            char.name = String(value);
          }
        }
        return;
      }

      // Special case: array fields — append rather than overwrite
      const existing = getByPath(bible, field);
      if (Array.isArray(existing)) {
        if (!existing.includes(value)) existing.push(value);
        return;
      }

      // Default: create or overwrite via dot-path
      setByPath(bible, field, value);
    });
  }

  // ── modifying[] ─────────────────────────────────────────────────────────────
  // Each item: { field, previous, updated }
  if (patch.modifying?.length) {
    patch.modifying.forEach(mod => {
      const field = mod.field;
      // Accept both new "updated" key and legacy "to" key for safety
      const newValue = mod.updated ?? mod.to;
      if (!field || newValue == null) return;

      // Special case: characters array — find by name segment
      if (field.startsWith('characters.')) {
        const parts = field.split('.');
        const charName = parts[1];
        const subField = parts.slice(2).join('.');
        const char = bible.characters.find(c => c.name?.toLowerCase() === charName.toLowerCase());
        if (char && subField) {
          setByPath(char, subField, newValue);
        }
        return;
      }

      setByPath(bible, field, newValue);
    });
  }

  // ── removing[] ──────────────────────────────────────────────────────────────
  // Each item: { field, reason }
  if (patch.removing?.length) {
    patch.removing.forEach(item => {
      // Accept plain strings (legacy) or new object shape
      const field = typeof item === 'string' ? item : item.field;
      if (!field) return;

      // If the target is an array field, try to filter the value out
      const existing = getByPath(bible, field);
      if (Array.isArray(existing)) {
        // Remove by matching the reason/field label if that was a value in the array
        const toRemove = typeof item === 'object' ? item.field : item;
        setByPath(bible, field, existing.filter(v => v !== toRemove));
      } else {
        deleteByPath(bible, field);
      }
    });
  }

  // ── consequences[] ──────────────────────────────────────────────────────────
  // Each item: { severity, description, action_required }
  // Only surface high/medium or action_required consequences as open threads.
  if (patch.consequences?.length) {
    patch.consequences.forEach(item => {
      // Accept plain strings (legacy) or new object shape
      const desc = typeof item === 'string' ? item : item.description;
      const severity = typeof item === 'object' ? (item.severity || 'medium') : 'medium';
      const actionRequired = typeof item === 'object' ? item.action_required : true;

      if (!desc) return;
      const shouldAdd = actionRequired || severity === 'high' || severity === 'medium';
      if (shouldAdd && !bible.plot.open_threads.includes(desc)) {
        bible.plot.open_threads.push(desc);
      }
    });
  }

  // conflicts_with_bible[] is informational only — no bible mutation needed.

  saveStoryBible(projectId, bible);
  return bible;
}


// ── Change Log ────────────────────────────────────────────────────────────────

function appendChangeLog(projectId, patch) {
  ensureDir(CHANGELOG_DIR);
  const filePath = path.join(CHANGELOG_DIR, `${getProjectKey(projectId)}.json`);
  let log = [];
  if (fs.existsSync(filePath)) {
    try { log = JSON.parse(fs.readFileSync(filePath, 'utf-8')); } catch {}
  }
  log.unshift({ patch, applied_at: new Date().toISOString() });
  if (log.length > 20) log = log.slice(0, 20);
  try {
    fs.writeFileSync(filePath, JSON.stringify(log, null, 2), 'utf-8');
  } catch (err) {
    console.error('[bibleStore] Failed to write change log:', err.message);
  }
}

function getChangeLog(projectId, limit = 5) {
  ensureDir(CHANGELOG_DIR);
  const filePath = path.join(CHANGELOG_DIR, `${getProjectKey(projectId)}.json`);
  if (!fs.existsSync(filePath)) return [];
  try {
    const log = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    return log.slice(0, limit);
  } catch {
    return [];
  }
}

module.exports = {
  EMPTY_BIBLE,
  getStoryBible,
  saveStoryBible,
  applyBiblePatch,
  appendChangeLog,
  getChangeLog,
};
