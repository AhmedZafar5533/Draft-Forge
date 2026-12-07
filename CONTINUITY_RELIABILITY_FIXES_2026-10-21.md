# Continuity reliability fixes — 21 October 2026

Implemented direct-evidence comparison selection and stronger interpretation checks following the hybrid live run. No additional provider calls were made.

Comparison selection now ranks explicit anatomical absence and stated ages ahead of incidental descriptions, while retaining entity/property diversity. This applies to normalized pairs, independent constraint pairs and their final shared selection. Ranking is a nomination heuristic, not proof of conflict. The independent custody/location scan requires a named locator in the actual compared sentence; unrelated nearby objects and pronouns no longer suffice. The general AI nomination path still handles context and coreference.

Production conflict verification now requires separate supported interpretations of the immutable prior and current quotations. Unknown or unsupported meaning stays uncertain. A targeted English anatomy guard rejects an explanation asserting anatomical absence when neither compared claim establishes it. The prompt requires preservation of negation and distinguishes referent resolution from importing a missing predicate from another passage. The model must request the actual evidence rather than silently replacing a weak quotation. These checks reduce specific failure modes; semantic support remains a model assessment, not independently proven truth.

Chronology instructions distinguish unknown dates from unknown relative order and reject present-tense grammar as proof of a shared time. Dialogue must retain speaker, referent and factual qualification. Unknown chronology and qualified reality continue to block an unqualified conflict; no evidence requirements were relaxed. Existing transfer, exception and compatible-restatement validation remains active. This change does not yet add a separate user-visible category for qualified spoken discrepancies.

Comparison limits now retain bounded deferred records with original references and explicit budget reasons, including constraints omitted before final merging. Aggregate omissions still keep coverage partial. These records support diagnosis; they are not an automatic continuation queue. The current provider-call limits remain unchanged. Additional follow-up passes, broader retrieval coverage and duplicate-warning consolidation remain future work.

Candidate policy is v7, constraint policy v2 and verifier policy v11. Existing policy-aware freshness gates require old derived analysis to refresh.

## Validation

- All **753 application/backend tests and 408 grammar checks passed**; targeted lint and the production build passed.
- Eight added regression tests exercise weak-source competition, entity/property diversity, unrelated custody locators, missing/unsupported semantic assessments, pocketed-hand evidence, direct anatomical assertions, relative chronology without calendar dates and qualified dialogue. Existing transfer/exception and manuscript workflow tests also pass.
- [Read-only replay](docs/milestones/M3_AI_QUALITY/CONTINUITY_RELIABILITY_FIXES_2026-10-21/OFFLINE_REPLAY.json) reused the latest hybrid live run's first recorded normalization and repair outputs. Source payloads and repair requests matched their original inputs, and historical artifact hashes remained unchanged.
- The edited thumb now has a selected comparison against the exact original missing-thumb assertion, which the live run's selected pairs lacked. There are three selected comparisons containing the edited thumb sentence, versus one previously; these are nominations, not three detections. Twelve total comparisons are selected and further comparisons remain omitted.
- The age edit retains the exact forty-two-versus-twelve comparison. Six total comparisons are selected versus eight previously, with no constraint-pair omissions in that case. This reduces low-relevance nomination pressure; it does not establish correct live chronology or dialogue interpretation.

No new live semantic accuracy score is available. The historical grading failure was preserved. Known development replay and authored contract tests do not establish unseen-manuscript accuracy, complete coverage or independent semantic judgement. Release gates remain open.

Implementation: [comparison selection](server/src/services/continuityConstraints.js), [candidate integration](server/src/services/continuityCandidates.js), [verification](server/src/services/continuityVerification.js), [regression tests](test/continuity-selection.test.mjs).
