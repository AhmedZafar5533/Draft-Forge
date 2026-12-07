import { searchPreparation } from './searchPreparation.js'
import rulePolicy from '../../shared/storyRules.cjs'
import { readRules, refreshRuleSources } from './storyRuleStore.js'
import { extractPlainText, getOrderedManuscriptFiles } from '../../renderer/src/utils/textUtils.js'
import { rankRecords, rankManuscriptRecords, excerpt } from '../../shared/aiContext.js'
import { readProjectMemory, searchChats, chatRecords } from './projectMemory.js'
import { semanticFor } from './semanticIndex.js'
import { chapterSourceHash } from './storyContextStatus.js'
import sourcePolicy from '../../shared/contextSources.cjs'
import evidencePolicy from '../../shared/evidencePlan.cjs'
import {
  loadStoryEvidence,
  evidenceRecords,
  reference,
  evidenceRevision
} from './storyRetrieval.js'

// File IDs are resolved from the active manifest, never interpreted as paths.
export async function executeContextTool({
  project,
  tree,
  sessions,
  readFile,
  brain,
  tool,
  scope = {},
  projectId = null,
  getAnalysisBasis,
  authorPreferences = []
}) {
  const args = tool.arguments || {}
  if (
    scope.chapterIndex != null &&
    (!Number.isSafeInteger(scope.chapterIndex) || scope.chapterIndex < 0)
  )
    return { unavailable: 'Invalid chapter boundary.' }
  const allowed = sourcePolicy.permissions(scope)
  if (!sourcePolicy.toolAllowed(tool.name, allowed))
    return { unavailable: 'This context source is disabled by the session settings.' }
  const plan = evidencePolicy.evidencePlan(scope.userMessage || '', scope)
  let query = typeof args.query === 'string' ? args.query.slice(0, 1000) : ''
  const order = plan.originalPassageRequired ? plan.order : args.order || 'relevance'
  const maxChapter = plan.boundary ?? Infinity
  const files = getOrderedManuscriptFiles(tree).filter((_, index) => index <= maxChapter)
  const reads = new Map()
  const readCurrent = (file) => {
    if (!reads.has(file.id))
      reads.set(
        file.id,
        Promise.resolve()
          .then(() => readFile(file))
          .catch((error) => ({ success: false, error: error.message }))
      )
    return reads.get(file.id)
  }
  if (tool.name === 'search_project_memory') {
    if (!scope.useCrossChatMemory) return { unavailable: 'Cross-chat memory is disabled.' }
    const records = [...authorPreferences, ...readProjectMemory(project).entries].filter(
      (e) => !['rejected', 'superseded'].includes(e.status)
    )
    if (
      args.id &&
      args.sourceRevision &&
      evidenceRevision(records.find((record) => record.id === args.id)) !== args.sourceRevision
    )
      return {
        unavailable: 'Memory evidence changed or was removed. Search again before expanding it.',
        freshness: { status: 'stale' }
      }
    return {
      matches: (args.id
        ? records.filter((record) => record.id === args.id)
        : rankRecords(
            records,
            query,
            3,
            semanticFor(project, records, scope.queryVector, scope.embeddingModel)
          )
      )
        .slice(0, 3)
        .map((record) => ({
          ...reference('project_memory', record.id, evidenceRevision(record), {
            projectId,
            coordinateSpace: 'memory_characters',
            expansion: {
              tool: 'search_project_memory',
              arguments: { query: '', id: record.id, sourceRevision: evidenceRevision(record) }
            }
          }),
          id: record.id,
          topic: record.topic,
          kind: record.kind,
          status: record.status,
          ...(args.id ? { text: record.text } : excerpt(record.text, query, 600)),
          source: record.source
            ? {
                type: record.source.type,
                sessionId: record.source.sessionId,
                turnIndex: record.source.turnIndex
              }
            : undefined,
          note: args.id
            ? 'Original memory text.'
            : 'Memory preview; request this ID for the original memory text.'
        }))
    }
  }
  if (tool.name === 'search_previous_chats') {
    if (!scope.useCrossChatMemory) return { unavailable: 'Cross-chat memory is disabled.' }
    const archive = { ...sessions }
    if (archive[scope.sessionId])
      archive[scope.sessionId] = {
        ...archive[scope.sessionId],
        messages: archive[scope.sessionId].messages.slice(0, -2)
      }
    if (args.sessionId && args.messageId) {
      const session = archive[args.sessionId]
      const message =
        session?.useCrossChatMemory !== false
          ? session?.messages.find((item) => String(item.id) === args.messageId)
          : null
      if (
        !message ||
        !['user', 'assistant'].includes(message.role) ||
        message.isStreaming ||
        ['failed', 'cancelled'].includes(message.status)
      )
        return { unavailable: 'Conversation source is unavailable or excluded from recall.' }
      const text = String(message.content || '')
      const revision = evidenceRevision(text)
      if (args.sourceRevision && args.sourceRevision !== revision)
        return {
          unavailable: 'Conversation evidence changed. Search again before expanding it.',
          freshness: { status: 'stale' }
        }
      const start = Math.max(
        0,
        Math.min(Number.isInteger(args.start) ? args.start : 0, text.length)
      )
      const passage = text.slice(start, start + 2200)
      return {
        ...reference('previous_chat', `chat:${session.id}:${message.id}`, revision, {
          projectId,
          coordinateSpace: 'conversation_characters',
          expansion: {
            tool: 'search_previous_chats',
            arguments: {
              query: '',
              sessionId: session.id,
              messageId: String(message.id),
              sourceRevision: revision,
              start
            }
          }
        }),
        sessionId: session.id,
        messageId: String(message.id),
        title: session.title,
        role: message.role,
        text: passage,
        start,
        totalCharacters: text.length,
        nextStart: start + passage.length < text.length ? start + passage.length : null,
        note: 'Original conversation evidence; suggestions are not canon.'
      }
    }
    const records = chatRecords(archive)
    return {
      matches: searchChats(archive, query, {
        limit: 3,
        semantic: semanticFor(project, records, scope.queryVector, scope.embeddingModel)
      }).map((record) => ({
        ...reference(
          'previous_chat',
          record.id,
          evidenceRevision(
            archive[record.sessionId]?.messages.find(
              (message) => String(message.id) === String(record.messageId)
            )?.content
          ),
          {
            projectId,
            coordinateSpace: 'conversation_characters',
            expansion: {
              tool: 'search_previous_chats',
              arguments: {
                query: '',
                sessionId: record.sessionId,
                messageId: String(record.messageId),
                start: record.start,
                sourceRevision: evidenceRevision(
                  archive[record.sessionId]?.messages.find(
                    (message) => String(message.id) === String(record.messageId)
                  )?.content
                )
              }
            }
          }
        ),
        id: record.id,
        sessionId: record.sessionId,
        messageId: String(record.messageId),
        title: record.title,
        role: record.role,
        text: record.text.slice(0, 700),
        start: record.start,
        truncated: record.truncated || record.text.length > 700,
        adjacent: record.adjacent
          ? { role: record.adjacent.role, text: record.adjacent.text.slice(0, 300) }
          : null,
        note: 'Conversation evidence; suggestions are not canon.'
      }))
    }
  }
  if (tool.name === 'load_approved_outline') {
    if (!scope.useCrossChatMemory) return { unavailable: 'Cross-chat memory is disabled.' }
    const outlines = readProjectMemory(project).outlines.filter(
      (o) => !o.private && o.status === 'approved' && o.approvedVersion === o.version
    )
    const selected = args.id
      ? outlines.filter((o) => o.id === args.id)
      : rankRecords(outlines, query, 2)
    if (args.sourceRevision && String(selected[0]?.version) !== args.sourceRevision)
      return {
        unavailable: 'The approved outline changed. Load its current approved version.',
        freshness: { status: 'stale' }
      }
    return {
      outlines: selected.slice(0, 1).map((outline) => ({
        ...outline,
        ...reference('approved_outline', outline.id, String(outline.version), {
          projectId,
          coordinateSpace: 'outline_characters',
          expansion: {
            tool: 'load_approved_outline',
            arguments: { id: outline.id, sourceRevision: String(outline.version) }
          }
        })
      })),
      note: 'Approved outline is a future plan, not manuscript history.'
    }
  }
  if (tool.name === 'search_story_rules') {
    if (scope.useStoryFacts === false) return { unavailable: 'Story facts are disabled.' }
    const registry = readRules(project)
    if (!registry.enabled) return { matches: [], note: 'Dynamic story rules are not enabled.' }
    const sources = []
    for (const [index, file] of getOrderedManuscriptFiles(tree).entries()) {
      if (index > maxChapter) {
        sources.push({ id: file.id, index, hash: registry.sources[file.id]?.hash || null })
        continue
      }
      const result = await readCurrent(file)
      if (result.success)
        sources.push({ id: file.id, index, hash: chapterSourceHash(result.content) })
      else sources.push({ id: file.id, index, hash: null })
    }
    const current = refreshRuleSources(project, sources)
    const accepted = rulePolicy.activeRules(current, maxChapter).map((rule) => ({
      ...rule,
      text: [rule.statement, rule.scope, rule.conditions].join(' '),
      title: rule.statement
    }))
    const selected = args.id
      ? accepted.filter((r) => r.id === args.id)
      : query
        ? rankRecords(accepted, query, 3)
        : accepted.slice(0, 3)
    if (args.id && args.sourceRevision && String(selected[0]?.version) !== args.sourceRevision)
      return {
        unavailable: 'This approved rule changed. Retrieve its current version.',
        freshness: { status: 'stale' }
      }
    return {
      matches: selected.map((rule) => ({
        ...reference('accepted_rule', rule.id, String(rule.version), {
          projectId,
          coordinateSpace: 'rule_characters',
          freshness: {
            status: 'approved',
            evidenceStatus: rule.evidence.some(
              (entry) => current.sources[entry.chapterId]?.hash !== entry.sourceHash
            )
              ? 'stale'
              : 'fresh'
          },
          expansion: {
            tool: 'search_story_rules',
            arguments: { query: '', id: rule.id, sourceRevision: String(rule.version) }
          }
        }),
        id: rule.id,
        text: rule.statement,
        scope: rule.scope,
        conditions: rule.conditions,
        origin: rule.origin,
        sourceRevision: String(rule.version),
        ruleVersion: rule.version,
        source: 'accepted story rule',
        explanations: rule.explanations.map((e) => e.statement),
        ...(args.id
          ? {
              evidence: rule.evidence
                .filter((entry) => entry.chapterIndex <= maxChapter)
                .map((entry) => ({
                  ...entry,
                  freshness: {
                    status:
                      current.sources[entry.chapterId]?.hash === entry.sourceHash
                        ? 'fresh'
                        : 'stale'
                  },
                  expansion: {
                    tool: 'read_manuscript_passage',
                    arguments: {
                      fileId: entry.chapterId,
                      start: entry.start,
                      sourceRevision: entry.sourceHash
                    }
                  }
                }))
            }
          : {})
      })),
      count: accepted.length,
      partial: selected.length < accepted.length,
      note: 'Accepted project constraints; author-approved and automatically accepted origins are distinct. A world rule does not establish when a character learned it.'
    }
  }
  if (tool.name === 'read_manuscript_passage') {
    const file = files.find((file) => file.id === args.fileId)
    if (!file) return { unavailable: 'Chapter not found within the permitted story range.' }
    const result = await readCurrent(file)
    if (!result.success) return { unavailable: result.error || 'Chapter could not be read.' }
    const text = extractPlainText(result.content).trim()
    const revision = chapterSourceHash(result.content)
    if (args.sourceRevision && args.sourceRevision !== revision)
      return {
        unavailable:
          'The manuscript source changed. Search its current text before using old offsets.',
        freshness: { status: 'stale' }
      }
    const start = Math.max(0, Math.min(Number.isInteger(args.start) ? args.start : 0, text.length))
    const passage = text.slice(start, start + (scope.workflowStage === 'write' ? 3500 : 2200))
    return {
      ...reference('manuscript', 'manuscript:' + file.id, revision, {
        projectId,
        fileId: file.id,
        chapterId: file.id,
        title: file.name,
        chapter: files.indexOf(file) + 1,
        chapterRange: { start: files.indexOf(file) + 1, end: files.indexOf(file) + 1 },
        coordinateSpace: 'manuscript_characters',
        basisVerified: true,
        expansion: {
          tool: 'read_manuscript_passage',
          arguments: { fileId: file.id, sourceRevision: revision, start: start + passage.length }
        }
      }),
      text: passage,
      start,
      nextStart: start + passage.length < text.length ? start + passage.length : null,
      totalCharacters: text.length
    }
  }
  if (['search_manuscript', 'read_context_source', 'get_story_state'].includes(tool.name)) {
    const rawOnly = args.raw === true || args.tier === 'raw' || !!args.fileId
    const requested =
      tool.name === 'read_context_source' && args.sourceId?.startsWith('state:')
        ? files.findIndex((file) => args.sourceId.startsWith('state:' + file.id + ':'))
        : Number.isInteger(args.chapterIndex)
          ? args.chapterIndex
          : files.length - 1
    if (tool.name === 'get_story_state' && (requested < 0 || requested >= files.length))
      return { unavailable: 'Requested state is outside the permitted story range.' }
    let evidence = null
    let records = []
    let derivedError = null
    if (brain && !rawOnly && (allowed.summaries || allowed.observations)) {
      try {
        evidence = await loadStoryEvidence({
          project,
          files,
          brain,
          readFile: readCurrent,
          getAnalysisBasis,
          includeState:
            allowed.observations &&
            (tool.name !== 'read_context_source' || args.sourceId?.startsWith('state:')),
          chapterIndex: requested
        })
        records = evidenceRecords({ evidence, files, allowed, projectId })
      } catch (error) {
        derivedError = error.message
      }
    }
    if (tool.name === 'read_context_source') {
      const record = records.find((record) => record.sourceId === args.sourceId)
      if (!record)
        return {
          unavailable: 'Derived source is stale, missing, disabled or outside the permitted range.',
          freshness: { status: 'unavailable' }
        }
      if (args.sourceRevision && args.sourceRevision !== record.sourceRevision)
        return {
          unavailable: 'This derived source changed. Search again before expanding it.',
          freshness: { status: 'stale' }
        }
      const start = Math.max(
        0,
        Math.min(Number.isInteger(args.start) ? args.start : 0, record.text.length)
      )
      const passage = record.text.slice(
        start,
        start + (scope.workflowStage === 'write' ? 3500 : 2200)
      )
      return {
        ...record,
        text: passage,
        start,
        totalCharacters: record.text.length,
        nextStart: start + passage.length < record.text.length ? start + passage.length : null,
        expansion: {
          ...record.expansion,
          arguments: { ...record.expansion.arguments, start: start + passage.length }
        },
        note: 'Expanded derived text. These offsets refer to this source, not raw manuscript prose. Use a targeted raw search to locate original evidence.'
      }
    }
    if (tool.name === 'get_story_state') {
      if (!evidence?.state)
        return {
          unavailable: evidence?.stateUnavailable || derivedError || 'Story state is unavailable.'
        }
      const term = String(args.query || args.entity || '')
        .toLowerCase()
        .trim()
      const state = evidence.state.masterFile
      const select = (group, limit) => {
        const values = Object.entries(state[group] || {}).map(([name, value]) => ({
          id: name,
          name,
          value,
          text: name + ' ' + JSON.stringify(value)
        }))
        const selected = term ? rankRecords(values, term, limit) : values.slice(0, limit)
        return Object.fromEntries(selected.map((record) => [record.name, record.value]))
      }
      return {
        chapterIndex: requested,
        characters: select('characters', term ? 3 : 2),
        plot: {
          active_plot_threads: (state.plot_architecture?.active_plot_threads || []).slice(0, 3)
        },
        ...(term
          ? {
              locations: select('locations', 2),
              lore_rules: select('lore_rules', 2),
              key_items: select('key_items', 2),
              timeline: (state.timeline || [])
                .filter(
                  (beat) =>
                    Number.isInteger(beat.chapter_index) &&
                    beat.chapter_index >= 0 &&
                    beat.chapter_index <= requested &&
                    evidencePolicy
                      .terms(term)
                      .some((word) => evidencePolicy.terms(JSON.stringify(beat)).includes(word))
                )
                .slice(-3)
            }
          : {}),
        sources: records
          .filter(
            (record) =>
              record.sourceType === 'story_state' &&
              (!term ||
                evidencePolicy
                  .terms(term)
                  .some((word) => evidencePolicy.terms(record.text).includes(word)))
          )
          .slice(0, 5)
          .map((record) => ({ ...record, text: undefined })),
        coverage: evidence.summaries.coverage,
        partial: true,
        note: 'Verified checkpoint at the selected chapter boundary. This overview is partial; expand its source records for details.'
      }
    }
    if (args.fileId && !files.some((file) => file.id === args.fileId))
      return { unavailable: 'Requested chapter is outside the permitted story range.' }
    const identityQuery = [query, ...(plan.originalPassageRequired ? plan.topics : [])].join(' ')
    const identities = plan.originalPassageRequired
      ? evidencePolicy.entityLabels(identityQuery, evidence?.state?.masterFile)
      : []
    query = evidencePolicy.expandAliases(
      identityQuery || plan.topics.join(' '),
      evidence?.state?.masterFile
    )
    const anchors = plan.originalPassageRequired
      ? [...new Set([...evidencePolicy.terms(query), ...plan.topics])]
      : []
    const derivedMatches = rawOnly
      ? []
      : rankManuscriptRecords(
          records,
          query,
          3,
          semanticFor(project, records, scope.queryVector, scope.embeddingModel),
          order,
          anchors,
          identities
        )
    const rawRecords = []
    let searchedChapters = 0
    let unavailableChapters = 0
    const summaries = evidence?.summaries
    const rawFiles =
      !allowed.manuscript || (args.tier === 'summary' && !plan.originalPassageRequired)
        ? []
        : files.filter((file, index) =>
            args.fileId
              ? file.id === args.fileId
              : plan.originalPassageRequired ||
                rawOnly ||
                !derivedMatches.length ||
                !summaries?.all_chapters.some(
                  (chapter) => chapter.chapter_index === index && !chapter.stale
                )
          )
    for (let offset = 0; offset < rawFiles.length; offset += 4) {
      const batch = await Promise.all(
        rawFiles.slice(offset, offset + 4).map(async (file) => {
          const result = await readCurrent(file)
          if (!result.success) {
            unavailableChapters++
            return []
          }
          searchedChapters++
          const text = extractPlainText(result.content).trim()
          const revision = chapterSourceHash(result.content)
          const chapter = files.indexOf(file) + 1
          const chunks = []
          for (let start = 0; start < text.length; start += 1400)
            chunks.push({
              id: `manuscript:${file.id}:${start}`,
              title: file.name,
              ...reference('manuscript', 'manuscript:' + file.id, revision, {
                projectId,
                fileId: file.id,
                chapterId: file.id,
                chapter,
                chapterRange: { start: chapter, end: chapter },
                coordinateSpace: 'manuscript_characters',
                basisVerified: true
              }),
              text: text.slice(start, start + 1800),
              start,
              totalCharacters: text.length
            })
          return chunks
        })
      )
      rawRecords.push(...batch.flat())
    }
    const rawMatches = rankManuscriptRecords(
      rawRecords,
      query,
      3,
      semanticFor(project, rawRecords, scope.queryVector, scope.embeddingModel),
      order,
      anchors,
      identities
    )
    return {
      ...(plan.originalPassageRequired ? { evidencePlan: plan } : {}),
      coverage: {
        permittedChapters: files.length,
        searchedChapters,
        rawChaptersSearched: searchedChapters,
        unavailableChapters,
        freshnessChaptersChecked: evidence?.summaries.coverage.freshnessChaptersChecked || 0,
        summariesSearched: records.filter((record) => record.sourceType === 'chapter_summary')
          .length,
        arcsSearched: records.filter((record) => record.sourceType === 'arc_summary').length,
        stateRecordsSearched: records.filter((record) => record.sourceType === 'story_state')
          .length,
        stateUnavailable: evidence?.stateUnavailable || derivedError,
        ...(summaries ? { derivedCoverage: summaries.coverage } : {}),
        rawSearchComplete: allowed.manuscript && searchedChapters === files.length
      },
      matches: (derivedMatches.length && rawMatches.length
        ? plan.originalPassageRequired
          ? rawMatches
          : [rawMatches[0], ...derivedMatches.slice(0, 2)]
        : [...derivedMatches, ...rawMatches].slice(0, 3)
      ).map((record) => {
        const preview = excerpt(record.text, query, 700)
        const start = (record.start || 0) + preview.start
        return {
          ...record,
          text: preview.text,
          start,
          truncated: preview.truncated,
          totalCharacters: record.totalCharacters || record.text.length,
          expansion:
            record.sourceType === 'manuscript'
              ? {
                  tool: 'read_manuscript_passage',
                  arguments: { fileId: record.fileId, sourceRevision: record.sourceRevision, start }
                }
              : { ...record.expansion, arguments: { ...record.expansion.arguments, start } }
        }
      }),
      sourceTier: derivedMatches.length
        ? rawMatches.length
          ? 'mixed'
          : 'summary_and_state'
        : 'raw_manuscript',
      note: 'Retrieved from fresh chapter summaries and verified story state where available. Partial passages are separate evidence. Follow each expansion reference; summary/state offsets are not manuscript offsets. Request tier: raw and fileId to verify prose even after a summary match. Unavailable chapters were not searched; no match does not prove absence or complete rule compatibility.'
    }
  }
  return { unavailable: 'Unknown context tool.' }
}

export async function searchDocuments({ project, tree, sessions, readFile }) {
  const records = [
    ...readProjectMemory(project).entries.filter(
      (e) => !['superseded', 'rejected'].includes(e.status)
    ),
    ...chatRecords(sessions)
  ]
  const cache = searchPreparation(project)
  const files = getOrderedManuscriptFiles(tree)
  for (let offset = 0; offset < files.length; offset += 4) {
    const batch = await Promise.all(
      files.slice(offset, offset + 4).map(async (file) => {
        return cache.chunks(file, readFile, (content) => {
          const text = extractPlainText(content).trim()
          const chunks = []
          for (let start = 0; start < text.length; start += 1400)
            chunks.push({
              id: `manuscript:${file.id}:${start}`,
              title: file.name,
              text: text.slice(start, start + 1800)
            })
          return chunks
        })
      })
    )
    records.push(...batch.flat())
  }
  cache.prune()
  return records
}

export async function writingStyleContext({
  project,
  tree,
  readFile,
  chapterIndex = null,
  writing = false,
  scope = {}
}) {
  const allowed = sourcePolicy.permissions(scope)
  if (!allowed.summaries)
    return {
      guidance: '',
      examples: [],
      unavailable: 'Manuscript style context is disabled.',
      boundaryScoped: true
    }
  const ordered = getOrderedManuscriptFiles(tree)
  const permitted = ordered.filter((_, index) => chapterIndex === null || index <= chapterIndex)
  const record = readProjectMemory(project)
  const style = record.style
  let valid = !!style && Array.isArray(style.sources) && style.sources.length > 0
  for (const source of style?.sources || []) {
    const file = permitted.find((file) => file.id === source.fileId)
    if (!file) {
      valid = false
      break
    }
    const result = await readFile(file)
    if (!result.success || chapterSourceHash(result.content) !== source.revision) {
      valid = false
      break
    }
  }
  const preferences = record.entries
    .filter(
      (e) =>
        e.kind === 'style' &&
        e.status === 'approved' &&
        (allowed.projectMemory || e.source?.type === 'author')
    )
    .slice(-3)
  const guidance = [
    ...preferences.map((e) => e.text),
    valid
      ? writing
        ? (style.guidance || '').slice(0, 1400)
        : (style.planning || '').slice(0, 750)
      : ''
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, writing ? 3000 : 1500)
  if (!writing) return { guidance, stale: !!style && !valid, examples: [], boundaryScoped: true }
  const files = permitted.slice(-2)
  const examples = []
  for (const file of files) {
    const result = await readFile(file)
    if (!result.success) continue
    const text = extractPlainText(result.content).trim()
    examples.push({
      fileId: file.id,
      title: file.name,
      sourceRevision: chapterSourceHash(result.content),
      opening: text.slice(0, 450),
      ending: text.slice(-900)
    })
  }
  return { guidance, stale: !!style && !valid, examples, boundaryScoped: true }
}
