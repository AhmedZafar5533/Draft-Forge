'use strict'
// Evaluation annotations stay outside production retrieval and never guide ranking.
function decisiveCoverage({ requirements, sources = [], boundary, result, grading }) {
  const retrieved = (result?.tools || []).flatMap((tool) => {
    const value = tool.result || {}
    return [value, ...(value.matches || [])]
  })
  const delivered = result?.metadata?.synthesisEvidence
  const rows = requirements.map((requirement) => {
    const annotations = requirement.decisiveEvidence
    if (!Array.isArray(annotations) || !annotations.length)
      return {
        id: requirement.id,
        status: 'unannotated',
        retrieved: null,
        reachedSynthesis: null,
        answerUse: 'not_assessed'
      }
    const valid = annotations.every(
      (annotation) =>
        requirement.referenceIds?.includes(annotation.sourceId) &&
        typeof annotation.quote === 'string' &&
        annotation.quote.length >= 4 &&
        sources.some(
          (source) =>
            source.id === annotation.sourceId &&
            Number.isInteger(source.chapterIndex) &&
            source.chapterIndex >= 0 &&
            source.chapterIndex <= boundary &&
            typeof source.text === 'string' &&
            source.text.includes(annotation.quote)
        )
    )
    if (!valid)
      return {
        id: requirement.id,
        status: 'invalid_annotation',
        retrieved: null,
        reachedSynthesis: null,
        answerUse: 'not_assessed'
      }
    const found = (records, annotation) =>
      records.some(
        (record) =>
          record.sourceType === 'manuscript' &&
          Number.isInteger(record.chapter) &&
          record.chapter >= 1 &&
          record.chapter <= boundary + 1 &&
          typeof record.sourceRevision === 'string' &&
          record.sourceRevision.length > 0 &&
          record.coordinateSpace === 'manuscript_characters' &&
          [record.fileId, record.sourceId, record.identity].some(
            (identity) =>
              identity === annotation.sourceId || identity === `manuscript:${annotation.sourceId}`
          ) &&
          typeof record.text === 'string' &&
          record.text.includes(annotation.quote)
      )
    const raw = annotations.every((annotation) => found(retrieved, annotation))
    const synthesis = Array.isArray(delivered)
      ? annotations.every((annotation) => found(delivered, annotation))
      : null
    const fact = grading?.scores?.facts?.find((fact) => fact.id === requirement.id)
    const supportedUse =
      synthesis &&
      fact?.validity === 'valid' &&
      fact.credited &&
      annotations.every((annotation) =>
        fact.raw?.evidence?.some(
          (evidence) =>
            evidence.sourceId === annotation.sourceId && evidence.quote.includes(annotation.quote)
        )
      )
    return {
      id: requirement.id,
      status: 'annotated',
      retrieved: raw,
      reachedSynthesis: synthesis,
      answerUse: supportedUse
        ? 'grader_supported'
        : synthesis && annotations.every((annotation) => result?.answer?.includes(annotation.quote))
          ? 'literal_quote_only'
          : 'not_assessed',
      failureStage: !raw
        ? 'retrieval'
        : synthesis === false
          ? 'packing'
          : supportedUse
            ? null
            : 'answer_semantics_unassessed'
    }
  })
  return {
    version: 'decisive-evidence-v1',
    rows,
    annotatedRequirements: rows.filter((row) => row.status === 'annotated').length
  }
}
module.exports = { decisiveCoverage }
