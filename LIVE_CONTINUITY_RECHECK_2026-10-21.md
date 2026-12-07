# Live continuity recheck — 21 October 2026

**The missing-thumb contradiction is now detected. The wall-age change still produces no warning, and all four trials still report partial checking coverage.** Detection improved on this known physical regression, but the checker is not yet reliable enough to claim complete continuity review.

The configured `deepseek-v4-flash` model was tested on the same first half of the floodwall manuscript, about 16,675 words. No second book, later-half material or reader-QA questions were used. The production code and evaluator were frozen before live calls and were not changed during the run.

## Results

| Trial | Earlier recorded run | Current live result |
| --- | --- | --- |
| Unchanged chapter 5 | No published warning | No published warning |
| Edited chapter 5: Calder uses his missing left thumb | Missed | **Detected; two warnings for the same issue** |
| Unchanged chapter 8 | No published warning | No published warning |
| Edited chapter 8: wall described as twelve rather than forty-two years old | No warning | **Still no warning** |

Strict target detection is **1/1** for the unambiguous physical contradiction, previously 0/1. The two thumb warnings count as **one detected issue**, not two successes. Both clean controls produced zero published warnings, but these generated chapters are not independently certified error-free; this does not establish a general zero false-positive rate.

The age edit is reported separately because it appears in dialogue and needs speaker-aware interpretation. It received no qualified inconsistency warning. Pooling this challenge with the definite narrator-level thumb contradiction into a universal accuracy percentage would misrepresent the sample.

The one semantic grading call matched both published findings to the thumb target, with exact source/draft quotations independently checked. This was the same configured model, not independent human grading. The review form remains blank and human review pending.

## What improved

Current retrieval supplied the exact earlier target fact in **all four trials**. For the thumb case, the pipeline extracted comparable prior/current anatomical claims and the existing verifier accepted the conflict with valid source identities, immutable claim binding, chronology and literal quotations.

One published finding cites the direct prior assertion:

> He had no left thumb; he had lost it in a winter ferry accident.

It compares that with the actual edited narration:

> His left thumb was tucked into the loop of the line, holding tension without gripping.

The clean version describes his stump instead and produced no published warning. The primary auditor also noticed the edited anatomy, but its malformed evidence quotation was withheld. The accepted source-backed findings came through the supplemental candidate path. Thus, the result demonstrates the complete discovery-to-verification path, not just a manually supplied candidate pair.

## What remains broken

**The current age assertion is still omitted.** Earlier forty-two-year facts were retrieved and extracted, but the normalizer did not extract the edited twelve-year statement as a current age claim. No age pair reached verification. This is a remaining extraction/discovery gap, rather than a failure to retrieve the old fact. Zero rejected rows on that particular edited pass did not prove comprehensive extraction.

**Warnings are duplicated.** The thumb issue was published twice against different prior quotations. Both refer to the same changed sentence. The user-facing result needs consolidation without losing its evidence.

**Partial coverage remains in 4/4 cases.** Across the four trials, six malformed propositions were repaired and 28 remained rejected. Additional limits included omitted prior-event lookups, bounded current-text input, unverified primary findings, unanchored event provenance and unresolved comparisons. The unchanged thumb control included compatible comparisons that the strict verifier still left uncertain. These gaps were retained, not relabeled as complete.

## Execution and budget

The seven required preceding chapters were refreshed through the actual current production controller and committed to isolated native SQLite checkpoints. Only one chapter accepted a historical cache; the controller revalidated it and applied the current review/provenance-refresh policy. Old checkpoints were not stamped current without processing.

The first refreshed chapter-five result served as its clean control. The edited chapter-five trial and clean/edited chapter-eight trials used their corresponding refreshed preceding states. Both control variants and edits used automatic retrieval with their actual draft text; no answer key, target basis passage or planted-error location was injected into assistant requests. Edits were never committed. Because retrieval uses draft text, control/edit evidence can differ naturally.

| Phase | Calls | Reserved estimated tokens | Phase caps |
| --- | ---: | ---: | --- |
| Checkpoint refresh | 37 | 703,062 | 48 calls / 1,000,000 tokens |
| Remaining continuity trials | 20 | 370,020 | 24 calls / 500,000 tokens |
| Semantic scoring | 1 | 33,169 | 4 calls / 300,000 tokens |
| **Total** | **58** | **1,106,251** | **76 calls / 1,800,000 tokens** |

Provider-reported usage was **467,819 tokens** across all 58 completed calls. Estimated reservations are conservative budget accounting, not billed token totals. Live execution took about **5 minutes 36 seconds**. No phase exhausted its budget; there were no failed, unknown or truncated provider outcomes, favorable reruns or output replacements.

All **305 frozen source hashes**, baseline artifacts and 58 provider-input hashes matched after execution. Thirteen targeted evaluator, ledger and judgement tests passed and targeted lint passed before freezing. The production changes had separately passed 721 app/backend tests, 408 grammar checks and the application build before this recheck.

This uses known development material and a tiny target sample. It is a before/after regression observation, not unseen-manuscript accuracy or a randomized causal comparison. The earlier run and its scores remain preserved.

## Artifacts

- [Frozen protocol and separate phase budgets](docs/milestones/M3_AI_QUALITY/CONTINUITY_RECHECK_2026-10-21_RUN_1/PROTOCOL.json)
- [Current checkpoint refresh, first findings and scores](docs/milestones/M3_AI_QUALITY/CONTINUITY_RECHECK_2026-10-21_RUN_1/RESULTS.json)
- [Audited interpretation and coverage](docs/milestones/M3_AI_QUALITY/CONTINUITY_RECHECK_2026-10-21_RUN_1/POST_RUN_AUDIT.json)
- [Actual provider requests, first replies and usage](docs/milestones/M3_AI_QUALITY/CONTINUITY_RECHECK_2026-10-21_RUN_1/PROVIDER_CALLS.json)
- [Integrity verification](docs/milestones/M3_AI_QUALITY/CONTINUITY_RECHECK_2026-10-21_RUN_1/INTEGRITY.json)
- [Blank human-review form](docs/milestones/M3_AI_QUALITY/CONTINUITY_RECHECK_2026-10-21_RUN_1/HUMAN_REVIEW.json)

The next supported fixes are detecting omitted comparable current assertions, consolidating duplicate warnings and resolving compatible comparisons with supported evidence. Complete continuity coverage remains unproven.
