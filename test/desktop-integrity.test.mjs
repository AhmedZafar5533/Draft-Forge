import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { resolveWithin } from '../src/main/services/projectPaths.js'
import CryptoService from '../src/main/services/CryptoService.js'
import brain from '../src/main/services/StoryBrainManager.js'
import { persistDocument } from '../src/renderer/src/utils/pendingSaves.js'

function temporary(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'writing-integrity-'))
  t.after(() => {
    brain.close(dir)
    fs.rmSync(dir, { recursive: true, force: true })
  })
  return dir
}
test('project paths reject traversal and sibling-prefix bypasses', (t) => {
  const dir = temporary(t)
  assert.equal(resolveWithin(dir, 'docs/a.json'), path.join(dir, 'docs/a.json'))
  for (const value of ['../escape', dir + '-sibling/file', '/etc/passwd', 'bad\0path'])
    assert.throws(() => resolveWithin(dir, value))
})
test('symlinked ancestors cannot escape the project', (t) => {
  const dir = temporary(t)
  fs.symlinkSync(os.tmpdir(), path.join(dir, 'outside'))
  assert.throws(() => resolveWithin(dir, 'outside/new-file'), /Symlink/)
})
test('random backup keys decrypt data; tampering and another key fail', () => {
  CryptoService.setKey(crypto.randomBytes(32))
  const data = Buffer.from('private manuscript')
  const { encryptedData, iv, authTag } = CryptoService.encrypt(data)
  assert.deepEqual(CryptoService.decrypt(encryptedData, iv, authTag), data)
  const damaged = Buffer.from(encryptedData)
  damaged[0] ^= 1
  assert.throws(() => CryptoService.decrypt(damaged, iv, authTag))
  CryptoService.setKey(crypto.randomBytes(32))
  assert.throws(() => CryptoService.decrypt(encryptedData, iv, authTag))
  CryptoService.reset()
})
test('queued document writes preserve order and recover after a failure', async () => {
  const events = []
  let release
  const gate = new Promise((resolve) => {
    release = resolve
  })
  const first = persistDocument('doc', async () => {
    await gate
    events.push(1)
    return { success: true }
  })
  const second = persistDocument('doc', async () => {
    events.push(2)
    throw new Error('disk failed')
  })
  const failure = assert.rejects(second, /disk failed/)
  const third = persistDocument('doc', async () => {
    events.push(3)
    return { success: true }
  })
  release()
  await first
  await failure
  await third
  assert.deepEqual(events, [1, 2, 3])
})
const state = (chapter, inventory, extra = {}) => ({
  masterFile: {
    story_framework: { premise: 'Journey' },
    characters: {
      Ada: { name: 'Ada', aliases: ['Captain'], inventory, status: 'alive', ...extra }
    },
    locations: {},
    lore_rules: { Fire: { rule: `Rule ${chapter}` } },
    key_items: {},
    plot_architecture: {
      active_plot_threads: chapter === 0 ? ['Find key'] : [],
      resolved_plot_threads: chapter === 0 ? [] : ['Find key']
    },
    timeline: [{ chapter_index: chapter, chapter: `Ch${chapter + 1}`, summary: 'A change' }]
  },
  entityLedger: {
    Ada: { canonical: 'Ada', type: 'characters', aliases: ['Captain'] },
    Captain: { canonical: 'Ada', type: 'characters' }
  },
  contradictionsLog: [],
  chapterInfo: { chapterIndex: chapter, chapterName: `Ch${chapter + 1}` }
})
test('Story Brain preserves aliases and all chapter history across upserts and reload', async (t) => {
  const dir = temporary(t)
  await brain.commitState(dir, state(0, ['knife']))
  await brain.commitState(dir, state(1, []))
  brain.close(dir)
  const history = await brain.queryHistory(dir, 'Captain')
  assert.equal(history.length, 2)
  assert.deepEqual(history[0].inventory, ['knife'])
  assert.deepEqual(history[1].inventory, [])
  const current = await brain.getState(dir)
  assert.deepEqual(current.masterFile.plot_architecture.active_plot_threads, [])
})
test('chapter checkpoints restore lore, plot, inventory and chronology without future leakage', async (t) => {
  const dir = temporary(t)
  await brain.commitState(dir, state(0, ['knife']))
  await brain.commitState(dir, state(1, [], { physical_traits: 'scar' }))
  const earlier = await brain.getState(dir, 0)
  assert.deepEqual(earlier.masterFile.characters.Ada.inventory, ['knife'])
  assert.equal(earlier.masterFile.characters.Ada.physical_traits, undefined)
  assert.equal(earlier.masterFile.lore_rules.Fire.rule, 'Rule 0')
  assert.deepEqual(earlier.masterFile.plot_architecture.active_plot_threads, ['Find key'])
  assert.equal(await brain.rewind(dir, 1), 1)
  assert.equal((await brain.queryHistory(dir, 'Ada')).length, 1)
  assert.equal((await brain.getState(dir)).masterFile.lore_rules.Fire.rule, 'Rule 0')
})
test('summary source hashes survive save and reload', async (t) => {
  const dir = temporary(t)
  await brain.saveChapterSummaries(dir, {
    all_chapters: [
      { chapter_index: 0, chapter_id: 'stable-id', summary: 'A beginning', source_hash: 'abc123' }
    ],
    consolidated_arcs: []
  })
  brain.close(dir)
  assert.equal((await brain.getChapterSummaries(dir)).all_chapters[0].source_hash, 'abc123')
  assert.equal((await brain.getChapterSummaries(dir)).all_chapters[0].chapter_id, 'stable-id')
})
test('corrupt Story Brain with no backup is preserved instead of overwritten', async (t) => {
  const dir = temporary(t)
  const folder = path.join(dir, '.consistency')
  fs.mkdirSync(folder)
  const file = path.join(folder, 'story_brain.db')
  fs.writeFileSync(file, 'corrupted')
  await assert.rejects(brain.open(dir), /unreadable/)
  assert.equal(fs.readFileSync(file, 'utf8'), 'corrupted')
})

test('cloud envelopes validate gzip data and never accept decrypted corruption', async () => {
  const { encodeBackup, decodeBackup } = await import('../src/main/services/cloudCodec.js')
  CryptoService.setKey(crypto.randomBytes(32))
  const input = Buffer.from('chapter ending')
  const envelope = encodeBackup(input, CryptoService)
  assert.equal(envelope.subarray(0, 4).toString(), 'ZEN2')
  assert.deepEqual(decodeBackup(envelope, CryptoService), input)
  const corrupted = Buffer.from(envelope)
  corrupted[corrupted.length - 1] ^= 1
  assert.throws(() => decodeBackup(corrupted, CryptoService), /decryption/)
  assert.throws(() => decodeBackup(Buffer.from('not a backup'), CryptoService), /Invalid/)
  assert.throws(() => decodeBackup(Buffer.from('not a gzip'), CryptoService, true), /Invalid/)
  CryptoService.reset()
})
test('sync refuses both local/remote conflicts and a changed cloud-only version', async () => {
  const { syncDecision } = await import('../src/main/services/cloudCodec.js')
  const previous = { hash: 'old-content', etag: 'old-version' }
  assert.equal(syncDecision('old-content', previous, { etag: 'old-version' }), 'skip')
  assert.equal(syncDecision('new-content', previous, { etag: 'old-version' }), 'upload')
  for (const hash of ['old-content', 'new-content'])
    assert.throws(
      () => syncDecision(hash, previous, { etag: 'new-version' }),
      /Cloud version changed/
    )
  assert.throws(() => syncDecision('new', null, { etag: 'existing' }), /unknown/)
})
test('restore publishes only a complete staged project', async (t) => {
  const { restoreProject } = await import('../src/main/services/restoreProject.js')
  const dir = temporary(t)
  const manifest = JSON.stringify({
    name: 'Book',
    tree: {},
    id: '12345678-1234-1234-1234-123456789012'
  })
  const files = new Map([
    ['manifest.json', { etag: 'v1' }],
    ['.consistency/state.json', { etag: 'v2' }]
  ])
  const result = await restoreProject({
    projectName: 'Book',
    destPath: dir,
    remoteFiles: files,
    download: async (remote, local) => {
      fs.mkdirSync(path.dirname(local), { recursive: true })
      fs.writeFileSync(local, remote.endsWith('manifest.json') ? manifest : '{}')
    }
  })
  assert.equal(result.success, true)
  assert.ok(fs.existsSync(path.join(result.path, '.consistency/state.json')))
  assert.equal(
    JSON.parse(fs.readFileSync(path.join(result.path, 'manifest.json'))).projectPath,
    result.path
  )
  assert.equal(fs.readdirSync(dir).filter((name) => name.startsWith('.restore-')).length, 0)
})
test('failed, corrupt or traversing restores leave no published project or staging residue', async (t) => {
  const { restoreProject } = await import('../src/main/services/restoreProject.js')
  const dir = temporary(t)
  for (const kind of ['download', 'manifest', 'traversal']) {
    const files = new Map([[kind === 'traversal' ? '../escape' : 'manifest.json', { etag: 'v1' }]])
    const result = await restoreProject({
      projectName: kind,
      destPath: dir,
      remoteFiles: files,
      download: async (_remote, local) => {
        if (kind === 'download') throw new Error('network failed')
        fs.writeFileSync(local, 'broken JSON')
      }
    })
    assert.equal(result.success, false)
    assert.ok(!fs.existsSync(path.join(dir, kind)))
  }
  assert.deepEqual(fs.readdirSync(dir), [])
})
test('restore refuses to overwrite an existing destination', async (t) => {
  const { restoreProject } = await import('../src/main/services/restoreProject.js')
  const dir = temporary(t)
  fs.mkdirSync(path.join(dir, 'Book'))
  fs.writeFileSync(path.join(dir, 'Book', 'draft'), 'keep')
  await assert.rejects(
    restoreProject({
      projectName: 'Book',
      destPath: dir,
      remoteFiles: new Map(),
      download: async () => {}
    }),
    /already exists/
  )
  assert.equal(fs.readFileSync(path.join(dir, 'Book', 'draft'), 'utf8'), 'keep')
})

test('PDF serialization escapes manuscript text and retains breaks and table content', async () => {
  const { tiptapToHtml } = await import('../src/main/services/pdfHtml.js')
  const html = tiptapToHtml({
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: '<script>alert("x")</script> & manuscript' },
          { type: 'hardBreak' },
          { type: 'text', text: 'next line', marks: [{ type: 'bold' }] }
        ]
      },
      {
        type: 'table',
        content: [
          {
            type: 'tableRow',
            content: [
              {
                type: 'tableCell',
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Cell' }] }]
              }
            ]
          }
        ]
      }
    ]
  })
  assert.doesNotMatch(html, /<script>/)
  assert.match(html, /&lt;script&gt;/)
  assert.match(html, /<br><strong>next line<\/strong>/)
  assert.match(html, /<table><tr><td>/)
})
test('PDF export embeds project images and rejects outside paths', async (t) => {
  const { tiptapToHtml } = await import('../src/main/services/pdfHtml.js')
  const dir = temporary(t)
  fs.mkdirSync(path.join(dir, 'assets'))
  fs.writeFileSync(path.join(dir, 'assets', 'image.png'), 'image bytes')
  assert.match(
    tiptapToHtml({ type: 'image', attrs: { src: 'media://assets/image.png' } }, dir),
    /data:image\/png;base64/
  )
  assert.equal(tiptapToHtml({ type: 'image', attrs: { src: '/etc/passwd' } }, dir), '')
  assert.equal(
    tiptapToHtml({ type: 'image', attrs: { src: 'https://external.example/image.png' } }, dir),
    ''
  )
})
test('legacy resume migration removes only known synthetic pairs', async () => {
  const { normalizeConversationHistory } = await import('../src/shared/conversationHistory.js')
  const real = [
    { role: 'user', content: 'Who is Ada?' },
    { role: 'assistant', content: 'Ada is the captain.' }
  ]
  const legacy = [
    { role: 'user', content: '## STORY BIBLE (canon)\nInjected record' },
    { role: 'assistant', content: 'Understood. I have full context.' }
  ]
  assert.deepEqual(normalizeConversationHistory([...legacy, ...real]), real)
  assert.deepEqual(
    normalizeConversationHistory([{ role: 'user', content: '## STORY BIBLE (canon)' }, ...real]),
    [{ role: 'user', content: '## STORY BIBLE (canon)' }, ...real]
  )
})

test('chat persistence handles quoted IDs, settings, duplicate timestamps and portable backups', async (t) => {
  const { registerHooks } = await import('node:module')
  const dir = temporary(t)
  const electron = `export const app = { getPath: () => ${JSON.stringify(dir)} };`
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === 'electron')
        return { url: `data:text/javascript,${encodeURIComponent(electron)}`, shortCircuit: true }
      return nextResolve(specifier, context)
    }
  })
  t.after(() => hooks.deregister())
  const database = await import('../src/main/services/database.js')
  assert.equal(await database.initDatabase(), true)
  t.after(() => database.closeDatabase())
  const session = {
    id: "quoted'ID",
    title: 'Conversation',
    project_id: dir,
    project_uuid: 'project-uuid',
    pinnedContext: 'Use past tense',
    useStoryFacts: false,
    useNarrativeSummaries: true,
    useCrossChatMemory: false,
    chapterWorkflow: { outlineId: 'outline-1', version: 2 },
    sessionMemory: { decisions: [{ what: 'Choose Ada', status: 'locked' }] },
    messages: [{ id: 100, role: 'user', content: "Don't forget Ada", timestamp: 100 }],
    messageHistory: []
  }
  assert.equal(database.saveChatSession(session), true)
  assert.equal(
    database.saveChatSession({
      ...session,
      id: 'other',
      messages: [{ id: 100, role: 'assistant', content: 'Different session', timestamp: 100 }]
    }),
    true
  )
  assert.equal(database.saveSnapshot(session.id, 0, [1, 5], { summary: 'Ada' }), true)
  const loaded = database.getChatSessions(dir)
  assert.equal(loaded[session.id].pinnedContext, 'Use past tense')
  assert.equal(loaded[session.id].useStoryFacts, false)
  assert.equal(loaded[session.id].useNarrativeSummaries, true)
  assert.equal(loaded[session.id].useCrossChatMemory, false)
  assert.deepEqual(loaded[session.id].chapterWorkflow, session.chapterWorkflow)
  database.saveAuthorPreference('owner-a', {
    id: 'author:one',
    text: 'Use restrained dialogue.',
    global: true
  })
  assert.equal(database.getAuthorPreferences('owner-a').length, 1)
  assert.equal(database.getAuthorPreferences('owner-b').length, 0)
  database.forgetAuthorPreference('owner-b', 'author:one')
  assert.equal(database.getAuthorPreferences('owner-a').length, 1)
  database.forgetAuthorPreference('owner-a', 'author:one')
  assert.equal(database.getAuthorPreferences('owner-a').length, 0)
  assert.equal(loaded[session.id].messages[0].content, "Don't forget Ada")
  assert.equal(database.getSnapshots(session.id)[0].snapshot.summary, 'Ada')
  assert.ok(fs.statSync(path.join(dir, 'data', 'projects.db')).size > 0)
  const { exportProjectChats, importProjectChats } =
    await import('../src/main/services/projectAIMetadata.js')
  exportProjectChats(dir, 'project-uuid', 'owner')
  assert.ok(database.deleteChatSession(session.id))
  importProjectChats(dir, 'project-uuid')
  assert.equal(database.getChatSessions(dir)[session.id].messages[0].content, "Don't forget Ada")
  assert.equal(database.getSnapshots(session.id)[0].snapshot.summary, 'Ada')
})
test('snapshot worker isolates identical file IDs across projects and restarts after termination', async (t) => {
  const snapshots = (await import('../src/main/services/snapshotManager.js')).default
  t.after(() => snapshots.shutdown())
  const dir = temporary(t)
  const first = path.join(dir, 'one'),
    second = path.join(dir, 'two')
  const initial = {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'First project' }] }]
  }
  assert.equal((await snapshots.createSnapshot(first, 'same-file', initial)).success, true)
  const other = { ...initial, title: 'Second project' }
  assert.equal((await snapshots.createSnapshot(second, 'same-file', other)).success, true)
  await snapshots.shutdown()
  const list = await snapshots.getSnapshots(first, 'same-file')
  assert.equal(list.length, 1)
  assert.deepEqual(
    (await snapshots.getSnapshotContent(first, 'same-file', list[0].id)).content,
    initial
  )
})

test('immutable backup manifests restore the last committed version after an interrupted upload', async (t) => {
  const { registerHooks } = await import('node:module')
  const dir = temporary(t)
  const electron = `export const app = { isPackaged: true, getPath: () => ${JSON.stringify(dir)} }; export const BrowserWindow = class { static getAllWindows() { return [] } }; export const session = {}; export const nativeTheme = {}; export const screen = {}; export const net = {}; export const ipcMain = {}; export const dialog = {}; export const safeStorage = {}; export default { app, BrowserWindow, net, ipcMain, dialog, safeStorage };`
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === 'electron')
        return { url: `data:text/javascript,${encodeURIComponent(electron)}`, shortCircuit: true }
      if (
        specifier.startsWith('.') &&
        context.parentURL?.includes('/src/main/services/') &&
        !path.extname(specifier)
      )
        return nextResolve(new URL(specifier + '.js', context.parentURL).href, context)
      return nextResolve(specifier, context)
    }
  })
  t.after(() => hooks.deregister())
  const manager = (await import('../src/main/services/SyncManager.js')).default
  const r2 = (await import('../src/main/services/R2SyncService.js')).default
  const upload = r2.uploadLocalFile
  const objects = new Map()
  const remote = new Map()
  r2.uploadLocalFile = async (_local, key, _crypto, expectedETag, content) => {
    const relative = key.slice('Book/'.length)
    if (expectedETag === null && objects.has(relative)) throw new Error('conflict')
    objects.set(relative, Buffer.from(content))
    const etag = 'etag-' + crypto.createHash('sha256').update(content).digest('hex')
    remote.set(relative, { etag })
    return { etag }
  }
  t.after(() => {
    r2.uploadLocalFile = upload
  })
  manager.currentProject = { path: dir }
  manager.syncVersion = r2.configurationVersion
  manager.syncIndex = {}
  manager.syncIndexPath = path.join(dir, '.sync-index.json')
  const file = path.join(dir, 'draft.json')
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ name: 'Book', tree: {} }))
  fs.writeFileSync(file, 'old chapter')
  await manager._syncFile(file, 'Book', 'draft.json', remote)
  await manager._syncFile(path.join(dir, 'manifest.json'), 'Book', 'manifest.json', remote)
  const committed = JSON.parse(objects.get('manifest.json'))
  assert.equal(committed.cloudBackup.version, 2)
  fs.writeFileSync(file, 'new chapter')
  await manager._syncFile(file, 'Book', 'draft.json', remote)
  // A crash here cannot replace the committed manifest or the old blob.
  const { restoreProject } = await import('../src/main/services/restoreProject.js')
  const destination = path.join(dir, 'restore')
  fs.mkdirSync(destination)
  const result = await restoreProject({
    projectName: 'Book',
    destPath: destination,
    remoteFiles: remote,
    download: async (key, local) => {
      fs.mkdirSync(path.dirname(local), { recursive: true })
      fs.writeFileSync(local, objects.get(key.slice('Book/'.length)))
    }
  })
  assert.equal(result.success, true)
  assert.equal(fs.readFileSync(path.join(result.path, 'draft.json'), 'utf8'), 'old chapter')
})
test('backup hash mismatches never publish a restored project', async (t) => {
  const { restoreProject } = await import('../src/main/services/restoreProject.js')
  const dir = temporary(t)
  const hash = crypto.createHash('sha256').update('original').digest('hex')
  const manifest = Buffer.from(
    JSON.stringify({
      name: 'Book',
      tree: {},
      cloudBackup: { version: 2, files: { 'draft.json': hash } }
    })
  )
  const result = await restoreProject({
    projectName: 'Book',
    destPath: dir,
    remoteFiles: new Map([
      ['manifest.json', { etag: 'v' }],
      [`.backup-content/${hash}`, { etag: 'v2' }]
    ]),
    download: async (key, local) =>
      fs.writeFileSync(local, key.endsWith('manifest.json') ? manifest : 'changed')
  })
  assert.equal(result.success, false)
  assert.match(result.error, /changed or is incomplete/)
  assert.deepEqual(fs.readdirSync(dir), [])
})
