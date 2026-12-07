# Hybrid continuity implementation — 21 October 2026

Implemented the requested combination of explicit source constraints and AI interpretation in manuscript indexing and draft review.

The checker retains validated prior propositions in a constraint ledger with their exact quotations, source revisions, character positions, scope and narrative qualifiers. The ledger is stored with the chapter's review cache and rebuilt from admitted original evidence on each check. Editing or removing a source does not leave its old assertions active. These are source assertions awaiting interpretation; a spoken belief does not silently become narrator truth or an accepted universal world rule.

A separate bounded scan nominates comparable original passages even when the AI normalizer omits them. It recognizes explicit English age, anatomical absence and life-status language, and uses normalized custody/location constraints with literal entity/object locators. Different body parts/sides stay separate. Identical age expressions do not create redundant comparisons. The existing general AI nomination path remains active for other wording and properties.

Every nomination must still pass provenance, author-decision and contextual verification. The AI judges identity, chronology, dialogue, memory, handoffs and supported exceptions against actual quotations. Missing evidence remains uncertain. Two narrowly validated explanation forms now support equivalent assertions (such as an absent thumb and its stump) and a transfer explicitly narrated in the immutable prior claim itself. Neither requires inventing a third event. Published native warnings now use the verifier's specific explanation.

The change adds no provider stage or automatic semantic retry. Constraints and model nominations share the existing 12-pair supplemental limit and existing verification limits. The scan admits at most 14 original passages of 12,000 characters each and 100,000 current-draft characters; at most 96 constraints and 384 located passages per scan. Omitted input, assertions or comparisons remain explicit and keep coverage partial. Candidate policy is v6, constraint policy v1 and verification policy v10; older derived analysis requires refresh.

## Validation

- All **745 application/backend tests and 408 grammar checks passed**. The 22 new hybrid tests cover missed extraction, original coordinates, source edits/cache persistence, stale/future/derived evidence, body-part distinctions, coverage limits, qualified dialogue, unknown time, equivalent assertions and transfers.
- Targeted lint and the production build passed. The final focused continuity suite passed all 97 tests after the last counter adjustment.
- [Read-only development replay](docs/milestones/M3_AI_QUALITY/HYBRID_CONTINUITY_2026-10-21/OFFLINE_REPLAY.json) reused the recorded normalization outputs and unchanged evidence from the latest live manuscript run. Every replayed normalization/repair request matched its historical input; both historical artifact hashes remained unchanged. **Zero live provider calls.**
- The wall-age claim, previously absent from nominations, now reaches comparison with the exact original 42-year assertion. The thumb target still reaches comparison with its exact original missing-thumb assertion. Several nominations containing the same current passage are comparisons, not separate detected issues.

This establishes the new comparison path, not live semantic accuracy. A fresh live evaluation is still needed to measure the model's judgement under the new policies. Lexical coverage is deliberately limited; retrieval omissions, unrecognized wording, comparison limits, duplicate warnings from different earlier passages and unresolved interpretation can still produce partial coverage. Existing quality/release gates remain open. Historical live results were preserved.

Implementation: [constraint ledger](server/src/services/continuityConstraints.js), [candidate integration](server/src/services/continuityCandidates.js), [contextual verifier](server/src/services/continuityVerification.js), [hybrid tests](test/continuity-hybrid.test.mjs), [offline replay command](scripts/replay-hybrid-continuity.cjs).
