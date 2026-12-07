# Continuity response reliability fixes — 21 October 2026

Implemented a flatter verification wire format and explicit handling of exhausted response repair after the short live recheck failed on two malformed replies. No new live provider calls were made.

Both recorded replies failed around an unclosed `claimSupport` object, with subsequent fields nested incorrectly. The new `continuity-flat-v1` response keeps assessment values on one row: identity, chronology, reality, semantic support, compared claim IDs and resolution fields. Only evidence/missing-context lists contain objects. A deterministic decoder maps the supplied values to the existing internal verification contract. It does not infer missing fields, change quotations, fill chronology or repair JSON punctuation. The prompt's final example is generated from the same transport definition, reducing schema drift. Existing internal structured responses remain accepted for compatibility; unknown flat formats and mixed nested fields are rejected.

Every decoded row still passes the existing immutable-claim, literal-evidence, chronology, reality, semantic-support, author-decision and exception gates. A flat transport does not establish that a model interpretation is correct. This change aims to reduce nesting mistakes; improved live response validity remains unmeasured.

Verification retains its maximum of two provider calls shared between format repair and evidence expansion. If both received replies fail validation and no usable rows exist, it now returns explicit `uncertain` rows with `verification_response_unavailable`, raw attempts and an unavailable status. Native extraction and draft review preserve that status and incomplete coverage instead of aborting unrelated work or presenting a clean review. Existing valid sibling assessments are retained. Provider failures, timeouts and truncation are not converted into completed comparisons and continue to propagate when no usable first rows exist. No additional semantic retry was added.

Verifier policy is **v13**; older derived analysis requires refresh through the existing policy checks. Candidate v7 and constraint v2 are unchanged.

## Validation

- All **774 application/backend tests and 408 grammar checks passed**, plus targeted lint and the production build. The existing frozen contract preflight budget still passes unchanged.
- Twelve new tests cover lossless decoding, flat schema shape, exact recorded malformed replies, one-call valid verification, exhausted repair, successful bounded format repair, valid sibling preservation, unknown semantics/time, invented quotations, bad format/unsafe keys, and provider errors/truncation.
- The two failed live replies were copied verbatim into a regression fixture. A [read-only replay](docs/milestones/M3_AI_QUALITY/CONTINUITY_RESPONSE_FIXES_2026-10-21/OFFLINE_FAILURE_REPLAY.json) supplies those exact bytes to the current verifier. It uses two mocked calls and zero live calls, retains both failed outputs, returns unavailable/uncertain, and makes no punctuation edits or semantic upgrades. Historical ledger, result and manuscript-input hashes remain unchanged.

This fixes the wire-format design and failure reporting, not the historical detection result. The edited thumb and both age cases remain unscored in the last live run. Fresh live response validity, conflict detection and manuscript-wide coverage are still unproven. Human review and release gates remain open.

Implementation: [response codec](server/src/services/continuityResponse.js), [verifier](server/src/services/continuityVerification.js), [regression tests](test/continuity-response.test.mjs), [verbatim failed replies](test/fixtures/continuity-malformed-replies.cjs).
