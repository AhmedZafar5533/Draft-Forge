'use strict'
// Shared by the trusted desktop writer and the server. Model assessments are
// evidence for this policy; they cannot grant author approval.
const { createHash } = require('node:crypto')
const VERSION = 'story-rules-v2'
const TEXT_VERSION = 'plain-text-v1'
const EXTRACTION_VERSION = 'chapter-extraction-v4'
const MAX_CANDIDATES = 80
const hash = (value) =>
  createHash('sha256')
    .update(typeof value === 'string' ? value : JSON.stringify(value))
    .digest('hex')
const text = (value, limit = 4000) =>
  typeof value === 'string' ? value.trim().slice(0, limit) : ''
const fingerprint = (p) =>
  hash([
    p.statement.toLowerCase().replace(/\s+/g, ' '),
    p.scope,
    p.conditions,
    p.operation,
    p.targetId || '',
    p.appliesFrom || 0,
    p.appliesUntil ?? null
  ])
function emptyRegistry(projectId = '') {
  return {
    version: 1,
    policyVersion: VERSION,
    projectId,
    revision: 0,
    enabled: false,
    automatic: true,
    shadow: false,
    setupComplete: false,
    rules: [],
    proposals: [],
    history: [],
    sources: {},
    coverage: {},
    operations: [],
    canonRevision: null,
    canonRules: []
  }
}
function validateRegistry(r) {
  if (
    !r ||
    r.version !== 1 ||
    !Number.isSafeInteger(r.revision) ||
    r.revision < 0 ||
    !['rules', 'proposals', 'history', 'operations', 'canonRules'].every((k) =>
      Array.isArray(r[k])
    ) ||
    !r.sources ||
    typeof r.sources !== 'object' ||
    !r.coverage ||
    typeof r.coverage !== 'object'
  )
    throw new Error('Story rules are unreadable; the original file was preserved')
  if (
    typeof r.projectId !== 'string' ||
    typeof r.enabled !== 'boolean' ||
    typeof r.setupComplete !== 'boolean' ||
    typeof r.automatic !== 'boolean' ||
    (r.canonRevision !== null && (!Number.isSafeInteger(r.canonRevision) || r.canonRevision < 0)) ||
    Array.isArray(r.sources) ||
    Array.isArray(r.coverage)
  )
    throw new Error('Invalid story rule registry')
  const ids = new Set()
  for (const rule of r.rules) {
    if (
      !rule ||
      typeof rule.id !== 'string' ||
      ids.has(rule.id) ||
      !text(rule.statement) ||
      !Number.isSafeInteger(rule.version) ||
      rule.version < 1 ||
      !['active', 'suspended', 'superseded'].includes(rule.status) ||
      !['auto_accepted', 'author_approved'].includes(rule.origin) ||
      !Array.isArray(rule.evidence) ||
      !Array.isArray(rule.explanations)
    )
      throw new Error('Invalid stored story rule')
    ids.add(rule.id)
  }
  ids.clear()
  for (const proposal of r.proposals) {
    if (
      !proposal ||
      typeof proposal.id !== 'string' ||
      ids.has(proposal.id) ||
      !text(proposal.statement) ||
      typeof proposal.fingerprint !== 'string' ||
      !Array.isArray(proposal.evidence) ||
      !['pending', 'approved', 'rejected', 'deferred', 'invalid', 'unevaluated'].includes(
        proposal.status
      )
    )
      throw new Error('Invalid stored rule proposal')
    ids.add(proposal.id)
  }
  for (const evidence of [
    ...r.rules.flatMap((rule) => [
      ...rule.evidence,
      ...rule.explanations.flatMap((e) => e.evidence || [])
    ]),
    ...r.proposals.flatMap((p) => p.evidence)
  ]) {
    if (
      !evidence ||
      typeof evidence.chapterId !== 'string' ||
      typeof evidence.sourceHash !== 'string' ||
      typeof evidence.quote !== 'string' ||
      !Number.isSafeInteger(evidence.start) ||
      evidence.start < 0 ||
      evidence.end !== evidence.start + evidence.quote.length
    )
      throw new Error('Invalid stored rule evidence')
  }
  return r
}
function validateEvidence(raw, source) {
  if (!raw || !source || typeof source.text !== 'string') return null
  const quote = typeof raw.quote === 'string' ? raw.quote : ''
  if (quote.trim().length < 4 || quote.length > 2000) return null
  let start = raw.start
  if (!Number.isInteger(start) || source.text.slice(start, start + quote.length) !== quote) {
    start = source.text.indexOf(quote)
    if (start < 0 || source.text.indexOf(quote, start + 1) >= 0) return null
  }
  if (start < 0 || start + quote.length > source.text.length) return null
  return {
    chapterId: source.chapterId,
    chapterIndex: source.chapterIndex,
    sourceHash: source.sourceHash,
    quote,
    start,
    end: start + quote.length,
    kind: ['narration', 'demonstration', 'dialogue', 'rumor', 'unknown'].includes(raw.kind)
      ? raw.kind
      : 'unknown',
    speaker: text(raw.speaker, 120),
    normalizationVersion: TEXT_VERSION,
    group: text(raw.group, 240).startsWith(`${source.chapterId}:`)
      ? text(raw.group, 240)
      : `${source.chapterId}:${text(raw.group, 120) || start}`
  }
}
function candidate(raw, source) {
  if (!raw || typeof raw !== 'object') return null
  const statement = text(raw.statement)
  if (!statement) return null
  const p = {
    statement,
    scope: text(raw.scope, 600) || 'unspecified',
    conditions: text(raw.conditions, 1000),
    category: text(raw.category, 80).toLowerCase() || 'world',
    subjects: Array.isArray(raw.subjects)
      ? raw.subjects
          .map((s) => text(s, 120))
          .filter(Boolean)
          .slice(0, 30)
      : [],
    operation: ['add', 'explain', 'replace', 'exception'].includes(raw.operation)
      ? raw.operation
      : 'add',
    appliesFrom: Number.isInteger(raw.appliesFrom) && raw.appliesFrom >= 0 ? raw.appliesFrom : 0,
    appliesUntil:
      Number.isInteger(raw.appliesUntil) && raw.appliesUntil >= 0 ? raw.appliesUntil : null,
    targetId: text(raw.targetId, 100),
    targetVersion: Number.isInteger(raw.targetVersion) ? raw.targetVersion : null,
    rationale: text(raw.rationale, 1200),
    evidence: (Array.isArray(raw.evidence) ? raw.evidence : [])
      .map((e) => validateEvidence(e, source))
      .filter(Boolean)
  }
  p.fingerprint = fingerprint(p)
  p.id = `proposal-${p.fingerprint.slice(0, 24)}`
  return p
}
function evidenceKey(e) {
  return hash([e.chapterId, e.sourceHash, e.start, e.end])
}
function uniqueEvidence(entries) {
  return [...new Map(entries.map((e) => [evidenceKey(e), e])).values()]
}
function currentEvidence(e, sources) {
  return sources[e.chapterId]?.hash === e.sourceHash
}
function establishingEvidence(record) {
  return (
    record.establishingEvidence ||
    record.evidence.filter((e) => e.chapterIndex <= (record.introducedAt ?? Infinity))
  )
}
function introducedAt(record, sources) {
  const evidence = establishingEvidence(record)
  return evidence.length
    ? Math.max(...evidence.map((e) => sources[e.chapterId]?.index ?? e.chapterIndex))
    : record.introducedAt || 0
}
function activeRules(r, chapterIndex = Infinity) {
  return r.rules
    .filter(
      (rule) =>
        rule.status === 'active' &&
        (rule.origin === 'author_approved' ||
          ((rule.policyVersion || r.policyVersion) === VERSION &&
            rule.canonRevision === r.canonRevision &&
            establishingEvidence(rule).length > 0 &&
            establishingEvidence(rule).every((e) => currentEvidence(e, r.sources)))) &&
        (rule.global === true || introducedAt(rule, r.sources) <= chapterIndex) &&
        (chapterIndex === Infinity ||
          ((rule.appliesFrom || 0) <= chapterIndex &&
            (rule.appliesUntil == null || chapterIndex <= rule.appliesUntil)))
    )
    .map((rule) => ({
      ...rule,
      explanations: (rule.explanations || []).filter(
        (e) =>
          introducedAt(e, r.sources) <= chapterIndex &&
          (e.origin === 'author_approved' ||
            ((e.policyVersion || r.policyVersion) === VERSION &&
              e.canonRevision === r.canonRevision &&
              establishingEvidence(e).every((ev) => currentEvidence(ev, r.sources))))
      )
    }))
}
function projection(r, chapterIndex = Infinity) {
  return Object.fromEntries(
    activeRules(r, chapterIndex).map((rule) => [
      rule.id,
      {
        name: rule.statement,
        rule: rule.statement,
        limitation: rule.conditions,
        scope: rule.scope,
        origin: rule.origin,
        ruleId: rule.id,
        version: rule.version,
        explanations: rule.explanations.map((e) => e.statement)
      }
    ])
  )
}
function basis(r, chapterIndex = Infinity) {
  return hash([
    VERSION,
    r.setupComplete,
    r.automatic,
    !!r.shadow,
    r.canonRevision,
    activeRules(r, chapterIndex).map((x) => [
      x.id,
      x.version,
      x.statement,
      x.scope,
      x.conditions,
      x.explanations
    ]),
    r.proposals
      .filter((p) => ['rejected', 'deferred'].includes(p.status))
      .map((p) => [p.fingerprint, p.status])
  ])
}
function record(r, entry) {
  r.history.push({
    ...entry,
    operationId: hash([r.projectId, r.revision, r.history.length, entry]),
    at: new Date().toISOString()
  })
}
function supportedEvidence(p, assessment) {
  return (
    assessment.evidenceSufficient === true &&
    assessment.reliable === true &&
    assessment.scopeSupported === true &&
    (assessment.evidenceBasis === 'explicit'
      ? p.evidence.some((e) => e.kind === 'narration')
      : assessment.evidenceBasis === 'independent_demonstrations' &&
        new Set(p.evidence.filter((e) => e.kind === 'demonstration').map((e) => e.group)).size >=
          2 &&
        new Set(p.evidence.filter((e) => e.kind === 'demonstration').map((e) => e.quote)).size >= 2)
  )
}
function reportedChange(assessment = {}) {
  return (
    ['narrowing', 'broadening', 'weakening', 'exception', 'replacement'].includes(
      assessment.constraintChange
    ) ||
    /\b(?:this|candidate|explanation|proposal|change|wording|rule)\s+(?:explicitly\s+)?(?:narrows|broadens|weakens|adds\s+(?:a|an|the|new)\s+(?:condition|requirement|restriction))\b/i.test(
      assessment.reason || ''
    )
  )
}
function activate(r, p, origin, assessment = {}, ruleLookup = null) {
  const establishing =
    assessment.evidenceBasis === 'explicit'
      ? [...p.evidence]
          .filter((e) => e.kind === 'narration')
          .sort((a, b) => a.chapterIndex - b.chapterIndex)
          .slice(0, 1)
      : p.evidence
  const before = structuredClone(
    r.rules.find(
      (x) =>
        x.id === (p.operation === 'explain' ? p.targetId : `rule-${p.fingerprint.slice(0, 24)}`)
    ) || null
  )
  if (p.operation === 'explain') {
    const target = ruleLookup
      ? ruleLookup.get(p.targetId)
      : r.rules.find((x) => x.id === p.targetId && x.status === 'active')
    if (!target || target.status !== 'active' || target.version !== p.targetVersion)
      throw new Error('The rule changed. Review the current version.')
    target.explanations ||= []
    if (!target.explanations.some((e) => e.proposalId === p.id)) {
      target.explanations.push({
        statement: p.statement,
        proposalId: p.id,
        evidence: p.evidence,
        origin,
        policyVersion: VERSION,
        evaluation: p.evaluation,
        establishingEvidence: establishing,
        introducedAt: Math.max(0, ...establishing.map((e) => e.chapterIndex)),
        canonRevision: r.canonRevision
      })
      target.version++
    }
    p.ruleId = target.id
  } else {
    const id = `rule-${p.fingerprint.slice(0, 24)}`
    const previous = ruleLookup ? ruleLookup.get(id) : r.rules.find((x) => x.id === id)
    const rule = {
      id,
      statement: p.statement,
      scope: p.scope,
      conditions: p.conditions,
      category: p.category,
      subjects: p.subjects || [],
      version: (previous?.version || 0) + 1,
      status: 'active',
      origin,
      proposalId: p.id,
      policyVersion: VERSION,
      evaluation: p.evaluation,
      evidence: p.evidence,
      establishingEvidence: establishing,
      introducedAt: Math.max(0, ...establishing.map((e) => e.chapterIndex)),
      global: p.manual === true,
      appliesFrom: p.appliesFrom || 0,
      appliesUntil: p.appliesUntil ?? null,
      explanations: previous?.explanations || [],
      canonRevision: r.canonRevision
    }
    if (previous) Object.assign(previous, rule)
    else r.rules.push(rule)
    if (ruleLookup) ruleLookup.set(id, previous || rule)
    p.ruleId = id
  }
  p.status = 'approved'
  p.origin = origin
  record(r, {
    action: 'accept',
    actor: origin,
    proposalId: p.id,
    ruleId: p.ruleId,
    statement: p.statement,
    reason: assessment.reason || p.rationale,
    resolvedConflicts: assessment.resolvedConflicts || [],
    before,
    after: structuredClone(r.rules.find((x) => x.id === p.ruleId))
  })
}
function applyEvaluations(
  input,
  {
    candidates = [],
    assessments = [],
    source,
    canonRevision,
    canonRules = [],
    operationId,
    comparedBasis,
    complete = true,
    metadata = {}
  }
) {
  const r = structuredClone(validateRegistry(input))
  // One set of lookup maps for this revision's batch, updated as proposals and
  // rules are staged. Avoid scanning the durable history for every candidate.
  const proposalLookup = new Map(r.proposals.map((p) => [p.fingerprint, p]))
  const ruleLookup = new Map(r.rules.map((rule) => [rule.id, rule]))
  const assessmentLookup = new Map(assessments.map((a) => [a.id, a]))
  if (operationId && r.operations.includes(operationId)) return r
  if (comparedBasis !== basis(r, source?.chapterIndex ?? Infinity))
    throw new Error('Rules changed during analysis. Re-evaluate the chapter.')
  if (!Number.isInteger(canonRevision)) throw new Error('Approved canon could not be verified')
  if (r.canonRevision !== null && r.canonRevision !== canonRevision) r.coverage = {}
  r.canonRevision = canonRevision
  r.canonRules = canonRules
  if (source) r.sources[source.chapterId] = { hash: source.sourceHash, index: source.chapterIndex }
  const assessedRules = r.rules
    .filter((x) => x.status === 'active')
    .map((x) => ({ id: x.id, version: x.version }))
  const assessedCandidates = candidates
    .map((raw) => candidate(raw, source || { text: '' })?.id)
    .filter(Boolean)
  for (const raw of candidates) {
    const p = source
      ? candidate(raw, source)
      : raw.manual
        ? candidate(raw, { text: '', chapterId: '', sourceHash: '', chapterIndex: 0 })
        : null
    if (!p) continue
    if (raw.manual && !source) p.manual = true
    let stored = proposalLookup.get(p.fingerprint)
    const newEvidence = p.evidence.some(
      (e) =>
        !(stored?.evidence || []).some(
          (old) => old.chapterId === e.chapterId && old.quote === e.quote
        )
    )
    if (stored && !p.manual && ['rejected', 'deferred'].includes(stored.status) && !newEvidence)
      continue
    const freshAssessment = assessmentLookup.get(p.id)
    if (
      stored?.status === 'approved' &&
      !reportedChange(freshAssessment) &&
      freshAssessment?.relationship !== 'conflict' &&
      !freshAssessment?.conflicts?.length
    ) {
      const rule = ruleLookup.get(stored.ruleId)
      if (rule?.status === 'active') {
        if (stored.operation === 'explain') {
          const explanation = rule.explanations.find((e) => e.proposalId === stored.id)
          if (explanation) {
            explanation.evidence = uniqueEvidence([
              ...explanation.evidence.filter((e) => currentEvidence(e, r.sources)),
              ...p.evidence
            ])
            stored.evidence = uniqueEvidence([
              ...stored.evidence.filter((e) => currentEvidence(e, r.sources)),
              ...p.evidence
            ])
            if (explanation.origin === 'author_approved') continue
            if (
              complete &&
              freshAssessment?.complete &&
              freshAssessment.preservesConstraint === true &&
              freshAssessment.constraintChange === 'none' &&
              freshAssessment.relationship === 'explanation' &&
              supportedEvidence(stored, freshAssessment)
            ) {
              explanation.establishingEvidence =
                freshAssessment.evidenceBasis === 'explicit'
                  ? stored.evidence.filter((e) => e.kind === 'narration').slice(0, 1)
                  : stored.evidence
              explanation.canonRevision = canonRevision
              explanation.policyVersion = VERSION
              explanation.introducedAt = Math.max(
                0,
                ...explanation.establishingEvidence.map((e) => e.chapterIndex)
              )
              rule.version++
              record(r, {
                action: 'revalidate_explanation',
                actor: 'auto_accepted',
                ruleId: rule.id,
                proposalId: stored.id
              })
              continue
            }
            if (
              explanation.canonRevision === r.canonRevision &&
              establishingEvidence(explanation).every((e) => currentEvidence(e, r.sources))
            )
              continue
          }
        } else {
          // Updating a source quote cannot revive a rule without a fresh assessment.
          const wasActive = activeRules(r).some((x) => x.id === rule.id)
          if (wasActive) {
            rule.evidence = uniqueEvidence([...rule.evidence, ...p.evidence])
            stored.evidence = uniqueEvidence([...stored.evidence, ...p.evidence])
            continue
          }
        }
      }
    }
    const previousConflicts = stored?.conflicts || []
    const previousUnidentified = stored?.unidentifiedConflict === true
    const assessment = assessmentLookup.get(p.id) || {}
    const changesConstraint = reportedChange(assessment)
    const conflictIds = [
      ...new Set([
        ...previousConflicts,
        ...(['replace', 'exception'].includes(p.operation) && p.targetId ? [p.targetId] : []),
        ...(changesConstraint && (p.targetId || assessment.targetId)
          ? [p.targetId || assessment.targetId]
          : []),
        ...(Array.isArray(assessment.conflicts)
          ? assessment.conflicts.filter((x) => typeof x === 'string')
          : [])
      ])
    ]
    const merged = {
      ...p,
      evidence: uniqueEvidence([
        ...(stored?.evidence || []).filter((e) => currentEvidence(e, r.sources)),
        ...p.evidence
      ]),
      status: 'pending',
      conflicts: conflictIds,
      assessment,
      evaluatedCanonRevision: canonRevision,
      evaluatedBasis: comparedBasis,
      evaluation: { ...metadata, candidateHash: hash(p), canonRevision, comparedBasis, complete },
      assessedRules,
      assessedCandidates,
      reason: '',
      ...(p.manual ? { manual: true } : {})
    }
    if (stored) Object.assign(stored, merged)
    else {
      stored = merged
      r.proposals.push(stored)
      proposalLookup.set(p.fingerprint, stored)
    }
    if (!p.manual && !p.evidence.length) {
      stored.status = 'invalid'
      stored.reason = 'No verifiable manuscript evidence'
      continue
    }
    if (
      conflictIds.length ||
      previousUnidentified ||
      assessment.relationship === 'conflict' ||
      assessment.unidentifiedConflict === true ||
      changesConstraint
    ) {
      stored.unidentifiedConflict =
        previousUnidentified ||
        (changesConstraint && conflictIds.length === 0) ||
        (conflictIds.length === 0 && assessment.relationship === 'conflict') ||
        assessment.unidentifiedConflict === true
      stored.reason = conflictIds.length
        ? 'Conflicts with an existing rule or approved canon'
        : 'Possible conflict needs identification'
      const existing = r.rules.find(
        (rule) => rule.id === stored.ruleId || rule.proposalId === stored.id
      )
      if (existing?.origin === 'auto_accepted') existing.status = 'suspended'
      continue
    }
    if (!complete || !assessment.complete) {
      stored.reason = 'Comparison incomplete; retry analysis'
      stored.status = 'unevaluated'
      continue
    }
    if (!r.setupComplete) {
      stored.reason = 'Initial author review'
      continue
    }
    if (p.manual) {
      stored.reason = 'Author review'
      continue
    }
    const previousDecision = r.proposals.find(
      (other) => other.id === assessment.targetId && ['rejected', 'deferred'].includes(other.status)
    )
    if (
      assessment.relationship === 'duplicate' &&
      previousDecision &&
      assessment.preservesConstraint === true &&
      !p.evidence.some(
        (e) =>
          !previousDecision.evidence.some(
            (old) => old.chapterId === e.chapterId && old.quote === e.quote
          )
      )
    ) {
      stored.status = previousDecision.status
      stored.reason = 'Equivalent to a previous author decision'
      continue
    }
    const duplicate = ruleLookup.get(assessment.targetId)
    if (
      assessment.relationship === 'duplicate' &&
      duplicate?.status === 'active' &&
      assessment.preservesConstraint === true
    ) {
      if (!activeRules(r).some((rule) => rule.id === duplicate.id)) {
        if (assessment.constraintChange !== 'none' || !supportedEvidence(stored, assessment)) {
          stored.reason = 'The previous rule needs current establishing evidence'
          continue
        }
        const before = structuredClone(duplicate)
        duplicate.establishingEvidence =
          assessment.evidenceBasis === 'explicit'
            ? stored.evidence.filter((e) => e.kind === 'narration').slice(0, 1)
            : stored.evidence
        duplicate.canonRevision = canonRevision
        duplicate.policyVersion = VERSION
        duplicate.evaluation = stored.evaluation
        duplicate.version++
        record(r, {
          action: 'revalidate',
          actor: 'auto_accepted',
          ruleId: duplicate.id,
          proposalId: stored.id,
          before,
          after: structuredClone(duplicate)
        })
      }
      duplicate.evidence = uniqueEvidence([...duplicate.evidence, ...p.evidence])
      stored.status = 'approved'
      stored.ruleId = duplicate.id
      stored.origin = duplicate.origin
      continue
    }
    if (['replace', 'exception'].includes(p.operation)) {
      stored.reason = 'Changes an existing constraint; author review required'
      continue
    }
    const target = ruleLookup.get(p.targetId)
    const validExplanation =
      p.operation !== 'explain' ||
      (target?.status === 'active' &&
        target.version === p.targetVersion &&
        assessment.preservesConstraint === true &&
        assessment.relationship === 'explanation')
    const supported = supportedEvidence(stored, assessment)
    if (
      r.automatic &&
      !r.shadow &&
      assessment.constraintChange === 'none' &&
      ![
        'style',
        'narrative',
        'narration',
        'tone',
        'genre',
        'prose',
        'voice',
        'pov',
        'tense',
        'narrative_convention'
      ].includes(p.category) &&
      supported &&
      validExplanation &&
      ['compatible', 'explanation'].includes(assessment.relationship)
    ) {
      activate(r, stored, 'auto_accepted', assessment, ruleLookup)
    } else
      stored.reason = r.shadow
        ? 'Shadow evaluation: author review required'
        : !r.automatic
          ? 'Automatic additions are paused'
          : 'Evidence or scope needs author verification'
  }
  if (source)
    r.coverage[source.chapterId] = {
      hash: source.sourceHash,
      canonRevision,
      policyVersion: VERSION,
      extractionVersion: metadata.extractionVersion || EXTRACTION_VERSION,
      normalizationVersion: TEXT_VERSION,
      complete,
      basis: basis(r, source.chapterIndex)
    }
  if (operationId) r.operations.push(operationId)
  return r
}
function authorDecision(input, action) {
  const r = structuredClone(validateRegistry(input))
  if (action.type === 'settings') {
    const before = { enabled: r.enabled, automatic: r.automatic, shadow: !!r.shadow }
    if (typeof action.enabled === 'boolean') r.enabled = action.enabled
    if (typeof action.automatic === 'boolean') r.automatic = action.automatic
    if (typeof action.shadow === 'boolean') r.shadow = action.shadow
    r.coverage = {}
    record(r, {
      action: 'settings',
      actor: 'author',
      before,
      after: { enabled: r.enabled, automatic: r.automatic, shadow: !!r.shadow }
    })
  } else if (action.type === 'completeSetup') {
    if (!r.enabled) throw new Error('Enable story rules first')
    const deferredProposalIds = []
    for (const p of r.proposals)
      if (['pending', 'unevaluated'].includes(p.status)) {
        deferredProposalIds.push(p.id)
        p.status = 'deferred'
        p.reason = 'Deferred at initial review'
      }
    r.setupComplete = true
    r.coverage = {}
    record(r, { action: 'complete_setup', actor: 'author', deferredProposalIds })
  } else if (action.type === 'undo') {
    const rule = r.rules.find(
      (x) => x.id === action.ruleId && x.version === action.ruleVersion && x.status !== 'superseded'
    )
    if (!rule) throw new Error('The rule changed. Reload it before editing.')
    const before = structuredClone(rule)
    if (action.explanationId) {
      if (!rule.explanations.some((e) => e.proposalId === action.explanationId))
        throw new Error('Explanation no longer exists')
      rule.explanations = rule.explanations.filter((e) => e.proposalId !== action.explanationId)
      rule.version++
    } else {
      rule.status = 'superseded'
      rule.version++
    }
    const p = r.proposals.find((x) => x.id === (action.explanationId || rule.proposalId))
    if (!action.explanationId && p?.operation === 'exception') {
      const target = r.rules.find((x) => x.id === p.targetId)
      const exception = target?.exceptions?.find((e) => e.proposalId === p.id)
      if (exception) {
        const targetBefore = structuredClone(target)
        target.conditions = target.conditions
          .split('\n')
          .filter((line) => line !== exception.condition)
          .join('\n')
        target.exceptions = target.exceptions.filter((e) => e.proposalId !== p.id)
        target.version++
        record(r, {
          action: 'undo_exception',
          actor: 'author',
          ruleId: target.id,
          before: targetBefore,
          after: structuredClone(target)
        })
      }
    }
    if (p) {
      p.status = 'rejected'
      p.reason = 'Undone by the author'
    }
    if (!action.explanationId) {
      for (const equivalent of r.proposals) {
        if (equivalent.ruleId === rule.id && equivalent.status === 'approved') {
          equivalent.status = 'rejected'
          equivalent.reason = 'Undone by the author'
        }
      }
    }
    r.coverage = {}
    record(r, {
      action: 'undo',
      actor: 'author',
      ruleId: rule.id,
      statement: rule.statement,
      before,
      after: structuredClone(rule),
      reason: text(action.reason, 1000) || 'Undone by the author'
    })
  } else {
    const p = r.proposals.find((x) => x.id === action.proposalId)
    if (!p || !['pending', 'deferred', 'unevaluated', 'invalid'].includes(p.status))
      throw new Error('Proposal is no longer awaiting review')
    if (action.type === 'reject' || action.type === 'defer') {
      const before = { status: p.status, reason: p.reason }
      p.status = action.type === 'reject' ? 'rejected' : 'deferred'
      p.reason = text(action.reason, 1000) || 'Author decision'
      record(r, {
        action: action.type,
        actor: 'author',
        proposalId: p.id,
        statement: p.statement,
        reason: p.reason,
        before,
        after: { status: p.status, reason: p.reason }
      })
    } else if (action.type === 'approve') {
      if (['replace', 'exception'].includes(p.operation) && !p.targetId)
        throw new Error('Identify the rule being replaced or excepted before approving')
      if (
        p.assessedRules &&
        r.rules.some(
          (rule) =>
            rule.status === 'active' &&
            !p.assessedRules.some((old) => old.id === rule.id && old.version === rule.version) &&
            !(rule.version === 1 && p.assessedCandidates.includes(rule.proposalId))
        )
      )
        throw new Error('Accepted rules changed. Re-evaluate this proposal before approving.')
      if (
        p.targetId &&
        p.targetVersion != null &&
        !r.rules.some(
          (rule) =>
            rule.id === p.targetId && rule.version === p.targetVersion && rule.status === 'active'
        )
      )
        throw new Error('The target rule changed. Re-evaluate before approving.')
      if (
        p.operation === 'explain' &&
        !r.rules.some(
          (x) => x.id === p.targetId && x.status === 'active' && x.version === p.targetVersion
        )
      )
        throw new Error('The original rule changed. Re-evaluate this explanation.')
      if (p.unidentifiedConflict) {
        if (
          !action.acknowledgeConflict ||
          !text(action.reason, 1000) ||
          !Array.isArray(action.resolveIds) ||
          !action.resolveIds.length ||
          action.resolveIds.some(
            (id) => !r.rules.some((rule) => rule.id === id && rule.status === 'active')
          )
        )
          throw new Error('Identify or resolve the conflict before approving this rule')
        p.conflicts = [...new Set([...(p.conflicts || []), ...action.resolveIds])]
        p.unidentifiedConflict = false
      }
      const resolutions = Array.isArray(action.resolveIds) ? action.resolveIds : []
      const required = [
        ...new Set([
          ...(p.conflicts || []),
          ...(['replace', 'exception'].includes(p.operation) ? [p.targetId] : [])
        ])
      ].filter(Boolean)
      if (required.some((id) => !resolutions.includes(id)))
        throw new Error('Explicitly resolve each conflicting rule before approving')
      if (
        required.some(
          (id) =>
            id.startsWith('canon:') &&
            (!p.assessment?.complete || (p.assessment.conflicts || []).includes(id))
        )
      )
        throw new Error('Resolve this conflict in the Story Bible, then re-evaluate the proposal')
      for (const id of required) {
        const old = r.rules.find((x) => x.id === id)
        if (old) {
          const before = structuredClone(old)
          if (p.operation === 'exception' && id === p.targetId) {
            if (!p.scope || ['unspecified', 'global'].includes(p.scope.toLowerCase()))
              throw new Error(
                'An exception requires an explicit limited scope; use replacement for a global change'
              )
            const condition =
              `Author-approved exception (${p.scope}${p.conditions ? `; ${p.conditions}` : ''}): ${p.statement}`.replace(
                /\n/g,
                ' '
              )
            old.conditions = [old.conditions, condition].filter(Boolean).join('\n')
            old.exceptions = [...(old.exceptions || []), { proposalId: p.id, condition }]
            old.origin = 'author_approved'
          } else old.status = 'superseded'
          old.version++
          record(r, {
            action:
              p.operation === 'exception' && id === p.targetId ? 'scope_exception' : 'supersede',
            actor: 'author',
            ruleId: id,
            statement: old.statement,
            before,
            after: structuredClone(old),
            reason: text(action.reason, 1000)
          })
        }
        const other = r.proposals.find((x) => x.id === id)
        if (other && other.id !== p.id) {
          other.status = 'rejected'
          other.reason = 'Author selected the conflicting proposal'
          record(r, {
            action: 'reject',
            actor: 'author',
            proposalId: other.id,
            statement: other.statement
          })
        }
      }
      // Author approval is allowed without AI evidence, but never stale versions.
      activate(r, p, 'author_approved', {
        reason: text(action.reason, 1000),
        resolvedConflicts: required
      })
      r.coverage = {}
    } else throw new Error('Unknown rule action')
  }
  return r
}
module.exports = {
  VERSION,
  TEXT_VERSION,
  EXTRACTION_VERSION,
  MAX_CANDIDATES,
  hash,
  emptyRegistry,
  validateRegistry,
  candidate,
  validateEvidence,
  activeRules,
  projection,
  basis,
  applyEvaluations,
  authorDecision,
  reportedChange
}
