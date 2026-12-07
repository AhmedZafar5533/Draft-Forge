'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { DatabaseSync } = require('node:sqlite')

// Local, durable coordination for processes sharing this directory on one host.
// Separate hosts require a shared transactional service, not a network-mounted SQLite file.
function createAllowanceStorage(directory, { timeout = 250 } = {}) {
  function transaction(user, day, loadLegacy, operation) {
    let database
    try {
      fs.mkdirSync(directory, { recursive: true, mode: 0o700 })
      const file = path.join(directory, 'allowance.sqlite')
      // Create with private permissions before SQLite opens the file.
      const descriptor = fs.openSync(file, 'a', 0o600)
      fs.closeSync(descriptor)
      database = new DatabaseSync(file, { timeout })
      database.exec(`
        PRAGMA synchronous = FULL;
        CREATE TABLE IF NOT EXISTS allowance_balances (
          user_id TEXT NOT NULL,
          day TEXT NOT NULL,
          value TEXT NOT NULL,
          PRIMARY KEY (user_id, day)
        ) STRICT;
        BEGIN IMMEDIATE;
      `)
      const row = database
        .prepare('SELECT value FROM allowance_balances WHERE user_id = ? AND day = ?')
        .get(user, day)
      const value = row ? JSON.parse(row.value) : loadLegacy()
      if (row && (!value || typeof value !== 'object' || Array.isArray(value)))
        throw new Error('Invalid AI allowance ledger')
      let saved = false
      const save = (next) => {
        database
          .prepare(
            `INSERT INTO allowance_balances (user_id, day, value) VALUES (?, ?, ?)
            ON CONFLICT(user_id, day) DO UPDATE SET value = excluded.value`
          )
          .run(user, day, JSON.stringify(next))
        saved = true
      }
      const result = operation(value, save)
      // Import only once, inside the same transaction. Preserve the old file for review.
      if (!row && value && !saved) save(value)
      database.exec('COMMIT')
      return result
    } catch (error) {
      if (database?.isTransaction) database.exec('ROLLBACK')
      if (!error.status) error.status = 503
      throw error
    } finally {
      database?.close()
    }
  }
  return { transaction }
}

module.exports = { createAllowanceStorage }
