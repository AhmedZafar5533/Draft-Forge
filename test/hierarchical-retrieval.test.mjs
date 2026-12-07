import { test } from 'node:test'
import assert from 'node:assert/strict'
import { executeContextTool } from '../src/main/services/projectContextTools.js'
import { chapterSourceHash, analysisBasis } from '../src/main/services/storyContextStatus.js'

// Explicit source/checkpoint metadata for these provider-independent retrieval fixtures.
function freshMock(brain) {
  return {
    getChapterSummaries: async (project) => {
      const summaries = await brain.getChapterSummaries(project)
      return {
        ...summaries,
        all_chapters: summaries.all_chapters.map((chapter) => ({
          ...chapter,
          analysis_basis: analysisBasis(null, 0, chapter.chapter_index)
        }))
      }
    },
    getState: async (project, index) => {
      const chapter = (await brain.getChapterSummaries(project)).all_chapters.find(
        (entry) => entry.chapter_index === index
      )
      return {
        ...(await brain.getState(project, index)),
        chapterInfo: {
          chapterId: chapter?.chapter_id || 'ch' + (index + 1),
          sourceHash: chapter?.source_hash,
          analysisBasis: analysisBasis(null, 0, index)
        }
      }
    }
  }
}

test('search_manuscript verifies summaries before returning them without searching raw prose', async () => {
  let readFileCalls = 0
  const tree = {
    ch1: { id: 'ch1', name: 'Chapter 1: The Ash', type: 'file', path: 'ch1.json' },
    ch2: { id: 'ch2', name: 'Chapter 2: The Oath', type: 'file', path: 'ch2.json' }
  }
  const mockBrain = {
    getChapterSummaries: async () => ({
      all_chapters: [
        {
          chapter_index: 0,
          chapter_id: 'ch1',
          title: 'The Ash',
          summary: 'Mira discovers the brass key hidden inside the dragon skull.',
          key_events: ['Mira finds the brass key', 'Tomas warns of betrayal'],
          source_hash: chapterSourceHash('raw text')
        },
        {
          chapter_index: 1,
          chapter_id: 'ch2',
          title: 'The Oath',
          summary: 'Tomas swears fealty to the high king.',
          key_events: ['Tomas kneels at the altar'],
          source_hash: chapterSourceHash('raw text')
        }
      ],
      consolidated_arcs: []
    }),
    getState: async () => ({
      masterFile: {
        characters: {},
        plot_architecture: {},
        locations: {},
        lore_rules: {},
        key_items: {},
        timeline: []
      }
    })
  }

  const result = await executeContextTool({
    project: 'test-project',
    tree,
    sessions: {},
    readFile: async () => {
      readFileCalls++
      return { success: true, content: 'raw text' }
    },
    brain: freshMock(mockBrain),
    getAnalysisBasis: async () => ({ canonRevision: 0 }),
    tool: { name: 'search_manuscript', arguments: { query: 'brass key' } },
    scope: { useNarrativeSummaries: true }
  })

  // Tier 1 should match the Chapter 1 summary
  assert.equal(result.sourceTier, 'summary_and_state')
  assert.equal(readFileCalls, 2, 'Freshness checks must verify both chapter hashes')
  assert.equal(result.coverage.rawChaptersSearched, 0)
  assert.equal(result.coverage.freshnessChaptersChecked, 2)
  assert.ok(result.matches.length > 0)
  const match = result.matches[0]
  assert.equal(match.source, 'chapter_summary')
  assert.equal(match.fileId, 'ch1')
  assert.equal(match.chapter, 1)
  assert.ok(match.text.includes('brass key'))
  assert.match(result.note, /Retrieved from fresh chapter summaries/)
})

test('search_manuscript retrieves from master file (characters, lore, timeline) when matched', async () => {
  let readFileCalls = 0
  const tree = {
    ch1: { id: 'ch1', name: 'Chapter 1', type: 'file', path: 'ch1.json' }
  }
  const mockBrain = {
    getChapterSummaries: async () => ({
      all_chapters: [
        {
          chapter_index: 0,
          chapter_id: 'ch1',
          summary: 'Other events',
          source_hash: chapterSourceHash('raw text')
        }
      ],
      consolidated_arcs: []
    }),
    getState: async () => ({
      masterFile: {
        characters: {
          Eldrin: {
            role: 'Grand Alchemist',
            physical_traits: 'Silver hair, robotic copper eye',
            psychology_and_motivation: 'Obsessed with turning lead into starfire',
            current_status: 'alive',
            inventory: 'Aether phial, obsidian dagger',
            active_injuries: 'Burned left palm',
            aliases: ['The Star Weaver']
          }
        },
        locations: {
          'Sunken Citadel': 'An underwater fortress guarded by leviathans'
        },
        lore_rules: {
          'Starfire Law': 'Starfire consumes mortal souls when ignited without a catalyst'
        },
        plot_architecture: {
          active_plot_threads: ['The theft of the Starfire core']
        },
        timeline: [
          {
            event_id: 'ev-1',
            chapter_index: 0,
            chapter: 'Chapter 1',
            location: 'Sunken Citadel',
            summary: 'Eldrin activates the starfire core.'
          }
        ]
      }
    })
  }

  const result = await executeContextTool({
    project: 'test-project',
    tree,
    sessions: {},
    readFile: async () => {
      readFileCalls++
      return { success: true, content: 'raw text' }
    },
    brain: freshMock(mockBrain),
    getAnalysisBasis: async () => ({ canonRevision: 0 }),
    tool: { name: 'search_manuscript', arguments: { query: 'Eldrin starfire obsidian' } },
    scope: { useNarrativeSummaries: true, useStoryFacts: true }
  })

  assert.equal(result.sourceTier, 'summary_and_state')
  assert.equal(readFileCalls, 1)
  assert.equal(result.coverage.rawChaptersSearched, 0)
  assert.ok(result.matches.length > 0)
  const charMatch = result.matches.find((m) => m.source === 'master_file')
  assert.ok(charMatch)
  assert.ok(charMatch.text.includes('Eldrin'))
})

test('search_manuscript falls back to raw manuscript when summaries and state have no match', async () => {
  let readFileCalls = 0
  const rawContent = 'In the darkest corner of the crypt, a rusty lantern swung in the breeze.'
  const tree = {
    ch1: { id: 'ch1', name: 'Chapter 1', type: 'file', path: 'ch1.json' }
  }
  const mockBrain = {
    getChapterSummaries: async () => ({
      all_chapters: [
        {
          chapter_index: 0,
          chapter_id: 'ch1',
          title: 'The Crypt',
          summary: 'The adventurers entered the old tombs and fought skeletons.',
          key_events: ['Battle with skeletons'],
          source_hash: chapterSourceHash(rawContent)
        }
      ],
      consolidated_arcs: []
    }),
    getState: async () => ({
      masterFile: {
        characters: {},
        locations: {},
        lore_rules: {},
        plot_architecture: {},
        timeline: []
      }
    })
  }

  // "rusty lantern" is only in raw manuscript, NOT in the high-level summary or master file
  const result = await executeContextTool({
    project: 'test-project',
    tree,
    sessions: {},
    readFile: async () => {
      readFileCalls++
      return { success: true, content: rawContent }
    },
    brain: freshMock(mockBrain),
    getAnalysisBasis: async () => ({ canonRevision: 0 }),
    tool: { name: 'search_manuscript', arguments: { query: 'rusty lantern' } },
    scope: { useNarrativeSummaries: true }
  })

  assert.equal(result.sourceTier, 'raw_manuscript')
  assert.equal(readFileCalls, 1, 'Should fall back to reading raw manuscript')
  assert.ok(result.matches.length > 0)
  assert.equal(result.matches[0].fileId, 'ch1')
  assert.ok(result.matches[0].text.includes('rusty lantern'))
  assert.match(result.note, /Partial passages/)
})

test('search_manuscript respects permitted chapter boundary in summaries and state', async () => {
  const tree = {
    ch1: { id: 'ch1', name: 'Chapter 1', type: 'file', path: 'ch1.json' },
    ch2: { id: 'ch2', name: 'Chapter 2', type: 'file', path: 'ch2.json' }
  }
  const mockBrain = {
    getChapterSummaries: async () => ({
      all_chapters: [
        {
          chapter_index: 0,
          chapter_id: 'ch1',
          title: 'Chapter 1',
          summary: 'Mira lives in the village.',
          key_events: [],
          source_hash: chapterSourceHash('Village life')
        },
        {
          chapter_index: 1,
          chapter_id: 'ch2',
          title: 'Chapter 2',
          summary: 'Mira acquires the forbidden talisman in the royal city.',
          key_events: ['Talisman stolen'],
          source_hash: 'hash-2'
        }
      ],
      consolidated_arcs: []
    }),
    getState: async () => ({
      masterFile: {
        characters: {},
        locations: {},
        lore_rules: {},
        plot_architecture: {},
        timeline: [
          { chapter_index: 0, summary: 'Village life' },
          { chapter_index: 1, summary: 'Forbidden talisman stolen' }
        ]
      }
    })
  }

  // Restricting to chapterIndex: 0 should NOT return Chapter 2's summary or timeline beat
  const result = await executeContextTool({
    project: 'test-project',
    tree,
    sessions: {},
    readFile: async () => ({ success: true, content: 'Village life' }),
    brain: freshMock(mockBrain),
    getAnalysisBasis: async () => ({ canonRevision: 0 }),
    tool: { name: 'search_manuscript', arguments: { query: 'forbidden talisman' } },
    scope: { chapterIndex: 0, useNarrativeSummaries: true }
  })

  // Chapter 2 is excluded; neither Tier 1 nor Tier 2 has "forbidden talisman" in Chapter 0
  assert.equal(result.matches.length, 0)
})

test('get_story_state returns locations, lore rules, and timeline beats when queried', async () => {
  const tree = {
    ch1: { id: 'ch1', name: 'Chapter 1', type: 'file', path: 'ch1.json' }
  }
  const mockBrain = {
    getChapterSummaries: async () => ({
      all_chapters: [
        { chapter_index: 0, chapter_name: 'Chapter 1', source_hash: chapterSourceHash('text') }
      ],
      consolidated_arcs: []
    }),
    getState: async () => ({
      masterFile: {
        characters: {
          Valen: { role: 'Knight', aliases: ['The Shield'] }
        },
        locations: {
          'Shadow Peak': 'A towering mountain where wyverns nest'
        },
        lore_rules: {
          'Blood Oath': 'A pact sealed in blood cannot be severed until death'
        },
        key_items: {
          'Rune Blade': 'An ancient sword inscribed with elder glyphs'
        },
        timeline: [
          {
            chapter_index: 0,
            location: 'Shadow Peak',
            summary: 'Valen climbs Shadow Peak to swear the Blood Oath.'
          }
        ],
        plot_architecture: {
          active_plot_threads: ['The Siege of Shadow Peak']
        }
      }
    })
  }

  // Query for location / lore
  const result = await executeContextTool({
    project: 'test-project',
    tree,
    sessions: {},
    readFile: async () => ({ success: true, content: 'text' }),
    brain: freshMock(mockBrain),
    getAnalysisBasis: async () => ({ canonRevision: 0 }),
    tool: { name: 'get_story_state', arguments: { query: 'Shadow Peak' } },
    scope: { useStoryFacts: true }
  })

  assert.ok(result.locations['Shadow Peak'])
  assert.ok(result.locations['Shadow Peak'].includes('wyverns'))
  assert.ok(result.timeline.length > 0)
  assert.equal(result.timeline[0].location, 'Shadow Peak')
})

test('search_manuscript with raw: true bypasses Tier 1 and reads raw manuscript directly', async () => {
  let readFileCalls = 0
  const tree = {
    ch1: { id: 'ch1', name: 'Chapter 1', type: 'file', path: 'ch1.json' }
  }
  const mockBrain = {
    getChapterSummaries: async () => ({
      all_chapters: [
        {
          chapter_index: 0,
          chapter_id: 'ch1',
          title: 'Chapter 1',
          summary: 'Mira discovers the brass key.',
          key_events: [],
          source_hash: 'hash-1'
        }
      ],
      consolidated_arcs: []
    }),
    getState: async () => ({ masterFile: {} })
  }

  const result = await executeContextTool({
    project: 'test-project',
    tree,
    sessions: {},
    readFile: async () => {
      readFileCalls++
      return { success: true, content: 'Mira found the raw brass key in the cave.' }
    },
    brain: freshMock(mockBrain),
    getAnalysisBasis: async () => ({ canonRevision: 0 }),
    tool: { name: 'search_manuscript', arguments: { query: 'brass key', raw: true } },
    scope: { useNarrativeSummaries: true }
  })

  assert.equal(result.sourceTier, 'raw_manuscript')
  assert.equal(readFileCalls, 1, 'Should bypass Tier 1 when raw: true is passed')
  assert.ok(result.matches[0].text.includes('brass key'))
})

test('search_manuscript matches consolidated arcs', async () => {
  const tree = Object.fromEntries(
    Array.from({ length: 5 }, (_, index) => [
      'ch' + (index + 1),
      { id: 'ch' + (index + 1), name: 'Chapter ' + (index + 1), type: 'file' }
    ])
  )
  const mockBrain = {
    getChapterSummaries: async () => ({
      all_chapters: Array.from({ length: 5 }, (_, index) => ({
        chapter_index: index,
        chapter_id: 'ch' + (index + 1),
        summary: 'Other events',
        source_hash: chapterSourceHash('')
      })),
      consolidated_arcs: [
        {
          id: 'arc-1',
          start_chapter: 1,
          end_chapter: 5,
          range: 'Chapters 1–5',
          title: 'The Northern Rebellion',
          summary: 'The northern clans unite under the Winter Banner to challenge the emperor.'
        }
      ]
    }),
    getState: async () => ({ masterFile: {} })
  }

  const result = await executeContextTool({
    project: 'test-project',
    tree,
    sessions: {},
    readFile: async () => ({ success: true, content: '' }),
    brain: freshMock(mockBrain),
    getAnalysisBasis: async () => ({ canonRevision: 0 }),
    tool: { name: 'search_manuscript', arguments: { query: 'Northern Rebellion Winter Banner' } },
    scope: { useNarrativeSummaries: true }
  })

  assert.equal(result.sourceTier, 'summary_and_state')
  assert.ok(result.matches.length > 0)
  assert.equal(result.matches[0].source, 'arc_summary')
  assert.ok(result.matches[0].text.includes('Winter Banner'))
})

test('get_story_state returns default compact overview when no query/entity is specified', async () => {
  const tree = {
    ch1: { id: 'ch1', name: 'Chapter 1', type: 'file', path: 'ch1.json' }
  }
  const mockBrain = {
    getChapterSummaries: async () => ({
      all_chapters: [
        { chapter_index: 0, chapter_name: 'Chapter 1', source_hash: chapterSourceHash('text') }
      ],
      consolidated_arcs: []
    }),
    getState: async () => ({
      masterFile: {
        characters: {
          Alice: { role: 'Protagonist' },
          Bob: { role: 'Sidekick' },
          Charlie: { role: 'Villain' }
        },
        plot_architecture: {
          active_plot_threads: ['Thread 1', 'Thread 2']
        }
      }
    })
  }

  const result = await executeContextTool({
    project: 'test-project',
    tree,
    sessions: {},
    readFile: async () => ({ success: true, content: 'text' }),
    brain: freshMock(mockBrain),
    getAnalysisBasis: async () => ({ canonRevision: 0 }),
    tool: { name: 'get_story_state', arguments: {} },
    scope: { useStoryFacts: true }
  })

  assert.equal(Object.keys(result.characters).length, 2, 'Default should cap at 2 characters')
  assert.deepEqual(result.plot.active_plot_threads, ['Thread 1', 'Thread 2'])
  assert.equal(result.locations, undefined)
})
