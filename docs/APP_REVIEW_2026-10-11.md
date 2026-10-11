**Application review — 11 October 2026**

The app has a useful foundation: a local writing workspace, an authenticated AI backend, explicit approval for canon changes, persistent project memory, staged continuity analysis, and encrypted cloud backups. The highest-value next work is making saving and evidence handling consistent across every workflow. The current architecture can support those changes while retaining Electron.

This review covers the current working tree, including changes that were already uncommitted when the review began. Application source was not edited. Recommendations below distinguish reproduced defects, findings established by code inspection, performance measurements, and product proposals.

**Scope and verification.** I inspected the renderer, desktop IPC and filesystem services, authentication, AI request orchestration, context construction, retrieval, outlines, project memory, style inference, continuity extraction, dynamic rule evaluation, critique, quotas, backups, and CI configuration. I ran the existing tests, correctness lint, full lint and production build. I also exercised selected functions and UI action handlers with controlled fake disk and provider responses.

| Check | Result |
| --- | --- |
| Existing Node regression tests | 207 passed; 0 failed |
| Grammar checks | 408 passed; 0 failed |
| Correctness lint | Passed across 189 source files |
| Production build | Passed, including sandboxed preload validation |
| Renderer chunk budget | Passed; largest JavaScript chunk approximately 397.9 kB against a 500 kB limit |
| Full lint with zero allowed warnings | Failed: 21 errors and 487 warnings |
| Targeted audit experiments | Reproduced seven failure scenarios described below |

The existing suites use mocks and temporary projects. This review did not call a paid AI provider, sign in to a live account, upload a backup, launch a packaged GUI, or perform interactive typing and accessibility tests. The stored rule-quality results include a prior live-provider run on 12 fixtures; I inspected that artifact but did not rerun it. Literary quality and real-user latency need separate evaluation.

Evidence is in [test output](/tmp/writing-app-review-tests.log), [lint output](/tmp/writing-app-review-lint.log), [build output](/tmp/writing-app-review-build.log), and [audit experiments](/tmp/writing-app-review-repros.log). The [temporary reproduction script](/tmp/writing-app-audit-repro.mjs) uses synthetic data and fake provider responses.

**How the AI currently works.** The renderer prepares recent conversation, snapshots, author preferences, a chapter index, context switches, and any saved outline. The backend verifies the account, loads owned canon, classifies intent, and creates a bounded prompt. The model can ask for canon, rules, manuscript passages, project memory, previous chats, or an approved outline. Local sources are resolved through desktop IPC; the backend resumes generation after receiving results. Chapter writing gets a review pass and produces a draft that the author chooses to apply. Separate workflows build manuscript observations and summaries or run full critique.

```mermaid
flowchart LR
  A[Shared editor and AI interface] --> B[Authenticated backend]
  B --> C[Owned canon and request controls]
  C --> D[AI provider]
  D --> E[Context requests]
  E --> F[Desktop IPC]
  F --> G[Local manuscript and memory]
  G --> B
  D --> H[Draft and review]
  H --> I[Author applies changes]
  I --> J[Local save and backup]
```

Several existing choices should be retained: source hashes; project UUIDs; account-scoped server canon; explicit canon approval; version-specific outline approval; exact-quote validation for review findings; bounded read-only tools; cancellation; resumable context builds; staged publication; atomic JSON writes; and backup integrity checks. Optional semantic embeddings already exist, with lexical fallback. A memory manager, cross-chat exclusion, critique workflow, snapshots and recovery-key export also already exist.

**Priority definitions.** P1 means fix before relying on or distributing the affected workflow. P2 means improve during the next reliability and performance cycle. P3 means larger product or deployment work whose urgency depends on intended use.

| Priority | Finding | Evidence |
| --- | --- | --- |
| P1 | AI draft actions can report success after a failed save | Reproduced |
| P1 | Summary-first retrieval accepts outdated observations | Reproduced |
| P1 | Arc retrieval can cross the permitted chapter boundary | Reproduced |
| P1 | Long-chapter summary fallback retains only the opening section | Reproduced |
| P1 | Explicit headers prevent some refreshed-token retries | Reproduced |
| P1 | Fallback response stream can mark truncated output complete | Reproduced |
| P2 | Story-facts switch is bypassed through manuscript search | Reproduced |
| P2 | Summary offsets are used as manuscript offsets | Code inspection |
| P2 | Enforced quota and reported remaining allowance use different ledgers | Code inspection |
| P2 | Search preparation and lexical ranking repeatedly scan large sources | Code inspection and synthetic timing |
| P2 | Editor recovery and chat streaming perform work too frequently | Code inspection; interactive profiling needed |
| P2 | Background AI tasks lack a unified priority and spending policy | Code inspection |
| P2 | Some failures lose coverage or operational status | Code inspection |
| P2 | Current full lint blocks the repository's CI checks | Command result |
| P3 | External Word edits, deployment scaling and web support need explicit designs | Code inspection and product scope |

**1. AI draft application must verify disk success — P1.** Both Create Chapter and Rewrite await updateItemContent but ignore its returned success flag. That store action catches failures and returns a failure object rather than throwing. The handlers then report success, close the dialog, and schedule style and story updates. Rewrite also dispatches editor:applyContent; the editor assigns the replacement as its last saved content and clears the dirty flag.

In the experiment, updateItemContent returned a simulated disk failure. Both handlers still emitted success notifications and dismissed the dialog. Rewrite still emitted the editor application event. This verifies the error-handling defect; it does not establish that a user's manuscript has already been lost.

Flush pending edits before taking the rewrite snapshot. Read the latest target state, verify the snapshot result, and require successful persistence before announcing success or marking the editor clean. Preserve the draft and recovery state on failure. Bind replacement to the target chapter ID and its source revision so intervening edits produce a reviewable conflict. The in-memory edit can remain visible, but it must remain explicitly unsaved.

Acceptance: a disk failure keeps the draft available, shows a failed-save state, emits no success notification, and leaves unsaved replacement content recoverable. A rewrite snapshot must include edits made immediately before opening the dialog.

Sources: [draft application handlers](</home/ahmed/Downloads/Programming Projects/Writing App/src/renderer/src/components/modals/ManuscriptDraftModal.jsx:91>), [save action](</home/ahmed/Downloads/Programming Projects/Writing App/src/renderer/src/store/slices/createFileSystemSlice.js:129>), [editor application handler](</home/ahmed/Downloads/Programming Projects/Writing App/src/renderer/src/components/editor/TiptapEditor.jsx:336>).

**2. Apply the same freshness policy to every retrieval path — P1.** The new summary-first branch calls StoryBrainManager.getChapterSummaries directly. That API returns stored summaries without inspecting current manuscript hashes. The branch also loads master state without the guard used by get_story_state. It does not reject stale records, changed chapter identities, or dependent observations after an earlier edit.

The experiment supplied a current manuscript with a silver key and an explicitly stale stored summary containing a brass key. Search returned the stale brass-key summary, while claiming the chapter was searched. The production summary API likewise provides stored records rather than prevalidated freshness.

Route all observation retrieval through a shared freshness service keyed by manifest order, chapter ID, source hash, and relevant rule/canon revision. Exclude dependent summaries and state after the first invalid chapter. Use current manuscript passages as fallback. A chapter with missing context should remain available for raw search.

Acceptance: editing, deleting, or reordering an earlier chapter cannot make chat reuse its outdated summary or downstream state; current passages remain searchable.

Sources: [summary-first retrieval](</home/ahmed/Downloads/Programming Projects/Writing App/src/main/services/projectContextTools.js:175>), [stored-summary API](</home/ahmed/Downloads/Programming Projects/Writing App/src/main/services/StoryBrainManager.js:743>), [existing freshness service](</home/ahmed/Downloads/Programming Projects/Writing App/src/main/services/storyContextStatus.js:46>).

**3. Check the end of an arc before admitting it — P1.** Arc retrieval permits a summary when its starting chapter is within the selected boundary. An arc can begin in chapter 1 and include chapter 5, so it must be admitted only when its ending chapter is also permitted.

The experiment restricted context to chapter 1 and successfully retrieved an arc describing a secret learned in chapter 5. Validate both ends, require a valid range, and apply freshness before ranking. Return accurate source ranges with arc results.

Extend this audit to the legacy getState fallback: when a chapter checkpoint is missing, it begins from the current aggregate master file and only reconstructs selected fields. Fields without historical reconstruction can retain later information. Prefer an explicit unavailable state over representing a partial reconstruction as a complete historical checkpoint.

Acceptance: an arc spanning chapters 1–5 is unavailable at boundaries 1–4, and appears at chapter 5 only when fresh. Test missing checkpoints and later character attributes too.

Sources: [arc filter](</home/ahmed/Downloads/Programming Projects/Writing App/src/main/services/projectContextTools.js:218>), [existing scoped summaries](</home/ahmed/Downloads/Programming Projects/Writing App/src/renderer/src/utils/storyContext.js:10>), [historical state fallback](</home/ahmed/Downloads/Programming Projects/Writing App/src/main/services/StoryBrainManager.js:995>).

**4. Preserve all extracted sections when summary generation fails — P1.** Chapter extraction initializes the final summary from the first section. It then makes a dedicated whole-chapter summary request. If that request fails, the catch keeps the first-section summary; later section summaries are not consolidated into the fallback. That partial summary is cached under the full chapter's extraction basis.

The experiment extracted two sections: one where Mira finds a key, and another where she destroys it. After a simulated summary-provider failure, the returned and cached summary included only finding the key.

Build fallback content from every completed section, preserving key events and section ranges. Record whether the summary is fully synthesized or an unsynthesized fallback. Either expose a degraded-but-complete summary or fail summary publication while retaining extraction progress. Do not mark an opening-only recap as covering a full chapter.

Acceptance: a summary failure preserves facts from the beginning and ending; retrying can replace degraded synthesis without paying to redo unchanged extraction.

Sources: [summary fallback and cache](</home/ahmed/Downloads/Programming Projects/Writing App/server/src/services/chapterExtraction.js:310>), [summary publication](</home/ahmed/Downloads/Programming Projects/Writing App/server/src/controllers/consistencyController.js:536>).

**5. Refreshed authentication must override stale caller headers — P1.** aiRequest constructs Authorization from its accessToken argument, then spreads caller headers over it. Many callers supply an Authorization header through getAuthHeaders. A refreshed token is consequently overwritten by the expired token on retry.

The experiment observed the expired token on both sends despite refresh returning a fresh token. Give the authentication layer final ownership of Authorization, and update the shared token state after a successful refresh. Deduplicate simultaneous refreshes and retry once.

Acceptance: a 401 followed by successful refresh sends the fresh token on the second request, including callers that supplied their original auth headers.

Sources: [request helper](</home/ahmed/Downloads/Programming Projects/Writing App/src/renderer/src/utils/aiRequest.js:3>), [caller header construction](</home/ahmed/Downloads/Programming Projects/Writing App/src/renderer/src/store/aiStore.js:33>).

**6. Validate completion in the fallback stream — P1.** The normal response checks finish_reason. The synthesis fallback used after unexpected or exhausted tool calls reads content and usage but never checks its terminal reason. A nonempty partial response can then receive metadata and DONE.

The experiment made the fallback end with finish_reason=length. The server emitted partial text and DONE without an error. Share one stream-consumption routine across normal and fallback responses. Preserve partial text with an incomplete state, validate the terminal reason, and offer an explicit continuation rather than success.

Add SSE heartbeats and account for response backpressure. Those are operational improvements inferred from the implementation; proxy-idle failures were not reproduced in this review.

Acceptance: length, interrupted connection, or absent terminal status cannot produce a complete draft through any response path.

Source: [fallback stream](</home/ahmed/Downloads/Programming Projects/Writing App/server/src/controllers/chatController.js:481>).

**7. Context switches must govern all source types — P2.** When story facts are disabled but narrative summaries are enabled, search_manuscript remains available and its new branch loads extracted character inventories, world rules, locations, and plot state. The experiment returned a character's inventory with useStoryFacts=false.

Apply source permissions before loading records. Define independent permissions for raw manuscript, narrative summaries, extracted observations, accepted rules, approved canon, draft attachment, and cross-chat memory. Keep the controls understandable to authors, and test their combinations.

Also check style guidance against the selected chapter boundary: writingStyleContext checks source hashes but does not scope inferred profile sources to that boundary. The current source samples are scoped, but a valid profile inferred from a later chapter can still supply earlier-context guidance. Decide whether whole-book style is intended and disclose that choice.

Sources: [tool selection](</home/ahmed/Downloads/Programming Projects/Writing App/server/src/services/contextLoop.js:63>), [observation retrieval](</home/ahmed/Downloads/Programming Projects/Writing App/src/main/services/projectContextTools.js:232>), [style context](</home/ahmed/Downloads/Programming Projects/Writing App/src/main/services/projectContextTools.js:564>).

**8. Keep offsets and coverage attached to the correct source — P2.** Summary previews return offsets measured inside the summary, then instruct the model to pass those offsets to read_manuscript_passage. That reader interprets them inside raw chapter prose. These are different coordinate systems. Arc and many master-state results also lack a direct expandable manuscript source.

Return sourceType and sourceId explicitly, with source-specific expansion tools. A summary expansion should read more summary text. Locating an original scene should use anchored evidence or a second targeted passage search. Store exact manuscript offsets during extraction when possible.

Summary-first retrieval reports searchedChapters equal to all permitted chapters, even when it reads no raw files. Report summaries searched, states searched, raw chapters searched, freshness status and unavailable sources separately. Partial coverage should be visible without implying exhaustive manuscript inspection.

Acceptance: following a summary result leads to the relevant source rather than an unrelated passage, and coverage describes the work actually performed.

Source: [preview offsets and coverage](</home/ahmed/Downloads/Programming Projects/Writing App/src/main/services/projectContextTools.js:335>).

**9. Reconcile usage and allowance accounting — P2.** Admission charges a conservative estimate of input plus maximum output before each provider call. Successful known usage is never reconciled with that reservation. Separately, MongoDB records provider-reported usage and the usage endpoint subtracts that actual usage from the same daily limit. The enforced allowance and reported remaining allowance can disagree.

Retaining reservations for failed or interrupted calls with unknown billing is sensible. For completed calls, settle known usage, retain unresolved exposure separately, and report the same authoritative allowance used for admission. This should be a transactional ledger if deployed across processes. Bind the accounting date to the request so UTC-midnight completions do not split enforcement and reporting into different days.

MongoDB unavailability currently causes usage recording to return without a durable retry. If usage affects entitlements or billing, add a durable outbox, idempotent request IDs, and reconciliation. Record provider/model, task, retries, cache usage, retrieval rounds, time to first text and outcome. Existing metrics are a useful starting point but do not contain all of these fields.

Sources: [reservation and request metrics](</home/ahmed/Downloads/Programming Projects/Writing App/server/src/services/aiRequestContext.js:70>), [actual usage and reported allowance](</home/ahmed/Downloads/Programming Projects/Writing App/server/src/services/aiUsageService.js:25>).

**Performance improvements with the clearest value.**

- **Index incrementally.** Every enabled semantic refresh prepares records by reading the whole manuscript and chat archive. Hashes avoid repeated embedding requests, but they do not avoid full source preparation. The new summary/state records are not included in searchDocuments, so that retrieval tier currently lacks matching stored embeddings. Maintain records by source ID and revision, update only changed documents, and cache parsed text and freshness information. Include summaries/state deliberately if semantic retrieval is intended for them. Sources: [index preparation](</home/ahmed/Downloads/Programming Projects/Writing App/src/main/services/projectContextTools.js:535>), [refresh trigger](</home/ahmed/Downloads/Programming Projects/Writing App/src/renderer/src/store/aiStore.js:982>), [embedding batches](</home/ahmed/Downloads/Programming Projects/Writing App/src/renderer/src/utils/semanticSearch.js:37>).
- **Precompute lexical tokens.** rankRecords retokenizes each record once for every query term, then again for scoring. A synthetic call over 3,000 approximately 1,475-character records with a six-term query took about 1.36 seconds in the final spot run, excluding disk, network and provider time. This is a specific data-path measurement, not an interactive latency benchmark. Cache token sets and document frequencies, or use an inverted index/SQLite FTS. Move large ranking work off the desktop main thread. Source: [ranking implementation](</home/ahmed/Downloads/Programming Projects/Writing App/src/shared/aiContext.js:22>).
- **Keep both compact retrieval and precise passage search.** Currently any summary/state match suppresses raw search. Broad matches can hide the exact detail the author asked for, and the tool schema exposes no way to force the raw tier even though implementation checks raw/tier fields. Add a valid evidence-search mode, query expansion and reranking. Preserve complete constraint comparisons for rule acceptance; top-k retrieval is appropriate for answering, not for proving that a new constraint is compatible with every existing constraint.
- **Reduce request payloads.** Retrieval prompts use only open-chapter metadata, yet the renderer sends the complete activeDocument content. It also sends all raw conversation history and all snapshots, with truncation occurring later on the server. Send metadata for source-directed retrieval and a bounded, coverage-aware conversation packet, while preserving full local history. Explicit attachments should remain a deliberate, separately identified operation. Sources: [request preparation](</home/ahmed/Downloads/Programming Projects/Writing App/src/renderer/src/store/aiStore.js:1060>), [metadata-only prompt attachment](</home/ahmed/Downloads/Programming Projects/Writing App/server/src/services/contextBuilder.js:1116>).
- **Reduce synchronous recovery work while retaining durability.** The editor serializes its full document and writes localStorage on every document change. Keep a small edit journal or use a worker-backed recovery store, coalescing expensive snapshots with bounded delay. Flush on lifecycle transitions, preserve failed writes, and measure typing latency before choosing intervals. Source: [per-edit recovery](</home/ahmed/Downloads/Programming Projects/Writing App/src/renderer/src/components/editor/TiptapEditor.jsx:929>).
- **Batch streamed UI updates.** Each content/reasoning token rebuilds session state; AIChatTab subscribes to the entire AI store and maps its messages. Narrow subscriptions, batch display changes per frame or short interval, keep streaming text local to the active message, and virtualize long chats where profiling warrants it. Persist bounded streaming checkpoints rather than full-history writes driven by every token. Sources: [stream updates](</home/ahmed/Downloads/Programming Projects/Writing App/src/renderer/src/store/aiStore.js:1195>), [chat subscriptions](</home/ahmed/Downloads/Programming Projects/Writing App/src/renderer/src/components/ui/AIChatTab.jsx:536>).
- **Queue background work behind author requests.** Style extraction, memory extraction, snapshots, semantic indexing and manuscript refresh can compete with chat under the two-active-request account limit. Add one priority queue with cancellation, source-version coalescing and reserved interactive capacity. Unchanged requests should not re-run expensive preparation. Do not parallelize sequential chapter state extraction; independent critique segments could use small bounded concurrency subject to provider limits.
- **Control automatic refresh spending.** The chat component schedules story analysis after manuscript saves and 30 seconds of inactivity. A small edit to an early chapter can require replay of dependent chapters. Add per-project manual/automatic refresh settings, a daily background allowance, an estimate before large rebuilds, and clear status. Replaying dependencies remains necessary for correctness.
- **Measure cache behavior.** Keep truly stable prompt instructions separate from changing session memory and project context. Use recorded cache-hit/miss usage and latency to assess improvements. DeepSeek describes cache reuse as matching persisted prefixes and best effort; a fixed cache lifetime or guaranteed full hit should not be assumed. [DeepSeek cache documentation](https://api-docs.deepseek.com/guides/kv_cache/)

**AI quality and reliability improvements.** The existing rule evaluator compares complete bounded sets and fails safely on incomplete comparisons. The stored 12-fixture live evaluation is encouraging but narrow. Expand evaluation across the whole writing workflow before choosing stronger models or increasing prompt sizes.

Create annotated manuscripts and expected answers for paraphrases, pronouns, aliases, revised chapters, flashbacks, future reveals, intentionally unreliable narration, scene changes, long chapter endings, conflicting memories, rejected ideas, and cross-chat recall. Measure evidence-supported answer accuracy, contradiction precision/recall, temporal leakage, outline adherence, voice preference, first-text latency, total latency and cost. Pair automated checks with author review; another model's judgment alone is insufficient.

Version prompts, models, extraction policy and summary policy in cache keys and analysis metadata. Extraction already includes an extraction version and model, while rule evaluation has a stronger prompt fingerprint. Consistent versioning makes provider or prompt changes reviewable and prevents outdated results being silently reused.

Validate nested extraction schemas, enums and length limits before merging. Current extraction validation establishes only a small set of top-level fields. A malformed entity or timeline shape can still reach normalization or state merges. JSON output helps produce parseable JSON; it does not replace application validation. DeepSeek also documents occasional empty output and the need for adequate output budgets. [DeepSeek JSON output documentation](https://api-docs.deepseek.com/guides/json_mode/)

Separate author instructions from attached manuscript text during automatic memory extraction. Attachments currently become part of the user-message string; a quote from fictional dialogue can satisfy exact-substring validation without proving an author preference. Keep the original instruction and source attachment as separate fields. Preserve source role, quote, approval and correction history, and offer a review inbox for consequential extracted decisions.

Require an appropriate evidence bundle for chapter writing and its review: approved outline, relevant accepted rules, selected canon, preceding scene state, and needed character details. Tools currently use auto choice, so supported review is bounded by the evidence the model elected to retrieve. Report what was checked and what remained unavailable. Avoid making an empty findings list imply a complete continuity audit.

Give inferred style a curated sample library. The current profile is refreshed from accepted generated chapters as well as author prose and carries prior guidance forward. Let the author select representative writing, exclude samples and reset the profile. This reduces the risk that repeated accepted AI drafts become the main source of the app's concept of the author's voice.

**Features most likely to help an author.**

| Proposed feature | Why it matters | Existing foundation |
| --- | --- | --- |
| Clickable evidence for AI answers and findings | Jump to the actual passage or canon record and verify the claim | Source IDs, hashes, quoted findings and manuscript offsets |
| Reviewable AI edits with selective acceptance | Compare changes, accept individual passages and preserve later edits | Draft artifacts, rewrite dialog and snapshot diff support |
| Explicit character knowledge and scene timeline | Track who knows a secret, when it is learned, and who possesses an item at a scene boundary | Character state, timeline beats and chapter checkpoints |
| One AI usage and background-task panel | Show effective allowance, active work, costs/estimates and pause controls | Usage endpoint, process disclosure and cancellation |
| Per-project AI data controls | Make automatic provider use and manuscript exposure understandable and controllable | Local editing and independent context switches |
| Scene/chapter writing constraints | Set POV, tense, target length, required beats and prohibited reveals, then validate the result | Outline approval, draft word count, style guidance and chapter review |
| Persistent finding dispositions | Mark a finding fixed, intentional or ignored with a reason and source version | Contradiction storage, rule decision history and scan results |
| Style sample selection | Ground voice guidance in author-selected passages | Existing inferred style and explicit style preferences |
| External-edit conflict review | Compare Word edits with current app content and recover either version | File watcher, companion JSON, hashes and snapshots |

Character knowledge deserves particular attention. Existing prompts tell the model to respect knowledge, but the state schema is mainly characters, inventory, injuries, locations and timeline beats. A scene-level knowledge record could retain fact ID, knower, acquisition event, source passage, belief reliability and reveal boundary. This is a larger addition; begin with secret/reveal tracking and stable scene IDs rather than a general-purpose graph rewrite.

Selective AI editing should support a selected scene or passage as well as whole-chapter replacement. Persist the original source revision and show a comparison before applying. Existing Retry controls already exist; improve their request identity and recovery semantics rather than adding another generic Retry button.

**Broader application recommendations.** The editor and backups already have useful recovery mechanisms. Remaining work concerns consistency of acknowledgements, external edits, and deployment behavior.

External DOCX changes need an explicit reload/compare workflow. The watcher handles additions and deletions but not change events; DOCX reads choose a companion JSON cache partly by timestamps. The full DOCX writer uses a direct binary write and catches generation errors before returning success after saving JSON. Preserve the latest editor state, publish DOCX atomically, and distinguish “manuscript saved” from “Word copy could not update.” Sources: [watcher](</home/ahmed/Downloads/Programming Projects/Writing App/src/main/services/watcherService.js:26>), [DOCX save](</home/ahmed/Downloads/Programming Projects/Writing App/src/main/services/fileManager.js:918>).

The backend currently relies on process-local concurrency, pending context continuations, and file-backed canon/quota data. That is an acknowledged single-process deployment design. Before multiple replicas, introduce shared transactional ownership/revision storage, distributed allowance control, and shared or deliberately sticky continuation handling. Stable private rule-receipt signing is already supported.

Add readiness checks for required storage and authentication dependencies, separate from the current process health response. Usage is silently skipped when MongoDB is disconnected. The server also logs uncaught exceptions and continues running; use graceful termination and a supervisor restart after fatal errors rather than serving from potentially inconsistent process state. Sources: [backend health and limiter](</home/ahmed/Downloads/Programming Projects/Writing App/server/src/app.js:17>), [fatal exception handler](</home/ahmed/Downloads/Programming Projects/Writing App/server/index.js:30>).

Use authenticated-account rate limits for costly work and separate auth/IP limits for login abuse. The current shared 150-request-per-IP window can make multiple users behind one network interfere, and repeated embeddings, analysis and backups consume requests alongside chat. Verify reverse-proxy handling in the actual deployment.

Review modal focus management, keyboard-only operation, close-button labels and screen-reader announcements. The project memory dialog has some accessibility metadata, but the generic confirmation dialog lacks dialog semantics and a managed focus cycle. This is code-inspection evidence; a full accessibility walkthrough remains necessary.

Clean the 21 lint errors and formatting warnings so the mandatory CI gate passes. Correctness lint and successful tests do not make full lint optional: the workflow runs strict lint before the later checks. Keep the app and landing pages in sensible lint scopes and remove duplicated implementations where they create maintenance work, without hiding genuine errors. Source: [CI checks](</home/ahmed/Downloads/Programming Projects/Writing App/.github/workflows/checks.yml:17>).

**Preparation for a later web version.** Begin by extracting a small platform interface for projects, document persistence, authentication, context tools, application events, export and recovery. The React editor and AI experience can then use Electron and web implementations. Main-process services currently also import renderer utilities; move shared source-text and ordering policy into the shared layer. Preserve existing local file formats.

A browser version needs browser/cloud persistence, browser login, scoped web origins, export adaptations and trustworthy save semantics. Shared-project editing additionally needs revisions and conflict resolution: encrypted backup publication is not an editing synchronization protocol. Existing approved-canon cloud storage and recovery keys also require a browser design. These are future architectural requirements, not reasons to migrate Electron now.

**Recommended delivery order.**

1. Fix disk-success acknowledgements, stale retrieval, arc boundaries, summary coverage, authentication refresh and fallback stream completion. Add targeted regressions around the real error boundaries.
2. Fix context switch bypass and source coordinates; reconcile allowance reporting; restore strict CI.
3. Add incremental search preparation, cached lexical ranking, smaller request payloads and measured UI batching. Add a priority queue and automatic-refresh spending controls.
4. Add source navigation and selective AI editing. Establish a wider manuscript evaluation set before increasing autonomy.
5. Add scene knowledge/reveal tracking, curated style samples and external-edit review as product demand warrants.
6. Extract the platform interface and design shared persistence when the web version becomes an active goal.

Use regression scenarios with measurable expected behavior, then a live author walkthrough: edit chapter 3 after a full analysis; ask an exact factual question; write at chapter 1 while chapter 5 contains a reveal; force a disk save failure; expire authentication; interrupt a long stream; and fail summary synthesis after multiple extracted sections. Track source accuracy and data recovery alongside response quality and speed.

The highest-priority outcome is that the app accurately tells the author what it saved, what evidence it used, and what it could not finish. That foundation will make both future features and a web version easier to trust.

