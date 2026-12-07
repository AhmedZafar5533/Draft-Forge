# Live continuity test — 21 October 2026

The live test completed on the configured `deepseek-v4-flash` model at
`api.deepseek.com`. The application accepted the expected decision in **5 of 6
verification cases**. All **4 custody-normalization cases** met their declared
requirements, covering **8 of 8 object/holder/property assignments**.

These are small synthetic stage tests against expectations authored before the
run. They are not an independently graded full-manuscript accuracy result.

## Verification results

| Case | Declared expectation | Raw model verdict | Application verdict |
| --- | --- | --- | --- |
| Retained continuous-custody conflict | Conflict | Conflict | Conflict |
| Retained explicit return | Explained | Explained | Explained |
| Original hand used after amputation | Conflict | Conflict | Conflict |
| Mechanical replacement before later action | Explained | Explained | Explained |
| Ownership versus possession with an explicit loan | Explained | Explained | **Uncertain** |
| Unestablished relative chronology | Uncertain | Uncertain | Uncertain |

- Both authored positive cases were published as supported conflicts: **2/2**.
- None of the three compatible controls produced a supported conflict: **0/3**.
  Two controls received an accepted explanation; one remained unnecessarily uncertain.
- All six first responses passed the structural response contract and used
  immutable claim IDs. No contract repairs or evidence-expansion calls were needed.
- Raw model verdict labels matched all six declared labels. This is an output-label
  diagnostic, not a replacement for the frozen application-result metric or an
  independent assessment of the model's reasoning.
- Both retained examples that failed the earlier audit passed this fresh run.
  This is not a controlled model comparison or a broad improvement estimate.

## The remaining failure

The ownership/possession case says that the owner lent an object to a borrower,
then describes the borrower carrying it during the loan. The model returned
`explained` and cited the actual loan. The application changed that to `uncertain`
with `transition_without_distinct_evidence`.

The reason is observable in the validator: an intervening-transition explanation
requires a supporting quotation outside both compared claims. Here the prior
candidate quotation already contains the explicit loan, so that real support is
rejected as insufficiently distinct. Claim binding, temporal proof and literal
quotation checks passed. The response was not retried, relabeled or replaced.

This identifies a further validator case to address separately: an explicit
transition contained in the prior claim. A future change still needs to distinguish
that from repeating a bare prior state or inventing an off-page transition. No
production changes were made after this evaluation was frozen.

## Custody normalization

| Case | Required role assignments | Expected custody nomination | Result |
| --- | --- | --- | --- |
| Holder-centered versus object-centered language | 2/2 | Present | Matched |
| Same holder described differently | 2/2 | Absent | Matched |
| Distinct objects with different holders | 2/2 | Absent | Matched |
| Legal ownership versus physical possession | 2/2 | Absent | Matched |

All four cases reported complete coverage. A control with no extracted roles could
not count as a success: both original-source role requirements and the expected
pairing outcome had to pass. Role-name scoring normalization was fixed in the
protocol before execution. Nominations do not themselves certify contradictions.

## Usage and reproducibility

| Measure | Result | Hard cap |
| --- | ---: | ---: |
| SDK attempts | 10 | 16 |
| Provider-reported tokens | 16,477 | — |
| Conservatively reserved estimated tokens | 77,244 | 120,000 |
| Unknown/failed provider outcomes | 0 | Stop on first |
| Semantic retries or favorable replacements | 0 | 0 |

All calls used the existing production stage functions and configured structured
thinking setting (`disabled`). The SDK retry count remained zero. Verification
used supplied candidate pairs, so primary candidate-discovery recall was not
measured. Normalization used short original passages; no whole-book indexing,
answer generation, model grading, model comparison or voice evaluation was run.

The runner preserves first responses, actual provider request bodies, validation
decisions, stage timings and usage. After the run, all **301 frozen source hashes**
and all ten provider-input hashes matched, and both caps were respected.

The first preparation directory contains preflight only and made zero provider
calls. A fixture formatting issue was corrected before freezing RUN_2 with the
same cases, expectations and limits. Its original protocol is preserved. RUN_2
cannot be implicitly replayed or reset. Historical Q5 and application-audit scores
were not modified.

The evaluator's five protocol tests and three provider-ledger tests passed locally;
targeted lint passed. These cover cap accounting, missing-role denominators,
unknown-outcome stopping, frozen-input checks and replay prevention.

## Artifacts and remaining gates

- [Frozen protocol](docs/milestones/M3_AI_QUALITY/LIVE_CONTRACTS_2026-10-21_RUN_2/PROTOCOL.json)
- [First results, validation and summary](docs/milestones/M3_AI_QUALITY/LIVE_CONTRACTS_2026-10-21_RUN_2/RESULTS.json)
- [Actual SDK attempts and usage](docs/milestones/M3_AI_QUALITY/LIVE_CONTRACTS_2026-10-21_RUN_2/PROVIDER_CALLS.json)
- [Blank independent-review form](docs/milestones/M3_AI_QUALITY/LIVE_CONTRACTS_2026-10-21_RUN_2/HUMAN_REVIEW.json)
- [Offline preflight](docs/milestones/M3_AI_QUALITY/LIVE_CONTRACTS_2026-10-21_RUN_2/PREFLIGHT.json)

Independent human labels remain pending. Representative manuscript evaluation,
end-to-end retrieval/answer accuracy, grader reliability and the existing Q5
readiness thresholds remain unproven. Q5 is not marked complete, and Q6, Q7 and M4
remain postponed.
