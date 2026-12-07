# Manuscript accuracy check — 21 October 2026

Tested **chapters 1–8 of the existing floodwall manuscript**, about **16,675 words**, on the configured `deepseek-v4-flash` model. No second manuscript or later-half chapters were used. The earlier 28-chapter preparation made zero live calls and was superseded at the user's request.

**The automated grader credited all six requested core facts. This does not mean six flawless answers or proven continuity accuracy.** All six answers completed, with one overstated explanation, one weakly grounded answer and a quotation transcription error observed. Continuity testing remained incomplete when the frozen token cap was reached.

## Reader questions

| Question | Allowed through | Core answer | Automated fact credit |
| --- | --- | --- | --- |
| Who installed the faulty part? | Chapter 4 | Not established yet | 1/1 |
| Who holds the red notebook? | Chapter 6 | Laleh | 1/1 |
| How long is the ferry crossing? | Chapter 8 | Forty minutes | 1/1 |
| Has Otis died? | Chapter 7 | No; alive and ill | 1/1 |
| Is Joss stealing wages established as fact? | Chapter 4 | No | 1/1, with grounding limitation |
| Which thumb is Calder missing? | Chapter 8 | Left | 1/1 |

All **6/6 atomic requirements were assessed**. Five grader responses passed their contract initially; one needed a single quotation-format repair. The assistant's answers were never replaced or retried for a better result. Grading used the same configured model with independently validated literal answer/source quotations; independent human review is pending.

Answer-quality observations:

- The notebook answer identifies Laleh correctly but describes an implied handover and uncertain earlier custody too strongly. The prose explicitly places the notebook in Laleh's satchel. The grader flagged one unsupported interpretive statement.
- The wages answer reaches a compatible conclusion without retrieving the original rumor passage into final synthesis. Two duplicated derived-state records used retrieval space; later raw results were not admitted. It then offers unsolicited plot suggestions. This is a weaker answer than the core-fact score suggests.
- The ferry duration is correct, but a purported verbatim quotation repeats “the” where the manuscript does not. The semantic grader did not flag this transcription error. Literal validation of grader citations does not certify every quotation in an assistant answer.

## Retrieval and continuity findings

Three `get_story_state` calls supplied a one-based chapter number to the zero-based `chapterIndex` argument: 4 instead of 3, 6 instead of 5, and 7 instead of 6. The tool correctly refused out-of-range access; answers recovered through manuscript search. This is a concrete model/tool-contract issue, rather than evidence of missing checkpoints.

All eight chapters processed and committed real SQLite checkpoints, covering 12 extraction sections. However, **all eight reported incomplete continuity-finding coverage**. Candidate normalization rejected 48 rows for invalid or unanchored custody roles and 16 for invalid or unanchored propositions. These are rejected extraction rows, not 64 proven missed story errors. The long-form prose exposes evidence and pronoun/role handling limitations that short custody examples did not establish.

No continuity warnings were published on the clean chapters. This cannot establish specificity: the checker reported partial coverage, and the generated manuscript is not an independently certified error-free control.

Two small revisions were frozen before execution:

| Revision | What actually ran | Interpretation |
| --- | --- | --- |
| Chapter 5: missing left thumb described gripping a line | One extraction call; no warning published; candidate generation unavailable and summary fallback after cap exhaustion | Partial, unscored |
| Chapter 8: forty-two-year wall described as twelve years old | Extraction blocked before a provider call | Not executed, unscored |

The age change appears in dialogue and would require speaker-aware interpretation. Both checks reproduced their clean controls' automatically selected prior evidence; the exact target basis quotations were absent from those selected passages. No hand-picked evidence was supplied as a rescue. **Continuity recall is inconclusive; neither 0/2 nor 2/2 is justified.**

The original runner's top-level `status: complete` means its loops ended; it incorrectly overlooks a failed edit and partial processing. The separate [post-run audit](docs/milestones/M3_AI_QUALITY/REALISTIC_HALF_MANUSCRIPT_2026-10-21_RUN_1/POST_RUN_AUDIT.json) classifies coverage as **partially complete**. Original outputs were preserved. The evaluator should propagate stage/budget failures before another run.

## Test conditions and usage

The run rebuilt the eight-chapter index with the current application policies rather than relabeling old cached indexes. Questions went through the actual chat controller and local context tools, with two retrieval rounds, at most 6,000 retrieved characters and fresh history per question. Observed retrieval was 4,965–5,927 characters. The assistant saw question text and normal project metadata, not the answer key, target locations, chapter-generation plan or grader references. Full permitted original chapters were supplied only to the grader.

| Measure | Actual | Frozen cap |
| --- | ---: | ---: |
| Provider calls | 62 | 80 |
| Provider-reported tokens, all calls | 489,480 | — |
| Conservatively reserved estimated tokens | 1,195,298 | 1,200,000 |
| Elapsed live-run time | About 5 minutes 15 seconds | — |

Calls comprised 36 indexing calls, 18 chat calls, seven grader calls and one revision extraction. The next requested reservation exceeded the estimated-token cap, so further paid calls were blocked. Estimated reservations are not billed tokens. No extra budget, favorable reruns or production fixes were introduced during the frozen test.

All **302 frozen source hashes**, original corpus hashes, frozen inputs and 62 provider-input hashes matched after execution. Targeted lint passed. The four resized protocol tests passed; the shared controller, assessment and ledger checks had also passed before the run (26 checks including the original protocol tests).

This is a realistic local regression workflow on known generated prose, with a small question sample. It does not measure unseen-author generalization, later-half temporal transitions, hosted authentication, desktop UI behavior, author voice or overall product accuracy. Existing release gates remain open.

## Review artifacts

- [Frozen protocol](docs/milestones/M3_AI_QUALITY/REALISTIC_HALF_MANUSCRIPT_2026-10-21_RUN_1/PROTOCOL.json)
- [Frozen excerpt, questions and revisions](docs/milestones/M3_AI_QUALITY/REALISTIC_HALF_MANUSCRIPT_2026-10-21_RUN_1/INPUTS.json)
- [Unchanged results, answers, retrieval and stage diagnostics](docs/milestones/M3_AI_QUALITY/REALISTIC_HALF_MANUSCRIPT_2026-10-21_RUN_1/RESULTS.json)
- [Audited interpretation and coverage](docs/milestones/M3_AI_QUALITY/REALISTIC_HALF_MANUSCRIPT_2026-10-21_RUN_1/POST_RUN_AUDIT.json)
- [Actual provider requests, first responses and usage](docs/milestones/M3_AI_QUALITY/REALISTIC_HALF_MANUSCRIPT_2026-10-21_RUN_1/PROVIDER_CALLS.json)
- [Hash verification](docs/milestones/M3_AI_QUALITY/REALISTIC_HALF_MANUSCRIPT_2026-10-21_RUN_1/INTEGRITY.json)
- [Blank human-review form](docs/milestones/M3_AI_QUALITY/REALISTIC_HALF_MANUSCRIPT_2026-10-21_RUN_1/HUMAN_REVIEW.json)

The next fixes supported by this run are chapter-index argument clarity, duplicate-evidence budgeting, source-grounded explanations/quotation fidelity, and normalization coverage on narrative prose. A further continuity trial needs a separately frozen allocation that leaves room for its revision stages; this run does not supply their result.

## Completed continuity follow-up

The subsequently authorized [continuity-only live run](CONTINUITY_ACCURACY_2026-10-21.md) completed both edited chapters and both fresh controls without exhausting its budget. It missed the definite missing-thumb contradiction and produced no warning about the dialogue age discrepancy. All four passes still reported partial coverage. The previous six-question score and this run's original outputs remain unchanged.
