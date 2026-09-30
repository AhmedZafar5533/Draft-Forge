import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { EventEmitter } from 'node:events'
import { createRequire } from 'node:module'
import { writeAtomicFile } from '../src/shared/atomicFile.js'
import { pruneAnalysisBackups } from '../src/main/services/analysisRetention.js'
import { createEditorProjection } from '../src/renderer/src/utils/editorProjection.js'

const require = createRequire(import.meta.url)
const { pruneAIData } = require('../server/src/services/dataRetention.js')
const { planCloudRetention } = require('../server/src/services/cloudRetention.js')
const temporary = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zen-hardening-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('atomic replacement preserves the original on rename failure and removes abandoned temporary files', (t) => {
  const dir = temporary(t)
  const file = path.join(dir, 'chapter.json')
  fs.writeFileSync(file, 'previous manuscript')
  const failure = t.mock.method(fs, 'renameSync', () => {
    throw new Error('rename denied')
  })
  assert.throws(() => writeAtomicFile(file, 'new manuscript'), /rename denied/)
  assert.equal(fs.readFileSync(file, 'utf8'), 'previous manuscript')
  assert.deepEqual(fs.readdirSync(dir), ['chapter.json'])
  failure.mock.restore()
  writeAtomicFile(file, 'new manuscript')
  assert.equal(fs.readFileSync(file, 'utf8'), 'new manuscript')
})

test('failed fsync cannot publish unflushed manuscript contents', (t) => {
  const dir = temporary(t)
  const file = path.join(dir, 'chapter.json')
  fs.writeFileSync(file, 'safe version')
  t.mock.method(fs, 'fsyncSync', () => {
    throw new Error('disk failure')
  })
  assert.throws(() => writeAtomicFile(file, 'unflushed version'), /disk failure/)
  assert.equal(fs.readFileSync(file, 'utf8'), 'safe version')
  assert.deepEqual(fs.readdirSync(dir), ['chapter.json'])
})

test('analysis retention keeps current state, newest backups, recent backups and unrelated directories', (t) => {
  const dir = temporary(t)
  const now = Date.UTC(2026, 8, 30)
  fs.mkdirSync(path.join(dir, '.consistency'))
  const name = (days) => '.consistency-backup-' + (now - days * 86400000)
  for (const days of [1, 10, 40, 50, 60]) fs.mkdirSync(path.join(dir, name(days)))
  fs.mkdirSync(path.join(dir, '.analysis-active'))
  const old = [name(50), name(60)]
  assert.deepEqual(pruneAnalysisBackups(dir, { now, keep: 3 }), old)
  assert.ok(fs.existsSync(path.join(dir, name(60))), 'preview must not delete')
  pruneAnalysisBackups(dir, { now, keep: 3, dryRun: false })
  assert.ok(fs.existsSync(path.join(dir, '.consistency')))
  assert.ok(fs.existsSync(path.join(dir, '.analysis-active')))
  assert.ok(fs.existsSync(path.join(dir, name(40))))
  assert.ok(!fs.existsSync(path.join(dir, name(60))))
})

test('operational retention preserves current quotas, unknown ledgers, symlinks and owned canon', (t) => {
  const dir = temporary(t)
  for (const folder of ['metrics', 'usage', 'owned-bibles']) fs.mkdirSync(path.join(dir, folder))
  const hash = (c) => c.repeat(64) + '.json'
  fs.writeFileSync(path.join(dir, 'metrics', '2026-01-01.jsonl'), '{}')
  fs.writeFileSync(path.join(dir, 'metrics', '2026-09-30.jsonl'), '{}')
  fs.writeFileSync(
    path.join(dir, 'usage', hash('a')),
    JSON.stringify({ day: '2026-01-01', tokens: 10 })
  )
  fs.writeFileSync(
    path.join(dir, 'usage', hash('b')),
    JSON.stringify({ day: '2026-09-30', tokens: 100 })
  )
  fs.writeFileSync(path.join(dir, 'usage', hash('c')), '{"tokens":10}')
  fs.writeFileSync(path.join(dir, 'owned-bibles', 'canon.json'), 'canon')
  fs.symlinkSync(
    path.join(dir, 'owned-bibles', 'canon.json'),
    path.join(dir, 'metrics', '2025-01-01.jsonl')
  )
  const preview = pruneAIData(dir, { now: Date.UTC(2026, 8, 30) })
  assert.equal(preview.length, 2)
  pruneAIData(dir, { now: Date.UTC(2026, 8, 30), dryRun: false })
  assert.ok(fs.existsSync(path.join(dir, 'usage', hash('b'))))
  assert.ok(fs.existsSync(path.join(dir, 'usage', hash('c'))))
  assert.equal(fs.readFileSync(path.join(dir, 'owned-bibles', 'canon.json'), 'utf8'), 'canon')
})

test('cloud retention never removes referenced, recent, unknown-age or foreign namespace blobs', () => {
  const hash = (c) => c.repeat(64)
  const prefix = 'users/alice/Book/'
  const object = (h, date = '2026-01-01', base = prefix) => ({
    key: base + '.backup-content/' + h,
    lastModified: date,
    size: 12
  })
  const candidates = planCloudRetention(
    { cloudBackup: { version: 2, files: { 'Documents/one.json': hash('a') } } },
    [
      object(hash('a')),
      object(hash('b')),
      object(hash('c'), '2026-09-29'),
      object(hash('d'), '2026-01-01', 'users/bob/Book/'),
      object(hash('e'), null),
      { key: prefix + 'manifest.json', lastModified: '2026-01-01' }
    ],
    prefix,
    { now: Date.UTC(2026, 8, 30) }
  )
  assert.deepEqual(
    candidates.map((o) => o.key),
    [prefix + '.backup-content/' + hash('b')]
  )
  assert.throws(() =>
    planCloudRetention({ cloudBackup: { version: 2, files: { x: 'invalid' } } }, [], prefix)
  )
})

test('editor projections cache unchanged documents and unsubscribe from updates', (t) => {
  const editor = new EventEmitter()
  editor.state = { doc: { text: 'first' } }
  let projections = 0,
    notifications = 0
  const store = createEditorProjection(editor, (document) => {
    projections++
    return [document.text]
  })
  const first = store.getSnapshot()
  assert.equal(store.getSnapshot(), first)
  assert.equal(projections, 1)
  const unsubscribe = store.subscribe(() => notifications++)
  editor.state.doc = { text: 'second' }
  editor.emit('update')
  assert.deepEqual(store.getSnapshot(), ['second'])
  assert.equal(notifications, 1)
  unsubscribe()
  editor.emit('update')
  assert.equal(notifications, 1)
  const delayed = createEditorProjection(editor, () => [], 100)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const stop = delayed.subscribe(() => notifications++)
  editor.emit('update')
  stop()
  t.mock.timers.tick(200)
  assert.equal(notifications, 1, 'unmount cancels pending notifications')
})

test('server canon fsync failure preserves the previous committed revision', (t) => {
  const dir = temporary(t)
  const { createBibleStore, EMPTY_BIBLE } = require('../server/src/services/bibleStore.js')
  const store = createBibleStore(dir)
  const initial = store.saveStoryBible('project', structuredClone(EMPTY_BIBLE), 'alice', 0)
  const failure = t.mock.method(fs, 'fsyncSync', () => {
    throw new Error('unflushed canon')
  })
  assert.throws(
    () =>
      store.saveStoryBible(
        'project',
        { ...initial, metadata: { ...initial.metadata, title: 'New title' } },
        'alice',
        1
      ),
    /unflushed canon/
  )
  failure.mock.restore()
  assert.equal(store.getStoryBible('project', 'alice')._revision, 1)
  assert.equal(store.getStoryBible('project', 'alice').metadata.title, '')
  assert.ok(fs.readdirSync(dir).every((name) => !name.endsWith('.tmp')))
})

test('operational retention refuses a symlinked metrics directory', (t) => {
  const dir = temporary(t)
  const outside = temporary(t)
  fs.writeFileSync(path.join(outside, '2020-01-01.jsonl'), 'preserve')
  fs.symlinkSync(outside, path.join(dir, 'metrics'))
  assert.deepEqual(pruneAIData(dir, { dryRun: false }), [])
  assert.equal(fs.readFileSync(path.join(outside, '2020-01-01.jsonl'), 'utf8'), 'preserve')
})
