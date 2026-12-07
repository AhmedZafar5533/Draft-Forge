# Continuity fixes before further live testing — 22 October 2026

Completed another review of discovery, verification, publication, coverage and the short-run evaluator. **No live provider calls were made.** The prior live failures and scores remain unchanged.

## Detection and comparison coverage

- Native extraction and draft review can now select up to **24 supplemental comparisons**, within the existing 24-comparison merged verification ceiling. Standalone nomination retains its 12-comparison default unless a larger bounded allowance is requested. This admits further comparisons without another normalization call; remaining omissions still make coverage partial.
- Verification processes at most **six comparisons per response**, reducing output complexity and token pressure. Each batch retains the existing maximum of two calls shared by repair and evidence expansion: at most eight verification calls for 24 comparisons. This increases the possible total calls for a large review; existing request-wide usage limits still apply.
- Native original-source search recognizes hyphenated ages such as `forty-two-year-old`. Lexical object/name locators use Unicode word boundaries rather than matching `key` inside `monkey` or `Ann` inside another name.
- Independent nominations no longer assign a prior character's identity to an unresolved current pronoun. Dialogue sentence extraction stops at quoted sentence boundaries, instead of including the following action as part of the same claim. Normalized assertions suppress fallback assertions only for the same property.
- Deferred records now include constraint-stage omissions, remove repeated/selected IDs and report bounded detail omissions. This is diagnostic accounting, not an unlimited background continuation queue.

## Response reliability and evidence

- Duplicate JSON keys, including escaped equivalent keys, are rejected rather than silently letting the final value override an earlier verdict. Response size is bounded.
- Missing, duplicate or forged row indexes and malformed flat rows invalidate the affected slot without discarding valid siblings. Bounded repair retains already valid assessments; it never chooses the favorable member of duplicate rows.
- Failed expanded assessments cannot overwrite valid first-pass decisions. An unavailable batch does not erase later independent batches. If a later provider failure occurs, completed batches remain available with partial coverage, remaining comparisons are explicitly unchecked and further calls stop. An initial provider failure still propagates.
- Generated summaries and state JSON may provide context/locators but cannot be sole direct proof of a manuscript conflict, temporal proof or an exception that explains it away. Original manuscript, approved canon and accepted-rule evidence remain eligible. Explicitly unverified analysis bases cannot anchor decisions.
- Prompt guidance distinguishes supported different-entity/property/context explanations from genuine uncertainty. It does not assume permanent injuries or infer simultaneous scenes from chapter order. Unproven chronology, speaker meaning or exceptions remain unresolved.

## Publication and evaluation

Verified nominations for the identical located current claim, entity, property and slot now consolidate into one warning. All corroborating quotations, references and candidate IDs remain in `supportingEvidence`; stronger direct evidence becomes the primary citation. Different positions, people, properties or slots remain separate. Unclear duplicates are deliberately not merged. This operates in native chapter results and draft review after verification; consolidation cannot promote an unverified candidate.

The short-run evaluator now records every planned case, marks interrupted work failed, preserves verification attempts and distinguishes unavailable assessment from a measured target miss. Independent cases can finish after a malformed response; provider failure, truncation or budget rejection still stops the run. Its next frozen protocol uses **24 calls / 750,000 estimated tokens** to accommodate six-comparison batches, instead of retaining an inadequate 16-call ceiling. Historical protocols were not edited.

Current policies: **candidate v8, constraint v3, original retrieval v2, verifier v14**. Existing policy-aware freshness checks require derived context to refresh.

## Validation

- **790 application/backend tests and 408 grammar checks passed**, plus targeted lint, formatting checks and the production build.
- Sixteen added tests cover batch size/index mapping, partial batch failure, duplicate/missing rows and keys, direct evidence requirements, summary-based exceptions, unresolved pronouns, exact sentence coordinates, literal name/object boundaries, expanded comparison budgets, duplicate consolidation, hyphenated-age retrieval and verified analysis bases.
- An existing native metadata-recovery test now supplies actual original evidence instead of treating its generated state description as proof. Its metadata, cache reuse and publication assertions remain intact under the stronger evidence policy.
- The [expanded selection replay](docs/milestones/M3_AI_QUALITY/PRELIVE_CONTINUITY_FIXES_2026-10-22/EXPANDED_SELECTION_REPLAY.json) reuses unchanged historical normalization/repair replies with matching source payloads. Both exact target facts remain selected. The thumb trial selects 24 comparisons; constraint-stage omissions drop from 15 under the 12-comparison allowance to 3 under the expanded allowance. The age trial selects six, with no constraint-stage pair omissions. These are nominations, not detected-issue scores or complete manuscript coverage.
- The [recorded contract audit](docs/milestones/M3_AI_QUALITY/PRELIVE_CONTINUITY_FIXES_2026-10-22/CONTRACT_AUDIT.json) and replay preserve historical artifact hashes. No missing model assessments were invented.
- An offline short-run freeze check confirms four cases, the new cap, zero provider requests and refusal to overwrite an existing protocol. The older frozen contract-suite preflight still passes its unchanged budget.

This addresses the concrete implementation defects identified in this review. It does not establish complete continuity accuracy. Retrieval/input limits, unknown identities and chronology, dialogue qualification, model response validity and semantic judgement still need measurement. No claim is made that every possible defect has been found. Human review, fresh live detection measurement and release gates remain open.

Implementation: [comparison constraints](server/src/services/continuityConstraints.js), [candidate selection](server/src/services/continuityCandidates.js), [response validation](server/src/services/continuityResponse.js), [verification batches](server/src/services/continuityVerification.js), [warning consolidation](server/src/services/continuityFindings.js), [regression tests](test/continuity-prelive.test.mjs), [short live evaluator](scripts/live-short-continuity.cjs).
