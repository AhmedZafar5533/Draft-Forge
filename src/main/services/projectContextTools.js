import rulePolicy from '../../shared/storyRules.cjs'
import { readRules, refreshRuleSources } from './storyRuleStore.js'
import { extractPlainText, getOrderedManuscriptFiles } from '../../renderer/src/utils/textUtils.js'
import { rankRecords, excerpt } from '../../shared/aiContext.js'
import { readProjectMemory, searchChats, chatRecords } from './projectMemory.js'
import { semanticFor } from './semanticIndex.js'
import { inspectStoryContext, chapterSourceHash } from './storyContextStatus.js'

// File IDs are resolved from the active manifest, never interpreted as paths.
export async function executeContextTool({
  project,
  tree,
  sessions,
  readFile,
  brain,
  tool,
  scope = {},
  authorPreferences = []
}) {
  const args = tool.arguments || {}
  const query = typeof args.query === 'string' ? args.query.slice(0, 1000) : ''
  const maxChapter = Number.isInteger(scope.chapterIndex) ? scope.chapterIndex : Infinity
  const files = getOrderedManuscriptFiles(tree).filter((_, index) => index <= maxChapter)
  if (tool.name === 'search_project_memory') {
    if (!scope.useCrossChatMemory) return { unavailable: 'Cross-chat memory is disabled.' }
    const records = [...authorPreferences, ...readProjectMemory(project).entries].filter(
      (e) => !['rejected', 'superseded'].includes(e.status)
    )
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
      const start = Math.max(
        0,
        Math.min(Number.isInteger(args.start) ? args.start : 0, text.length)
      )
      const passage = text.slice(start, start + 2200)
      return {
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
    return {
      outlines: selected.slice(0, 1),
      note: 'Approved outline is a future plan, not manuscript history.'
    }
  }
  if (tool.name === 'search_story_rules') {
    if (scope.useStoryFacts === false) return { unavailable: 'Story facts are disabled.' }
    const registry = readRules(project)
    if (!registry.enabled) return { matches: [], note: 'Dynamic story rules are not enabled.' }
    const sources = []
    for (const [index, file] of getOrderedManuscriptFiles(tree).entries()) {
      const result = await readFile(file)
      if (result.success) sources.push({ id: file.id, index, hash: chapterSourceHash(result.content) })
    }
    const current = refreshRuleSources(project, sources)
    const accepted = rulePolicy.activeRules(current, maxChapter).map(rule => ({ ...rule, text: [rule.statement, rule.scope, rule.conditions].join(' '), title: rule.statement }))
    const selected = args.id ? accepted.filter(r => r.id === args.id) : query ? rankRecords(accepted, query, 3) : accepted.slice(0, 3)
    return { matches: selected.map(rule => ({ id: rule.id, text: rule.statement, scope: rule.scope,
      conditions: rule.conditions, origin: rule.origin, sourceRevision: rule.version, source: 'accepted story rule',
      explanations: rule.explanations.map(e => e.statement),
      ...(args.id ? { evidence: rule.evidence } : {}) })),
      count: accepted.length, partial: selected.length < accepted.length,
      note: 'Accepted project constraints; author-approved and automatically accepted origins are distinct. A world rule does not establish when a character learned it.' }
  }
  if (!scope.useNarrativeSummaries && tool.name !== 'get_story_state')
    return { unavailable: 'Manuscript retrieval is disabled.' }
  if (tool.name === 'read_manuscript_passage') {
    const file = files.find((f) => f.id === args.fileId)
    if (!file) return { unavailable: 'Chapter not found within the permitted story range.' }
    const result = await readFile(file)
    if (!result.success) return { unavailable: result.error || 'Chapter could not be read.' }
    const text = extractPlainText(result.content).trim()
    const start = Math.max(0, Math.min(Number.isInteger(args.start) ? args.start : 0, text.length))
    const length = scope.workflowStage === 'write' ? 3500 : 2200
    return {
      fileId: file.id,
      chapter: files.indexOf(file) + 1,
      title: file.name,
      sourceRevision: chapterSourceHash(result.content),
      text: text.slice(start, start + length),
      start,
      nextStart: start + length < text.length ? start + length : null,
      totalCharacters: text.length
    }
  }
  if (tool.name === 'search_manuscript') {
    const records = []
    let searchedChapters = 0
    for (let offset = 0; offset < files.length; offset += 4) {
      const batch = await Promise.all(
        files.slice(offset, offset + 4).map(async (file, batchIndex) => {
          const result = await readFile(file)
          if (!result.success) return []
          searchedChapters++
          const text = extractPlainText(result.content).trim()
          const revision = chapterSourceHash(result.content)
          const chunks = []
          for (let start = 0; start < text.length; start += 1400)
            chunks.push({
              id: `manuscript:${file.id}:${start}`,
              fileId: file.id,
              title: file.name,
              chapter: offset + batchIndex + 1,
              text: text.slice(start, start + 1800),
              start,
              sourceRevision: revision
            })
          return chunks
        })
      )
      records.push(...batch.flat())
    }
    return {
      coverage: {
        permittedChapters: files.length,
        searchedChapters,
        unavailableChapters: files.length - searchedChapters
      },
      matches: rankRecords(
        records,
        query,
        3,
        semanticFor(project, records, scope.queryVector, scope.embeddingModel)
      ).map((record) => {
        const preview = excerpt(record.text, query, 700)
        return {
          fileId: record.fileId,
          title: record.title,
          chapter: record.chapter,
          sourceRevision: record.sourceRevision,
          text: preview.text,
          start: record.start + preview.start,
          truncated: true
        }
      }),
      note: 'Partial passages. Read neighboring text when needed; no match does not prove an event never happened. Unavailable chapters were not searched; retrieved passages do not prove rule compatibility.'
    }
  }
  if (tool.name === 'get_story_state') {
    if (!scope.useStoryFacts) return { unavailable: 'Story facts are disabled.' }
    const requested = Number.isInteger(args.chapterIndex) ? args.chapterIndex : maxChapter
    if (requested < 0 || requested > maxChapter)
      return { unavailable: 'Requested state is outside the permitted story range.' }
    const summaries = await inspectStoryContext(
      await brain.getChapterSummaries(project),
      getOrderedManuscriptFiles(tree),
      readFile
    )
    if (
      summaries.coverage.firstInvalidIndex !== null &&
      summaries.coverage.firstInvalidIndex <= requested
    )
      return {
        unavailable:
          'Story state needs refreshing after manuscript changes. Search current passages instead.'
      }
    const state = await brain.getState(project, Number.isFinite(requested) ? requested : null)
    const names = typeof args.entity === 'string' ? args.entity.toLowerCase() : ''
    const characters = Object.fromEntries(
      Object.entries(state.masterFile?.characters || {})
        .filter(
          ([name, entity]) =>
            !names ||
            name.toLowerCase().includes(names) ||
            (entity.aliases || []).some((a) => a.toLowerCase().includes(names))
        )
        .slice(0, names ? 3 : 2)
    )
    return {
      chapterIndex: Number.isFinite(requested) ? requested : null,
      characters,
      plot: {
        active_plot_threads: (state.masterFile?.plot_architecture?.active_plot_threads || []).slice(
          0,
          3
        )
      },
      partial: true,
      note: 'State at the selected story boundary; future character knowledge must not be assumed.'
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
  const files = getOrderedManuscriptFiles(tree)
  for (let offset = 0; offset < files.length; offset += 4) {
    const batch = await Promise.all(
      files.slice(offset, offset + 4).map(async (file) => {
        const result = await readFile(file)
        if (!result.success) return []
        const text = extractPlainText(result.content).trim()
        const chunks = []
        for (let start = 0; start < text.length; start += 1400)
          chunks.push({
            id: `manuscript:${file.id}:${start}`,
            title: file.name,
            text: text.slice(start, start + 1800)
          })
        return chunks
      })
    )
    records.push(...batch.flat())
  }
  return records
}

export async function writingStyleContext({
  project,
  tree,
  readFile,
  chapterIndex = null,
  writing = false
}) {
  const record = readProjectMemory(project)
  const style = record.style
  let valid = !!style
  for (const source of style?.sources || []) {
    const file = tree[source.fileId]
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
    .filter((e) => e.kind === 'style' && e.status === 'approved')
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
  if (!writing) return { guidance, stale: !!style && !valid, examples: [] }
  const files = getOrderedManuscriptFiles(tree)
    .filter((_, index) => chapterIndex === null || index <= chapterIndex)
    .slice(-2)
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
  return { guidance, stale: !!style && !valid, examples }
}
