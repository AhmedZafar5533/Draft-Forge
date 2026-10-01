import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import brain from '../src/main/services/StoryBrainManager.js'
import { beginAnalysisJob, finishAnalysisJob } from '../src/main/services/analysisJobs.js'
const require = createRequire(import.meta.url)
const { AIService } = require('../server/src/services/aiService.js')
const { splitChapter, extractChapter } = require('../server/src/services/chapterExtraction.js')

function providerEnvironment(t, endpoint = 'https://api.deepseek.com') {
  const old = {
    key: process.env.DEEPSEEK_API_KEY,
    endpoint: process.env.AI_BASE_URL,
    thinking: process.env.AI_STRUCTURED_THINKING
  }
  process.env.DEEPSEEK_API_KEY = 'test-key'
  process.env.AI_BASE_URL = endpoint
  delete process.env.AI_STRUCTURED_THINKING
  t.after(() => {
    for (const [key, value] of [
      ['DEEPSEEK_API_KEY', old.key],
      ['AI_BASE_URL', old.endpoint],
      ['AI_STRUCTURED_THINKING', old.thinking]
    ]) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  })
}
const extraction = () => ({
  chapter_summary: {
    title: 'Arrival',
    summary: 'Ada reaches the harbor.',
    key_events: ['Arrival']
  },
  new_entities: { characters: { Ada: { status: 'alive' } } },
  entity_updates: {},
  contradictions: [],
  timeline_events: []
})
const promptFor = (_name, text, slices) => [
  { role: 'system', content: 'Return JSON.' },
  { role: 'user', content: JSON.stringify(slices) + '\n' + text }
]

test('structured DeepSeek requests explicitly disable thinking and send actual output and timeout limits', async (t) => {
  providerEnvironment(t)
  let body, options
  const ai = new AIService({
    chat: {
      completions: {
        create: async (request, settings) => {
          body = request
          options = settings
          return { choices: [{ finish_reason: 'stop', message: { content: '{}' } }] }
        }
      }
    }
  })
  await ai.getChatCompletion(
    [{ role: 'user', content: 'Return JSON' }],
    'consistency-ch-1',
    2,
    500,
    { max_tokens: 4096, timeoutMs: 60000, response_format: { type: 'json_object' } }
  )
  assert.equal(body.max_tokens, 4096)
  assert.deepEqual(body.thinking, { type: 'disabled' })
  assert.equal(options.timeout, 60000)
  assert.equal(body.timeoutMs, undefined)
})

test('length-truncated output is not blindly retried as a server failure', async (t) => {
  providerEnvironment(t)
  let calls = 0
  const ai = new AIService({
    chat: {
      completions: {
        create: async () => {
          calls++
          return {
            choices: [{ finish_reason: 'length', message: { content: '{"partial":' } }],
            usage: { completion_tokens: 4096 }
          }
        }
      }
    }
  })
  await assert.rejects(
    ai.getChatCompletion([{ role: 'user', content: 'Return JSON' }], 'consistency', 3, 1, {
      max_tokens: 4096
    }),
    { code: 'AI_OUTPUT_TRUNCATED', retryable: false }
  )
  assert.equal(calls, 1)
})

test('provider-specific thinking controls are omitted for other compatible providers', async (t) => {
  providerEnvironment(t, 'https://compatible.example/api')
  let body
  const ai = new AIService({
    chat: {
      completions: {
        create: async (request) => {
          body = request
          return { choices: [{ finish_reason: 'stop', message: { content: '{}' } }] }
        }
      }
    }
  })
  await ai.getChatCompletion([{ role: 'user', content: 'JSON' }], 'consistency', 1, 1, {
    response_format: { type: 'json_object' }
  })
  assert.equal(body.thinking, undefined)
})

test('provider timeouts return a clear deadline error without repeating the same slow call', async (t) => {
  providerEnvironment(t)
  let calls = 0
  const ai = new AIService({
    chat: {
      completions: {
        create: async () => {
          calls++
          throw Object.assign(new Error('Timed out'), { name: 'APIConnectionTimeoutError' })
        }
      }
    }
  })
  await assert.rejects(
    ai.getChatCompletion([{ role: 'user', content: 'JSON' }], 'consistency', 3, 1),
    { status: 504, code: 'AI_PROVIDER_TIMEOUT', retryable: false }
  )
  assert.equal(calls, 1)
})

test('section boundaries preserve every character without overlapping or breaking surrogate pairs', () => {
  const text = 'Ada returns.\n'.repeat(2000) + '😀'.repeat(10000)
  const sections = splitChapter(text)
  assert.equal(sections.map((section) => section.text).join(''), text)
  assert.equal(sections[0].start, 0)
  assert.equal(sections.at(-1).end, text.length)
  const boundaryText = 'x'.repeat(12000) + '\nremaining'
  assert.ok(splitChapter(boundaryText).every((section) => section.text.length <= 12000))
  for (let index = 0; index < sections.length; index++) {
    assert.ok(sections[index].text.length <= 12000)
    if (index) assert.equal(sections[index].start, sections[index - 1].end)
    assert.ok(!/[\uD800-\uDBFF]$/.test(sections[index].text))
  }
})

test('truncated sections are split and all completed notes contribute to chapter synthesis', async () => {
  const text = 'Ada walks through the harbor. '.repeat(250)
  let calls = 0,
    summaryNotes
  const ai = {
    getChatCompletion: async (messages, task) => {
      calls++
      if (calls === 1)
        throw Object.assign(new Error('Output limit'), { code: 'AI_OUTPUT_TRUNCATED' })
      if (task.endsWith('narrative-summary')) {
        summaryNotes = messages[1].content
        return {
          content: JSON.stringify({
            title: 'Harbor',
            summary: 'Complete chapter synopsis.',
            key_events: ['Arrival']
          })
        }
      }
      return { content: JSON.stringify(extraction()) }
    }
  }
  const result = await extractChapter({
    text,
    chapterIndex: 0,
    chapterName: 'Harbor',
    ai,
    promptFor,
    isFirst: true
  })
  assert.equal(result.coverage.sections, 2)
  assert.ok(summaryNotes.includes('TIMELINE BEATS'))
  assert.equal(result.coverage.ranges[0].start, 0)
  assert.equal(result.coverage.ranges[0].end, result.coverage.ranges[1].start)
  assert.equal(result.coverage.ranges[1].end, text.length)
  assert.equal(result.masterFile.characters.Ada.status, 'alive')
})

test('a later failed section cannot return a falsely complete chapter or mutate supplied state', async () => {
  const original = { characters: {} }
  let calls = 0
  const ai = {
    getChatCompletion: async () => {
      calls++
      if (calls === 2) throw new Error('Provider down')
      return { content: JSON.stringify(extraction()) }
    }
  }
  await assert.rejects(
    extractChapter({
      text: 'Ada. '.repeat(4000),
      chapterIndex: 0,
      ai,
      promptFor,
      masterFile: original
    }),
    /Provider down/
  )
  assert.deepEqual(original, { characters: {} })
})

async function checkpoint(stage) {
  await brain.commitState(stage, {
    masterFile: {
      story_framework: { premise: 'A journey' },
      characters: {},
      locations: {},
      lore_rules: {},
      key_items: {},
      plot_architecture: {},
      timeline: []
    },
    entityLedger: {},
    contradictionsLog: [],
    chapterInfo: { chapterIndex: 0, chapterName: 'One', chapterId: 'one' }
  })
  await brain.saveChapterSummaries(stage, {
    all_chapters: [
      {
        chapter_index: 0,
        chapter_id: 'one',
        chapter_name: 'One',
        source_hash: 'a'.repeat(64),
        summary: 'Completed chapter.'
      }
    ],
    consolidated_arcs: []
  })
}

test('failed builds retain verified chapter progress privately and resume only with matching manuscript fingerprints', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zen-resume-'))
  t.after(() => {
    brain.close(dir)
    brain.close(path.join(dir, '.context-build-progress'))
    fs.rmSync(dir, { recursive: true, force: true })
  })
  const jobs = new Map()
  const first = await beginAnalysisJob(jobs, brain, dir, 0, { resumeKey: 'same-source' })
  await checkpoint(first.path)
  const saved = await finishAnalysisJob(
    jobs,
    brain,
    first.id,
    false,
    () => {},
    () => {},
    { keepProgress: true }
  )
  assert.equal(saved.completedChapters, 1)
  assert.equal(saved.resumeAvailable, true)
  assert.equal(
    fs.existsSync(path.join(dir, '.consistency')),
    false,
    'partial data never becomes committed context'
  )
  const resumed = await beginAnalysisJob(jobs, brain, dir, 0, { resumeKey: 'same-source' })
  assert.equal(resumed.resumed, true)
  assert.equal(resumed.startIndex, 1)
  assert.equal((await brain.getChapterSummaries(resumed.path)).all_chapters.length, 1)
  await finishAnalysisJob(
    jobs,
    brain,
    resumed.id,
    false,
    () => {},
    () => {}
  )
  const changed = await beginAnalysisJob(jobs, brain, dir, 0, { resumeKey: 'changed-source' })
  assert.equal(changed.resumed, false)
  assert.equal(changed.startIndex, 0)
  await finishAnalysisJob(
    jobs,
    brain,
    changed.id,
    false,
    () => {},
    () => {}
  )
})

test('commitState handles orphan aliases without foreign key errors', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'story-brain-fk-test-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))

  const res = await brain.commitState(dir, {
    masterFile: {
      story_framework: { premise: 'Test' },
      characters: { Ada: { name: 'Ada', status: 'alive' } },
      locations: {},
      lore_rules: {},
      key_items: {},
      plot_architecture: {},
      timeline: []
    },
    entityLedger: {
      'The Captain': { canonical: 'Ada', type: 'characters' },
      'Unknown Sailor': { canonical: 'Bob', type: 'characters' } // 'Bob' is not in characters
    },
    contradictionsLog: [],
    chapterInfo: { chapterIndex: 0, chapterName: 'Chapter 1' }
  })

  assert.equal(res.success, true)
  const state = await brain.getState(dir)
  assert.equal(state.masterFile.characters.Ada.status, 'alive')
  assert.ok(state.entityLedger['The Captain'])
  assert.ok(state.entityLedger['Unknown Sailor'])
})
