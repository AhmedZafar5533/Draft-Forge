# Continuity detection fixes — 21 October 2026

Fixed the response-contract and context-linking defects exposed by the short live run. These changes allow supported comparisons to proceed through verification; they do not bypass unknown chronology or establish a new live accuracy score.

The final JSON response example now includes both required `claimSupport` assessments. Missing or malformed assessments are classified as response-contract failures and trigger the existing bounded format-repair pass. Explicit `unsupported` or `unknown` assessments remain semantic negatives and do not trigger a favorable format retry. When only these fields are missing, repair can supply only those assessments: the first verdict, chronology, reality, claims, explanation and missing-evidence assessments are preserved. Valid rows in a mixed batch also remain unchanged. Failed repair stays uncertain, and repair/expansion continue to share a maximum of two provider calls per verification batch.

The verifier previously received short immutable claim references and wider original passages under different local IDs, but its chronology validator required the prior temporal quotation to come from the short reference. It now exposes `priorContextSourceIds` for passages containing that exact claim at its original character position, with matching identity, revision and source type. Temporal proof can quote those contextual passages while the actual compared claim remains immutable. Wrong revisions, other identities, shifted positions, stale passages and fabricated quotations remain ineligible. This makes scene context usable; it does not infer chronology from chapter order or declare that a state persists forever.

Native manuscript evidence carries its stable original identity in `sourceId`. That identity is now retained before verifier-local IDs are assigned, and the same identity handling applies to bounded evidence expansion. Earlier explicit identities continue to work. Without this correction, most native context passages could not be linked or expanded.

Chronology instructions now ask the model to distinguish a historical accident from the currently stated absence it explains, and to establish relative scene order without demanding an accident date when it is irrelevant. Compatible absence/stump descriptions should use the existing evidence-backed restatement explanation rather than inventing a transition. Actual temporal uncertainty, narrative qualification, missing semantic support or unsupported exceptions still prevent an accepted conflict.

Verifier policy is **v12**, which invalidates older derived analysis through the existing policy-aware freshness checks. Candidate v7 and constraint v2 remain unchanged.

## Validation

- All **762 application/backend tests and 408 grammar checks passed**, along with targeted lint and the production build. Existing contract-budget preflight remains within its unchanged frozen pool.
- Nine added tests cover chronology from surrounding original evidence, native identity and expansion, wrong revisions/positions, repeated quotations, schema completeness, bounded repair, preserved unknown chronology, semantic negatives and repair exhaustion. Synthetic contract tests show supported conflicts can be accepted after missing-field completion; they are not live model accuracy measurements.
- A [read-only audit](docs/milestones/M3_AI_QUALITY/CONTINUITY_DETECTION_FIXES_2026-10-21/OFFLINE_CONTRACT_AUDIT.json) revalidated the latest short run's first recorded replies. All **19 missing claim-support contracts** are now recognized as repairable format failures; they previously received no format repair. **16/19 comparisons** now link to actual surrounding original context. No missing assessments were fabricated and no semantic verdicts were upgraded in this replay.
- Zero live provider calls were made. Historical input/result hashes remained unchanged. The prior zero accepted detections, unresolved chronology and partial coverage remain the recorded live results. Human review and a fresh live measurement are still outstanding.

The remaining risks are model interpretation of scene order and dialogue, malformed repairs, bounded retrieval/comparison coverage and duplicate warnings. Improved handling of these specific blockers does not prove complete continuity detection or release readiness.

Implementation: [verifier](server/src/services/continuityVerification.js), [regression tests](test/continuity-detection.test.mjs), [read-only audit runner](scripts/replay-continuity-detection.cjs).
