import { createHash } from 'node:crypto'
import { searchContinuityPassages } from './continuitySearch.js'
import sourcePolicy from '../../shared/contextSources.cjs'
import { terms, excerpt } from '../../shared/aiContext.js'
import { extractPlainText } from '../../renderer/src/utils/textUtils.js'
import { serializeManuscript } from '../../shared/manuscriptContent.js'
import { inspectStoryContext, analysisBasis } from './storyContextStatus.js'

const hash = (value) => createHash('sha256').update(serializeManuscript(value)).digest('hex')
export const evidenceRevision = hash

export function reference(sourceType, sourceId, sourceRevision, details = {}) {
  return {
    sourceType,
    sourceId,
    sourceRevision,
    projectId: details.projectId ?? null,
    freshness: { status: 'fresh', basisVerified: details.basisVerified ?? false },
    ...details
  }
}

export async function loadStoryEvidence({
  project,
  files,
  brain,
  readFile,
  getAnalysisBasis,
  includeState = true,
  chapterIndex = files.length - 1
}) {
  let dependency
  let dependencyError = getAnalysisBasis
    ? null
    : 'Current canon and analysis policy could not be verified.'
  if (getAnalysisBasis) {
    try {
      dependency = await getAnalysisBasis()
      if (!dependency || dependency.unavailable)
        throw new Error(dependency?.unavailable || 'Analysis basis is unavailable')
    } catch (error) {
      dependencyError = error.message
    }
  }
  const expectedBasis = (index) =>
    dependencyError
      ? null
      : analysisBasis(dependency.registry, dependency.canonRevision, index, dependency.policies)
  const summaries = await inspectStoryContext(
    await brain.getChapterSummaries(project),
    files,
    readFile,
    { expectedBasis }
  )
  if (dependencyError) {
    summaries.coverage.basisUnavailable = dependencyError
    summaries.coverage.basisVerified = false
  }
  let state = null
  let stateUnavailable = null
  if (includeState && chapterIndex >= 0) {
    if (
      dependencyError ||
      (summaries.coverage.firstInvalidIndex !== null &&
        summaries.coverage.firstInvalidIndex <= chapterIndex)
    ) {
      stateUnavailable =
        'Story state needs refreshing after source or analysis-basis changes. Search current passages instead.'
    } else {
      const candidate = await brain.getState(project, chapterIndex)
      const summary = summaries.all_chapters.find(
        (chapter) => chapter.chapter_index === chapterIndex
      )
      const info = candidate?.chapterInfo
      const checkpointMatches =
        info?.chapterId === files[chapterIndex]?.id &&
        info?.sourceHash === summary?.source_hash &&
        serializeManuscript(info?.analysisBasis) ===
          serializeManuscript(expectedBasis(chapterIndex))
      if (!candidate?.masterFile || candidate.unavailable || !checkpointMatches)
        stateUnavailable =
          candidate?.unavailable ||
          'A verified checkpoint for this chapter is missing. Refresh story context.'
      else state = { ...candidate, chapterIndex }
    }
  }
  return { summaries, state, stateUnavailable }
}

export function evidenceRecords({ evidence, files, allowed, projectId = null }) {
  const records = []
  const add = (id, type, text, details, revisionBasis) => {
    const revision = hash([id, text, revisionBasis])
    records.push({
      id,
      source: type === 'story_state' ? 'master_file' : type,
      text,
      ...reference(type, id, revision, {
        projectId,
        basisVerified: evidence.summaries.coverage.basisVerified,
        ...details,
        expansion: {
          tool: 'read_context_source',
          arguments: { sourceId: id, sourceRevision: revision, start: 0 }
        }
      })
    })
  }
  if (allowed.summaries) {
    for (const chapter of evidence.summaries.all_chapters) {
      if (chapter.stale || !files[chapter.chapter_index]) continue
      const file = files[chapter.chapter_index]
      const events = (chapter.key_events || [])
        .map((event) =>
          typeof event === 'string' ? event : event.event || event.summary || JSON.stringify(event)
        )
        .join('; ')
      add(
        'summary:chapter:' + file.id,
        'chapter_summary',
        [chapter.title, chapter.summary, events ? 'Key events: ' + events : '']
          .filter(Boolean)
          .join('\n'),
        {
          fileId: file.id,
          chapterId: file.id,
          title: chapter.title || file.name,
          chapter: chapter.chapter_index + 1,
          sourceHash: chapter.source_hash,
          ...(chapter.summary_coverage
            ? { synthesisStatus: chapter.summary_coverage.synthesisStatus }
            : {}),
          chapterRange: { start: chapter.chapter_index + 1, end: chapter.chapter_index + 1 },
          coordinateSpace: 'summary_characters'
        },
        [chapter.source_hash, chapter.analysis_basis]
      )
    }
    for (const arc of evidence.summaries.consolidated_arcs) {
      if (arc.stale || !sourcePolicy.validArc(arc, files.length - 1)) continue
      const chapters = evidence.summaries.all_chapters.filter(
        (chapter) =>
          chapter.chapter_index >= arc.start_chapter - 1 && chapter.chapter_index < arc.end_chapter
      )
      add(
        `summary:arc:${arc.start_chapter}-${arc.end_chapter}`,
        'arc_summary',
        [arc.title, arc.range, arc.summary].filter(Boolean).join('\n'),
        {
          title: arc.title || arc.range,
          chapterRange: { start: arc.start_chapter, end: arc.end_chapter },
          chapterIds: files.slice(arc.start_chapter - 1, arc.end_chapter).map((file) => file.id),
          coordinateSpace: 'summary_characters'
        },
        chapters.map((chapter) => [chapter.chapter_id, chapter.source_hash, chapter.analysis_basis])
      )
    }
  }
  if (allowed.observations && evidence.state) {
    const state = evidence.state
    const boundary = state.chapterIndex ?? files.length - 1
    const summary = evidence.summaries.all_chapters.find(
      (chapter) => chapter.chapter_index === boundary
    )
    const basis = [
      files.slice(0, boundary + 1).map((file) => file.id),
      summary?.source_hash,
      summary?.analysis_basis
    ]
    const details = {
      chapter: boundary + 1,
      chapterRange: { start: 1, end: boundary + 1 },
      chapterId: files[boundary]?.id,
      coordinateSpace: 'state_characters'
    }
    for (const [category, group] of [
      ['character', 'characters'],
      ['location', 'locations'],
      ['lore_rule', 'lore_rules'],
      ['key_item', 'key_items']
    ]) {
      for (const [name, value] of Object.entries(state.masterFile[group] || {}))
        add(
          `state:${files[boundary]?.id}:${group}:${name}`,
          'story_state',
          name + ': ' + (typeof value === 'string' ? value : JSON.stringify(value)),
          { ...details, title: name, category },
          basis
        )
    }
    for (const [category, threads] of Object.entries(state.masterFile.plot_architecture || {})) {
      if (!Array.isArray(threads)) continue
      threads.forEach((thread, index) =>
        add(
          `state:${files[boundary]?.id}:plot:${category}:${index}`,
          'story_state',
          typeof thread === 'string' ? thread : JSON.stringify(thread),
          { ...details, title: category, category: 'plot' },
          basis
        )
      )
    }
    for (const [index, beat] of (state.masterFile.timeline || []).entries()) {
      if (
        !Number.isSafeInteger(beat.chapter_index) ||
        beat.chapter_index < 0 ||
        beat.chapter_index > boundary
      )
        continue
      add(
        `state:${files[boundary]?.id}:timeline:${beat.event_id || index}`,
        'story_state',
        JSON.stringify(beat),
        {
          ...details,
          title: beat.chapter || 'Timeline event',
          category: 'timeline',
          chapter: beat.chapter_index + 1,
          ...(beat.quote && Number.isInteger(beat.source_start) && files[beat.chapter_index]
            ? {
                originalPassage: {
                  tool: 'read_manuscript_passage',
                  arguments: {
                    fileId: files[beat.chapter_index].id,
                    sourceRevision: evidence.summaries.all_chapters.find(
                      (chapter) => chapter.chapter_index === beat.chapter_index
                    )?.source_hash,
                    start: beat.source_start
                  }
                }
              }
            : {})
        },
        basis
      )
    }
  }
  return records
}

// State is a locator. Every returned passage is copied from fresh original prose.
export async function collectContinuityEvidence(options) {
  const { files, readFile, chapterIndex } = options
  const reads = new Map()
  const currentRead = (file) => {
    if (!reads.has(file.id))
      reads.set(
        file.id,
        Promise.resolve().then(() => readFile(file))
      )
    return reads.get(file.id)
  }
  const evidence = await loadStoryEvidence({ ...options, readFile: currentRead })
  if (!evidence.state)
    return {
      sources: [],
      status: 'unavailable',
      complete: false,
      reason: evidence.stateUnavailable
    }
  const beats = (evidence.state.masterFile.timeline || []).filter(
    (event) =>
      Number.isSafeInteger(event.chapter_index) &&
      event.chapter_index >= 0 &&
      event.chapter_index <= chapterIndex
  )
  const sources = [],
    rejected = [],
    seen = new Set()
  let characters = 0,
    omitted = 0,
    lookupHints = 0,
    attemptedLookups = 0
  const draftSearch = await searchContinuityPassages({
    draft: typeof options.draft === 'string' ? options.draft.slice(0, 100000) : '',
    files: files.slice(0, chapterIndex + 1),
    readFile: currentRead,
    masterFile: evidence.state.masterFile
  })
  for (const passage of draftSearch.passages) {
    const index = files.findIndex((file) => file.id === passage.file.id)
    const summary = evidence.summaries.all_chapters.find(
      (chapter) => chapter.chapter_index === index && !chapter.stale
    )
    if (!summary) continue
    sources.push(
      reference('manuscript', `manuscript:${passage.file.id}`, summary.source_hash, {
        fileId: passage.file.id,
        chapter: index + 1,
        start: passage.start,
        text: passage.text,
        coordinateSpace: 'manuscript_characters',
        basisVerified: true,
        eventHint: { provenance: 'locator_only', lookup: 'draft_relevant_original_search' },
        expansion: {
          tool: 'read_manuscript_passage',
          arguments: {
            fileId: passage.file.id,
            sourceRevision: summary.source_hash,
            start: passage.start
          }
        }
      })
    )
    seen.add(`${passage.file.id}:${passage.start}:${passage.start + passage.text.length}`)
    characters += passage.text.length
  }
  // Round-robin across event entities before spending all slots on a prolific participant.
  const groups = new Map()
  for (const event of [...beats].reverse()) {
    const key = (event.participants || []).join('|') || `chapter:${event.chapter_index}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(event)
  }
  const ordered = []
  while ([...groups.values()].some((events) => events.length))
    for (const events of groups.values()) if (events.length) ordered.push(events.shift())
  for (const event of ordered) {
    if (attemptedLookups >= 48 || sources.length >= 12 || characters >= 12000) {
      omitted++
      continue
    }
    attemptedLookups++
    const file = files[event.chapter_index]
    const result = await currentRead(file)
    if (!result.success) {
      rejected.push({ eventId: event.event_id, reason: 'unreadable_original' })
      continue
    }
    const text = extractPlainText(result.content).trim()
    let start, end
    const quoted = typeof event.quote === 'string' && event.quote.length >= 4
    if (quoted) {
      const at = Number.isSafeInteger(event.source_start)
        ? event.source_start
        : text.indexOf(event.quote)
      if (
        at < 0 ||
        text.slice(at, at + event.quote.length) !== event.quote ||
        (!Number.isSafeInteger(event.source_start) && text.indexOf(event.quote, at + 1) >= 0)
      ) {
        rejected.push({ eventId: event.event_id, reason: 'unanchored_or_ambiguous_original_quote' })
        continue
      }
      start = Math.max(0, at - 200)
      end = Math.min(text.length, at + event.quote.length + 200)
    } else {
      lookupHints++
      const query = [event.summary, ...(event.participants || []), event.location]
        .filter(Boolean)
        .join(' ')
      const preview = excerpt(text, query, 1000)
      if (!terms(query).some((word) => terms(preview.text).includes(word))) {
        rejected.push({ eventId: event.event_id, reason: 'unresolved_state_lookup_hint' })
        continue
      }
      start = preview.start
      end = start + preview.text.length
    }
    const key = `${file.id}:${start}:${end}`
    if (seen.has(key)) continue
    seen.add(key)
    if (sources.length >= 12 || characters + end - start > 12000) {
      omitted++
      continue
    }
    const summary = evidence.summaries.all_chapters.find(
      (chapter) => chapter.chapter_index === event.chapter_index
    )
    sources.push(
      reference('manuscript', `manuscript:${file.id}`, summary.source_hash, {
        fileId: file.id,
        chapter: event.chapter_index + 1,
        start,
        text: text.slice(start, end),
        coordinateSpace: 'manuscript_characters',
        basisVerified: true,
        eventHint: {
          eventId: event.event_id,
          narrativeTime: event.narrative_time,
          reality: event.narrative_reality,
          provenance: 'locator_only',
          lookup: quoted ? 'original_quote' : 'targeted_raw_search'
        },
        expansion: {
          tool: 'read_manuscript_passage',
          arguments: { fileId: file.id, sourceRevision: summary.source_hash, start }
        }
      })
    )
    characters += end - start
  }
  return {
    sources,
    status:
      omitted ||
      rejected.length ||
      draftSearch.omittedCharacters ||
      draftSearch.omittedFiles ||
      draftSearch.omittedLabels ||
      draftSearch.unreadable?.length
        ? 'partial'
        : 'complete',
    complete:
      !omitted &&
      !rejected.length &&
      !draftSearch.omittedCharacters &&
      !draftSearch.omittedFiles &&
      !draftSearch.omittedLabels &&
      !draftSearch.unreadable?.length,
    characters,
    omitted,
    rejected,
    lookupHints,
    attemptedLookups,
    draftSearch: {
      selected: draftSearch.passages.length,
      scannedCharacters: draftSearch.scannedCharacters,
      omittedCharacters: draftSearch.omittedCharacters,
      omittedFiles: draftSearch.omittedFiles,
      omittedLabels: draftSearch.omittedLabels || 0,
      unreadable: draftSearch.unreadable || []
    },
    scope: 'fresh_targeted_original_passages'
  }
}
