import {
  readRules,
  seedStageRules,
  commitRuleAnalysis,
  recoverRuleCommit
} from './storyRuleStore.js'
import { randomUUID } from 'node:crypto'
import { writeAtomicFile } from '../../shared/atomicFile.js'
import fs from 'node:fs'
import path from 'node:path'

export async function beginAnalysisJob(
  jobs,
  brain,
  project,
  startIndex = 0,
  { resumeKey = null, ruleRegistry = null, setupCount = 0, canonRevision = null } = {}
) {
  if (!Number.isInteger(startIndex) || startIndex < 0)
    throw new Error('Invalid analysis start chapter')

  // Prune any dead or abandoned jobs (> 5 minutes old or missing stage directory)
  for (const [jobId, job] of jobs.entries()) {
    if (job.project === project) {
      const isDead = !fs.existsSync(job.stage)
      const isStale = job.startedAt && Date.now() - job.startedAt > 5 * 60 * 1000
      if (isDead || isStale) {
        try {
          brain.close(job.stage)
        } catch {
          // Ignore close errors on dead or stale stage
        }
        try {
          fs.rmSync(job.stage, { recursive: true, force: true })
        } catch {
          // Ignore deletion errors on dead or stale stage
        }
        jobs.delete(jobId)
      }
    }
  }

  if ([...jobs.values()].some((job) => job.project === project))
    throw new Error('An analysis is already running for this project')
  recoverRuleCommit(project)
  const stage = fs.mkdtempSync(path.join(project, '.analysis-'))
  const id = path.basename(stage)
  jobs.set(id, {
    project,
    stage,
    resumeKey,
    ruleRevision: ruleRegistry?.revision,
    setupCount,
    canonRevision,
    startedAt: Date.now()
  })
  try {
    const progress = path.join(project, '.context-build-progress')
    let resumed = false
    if (resumeKey && fs.existsSync(progress) && !fs.lstatSync(progress).isSymbolicLink()) {
      try {
        const metadata = JSON.parse(fs.readFileSync(path.join(progress, 'resume.json'), 'utf8'))
        if (
          metadata.version === 1 &&
          metadata.key === resumeKey &&
          Number.isInteger(metadata.nextIndex) &&
          metadata.nextIndex > 0
        ) {
          fs.cpSync(path.join(progress, '.consistency'), path.join(stage, '.consistency'), {
            recursive: true
          })
          if (
            ruleRegistry &&
            metadata.ruleRevision === ruleRegistry.revision &&
            metadata.canonRevision === canonRevision &&
            fs.existsSync(path.join(progress, '.ai/story-rules.json'))
          ) {
            seedStageRules(stage, readRules(progress))
          } else if (ruleRegistry) throw new Error('Saved rule basis changed')
          startIndex = metadata.nextIndex
          resumed = true
        }
      } catch {
        // Discard a partially copied cache before falling back to committed state.
        fs.rmSync(path.join(stage, '.consistency'), { recursive: true, force: true })
      }
    }
    if (!resumed && startIndex > 0 && fs.existsSync(path.join(project, '.consistency')))
      fs.cpSync(path.join(project, '.consistency'), path.join(stage, '.consistency'), {
        recursive: true
      })
    const replayFrom = await brain.rewind(stage, startIndex)
    if (ruleRegistry && !resumed)
      seedStageRules(
        stage,
        setupCount
          ? {
              ...ruleRegistry,
              openingSources: Object.entries(ruleRegistry.sources)
                .filter(([, source]) => source.index < setupCount)
                .map(([chapterId, source]) => ({ chapterId, ...source })),
              openingCount: setupCount
            }
          : ruleRegistry
      )
    return {
      id,
      path: stage,
      startIndex: replayFrom,
      resumed,
      manifestId: ruleRegistry?.projectId,
      setupCount,
      canonRevision
    }
  } catch (error) {
    jobs.delete(id)
    brain.close(stage)
    fs.rmSync(stage, { recursive: true, force: true })
    throw error
  }
}

export async function finishAnalysisJob(
  jobs,
  brain,
  jobId,
  commit,
  verifyProject,
  pruneBackups,
  { keepProgress = false } = {}
) {
  const job = jobs.get(jobId)
  if (!job) throw new Error('Unknown analysis job')
  let nextIndex = 0
  try {
    if (!commit && keepProgress && job.resumeKey) {
      const summaries = await brain.getChapterSummaries(job.stage)
      const complete = new Set(
        summaries.all_chapters
          .filter((chapter) => chapter.source_hash)
          .map((chapter) => chapter.chapter_index)
      )
      while (complete.has(nextIndex)) nextIndex++
    }
    brain.close(job.stage)
    if (commit) {
      verifyProject(job.project)
      brain.close(job.project)
      if (job.ruleRevision != null) {
        try {
          commitRuleAnalysis(job.project, job.stage, job.ruleRevision)
        } catch (error) {
          recoverRuleCommit(job.project)
          throw error
        }
      } else {
        const current = path.join(job.project, '.consistency')
        const previous = path.join(job.project, `.consistency-backup-${Date.now()}`)
        if (fs.existsSync(current)) fs.renameSync(current, previous)
        try {
          fs.renameSync(path.join(job.stage, '.consistency'), current)
        } catch (error) {
          if (fs.existsSync(previous)) fs.renameSync(previous, current)
          throw error
        }
      }
      try {
        pruneBackups(job.project, { dryRun: false })
      } catch (error) {
        console.warn('[Analysis retention]', error.message)
      }
    }
    const progress = path.join(job.project, '.context-build-progress')
    if (nextIndex > 0) {
      writeAtomicFile(
        path.join(job.stage, 'resume.json'),
        JSON.stringify({
          version: 1,
          key: job.resumeKey,
          nextIndex,
          ruleRevision: job.ruleRevision,
          canonRevision: job.canonRevision
        })
      )
      const previous = path.join(job.project, '.analysis-progress-backup-' + randomUUID())
      const hadProgress = fs.existsSync(progress)
      if (hadProgress) {
        if (fs.lstatSync(progress).isSymbolicLink())
          throw new Error('Unsafe build progress directory')
        fs.renameSync(progress, previous)
      }
      try {
        fs.renameSync(job.stage, progress)
      } catch (error) {
        if (hadProgress) fs.renameSync(previous, progress)
        throw error
      }
      if (hadProgress) {
        try {
          fs.rmSync(previous, { recursive: true, force: true })
        } catch (error) {
          console.warn('[Build progress cleanup]', error.message)
        }
      }
    } else if (
      commit &&
      job.resumeKey &&
      fs.existsSync(progress) &&
      !fs.lstatSync(progress).isSymbolicLink()
    ) {
      try {
        fs.rmSync(progress, { recursive: true, force: true })
      } catch (error) {
        console.warn('[Build progress cleanup]', error.message)
      }
    }
    return { success: true, resumeAvailable: nextIndex > 0, completedChapters: nextIndex }
  } finally {
    jobs.delete(jobId)
    fs.rmSync(job.stage, { recursive: true, force: true })
  }
}
