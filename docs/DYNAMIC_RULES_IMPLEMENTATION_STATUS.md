# Dynamic rules implementation and verification

Reviewed and updated 2026-10-06 against `DYNAMIC_RULES_IMPLEMENTATION_PLAN.md`.

## Delivered behavior

| Plan phase               | Implementation                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Contracts and authority  | Shared versioned policy, canonical text/evidence offsets, authenticated owner-scoped Bible revisions, durable `.ai/story-rules.json`, and accepted-only lore projections. Chapter-zero extraction includes canon. Raw lore is gated in both master and ledger merges.                                                                                                                                                                            |
| Initial review           | Story Bible → Story Rules supports a selectable opening chapter count, a scoped setup job, cached opening extraction, approve/edit/reject/defer/manual additions, and explicit completion with zero accepted rules. Author actions persist independently of analysis jobs. Bible entries retain their existing edit route.                                                                                                                       |
| Incremental maintenance  | All sections contribute candidates before chapter reconciliation. Complete constraint comparison uses bounded input and output groups, preserving comparisons between candidates across groups. Evidence and reliability gates, semantic duplicates, persistent known conflicts, explicit constraint-change assessments, and rejection/defer suppression control activation.                                                                     |
| Integration and recovery | Manual checks and automatic refresh share one runner. Rules stage before facts; publication verifies manuscript storage, rule revisions and canon revisions. A cross-file journal recovers every commit step. Cancellation, cached extraction reuse, stale rule coverage, chapter reordering, undo and dependent findings are covered. Chat and draft review share accepted-rule retrieval, with a small initial index and chapter boundaries.   |
| Migration and backup     | Legacy extracted lore becomes unapproved candidates through an idempotent import. Old automatic-policy decisions suspend until re-evaluation. Unreadable registries preserve their bytes and offer explicit last-snapshot restoration. Backup validates the uploaded rule/brain pair before publishing, and restore rejects incomplete commits and cross-project/owner metadata. Divergent copies retain the existing separate-restore behavior. |

The first user-started consistency check initializes story rules for a new registry and opens the initial author-review dialog before running full analysis. The dialog defaults to discovering the first two opening chapters, permits changing that range, and continues the check only after explicit review completion (or explicit disabling). An existing saved disabled preference is respected. Automatic additions can be paused without deleting decisions. “Preview automatic decisions for author review” provides shadow evaluation: supported proposals remain reviewable instead of activating automatically.

## First-check integration correction

A user-reported check on a new novel exposed an integration gap: the registry defaulted to disabled and the chat check called the analysis runner without invoking initial setup. The rule-review controls existed but the check did not lead the author to them. Additionally, the empty-Bible screen returned before rendering those controls.

`runReviewedStoryAnalysis` now initializes a new registry, waits for the author-review dialog, verifies explicit completion, and then invokes the shared analysis transaction. Opening discovery commits its proposals separately; no analysis job remains open while the author reviews. Cancelling preserves discovered proposals and prevents the full check/report. The later full pass reuses cached opening extraction and evaluates candidates against the approved foundation. The Story Bible exposes manuscript rule review even without initialized canon, and its navigation shows accepted/review counts. Settings changes have author audit history.

On-demand chat and chapter planning also explicitly instruct manuscript search for claims about saved passages, expansion to verify surrounding context, and chapter/title plus short exact quotations for factual answers. Search results disclose permitted/readable/unavailable chapter counts. Session settings and chapter boundaries still govern access; neither missing matches nor a few retrieved passages establish absence or conflict-free rules.

## Corrections made during implementation review

- A conflict without an identified target remains binding across later compatibility responses. Author resolution must identify an affected rule and include a decision note.
- Replacements and exceptions identify their targets even when a model assessment fails. An explanation cannot bypass a reported narrowing, broadening, weakening or replacement. Scoped exceptions preserve the original rule and undo removes the exception's dependent condition.
- The main process verifies a server-signed evaluation receipt through an authenticated endpoint, instead of repeating the model assessment. Receipts bind owner, project, chapter identity/order/hash, registry revision, comparison basis and expiry. `RULE_EVALUATION_SECRET` must be private and shared across backend workers; development uses a process-local key.
- HTTP candidate limits match the chapter evaluator. Output groups contain at most 12 assessments, with every other candidate retained as comparison context. Exhausted coverage remains incomplete and cannot authorize activation.
- Freshness includes current manuscript sources, Bible revisions and policy versions. Reordering follows stable chapter IDs. Later supporting evidence does not delay the original rule's introduction. Changed supporting citations do not invalidate a still-current establishing source.
- Final publication has a synchronous file fence covering DOCX and its editor cache, closing changes that occur during asynchronous checks. Concurrent author edits invalidate staged writes rather than being overwritten.
- Reports and context consumers exclude obsolete rule/canon/source findings and disclose incomplete comparisons. Author-approved constraints survive changed source passages, with outdated citations visible.

## Verification

Dedicated behavioral coverage lives in `test/story-rules.test.mjs`, alongside the existing extraction, context, desktop-integrity and AI workflow suites. It covers source anchoring, Unicode/repeated quotes, setup, rejection, conflicts, scope changes, output-group conflicts, revision races, crashes at all journal steps, snapshots, restore, publication fences, and unchanged/no-candidate call suppression.

Required gates: `npm test`, `npm run lint:correctness`, and `npm run build`. The build also verifies the preload contract and renderer chunk budgets.

Final results after the first-check correction: 180 automated tests passed, including 53 dedicated rule tests and an empty-Bible render regression; all 408 grammar checks passed; correctness lint reported zero errors; the production build and both build-contract checks passed. The workflow regressions cover a new novel's opening review before full analysis, cancellation, cached opening reuse, explicit disable, subsequent checks skipping setup, and explicit completion with an empty foundation.

The final live run covered 12 fixtures with zero unsupported acceptance, zero missed labeled conflicts, zero incomplete comparisons and zero unnecessary reviews. It used 12 semantic calls, 13,856 provider tokens and 16.3 seconds of combined evaluator latency. The static baseline used 32,370 tokens for its 12 full extraction calls. These are recorded measurements for this corpus and run, not guarantees for later requests.

A local storage benchmark with 1,000 rules and 1,000 history entries produced a 310,936-byte registry. Ten revision-checked atomic writes averaged 23.6 ms (maximum 28.7 ms). This supports retaining JSON storage for the current collection size; it is not a prediction for every device. Batch transition lookup maps avoid repeatedly scanning proposals and assessments.

The live provider evaluation and static-checker comparison are recorded in [STORY_RULES_QUALITY_RESULTS.json](STORY_RULES_QUALITY_RESULTS.json). Fixtures include realistic fiction, fantasy, mystery, flashbacks, unreliable narration, off-page transitions, withheld explanations, repeated demonstrations, paraphrased conflicts and narrowing explanations. The static baseline is the checker prompt at Git HEAD, before the uncommitted implementation.

Reproduce with:

```bash
node --env-file=server/.env scripts/evaluate-story-rules.cjs --live --baseline
```

This deliberately calls the configured provider. The report records every assessment, bounded retries, provider tokens, calls, latency and baseline findings. Technical failure stays pending. This is a small labeled release corpus, not proof of perfect natural-language conflict detection. Initial live runs exposed a narrowing falsely described as compatible; the added change assessment and self-reported-change guard addressed that failure. Results can vary between provider runs, including unnecessary manual review.

The comparison measures the compact evaluator against the old full static extraction prompt. It does not claim an equivalent reduction in total manuscript-analysis tokens: section extraction and narrative summarization still occur. No interactive desktop walkthrough was performed in this environment; the documented controls and IPC paths were built and exercised through automated contracts.
