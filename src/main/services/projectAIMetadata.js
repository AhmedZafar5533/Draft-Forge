import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { getChatSessions, getSnapshots, saveChatSession, saveSnapshot } from './database.js'

export function exportProjectChats(projectPath, projectId, ownerId) {
  const sessions = Object.values(getChatSessions(projectPath)).map((session) => ({
    ...session,
    project_uuid: projectId,
    snapshots: getSnapshots(session.id)
  }))
  const dir = path.join(projectPath, '.ai')
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, 'chat-sessions.json')
  fs.writeFileSync(file + '.tmp', JSON.stringify({ version: 1, projectId, ownerId, sessions }), {
    mode: 0o600
  })
  fs.renameSync(file + '.tmp', file)
}

export function importProjectChats(projectPath, projectId) {
  const file = path.join(projectPath, '.ai', 'chat-sessions.json')
  if (!fs.existsSync(file)) return
  const record = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (record.projectId !== projectId || !Array.isArray(record.sessions))
    throw new Error('Invalid project conversation backup')
  const existing = getChatSessions()
  for (const saved of record.sessions) {
    if (
      !saved ||
      typeof saved.id !== 'string' ||
      !Array.isArray(saved.messages) ||
      !Array.isArray(saved.messageHistory)
    )
      throw new Error('Invalid saved conversation')
    if (existing[saved.id]?.project_uuid === projectId) continue
    const id = existing[saved.id] ? randomUUID() : saved.id
    if (!saveChatSession({ ...saved, id, project_id: projectPath, project_uuid: projectId }))
      throw new Error('Could not restore conversation')
    for (const snapshot of saved.snapshots || []) {
      if (!saveSnapshot(id, snapshot.chunk_index, snapshot.turns_covered, snapshot.snapshot))
        throw new Error('Could not restore conversation memory')
    }
  }
}
