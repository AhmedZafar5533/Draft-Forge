import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { resolveWithin } from './projectPaths.js'
import { extractPlainText } from '../../renderer/src/utils/textUtils.js'
import rulePolicy from '../../shared/storyRules.cjs'
import sources from '../../shared/contextSources.cjs'
import { serializeManuscript } from '../../shared/manuscriptContent.js'
import policies from '../../shared/aiPolicies.cjs'

export function analysisBasis(registry, canonRevision, index, currentPolicies = policies) {
  return {
    canonRevision,
    ruleBasis: registry?.enabled ? rulePolicy.basis(registry, index) : null,
    rulesEnabled: registry?.enabled === true,
    policyVersion: rulePolicy.VERSION,
    extractionVersion: rulePolicy.EXTRACTION_VERSION,
    textVersion: rulePolicy.TEXT_VERSION,
    aiPolicies: currentPolicies
  }
}

export function chapterSourceHash(content) {
  return createHash('sha256').update(extractPlainText(content).trim()).digest('hex')
}
// This synchronous fence closes the gap between asynchronous canonical/canon
// checks and publication. Include both DOCX and its editor cache: either can
// become the canonical source depending on freshness.
export function manuscriptStorageBasis(project, chapters) {
  return createHash('sha256')
    .update(
      JSON.stringify(
        chapters.map((file) => {
          const paths = [
            file.filePath,
            ...(file.filePath?.endsWith('.docx') ? [file.filePath.slice(0, -5) + '.json'] : [])
          ]
          return [
            file.id,
            file.name,
            paths.map((relative) => {
              const location = resolveWithin(project, relative)
              if (!fs.existsSync(location)) return [relative, null]
              return [
                relative,
                fs.statSync(location).mtimeMs,
                createHash('sha256').update(fs.readFileSync(location)).digest('hex')
              ]
            })
          ]
        })
      )
    )
    .digest('hex')
}

export async function inspectStoryContext(
  summaries,
  chapters,
  readChapter,
  { expectedBasis } = {}
) {
  summaries ||= {}
  const seenIndices = new Set()
  const invalidRecords = (summaries.all_chapters || []).filter((chapter) => {
    const invalid =
      !Number.isSafeInteger(chapter.chapter_index) ||
      chapter.chapter_index < 0 ||
      seenIndices.has(chapter.chapter_index)
    seenIndices.add(chapter.chapter_index)
    return invalid
  })
  const stored = new Map(
    (summaries.all_chapters || []).map((chapter) => [chapter.chapter_index, chapter])
  )
  const checked = []
  for (let offset = 0; offset < chapters.length; offset += 4) {
    checked.push(
      ...(await Promise.all(
        chapters.slice(offset, offset + 4).map(async (file, batchIndex) => {
          const index = offset + batchIndex
          const summary = stored.get(index)
          if (!summary) return { index, missing: true }
          try {
            const result = await readChapter(file)
            if (!result.success) throw new Error(result.error || 'Unreadable chapter')
            const hash = chapterSourceHash(result.content)
            const identityMatches = summary.chapter_id
              ? summary.chapter_id === file.id
              : summary.chapter_name === file.name
            const expected = expectedBasis?.(index)
            return {
              index,
              stale:
                summary.stale === true ||
                !identityMatches ||
                !summary.source_hash ||
                summary.source_hash !== hash ||
                (expectedBasis &&
                  (!expected ||
                    serializeManuscript(summary.analysis_basis) !== serializeManuscript(expected))),
              sourceHash: hash,
              fileId: file.id
            }
          } catch {
            return { index, stale: true, unreadable: true }
          }
        })
      ))
    )
  }
  const firstInvalid = invalidRecords.length
    ? 0
    : (checked.find((chapter) => chapter.stale || chapter.missing)?.index ?? null)
  const all_chapters = (summaries.all_chapters || []).map((chapter) => ({
    ...chapter,
    stale:
      chapter.stale === true ||
      !Number.isSafeInteger(chapter.chapter_index) ||
      chapter.chapter_index < 0 ||
      chapter.chapter_index >= chapters.length ||
      (firstInvalid !== null && chapter.chapter_index >= firstInvalid)
  }))
  const consolidated_arcs = (summaries.consolidated_arcs || []).map((arc) => ({
    ...arc,
    stale:
      arc.stale === true ||
      !sources.validArc(arc, chapters.length - 1) ||
      (firstInvalid !== null && arc.end_chapter > firstInvalid)
  }))
  const lastCovered = Math.max(
    0,
    ...consolidated_arcs.filter((arc) => !arc.stale).map((arc) => arc.end_chapter)
  )
  const recent_chapters = all_chapters.filter(
    (chapter) => !chapter.stale && chapter.chapter_index + 1 > lastCovered
  )
  const ready = all_chapters.filter((chapter) => !chapter.stale).length
  const missing = checked.filter((chapter) => chapter.missing).length
  return {
    ...summaries,
    all_chapters,
    consolidated_arcs,
    recent_chapters,
    coverage: {
      ...(all_chapters.some(
        (chapter) => !chapter.stale && chapter.summary_coverage?.synthesisStatus === 'fallback'
      )
        ? {
            firstSynthesisRetryIndex: all_chapters.find(
              (chapter) =>
                !chapter.stale && chapter.summary_coverage?.synthesisStatus === 'fallback'
            ).chapter_index
          }
        : {}),
      total: chapters.length,
      ready,
      missing,
      stale: all_chapters.filter(
        (chapter) =>
          chapter.stale && chapter.chapter_index >= 0 && chapter.chapter_index < chapters.length
      ).length,
      outsideRange: all_chapters.filter((chapter) => chapter.chapter_index >= chapters.length)
        .length,
      firstInvalidIndex: firstInvalid,
      unreadable: checked.filter((chapter) => chapter.unreadable).length,
      freshnessChaptersChecked: checked.filter((chapter) => !chapter.missing).length,
      basisVerified: !!expectedBasis,
      complete: ready === chapters.length && chapters.length > 0
    }
  }
}
