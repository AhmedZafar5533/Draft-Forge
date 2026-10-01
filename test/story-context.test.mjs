import { test } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { createRequire } from 'node:module'
import { inspectStoryContext, chapterSourceHash } from '../src/main/services/storyContextStatus.js'
import {
  memoryPreferences,
  scopeSummaries,
  retrieveChapterPassages
} from '../src/renderer/src/utils/storyContext.js'
const require = createRequire(import.meta.url)
const ai = require('../server/src/services/aiService.js')
const consistency = require('../server/src/controllers/consistencyController.js')
const { recentChapters } = require('../server/src/services/summaryPolicy.js')
const { formatNarrativeRecap } = require('../server/src/services/contextBuilder.js')
const chapter = (index) => ({
  chapter_index: index,
  chapter_id: `id-${index}`,
  chapter_name: `Chapter ${index + 1}`,
  summary: `Events ${index + 1}`,
  key_events: []
})
const summaries = (count) => ({
  all_chapters: Array.from({ length: count }, (_, index) => chapter(index)),
  consolidated_arcs: []
})
function response() {
  return {
    statusCode: 200,
    status(code) {
      this.statusCode = code
      return this
    },
    json(body) {
      this.body = body
      return this
    }
  }
}

test('consolidation at eight and thirteen chapters preserves originals and three recent chapters without overlap', async (t) => {
  let calls = 0
  t.mock.method(ai, 'getChatCompletion', async (messages) => {
    calls++
    assert.match(messages[0].content, /~200 words/)
    return { content: JSON.stringify({ title: 'An arc', summary: `Consolidated ${calls}` }) }
  })
  for (const count of [5, 7, 8, 12, 13]) {
    const state = summaries(count)
    const res = response()
    await consistency.handleConsolidate({ body: { chapterSummaries: state, force: true } }, res)
    assert.equal(res.statusCode, 200)
    assert.equal(state.all_chapters.length, count)
    assert.equal(state.consolidated_arcs.length, count >= 13 ? 2 : count >= 8 ? 1 : 0)
    const covered = count >= 13 ? 10 : count >= 8 ? 5 : 0
    assert.deepEqual(
      recentChapters(state).map((ch) => ch.chapter_index),
      Array.from({ length: count - covered }, (_, index) => index + covered)
    )
  }
})

test('failed arc synthesis preserves all chapter details instead of dropping them', async (t) => {
  t.mock.method(ai, 'getChatCompletion', async () => {
    throw new Error('Provider unavailable')
  })
  const state = summaries(8)
  const res = response()
  await consistency.handleConsolidate({ body: { chapterSummaries: state } }, res)
  assert.equal(res.statusCode, 200)
  assert.equal(state.all_chapters.length, 8)
  for (let index = 0; index < 5; index++)
    assert.ok(state.consolidated_arcs[0].summary.includes(`Events ${index + 1}`))
})

test('chapter edits invalidate their arc and dependent context while preserving earlier context', async () => {
  const state = summaries(8)
  state.consolidated_arcs = [{ start_chapter: 1, end_chapter: 5, summary: 'Old arc' }]
  const files = state.all_chapters.map((ch) => ({
    id: ch.chapter_id,
    name: ch.chapter_name,
    text: `Text ${ch.chapter_index}`
  }))
  for (const [index, ch] of state.all_chapters.entries())
    ch.source_hash = crypto.createHash('sha256').update(files[index].text).digest('hex')
  let inspected = await inspectStoryContext(state, files, async (file) => ({
    success: true,
    content: file.text
  }))
  assert.equal(inspected.coverage.complete, true)
  assert.deepEqual(
    inspected.recent_chapters.map((ch) => ch.chapter_index),
    [5, 6, 7]
  )
  files[3].text = 'Rewritten chapter'
  inspected = await inspectStoryContext(state, files, async (file) => ({
    success: true,
    content: file.text
  }))
  assert.equal(inspected.coverage.ready, 3)
  assert.equal(inspected.coverage.stale, 5)
  assert.equal(inspected.consolidated_arcs[0].stale, true)
  assert.equal(inspected.all_chapters[2].stale, false)
  assert.equal(state.all_chapters[3].stale, undefined, 'stored originals are preserved')
  const prompt = formatNarrativeRecap(inspected, 'Give me a recap')
  assert.ok(!prompt.includes('Old arc'))
  assert.ok(!prompt.includes('Events 4'))
})

test('missing analysis, reordered chapters and unverifiable legacy hashes are visibly incomplete', async () => {
  const files = [{ id: 'id-0', name: 'Chapter 1' }]
  const read = async () => ({ success: true, content: 'Text' })
  assert.equal((await inspectStoryContext(summaries(0), files, read)).coverage.missing, 1)
  const legacy = summaries(1)
  assert.equal((await inspectStoryContext(legacy, files, read)).coverage.stale, 1)
  legacy.all_chapters[0].source_hash = crypto.createHash('sha256').update('Text').digest('hex')
  assert.equal(
    (await inspectStoryContext(legacy, [{ id: 'different', name: 'Chapter 1' }], read)).coverage
      .stale,
    1
  )
})

test('earlier-chapter context excludes future arcs, chapters and retrieved passages', async () => {
  const state = summaries(8)
  state.consolidated_arcs = [{ start_chapter: 1, end_chapter: 5, summary: 'Future arc' }]
  const scoped = scopeSummaries(state, 2)
  assert.equal(scoped.all_chapters.length, 3)
  assert.equal(scoped.recent_chapters.length, 3)
  assert.equal(scoped.consolidated_arcs.length, 0)
  const prompt = formatNarrativeRecap(scoped, 'What happens in chapter 8?')
  assert.ok(!prompt.includes('Events 8'))
  const passages = await retrieveChapterPassages(scoped, [], 'Chapter 8', async () => {
    throw new Error('Future chapter read')
  })
  assert.deepEqual(passages, [])
})

test('older chapter questions retrieve its summary and a bounded manuscript passage', async () => {
  const state = summaries(8)
  state.consolidated_arcs = [{ start_chapter: 1, end_chapter: 5, summary: 'Older arc' }]
  state.recent_chapters = recentChapters(state)
  const prompt = formatNarrativeRecap(state, 'Explain chapter 2')
  assert.ok(prompt.includes('[RETRIEVED OLDER CHAPTERS]'))
  assert.ok(prompt.includes('Events 2'))
  const files = state.all_chapters.map((ch) => ({ id: ch.chapter_id, name: ch.chapter_name }))
  const passages = await retrieveChapterPassages(state, files, 'Explain chapter 2', async () =>
    'A lengthy passage. '.repeat(400)
  )
  assert.equal(passages.length, 1)
  assert.equal(passages[0].chapter_index, 1)
  assert.equal(passages[0].excerpt.length, 2000)
  assert.equal(passages[0].truncated, true)
})

test('legacy memory preferences migrate to independent controls and explicit choices are retained', () => {
  assert.deepEqual(memoryPreferences({ isMemoryEnabled: false }), {
    useStoryFacts: false,
    useNarrativeSummaries: false
  })
  assert.deepEqual(memoryPreferences({ isMemoryEnabled: false, useStoryFacts: true }), {
    useStoryFacts: true,
    useNarrativeSummaries: false
  })
  assert.deepEqual(memoryPreferences({}), { useStoryFacts: true, useNarrativeSummaries: true })
})

test('chat independently includes facts and summaries according to the selected controls', async (t) => {
  const chat = require('../server/src/controllers/chatController.js')
  let prompt = ''
  t.mock.method(ai, 'getChatCompletion', async (messages, task) => {
    if (task === 'router')
      return {
        content: JSON.stringify({
          intent: 'brainstorming',
          entities: [],
          commitDetection: { isCommit: false, confidence: 0, extractedIdea: null }
        })
      }
    prompt = messages.map((message) => message.content).join('\n')
    return { content: 'A helpful reply.' }
  })
  for (const [facts, narrative] of [
    [true, false],
    [false, true],
    [false, false]
  ]) {
    const res = response()
    await chat.handleChat(
      {
        user: { id: 'story-context-test-owner' },
        body: {
          userMessage: 'Help me plan the story',
          mode: 'brainstormer',
          project_id: 'story-context-test-project',
          title: 'Existing chat',
          turnCount: 1,
          stream: false,
          includeStoryFacts: facts,
          includeNarrativeSummaries: narrative,
          analysisContext: 'ANALYSIS_SENTINEL',
          projectContext: {
            masterFile: { story_framework: { premise: 'FACT_SENTINEL' } },
            chapterSummaries: {
              all_chapters: [{ chapter_index: 0, summary: 'NARRATIVE_SENTINEL' }],
              consolidated_arcs: []
            }
          }
        }
      },
      res
    )
    assert.equal(res.statusCode, 200)
    assert.equal(prompt.includes('FACT_SENTINEL'), facts)
    assert.equal(prompt.includes('NARRATIVE_SENTINEL'), narrative)
    assert.equal(prompt.includes('ANALYSIS_SENTINEL'), facts)
  }
})

test('cold-start extraction builds facts and chapter summaries without changing approved canon or generating a critique report', async (t) => {
  let calls = 0
  t.mock.method(ai, 'getChatCompletion', async (messages, task, _retries, retryDelay, options) => {
    calls++
    assert.equal(retryDelay, 500)
    if (task === 'consistency-ch-1-narrative-summary') {
      assert.equal(options.max_tokens, 1536)
      assert.match(messages[0].content, /factual narrative archivist/)
      return {
        content: JSON.stringify({
          title: 'Arrival',
          summary: 'A chapter synopsis',
          key_events: ['Ada arrives']
        })
      }
    }
    assert.equal(task, 'consistency-ch-1-section')
    assert.equal(options.max_tokens, 4096)
    assert.match(messages[0].content, /elite narrative continuity editor/)
    return {
      content: JSON.stringify({
        chapter_summary: {
          title: 'Arrival',
          summary: 'A chapter synopsis',
          key_events: ['Ada arrives']
        },
        story_framework: { premise: 'A journey' },
        new_entities: { characters: { Ada: { status: 'alive' } } },
        entity_updates: {},
        contradictions: [],
        timeline_events: []
      })
    }
  })
  const res = response()
  const sourceContent = '<p>Ada arrives &amp; rests.</p><p>The port is quiet.</p>'
  const sourceHash = chapterSourceHash(sourceContent)
  await consistency.handleExtract(
    {
      body: {
        chapterIndex: 0,
        chapterId: 'chapter-a',
        chapterName: 'Arrival',
        chapterContent: 'Ada arrives & rests.\nThe port is quiet.',
        chapterSourceHash: sourceHash,
        isFirst: true,
        isLast: true,
        buildContext: true
      }
    },
    res
  )
  assert.equal(res.statusCode, 200)
  assert.equal(calls, 2)
  assert.equal(res.body.masterFile.characters.Ada.status, 'alive')
  assert.equal(res.body.chapterSummaries.all_chapters[0].chapter_id, 'chapter-a')
  assert.equal(res.body.chapterSummaries.all_chapters[0].source_hash, sourceHash)
  const inspected = await inspectStoryContext(
    res.body.chapterSummaries,
    [{ id: 'chapter-a', name: 'Arrival' }],
    async () => ({ success: true, content: sourceContent })
  )
  assert.equal(inspected.coverage.complete, true)
  assert.equal(res.body.report, undefined)
  assert.equal(res.body.bible, undefined)
})

test('cancelling a staged context build preserves committed SQLite summaries and removes the stage', async (t) => {
  const fs = await import('node:fs')
  const os = await import('node:os')
  const path = await import('node:path')
  const brain = (await import('../src/main/services/StoryBrainManager.js')).default
  const { beginAnalysisJob, finishAnalysisJob } =
    await import('../src/main/services/analysisJobs.js')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'context-build-'))
  t.after(() => {
    brain.close(dir)
    fs.rmSync(dir, { recursive: true, force: true })
  })
  await brain.saveChapterSummaries(dir, summaries(1))
  const before = fs.readFileSync(path.join(dir, '.consistency', 'story_brain.db'))
  const jobs = new Map()
  const job = await beginAnalysisJob(jobs, brain, dir, 0)
  await assert.rejects(beginAnalysisJob(jobs, brain, dir, 0), /already running/)
  await brain.saveChapterSummaries(job.path, summaries(8))
  await finishAnalysisJob(
    jobs,
    brain,
    job.id,
    false,
    () => {},
    () => {
      throw new Error('Cancelled builds must not prune')
    }
  )
  assert.deepEqual(fs.readFileSync(path.join(dir, '.consistency', 'story_brain.db')), before)
  assert.equal((await brain.getChapterSummaries(dir)).all_chapters.length, 1)
  assert.equal(fs.existsSync(job.path), false)
  assert.equal(jobs.size, 0)
})

test('outdated summaries cannot be consolidated into apparently current arcs', async () => {
  const state = summaries(8)
  state.all_chapters[0].stale = true
  const res = response()
  await consistency.handleConsolidate({ body: { chapterSummaries: state } }, res)
  assert.equal(res.statusCode, 409)
  assert.equal(state.consolidated_arcs.length, 0)
})

test('a completed build publishes new summaries; failed publication restores the previous analysis', async (t) => {
  const fs = (await import('node:fs')).default
  const os = await import('node:os')
  const path = await import('node:path')
  const brain = (await import('../src/main/services/StoryBrainManager.js')).default
  const { beginAnalysisJob, finishAnalysisJob } =
    await import('../src/main/services/analysisJobs.js')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'context-publish-'))
  t.after(() => {
    brain.close(dir)
    fs.rmSync(dir, { recursive: true, force: true })
  })
  const jobs = new Map()
  await brain.saveChapterSummaries(dir, summaries(1))
  const first = await beginAnalysisJob(jobs, brain, dir, 0)
  await brain.saveChapterSummaries(first.path, summaries(8))
  await finishAnalysisJob(
    jobs,
    brain,
    first.id,
    true,
    () => {},
    () => {}
  )
  assert.equal((await brain.getChapterSummaries(dir)).all_chapters.length, 8)
  const second = await beginAnalysisJob(jobs, brain, dir, 0)
  await brain.saveChapterSummaries(second.path, summaries(13))
  const rename = fs.renameSync
  t.mock.method(fs, 'renameSync', (source, target) => {
    if (source.startsWith(second.path)) throw new Error('Publication denied')
    return rename(source, target)
  })
  await assert.rejects(
    finishAnalysisJob(
      jobs,
      brain,
      second.id,
      true,
      () => {},
      () => {}
    ),
    /Publication denied/
  )
  assert.equal((await brain.getChapterSummaries(dir)).all_chapters.length, 8)
  assert.equal(jobs.size, 0)
  assert.equal(fs.existsSync(second.path), false)
})

test('concurrent build starts reserve the project before asynchronous preparation', async (t) => {
  const fs = (await import('node:fs')).default
  const os = await import('node:os')
  const path = await import('node:path')
  const { beginAnalysisJob, finishAnalysisJob } =
    await import('../src/main/services/analysisJobs.js')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'context-reservation-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  let release
  const gate = new Promise((resolve) => {
    release = resolve
  })
  const brain = {
    rewind: async () => {
      await gate
      return 0
    },
    close: () => {}
  }
  const jobs = new Map()
  const first = beginAnalysisJob(jobs, brain, dir, 0)
  await assert.rejects(beginAnalysisJob(jobs, brain, dir, 0), /already running/)
  release()
  const job = await first
  await finishAnalysisJob(
    jobs,
    brain,
    job.id,
    false,
    () => {},
    () => {}
  )
  assert.equal(jobs.size, 0)
})
