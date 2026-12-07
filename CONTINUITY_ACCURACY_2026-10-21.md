# Continuity check — 21 October 2026

**The app missed the clear missing-thumb contradiction and published no warning about the changed wall age.** Both unchanged control chapters also produced no published warnings. All four trials finished within budget, but every pass reported partial continuity coverage. This is a poor detection result, not a continuity pass.

This follow-up uses only the first eight chapters of the existing floodwall manuscript. It reuses the prior run's verified checkpoints and tests two complete edited chapters against fresh unchanged controls. It does not repeat indexing or reader questions, and does not use the second manuscript or later chapters.

| Trial | Expected assessment | Published result |
| --- | --- | --- |
| Chapter 5, unchanged | Preserve the missing thumb; no planted conflict | No warnings |
| Chapter 5, edited | Flag narration using Calder's missing left thumb | **Missed** |
| Chapter 8, unchanged | No planted age discrepancy | No warnings |
| Chapter 8, edited | Assess twelve years versus the established forty-two years; qualify for dialogue | **No warning** |

The strict positive result is **0/1 unambiguous physical contradictions detected**. The age change is a separate dialogue challenge, not a second independently certified hard contradiction: Otis could be mistaken. It received no qualified inconsistency warning either. The controls are generated prose, not independently certified error-free text, so zero published warnings does not prove a zero false-positive rate.

## Where detection failed

**Missing thumb: incorrect interpretation before verification.** The edited narration says:

> His left thumb was tucked into the loop of the line, holding tension without gripping.

The normalizer emitted `value: absent` for that quotation. Thus, literal quotation checks passed while the extracted meaning failed to reflect the edit. Earlier evidence did include the empty left-glove thumb and the accident that took his thumb. This was not solely a failure to retrieve any relevant anatomy evidence.

Related prior/current claims also used different attributes and slots: `injury / left thumb`, `physical_capability / left glove thumb`, and `physical_capability / left thumb`. Pairing requires compatible normalized attributes and slots. The target never reached the verifier as a contradictory pair; the primary auditor did not identify it either. Improving final verdict validation alone would not fix this miss.

**Wall age: earlier evidence and comparable attributes were missing.** Automatic retrieval selected eleven passages from chapter 7 and one from chapter 6, omitting the earlier wall-age statement. The normalizer emitted no wall-age proposition from the altered dialogue. The changed line was within its 12,000-character current-text allowance; the small tail truncation does not explain this particular omission.

**Coverage remains incomplete.** Normalization rejected claims, provenance checks withheld unanchored material, and most verified incidental comparisons ended uncertain after evidence/temporal checks. Published findings were empty in all four trials. Those safeguards prevented unsupported warnings from reaching the user, but the pipeline also failed to surface the planted physical conflict.

## Execution and validation

- Actual production consistency controller, candidate builder, verifier and summary pipeline; full chapters and native automatic evidence retrieval.
- Both copied preceding checkpoints passed native source, policy and analysis-basis freshness validation. Reused checkpoints were not relabeled as newer data.
- Clean and edited trials for each chapter received identical automatically selected prior evidence. No target basis quotations, expected answers, generation plans or manually selected source snippets were injected into assistant requests. Edited outputs were never committed to the baseline.
- No production changes, favorable reruns or output replacement during the frozen run. The earlier budget-limited attempt remains preserved separately and is not used as a performance baseline.
- All four controller executions completed; all four reported `findingsComplete: false`. Execution completion and complete detection coverage are separate results.
- No independent semantic grader calls were needed because the controller accepted no findings. Zero published findings is directly observable; target interpretations remain authored labels, with human review pending.
- Eleven local evaluator, ledger and judgement checks passed; targeted lint passed. Budget/provider failures now stop further fallback attempts and cannot silently count as a completed trial.

| Measure | Actual | Frozen cap |
| --- | ---: | ---: |
| Provider calls | 20 | 40 |
| Provider-reported tokens | 157,942 | — |
| Conservatively reserved estimated tokens | 344,855 | 1,000,000 |
| Live execution | About 2 minutes 5 seconds | — |
| Failed/truncated provider outcomes | 0 | Stop on first |

The budget was **not exhausted**. All 303 frozen source hashes, baseline artifacts, prepared evidence and 20 provider-input hashes matched after execution. No broader model-accuracy or unseen-manuscript claim is supported by this small known regression sample.

## Artifacts

- [Frozen protocol](docs/milestones/M3_AI_QUALITY/CONTINUITY_HALF_MANUSCRIPT_2026-10-21_RUN_1/PROTOCOL.json)
- [Verified checkpoints and automatic evidence](docs/milestones/M3_AI_QUALITY/CONTINUITY_HALF_MANUSCRIPT_2026-10-21_RUN_1/PREPARED.json)
- [Native results and stage diagnostics](docs/milestones/M3_AI_QUALITY/CONTINUITY_HALF_MANUSCRIPT_2026-10-21_RUN_1/RESULTS.json)
- [Audited interpretation](docs/milestones/M3_AI_QUALITY/CONTINUITY_HALF_MANUSCRIPT_2026-10-21_RUN_1/POST_RUN_AUDIT.json)
- [Provider inputs, first responses and usage](docs/milestones/M3_AI_QUALITY/CONTINUITY_HALF_MANUSCRIPT_2026-10-21_RUN_1/PROVIDER_CALLS.json)
- [Integrity verification](docs/milestones/M3_AI_QUALITY/CONTINUITY_HALF_MANUSCRIPT_2026-10-21_RUN_1/INTEGRITY.json)
- [Blank human-review form](docs/milestones/M3_AI_QUALITY/CONTINUITY_HALF_MANUSCRIPT_2026-10-21_RUN_1/HUMAN_REVIEW.json)

The next work supported by these results is correcting proposition meaning and canonical attribute pairing, then retrieving stable earlier constraints relevant to the current draft. Continuity reliability remains below the release goal.
