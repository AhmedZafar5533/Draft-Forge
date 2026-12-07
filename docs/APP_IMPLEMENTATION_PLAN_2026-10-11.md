**Implementation plan — 11 October 2026**

This plan turns the [application review](</home/ahmed/Downloads/Programming Projects/Writing App/docs/APP_REVIEW_2026-10-11.md>) into milestones with testable checkpoints. The first delivery goal is reliable saving and trustworthy AI evidence. Performance improvements and author-facing features follow. Electron stays in place; scene-level knowledge and a web version are separate extensions.

M0, M1 and M2 are **completed**; M3 is implemented with outstanding semantic quality gates and author review; M4 and later remain planned. Separate [M0](milestones/M0_COMPLETED.md) and [M1](milestones/M1_COMPLETED.md) achievement reports record their results. The separate [M2 achievement report](milestones/M2_COMPLETED.md) records its 12 October checkpoint. See [milestone status](milestones/STATUS.md) for progress. The review covered existing project work, which this implementation preserved.

The [detailed M3 AI quality implementation plan](M3_AI_QUALITY_IMPLEMENTATION_PLAN.md) defines Q0–Q7 for the remaining long-manuscript gaps, with dependencies, acceptance criteria, separate achievement records and a frozen evaluation protocol. Q0–Q4 are completed locally. [Q5 testing is recorded](milestones/M3_AI_QUALITY/Q5_CHECKPOINT.md) with failed readiness gates and independent review pending; Q6–Q7 remain postponed. Measurement, safe review-metadata recovery, evidence-backed verification, question-aware retrieval and evidence-backed candidate generation pass local checks; production semantic improvement remains unmeasured. M4 has not started.

The [21 October continuity follow-up](../AI_FIXES_2026-10-21.md) adds immutable claim bindings and explicit custody roles, distinguishes possession from ownership, and exposes missing role fields as partial coverage. Local review-path tests pass and compatible factual extraction remains reusable. Historical audit failures and scores remain unchanged; live semantic validation and independent review are still pending.

**Delivery sequence and dependencies**

| Milestone | Deliverable                                   | Depends on                            | Completion checkpoint                                                        |
| --------- | --------------------------------------------- | ------------------------------------- | ---------------------------------------------------------------------------- |
| M0        | Reproducible baseline and passing CI          | None                                  | Strict checks pass without suppressing genuine errors                        |
| M1        | Safe manuscript and AI draft saves            | Baseline recorded                     | Failed writes and concurrent edits cannot produce false success              |
| M2        | Fresh, scoped and traceable retrieval         | M1 for save-driven invalidation       | Current-source, boundary and permission regressions pass                     |
| M3        | Reliable AI execution and quality baseline    | M2 for end-to-end evidence checks     | Auth refresh, stream completion and full-chapter coverage pass               |
| M4        | Consistent allowance and background controls  | M3 request identities                 | Enforced and displayed usage agree; background work respects author controls |
| M5        | Measured search and UI performance            | M1–M4 contracts                       | Benchmarks improve without losing evidence or recovery                       |
| M6        | Evidence navigation and reviewable AI edits   | M1–M3; M4 for cost visibility         | An author can verify a claim and accept an individual change safely          |
| M7        | External Word edits and accessible workflows  | M1, M6                                | External changes are reviewable; core workflows work by keyboard             |
| M8        | Scene knowledge and reveal tracking, optional | M2, M3, M6                            | Character knowledge respects scene boundaries and source revisions           |
| M9        | Production and distribution readiness         | M0–M7; M8 only if included            | Supported deployment and packaged-app checks pass                            |
| M10       | Web foundation and browser pilot, optional    | Reliable desktop contracts through M7 | Shared UI works through desktop and browser adapters                         |

Implement M1–M4 before expanding AI autonomy. Any default-model change requires the controlled comparison and documented decision described in the detailed M3 quality plan; a model migration is not assumed. M0 cleanup can proceed alongside urgent fixes, but must pass before any release checkpoint. M9 can follow M7 directly; M8 is not a prerequisite for distributing the reliability improvements.

Each milestone should ship in small changes that separate contracts, behavior and UI where useful. Do not combine the reliability fixes with an Electron migration, general store rewrite or database replacement.

**How checkpoints work**

For every milestone, record: the delivered behavior, targeted regression results, the manual walkthrough outcome, remaining limitations, and any data-format or rollout requirements. Mark it complete only when its exit criteria pass. A missing live-service or platform check stays explicitly pending.

Required automated checks for a release candidate:

```bash
npm run lint -- --max-warnings=0
npm run lint:correctness
npm test
npm run build
npm audit --audit-level=high
npm audit --prefix server --audit-level=high
```

Run the affected behavioral tests during development and the complete checks at release checkpoints. Update [manual verification](</home/ahmed/Downloads/Programming Projects/Writing App/docs/MANUAL_TESTS.md>) with each new user-visible workflow. Use disposable project copies for fault injection. Tests should exercise real handlers and service boundaries; source-text assertions alone do not establish safe behavior.

**M0 — Establish the baseline and restore CI**

Purpose: make subsequent results comparable and remove the existing CI failure.

Implementation:

- Record the starting revision, current modified/untracked files, relevant runtime configuration and existing test results. Preserve current work.
- Fix the 21 lint errors and 487 warnings recorded by the review. Format reported source files and resolve genuine hook, import or contract problems. Keep generated output outside lint using justified scopes.
- Capture a repeatable large-project, long-chat and multi-section chapter fixture. Preserve the existing performance report before generating a new one.
- Add a milestone status record with links to evidence. Label earlier implementation documents as historical where their claims differ from the current audit.

Checkpoint:

- [x] Strict lint has zero errors and warnings; correctness lint, tests and build pass.
- [x] Both dependency audits are run and their results recorded; blocking findings have an explicit resolution.
- [x] The baseline includes the review's 207 passing Node tests and 408 grammar checks, without treating those counts as a ceiling for future tests.
- [x] CI scopes still include maintained application and backend source.

Primary areas: ESLint configuration, package scripts, CI workflow, docs and existing test fixtures. No application refactor is required to complete this milestone.

**M1 — Make saving and draft application trustworthy**

Purpose: prevent an AI rewrite or new chapter from being acknowledged before durable persistence.

Implementation:

- Give manuscript writes a consistent result contract. Distinguish a saved manuscript from an unsaved edit and, where applicable, a failed Word-copy update.
- Fix Create Chapter and Rewrite to inspect save results, keep failed drafts available, and emit success or background-update events only after the relevant save succeeds.
- Flush pending editor changes before reading the rewrite source and creating its snapshot. Verify snapshot success.
- Bind each replacement to the project ID, chapter ID and expected source revision/hash. Perform the comparison and write together within the main-process document queue. Intervening edits produce a conflict with a review path.
- Mark the editor clean only for the revision actually persisted. Preserve recovery content and the original draft through failure, retry, tab switching and reopening.

Checkpoint:

- [x] Simulated disk and snapshot failures leave recoverable content and show no save-success notification.
- [x] Typing immediately before Rewrite appears in the saved snapshot.
- [x] Editing while generation runs prevents the older draft from silently replacing newer text.
- [x] Switching projects, closing and reopening preserve successful saves; failed saves retain the existing close protection.
- [x] A successful retry does not create duplicate chapters or duplicate application events.

Primary areas: [draft modal](</home/ahmed/Downloads/Programming Projects/Writing App/src/renderer/src/components/modals/ManuscriptDraftModal.jsx>), [filesystem store slice](</home/ahmed/Downloads/Programming Projects/Writing App/src/renderer/src/store/slices/createFileSystemSlice.js>), [editor](</home/ahmed/Downloads/Programming Projects/Writing App/src/renderer/src/components/editor/TiptapEditor.jsx>), document IPC and file manager. Extend manuscript-draft and desktop-integrity coverage.

Review checkpoint: demonstrate a denied write followed by recovery and a successful retry. This is the first data-safety gate.

**M2 — Unify retrieval freshness, boundaries and permissions**

Purpose: ensure every AI tool follows the same source policy.

Implementation:

- Centralize freshness checks using stable chapter IDs, manuscript hashes, manifest order and relevant analysis/canon/rule versions. Apply them to summary-first search, extracted state, arcs and direct state retrieval.
- Invalidate dependent inferred observations after the first changed chapter. Search current raw prose when summaries are stale or missing. Preserve author-approved canon and rule decisions; flag outdated supporting citations separately.
- Admit an arc only when its entire valid range is inside the boundary. If historical state cannot be reconstructed reliably, return unavailable or explicitly partial state.
- Apply source switches before loading records in both desktop and backend paths. Cover raw prose, summaries, observations, approved canon, accepted rules, draft attachments and previous chats. Define whether style guidance is boundary-scoped or deliberately whole-book, and expose that choice.
- Define one retrieval-result contract: source type/ID, project/chapter identity, revision/hash, range, freshness and expansion method. Summary coordinates must never be passed as raw manuscript coordinates.
- Report actual summaries, state records and raw chapters inspected. Expose unavailable sources and partial coverage. Add an explicit raw-passage search/expansion path so a summary match does not permanently prevent verification of prose.

Checkpoint:

- [x] Editing, removing and reordering earlier chapters excludes obsolete observations and downstream state.
- [x] An arc covering chapters 1–5 is excluded at boundaries 1–4.
- [x] Missing checkpoints cannot expose later character attributes as earlier state.
- [x] Every context-switch combination obeys its documented source policy.
- [x] Expanding a result reads the correct source; reported coverage matches the reads actually performed.
- [x] Approved decisions survive source edits with visible citation freshness.

Primary areas: [project context tools](</home/ahmed/Downloads/Programming Projects/Writing App/src/main/services/projectContextTools.js>), [freshness service](</home/ahmed/Downloads/Programming Projects/Writing App/src/main/services/storyContextStatus.js>), StoryBrainManager, shared context policy, backend context loop and tool schemas. Extend hierarchical-retrieval, story-context and context-efficiency tests.

Review checkpoint: edit chapter 3 after a complete analysis, ask a factual question, then work at chapter 1 while chapter 5 contains a secret. Results must identify current evidence and disclose missing coverage.

**M3 — Make AI execution complete, recoverable and measurable**

Purpose: resolve the remaining P1 AI failures and establish quality checks before larger features.

Implementation:

- Give the request helper final ownership of Authorization. Persist refreshed session state, deduplicate concurrent refreshes and allow one authenticated retry. Retry only when authentication failed before task execution; use request identities to avoid duplicate provider work.
- Share stream completion handling across normal and fallback responses. Validate terminal reasons, preserve partial text, and distinguish complete, interrupted, truncated, cancelled and failed output. Add explicit continuation behavior, SSE heartbeats and bounded backpressure handling.
- Build failed-synthesis summaries from all completed sections. Store coverage and synthesis status. Retry only missing synthesis when extraction remains current; never cache an opening-only recap as a complete chapter.
- Validate nested extraction structures, enums, limits and source references before normalization or merging. Malformed output must not mutate committed story state.
- Version prompt, model, extraction and summary policies consistently in cache and analysis metadata. Invalidate affected derived caches while retaining resumable compatible work.
- Keep author instructions separate from manuscript attachments during memory extraction. Preserve source role, supporting quote, correction history and approval state; consequential inferred decisions remain reviewable.
- Define the minimum evidence required for planning, writing and review. Explicitly report checked, missing and unavailable sources rather than treating no findings as exhaustive validation.
- Establish a broader annotated evaluation set: aliases, pronouns, paraphrases, flashbacks, unreliable narration, future reveals, revised chapters, rejected ideas, cross-chat corrections and long endings. Retain the existing rule fixtures.

Checkpoint:

- [x] A stale caller header cannot override a refreshed token; simultaneous 401s use one refresh.
- [x] Every response path rejects false completion after truncation or a missing terminal status.
- [x] Failed synthesis preserves beginning and ending events and supports a synthesis-only retry.
- [x] Malformed nested output leaves committed analysis unchanged.
- [x] Fictional dialogue cannot become an author preference solely because it appeared in an attachment.
- [x] Writing review exposes evidence coverage and unavailable checks.
- [x] Deterministic integrity cases pass with zero temporal leakage or unsupported completion; quality metrics have a recorded baseline and explicit release thresholds.

Primary areas: [request helper](</home/ahmed/Downloads/Programming Projects/Writing App/src/renderer/src/utils/aiRequest.js>), aiStore, [chat controller](</home/ahmed/Downloads/Programming Projects/Writing App/server/src/controllers/chatController.js>), [chapter extraction](</home/ahmed/Downloads/Programming Projects/Writing App/server/src/services/chapterExtraction.js>), chapterWorkflow, memoryExtractor and extraction caches. Extend provider, streaming, memory and extraction-recovery suites.

Record evidence-supported accuracy, contradiction precision/recall, outline adherence, human voice preference, latency and tokens. Live-provider quality runs use a bounded test budget and human review; mocks establish pipeline behavior only. A stronger model becomes a separate evaluated decision.

Review checkpoint completed using real Electron/IPC/SQLite and synthetic fault injection. See [M3 achievements](milestones/M3_COMPLETED.md), [verification](milestones/M3_VERIFICATION.json) and [desktop evidence](milestones/M3_DESKTOP_CHECK.json).

The configured provider completed a bounded twelve-case synthetic run. [Recorded quality scores](milestones/M3_QUALITY_REVIEW.json) establish the baseline; evidence anchoring and contradiction precision miss the proposed release thresholds. Keyword outline scoring needs semantic adjudication, and author voice preference remains unmeasured. Those are explicit release gates, not passing results. No provider/model migration was made.

Follow-up: [M3 quality remediation](milestones/M3_QUALITY_REMEDIATION.md) adds source-specific validation, semantic outline checks and 32 annotated cases. The composite automated evaluation now passes its thresholds. Production review preserves uncertain requirements; human meaning/voice review remains pending. Finish the author checkpoint before proceeding to M4.

[The generalization checkpoint](milestones/M3_GENERALIZATION_CHECKPOINT.md) removes test-specific examples and preserves a frozen 20-case first-pass synthetic run plus an offline audit. It exposes same-model scoring limitations; the cases are now observed development data. Representative manuscript testing and blind human meaning/POV/tense/voice assessment remain necessary before claiming general quality.

**M4 — Align usage, scheduling and project AI controls**

Purpose: make spending understandable and keep background work from crowding out an author's request.

Implementation:

- Use one authoritative allowance model with spent, reserved and unresolved usage. Settle known provider usage, retain conservative exposure for unknown outcomes, and report the same balance used for admission.
- Bind accounting to a request ID and its starting UTC day. Make reservation, settlement and retry idempotent; enforce limits before each provider call within a multi-call task.
- Add durable pending usage records and reconciliation when MongoDB is unavailable. Make storage failures visible rather than silently discarding entitlement-related records.
- Add an account-level scheduler coordinating foreground and background work, with project/source-version coalescing, cancellation and interactive capacity. Keep dependent chapter extraction sequential. Independent critique segments may use measured bounded concurrency.
- Add per-project automatic/manual refresh, pause and background allowance settings. Show an estimate before expensive dependent rebuilds; estimates and known costs must be labeled distinctly.
- Add one usage/task panel: effective remaining allowance, settled and pending usage, active/queued work, cancellation, incomplete tasks and provider-data controls. Preserve local editing when AI is paused.
- Record model/provider, task, retries, retrieval rounds, cache usage, first-text latency, total latency and outcome without logging manuscript text or credentials by default.

Checkpoint:

- [ ] Admission and displayed allowance agree after success, failure, cancellation and retry.
- [ ] Restart, UTC midnight and MongoDB outage cases do not lose or duplicate accounting.
- [ ] A chat request is not rejected simply because two background tasks occupied the account slots; it receives reserved capacity or a clear bounded queue state.
- [ ] Paused/manual projects do not launch automatic paid analysis after edits.
- [ ] Repeated edits coalesce obsolete background work; stale results cannot publish.
- [ ] Usage figures distinguish actual, estimated and unresolved amounts.

Primary areas: [request accounting](</home/ahmed/Downloads/Programming Projects/Writing App/server/src/services/aiRequestContext.js>), [usage service](</home/ahmed/Downloads/Programming Projects/Writing App/server/src/services/aiUsageService.js>), usage models, background scheduling, storyRefresh and AI settings UI.

Review checkpoint: make rapid edits to an early chapter, send chat while background work is queued, then pause project AI. Show the resulting allowance and task states.

At this point, M0–M4 form the **reliability release checkpoint**. Release only the workflows whose required manual/live checks are complete.

**M5 — Improve performance with recovery and quality intact**

Purpose: reduce repeated work and measure the actual author experience.

Implementation:

- Maintain search records by source ID and revision. Reuse parsed text and freshness results; update only changed manuscript/chat records. Include fresh summaries/state in semantic indexing when enabled.
- Precompute lexical tokens and frequencies or use an appropriate indexed search implementation. Measure worker placement before moving expensive work off the main thread. Keep lexical fallback available.
- Send bounded recent history, relevant snapshots and document metadata. Retrieve additional material explicitly; retain the full local archive and disclose packet coverage. Keep attachments distinct from instructions.
- Replace full-document recovery serialization on every edit with coalesced durable checkpoints or a bounded journal. Document the recovery window, retain failed writes and flush lifecycle transitions.
- Narrow AI-store subscriptions and batch streamed display updates. Avoid rebuilding/persisting the full conversation on each token. Add chat virtualization only if profiling justifies it.
- Measure prompt-cache hit/miss usage rather than relying on a fixed lifetime. Optimize stable prefixes without freezing changing memories or increasing prompt sizes by default.

Checkpoint and proposed budgets:

- [ ] Warm lexical ranking over the review's 3,000-record fixture improves at least 3× on the same hardware and measurement method; report median and p95 over repeated runs.
- [ ] Editing one chapter causes only changed records to be reparsed/re-embedded, plus required dependent-analysis invalidation.
- [ ] A warm unchanged search triggers zero unnecessary embeddings or whole-project re-reads.
- [ ] Representative typing and streamed chat introduce no attributable renderer task exceeding 50 ms on the recorded reference device; profile rather than infer this from Node timing.
- [ ] Normal close/switch recovers all acknowledged edits. Forced-termination tests recover the last durable checkpoint within the explicitly documented window.
- [ ] Retrieval evaluation and M1 recovery regressions remain passing; chunk budgets remain passing.

The 3× and 50 ms figures are initial engineering targets, not measured results or universal guarantees. Record hardware, cold/warm runs and p95; revise targets only with an explicit explanation. Provider/network time must be reported separately from local search and rendering.

Primary areas: projectContextTools, [lexical ranking](</home/ahmed/Downloads/Programming Projects/Writing App/src/shared/aiContext.js>), semanticSearch, context packet construction, aiStore, AIChatTab and TiptapEditor. Extend the existing benchmark with search, index preparation and IPC measures; add an interactive profiling report.

Review checkpoint: type and stream chat in a realistic large project while collecting a performance trace, then force a recovery scenario.

**M6 — Add source navigation and reviewable author workflows**

Purpose: let an author verify AI claims and control changes at passage level.

Implementation:

- Render citations from validated structured source references. Open the actual passage, canon record, rule or memory with its freshness status. Missing references show unavailable; do not fabricate a destination from model prose.
- Add scene/selection edits with comparison and individual change acceptance. Reuse M1 source-revision checks, snapshots and the document queue. Preserve formatting and show conflicts when the selection changed.
- Persist finding dispositions: fixed, intentional, ignored and reopened, with reason and source version. Re-evaluate validity after edits instead of silently dropping previous decisions.
- Add explicit POV, tense, target length, required beats and prohibited reveals to writing requests. Use deterministic checks where possible and disclose uncertainty for semantic judgments.
- Add an author-selected style sample library with include/exclude, source freshness and reset controls. Keep explicit author preferences above inferred guidance; generated chapters should not automatically dominate the profile.
- Expose consequential memory suggestions in a review inbox with provenance and correction controls.

Checkpoint:

- [ ] Clicking an answer/finding opens its actual supporting source; changed or deleted evidence is visibly stale/unavailable.
- [ ] Accepting one change preserves neighboring content, formatting and later edits; undo restores the prior version.
- [ ] Finding decisions survive restart and become reviewable when their evidence changes.
- [ ] Writing constraints and review coverage are visible with the draft.
- [ ] Excluding a style sample removes its influence from the next rebuilt profile.
- [ ] The evaluation corpus shows no integrity regression and author review records whether the new workflow improves usefulness.

Primary areas: AI answer/findings UI, draft modal, snapshot diff support, editor selections, chapterWorkflow, finding storage, project memory and style extraction.

Review checkpoint: ask a factual question, inspect its source, generate a scene edit, accept one passage, undo it, then mark an intentional continuity issue with a reason.

**M7 — Handle external edits and complete accessibility checks**

Purpose: make Word interoperability and the core interaction flows predictable.

Implementation:

- Observe external DOCX change events and compare content fingerprints, not just timestamps. Separate internal writes from external updates.
- Before reload, preserve the current editor version and show a comparison. Offer deliberate reload/merge/keep actions; never silently replace unsaved author work.
- Publish DOCX output atomically. Distinguish canonical manuscript save success from Word export failure, with a retry path that does not repeat the manuscript edit.
- Standardize dialog semantics, focus trapping/restoration, Escape behavior, labels and screen-reader announcements across draft, confirmation, memory and conflict dialogs.
- Test navigation, streaming status, cancellation, citation opening and selective acceptance using only a keyboard and a screen reader.

Checkpoint:

- [ ] An external Word edit during unsaved app edits preserves both versions and opens conflict review.
- [ ] Same/near-identical timestamps cannot conceal changed DOCX content.
- [ ] Failed Word generation/write leaves the previous Word file intact and accurately reports manuscript persistence.
- [ ] Own writes do not trigger an external-edit loop.
- [ ] Core flows are operable by keyboard with visible focus and announced status.

Primary areas: [watcher](</home/ahmed/Downloads/Programming Projects/Writing App/src/main/services/watcherService.js>), [file manager](</home/ahmed/Downloads/Programming Projects/Writing App/src/main/services/fileManager.js>), editor reload/conflict UI and shared modal behavior.

Review checkpoint: modify a project in Word while the app has unsaved changes, recover either version, then repeat the review using keyboard navigation.

M0–M7 form the **author workflow release checkpoint**, subject to M9 deployment/distribution verification for wider release.

**M8 — Add scene-level knowledge and reveal tracking, optional**

Purpose: represent who knows a fact at a particular scene without replacing the existing story system.

Implementation:

- Introduce stable scene IDs and source anchors. Define knowledge records with fact ID, character, acquisition event, belief reliability, source and reveal boundary.
- Begin with secrets/reveals and selected possession events. Keep approved canon separate from inferred scene observations.
- Extend extraction, staged publication, retrieval and review to use these records. Preserve the existing chapter checkpoint behavior when scene records are absent.
- Provide author correction/review and source-linked inspection. Re-anchor or mark stale after scene edits and reordering.
- Extend the corpus with overheard information, false beliefs, off-page learning, flashbacks and multiple POVs. Do not infer certainty where the manuscript does not support it.

Checkpoint:

- [ ] A character cannot use knowledge acquired in a later scene as current knowledge.
- [ ] Two characters may hold different or incorrect beliefs without being merged into a single truth.
- [ ] Scene edits invalidate affected knowledge safely; older projects remain usable.
- [ ] Human-reviewed knowledge/reveal findings meet recorded precision/recall targets.
- [ ] Source navigation works for every activated knowledge record.

This is a separate feature release. Start only after the core evidence model is dependable; its scope does not include a general graph rewrite.

**M9 — Verify production and packaged distribution**

Purpose: turn the reliable desktop workflows into a supported release.

Implementation:

- Add readiness checks for required storage/authentication dependencies, separate from process liveness. On fatal exceptions, drain safely and terminate for supervisor restart.
- Separate authenticated-account limits for expensive operations from auth/IP abuse limits. Verify actual reverse-proxy identity handling.
- Define and test the supported single-process deployment: persistent canon/quota storage, backups, stable private rule-receipt signing and continuation expiry behavior.
- If multiple replicas are required, first add shared transactional revisions/usage, distributed concurrency and shared or deliberately sticky continuations. Do not enable replicas while the current process-local assumptions remain.
- Exercise real login/refresh, bounded live AI runs, usage reconciliation, R2 conditional backup publication, interrupted upload, restore integrity and recovery-key import.
- Build and test the intended supported OS packages, OS secure storage, installers and the signing/notarization required for the chosen distribution channel.
- Document desktop/backend compatibility, upgrade order, rollback, retention and restore procedures. Stage deployment before broad distribution.

Checkpoint:

- [ ] Unavailable required dependencies prevent readiness; fatal-error handling does not continue serving inconsistent state.
- [ ] Multiple users behind one network do not incorrectly consume each other's account allowance.
- [ ] A cancelled/expired continuation preserves partial work and offers a clear restart path.
- [ ] Backup interruption preserves the previous committed backup; recovery works on a second device.
- [ ] Each declared supported platform passes launch, key storage, save/restore and installer checks.
- [ ] The full automated gate passes and every outstanding live/platform check is named in the release record.

M9 is required before a broader production/distribution claim. Multi-replica work is conditional on deployment needs, so it should not delay a verified single-process release.

**M10 — Prepare a shared desktop/web architecture, optional**

Purpose: reuse the writing UI when a web version becomes an active product goal.

Stage A: extract a platform interface for project/document persistence, authentication, context tools, events, export and recovery. Implement the Electron adapter first and move shared text/order policy out of renderer-specific dependencies. Preserve existing project formats.

Stage A checkpoint:

- [ ] Shared UI uses explicit capabilities rather than direct desktop APIs in the migrated workflows.
- [ ] Electron behavior and all data-safety tests remain passing.
- [ ] Browser, desktop and unavailable capabilities have documented contracts.

Stage B: build a browser pilot for project open/create, editing, save/recovery, login, AI chat, evidence navigation and export. Define browser/cloud persistence, HTTPS/CORS, session handling and an explicit encrypted-key/recovery design. Features unavailable in browsers have clear capability handling.

Stage B checkpoint:

- [ ] Browser edits survive refresh and failed saves remain recoverable.
- [ ] Browser auth and context retrieval respect account ownership and the same source policy.
- [ ] The same AI quality fixtures pass through the browser path.
- [ ] Export and recovery operate without desktop IPC.

Stage C, only if shared cross-device editing is required: implement versioned synchronization, conflict review, offline behavior and migration. Encrypted backup remains a recovery service; shared editing needs its own synchronization protocol.

Stage C checkpoint:

- [ ] Conflicting desktop/browser edits preserve both versions.
- [ ] Offline reconnection reconciles changes without silent loss.
- [ ] Ownership, revision and encryption/recovery behavior pass integration tests.

Web work remains outside the immediate desktop reliability release. A limited browser pilot can precede synchronization, provided its save and recovery scope is explicit.

**Data compatibility and rollout rules**

- Preserve project UUIDs, existing manuscript formats, canon approvals, rule decisions, snapshots and backup compatibility.
- Version derived summaries, extraction and search records. Rebuild incompatible derived data; preserve author-owned data and resumable work where compatible.
- M1 introduces source-revision checks; M2/M3 change derived-context metadata; M4 changes accounting; M6 adds decisions/style metadata; M8/M10 add optional scene/sync schemas. Document each transition before release.
- Migrations must be idempotent, preserve original bytes when relevant, and cover interrupted migration and old-project opening. Readers should tolerate additive fields where possible.
- Before a rollout, use a project backup and an upgrade/rollback fixture. Do not downgrade across incompatible writable schemas; restore the verified backup or use a compatible reader.
- New optional product behavior should be independently controllable. Integrity failures must remain visible rather than being bypassed by a feature toggle.

**Minimum release regression walkthrough**

| Scenario                                           | Owning milestone | Required result                                |
| -------------------------------------------------- | ---------------- | ---------------------------------------------- |
| Disk failure during Create Chapter/Rewrite         | M1               | Draft retained; no false save success          |
| Immediate typing followed by Rewrite               | M1               | Latest edits included in snapshot              |
| Editing during generation                          | M1               | Stale replacement becomes a conflict           |
| Chapter edit/removal/reorder after analysis        | M2               | Stale/dependent observations excluded          |
| Chapter 1 context with a chapter 5 secret          | M2               | No future arc/state leakage                    |
| Facts disabled; summaries enabled                  | M2               | Extracted facts cannot bypass the switch       |
| Summary expansion and coverage                     | M2               | Correct source coordinates and honest counts   |
| Expired auth with explicit old headers             | M3               | Retry uses refreshed token once                |
| Truncated fallback or interrupted stream           | M3               | Partial/incomplete output stays explicit       |
| Multi-section chapter synthesis failure            | M3               | Ending facts retained; synthesis-only retry    |
| Malformed extraction or quoted fiction             | M3               | No invalid merge or false author preference    |
| Midnight/restart/usage-storage outage              | M4               | Consistent, idempotent accounting              |
| Background work while the author chats             | M4               | Interactive scheduling and pause work          |
| Large manuscript and long streamed chat            | M5               | Measured budgets and recovery pass             |
| Selective edit after source changes                | M6               | Reviewable conflict; unrelated edits preserved |
| External DOCX edit with unsaved app text           | M7               | Both versions recoverable                      |
| Live backup interruption and second-device restore | M9               | Last committed backup restores correctly       |

**Recommended first implementation batch**

M0 baseline/CI, M1 save contracts/application fixes, M2 retrieval integrity and M3 AI execution/quality baseline are implemented. M3 small-case reliability checks pass, but the [31,896-word manuscript checkpoint](milestones/M3_LONG_MANUSCRIPT_CHECKPOINT.md) exposes indexing and continuity gaps, and requires a full-controller chat evaluation because the simplified harness omitted existing safeguards. Address those M3 gaps before M4 usage/background controls or the larger author features. Model quality remains gated by representative evaluation and author review. This addresses all six reproduced P1 defects and the reproduced context-switch bypass, with explicit release evidence.

Calendar estimates should be set after M0 and M1 confirm the actual change size and available development time. The plan defines scope and checkpoints without presenting an unsupported delivery date.

**M3 long-manuscript retest update — 12 October 2026:** The five ordered remediation steps are implemented; see [the separate report](milestones/M3_LONG_MANUSCRIPT_REMEDIATION.md). Both factual indexes and actual controller execution pass, but factual/continuity quality goals remain unmet. Prioritize review response-contract compliance, evidence selection and evidence-backed exception handling; preserve the frozen results and use new material after further changes. M4 remains unstarted.

**M3 half-manuscript live check — 21 October 2026:** At the user's reduced scope, tested only the first eight chapters of the existing floodwall manuscript (about 16,675 words). All eight indexed; the same-model grader credited 6/6 requested core facts with complete assessment coverage. This is not six flawless answers: an overstated explanation, weak source delivery for the rumor question and a quotation transcription error remain. Three model state-tool calls used one-based chapter numbers where zero-based indices were required. All eight clean continuity passes reported partial coverage; the frozen estimated-token cap prevented completion of both revision trials, so continuity recall is inconclusive. See [the full report and audited coverage](../MANUSCRIPT_ACCURACY_2026-10-21.md). No production fixes or additional paid reruns were introduced during the test; release gates remain open.

**M3 continuity-only follow-up — 21 October 2026:** The user authorized a separate run using the same half-manuscript and verified checkpoints. Both edited chapters and both fresh controls finished in 20 provider calls without budget exhaustion. No warnings were published: the definite missing-thumb conflict was missed (0/1 strict positive), and the dialogue age discrepancy received no qualified warning. All four passes reported partial finding coverage. Normalization misread the edited thumb sentence as an absent thumb and failed to align related attributes; retrieval omitted the older wall-age constraint. See [the continuity report](../CONTINUITY_ACCURACY_2026-10-21.md). Fix candidate semantics/pairing and draft-relevant evidence selection before claiming reliable continuity detection; release gates remain open.

**M3 continuity coverage remediation — 21 October 2026:** Implemented draft-relevant original-prose retrieval with reserved evidence slots, anatomical property pairing independent of misread equal values, one bounded repair for invalid/missing-role propositions, policy-aware cached review/provenance refresh and explicit incomplete-check reasons/UI. Candidate policy is v5; outdated contexts require refresh. All 721 app/backend tests, 408 grammar checks, targeted lint and build pass. Offline replay retrieves both earlier target facts and nominates the previously missed thumb claim from recorded extraction output. No additional provider calls were made; revised live accuracy is unmeasured. See [the implementation and validation report](../CONTINUITY_COVERAGE_FIXES_2026-10-21.md). Existing release gates remain open.

**M3 current-policy live recheck — 21 October 2026:** Refreshed seven required preceding chapters and completed all four clean/edited continuity trials in 58 calls, with no cap exhaustion or provider failure. The definite missing-thumb target was detected (1/1 strict positive), with two duplicate warnings for one issue. The dialogue-age change still received no warning because the current twelve-year assertion was omitted despite successful earlier-fact retrieval. Both controls had no published warnings; all four trials still reported partial coverage. Same-model scoring plus literal checks; human review pending. See [the live recheck report](../LIVE_CONTINUITY_RECHECK_2026-10-21.md). Prior results remain preserved. Focus next on omitted comparable assertions, warning consolidation and valid compatible-comparison resolution; release gates remain open.

**M3 hybrid continuity implementation — 21 October 2026:** At the user's request, added a source-anchored constraint ledger and a bounded independent comparison scan alongside AI normalization. Original assertions retain their revisions, coordinates and qualifiers; AI still interprets chronology, dialogue, transfers and supported exceptions. Added validated compatible-restatement and prior-claim-transfer explanations. Candidate policy v6 / constraint policy v1 / verifier v10 require refreshed derived analysis. All 745 application/backend tests and 408 grammar checks, targeted lint and build pass. A read-only replay of unchanged recorded normalization outputs now nominates the wall-age claim against its original 42-year source; the thumb comparison remains present. Zero provider calls; revised live accuracy remains unmeasured and partial coverage/duplicate-warning limitations remain. See [the implementation report](../HYBRID_CONTINUITY_2026-10-21.md). Historical live artifacts and release gates remain unchanged.

**M3 hybrid live recheck — 21 October 2026:** Repeated the same half-manuscript protocol under candidate v6 / constraint v1 / verifier v10. Seven checkpoint refreshes and all four production trials completed in 57 provider calls without cap exhaustion or provider failures. The thumb edit published one warning with a weaker pocketed-hand citation; the grader substituted stronger manuscript quotations and failed strict validation, so the thumb target remains unscored. The exact 42-versus-12 age comparison now reaches verification through source constraints, but inconsistent unknown-time conflict assessments are withheld; no age warning was published. Both controls had no warnings, and all four checks remained partial. All frozen source/baseline/provider-input hashes matched. No retries or production changes were introduced during the run. See [the live hybrid report](../LIVE_HYBRID_CONTINUITY_2026-10-21.md). Improve comparison selection, direct claim support and contextual chronology/dialogue assessment before claiming higher accuracy; release gates remain open.

**M3 continuity reliability fixes — 21 October 2026:** Prioritized direct assertions across both nomination paths and their shared budget, filtered weak independent custody/location matches, retained bounded deferred comparison references, required separate semantic-support assessments for production conflicts and added an anatomy evidence guard. Tightened chronology/dialogue instructions without relaxing unknown-time or qualified-reality gates. Candidate v7 / constraint v2 / verifier v11 require refreshed derived analysis. All 753 app/backend tests, 408 grammar checks, targeted lint and build pass. Zero-call replay of the latest hybrid run now selects the exact missing-thumb assertion and retains the age comparison; historical hashes remain unchanged. No fresh live accuracy measurement. Follow-up passes, full coverage, qualified-warning presentation and duplicate consolidation remain outstanding. See [the report](../CONTINUITY_RELIABILITY_FIXES_2026-10-21.md); release gates remain open.

**M3 short live component check — 21 October 2026:** At the user's shorter scope, ran fresh production nomination/verification on unchanged and edited full thumb/age chapters using prior automatically retrieved original prose, without relabeling checkpoints or measuring fresh retrieval/indexing. All four executions completed in 11 calls / 109,626 provider-reported tokens / 72 seconds; all calls and integrity checks completed normally. Exact direct thumb and age comparisons reached verification, but zero conflicts passed validation: all 19 assessments omitted the newly required claimSupport fields, and thumb chronology was unknown. Both controls had zero accepted conflicts; all four checks remained partial. This exposed our prompt/schema inconsistency (claimSupport requested in prose but omitted from final JSON example) and missing bounded contract-repair handling for that omission. No fixes or reruns inside the frozen test. See [the short live report](../SHORT_LIVE_CONTINUITY_2026-10-21.md). Release gates remain open.

**M3 continuity detection fixes — 21 October 2026:** Fixed the missing claimSupport JSON example and classified omitted/malformed support assessments as repairable response-contract failures. Support-only repair preserves original semantic assessments, while unsupported/unknown meanings remain uncertain without favorable retries. Enabled temporal quotations from original contextual passages containing the immutable claim at its exact position/revision and preserved native sourceId identity through verifier IDs and expansion. Verifier v12 requires derived analysis refresh. All 762 app/backend tests, 408 grammar checks, targeted lint and build pass. A zero-call audit identifies all 19 recorded missing support contracts as repairable and links actual context for 16/19 comparisons; no historical scores or model replies changed. Live accuracy remains unmeasured under v12; partial coverage, dialogue/chronology interpretation and release gates remain open. See [the detection fixes report](../CONTINUITY_DETECTION_FIXES_2026-10-21.md).

**M3 short v12 live recheck — 21 October 2026:** Repeated the same four-case component protocol in a separate directory with the unchanged 16-call / 500k-estimated-token cap. The unchanged thumb control completed with zero conflicts, all nine support contracts present and the direct absent-thumb/stump restatement accepted as explained. Edited thumb nomination selected the exact direct evidence, but both initial verification and its bounded repair returned malformed JSON, stopping the run. Edited thumb is unscored; both age cases were not reached. Seven transport-complete calls / 67,434 reported tokens / 39 seconds; no cap exhaustion or provider-reported truncation. Integrity matched, first outputs preserved, no favorable rerun. This establishes no improved conflict-detection rate; structured-response reliability remains a blocker. See [the short recheck report](../SHORT_LIVE_CONTINUITY_RECHECK_2026-10-21.md). Release gates remain open.

**M3 verification response reliability — 21 October 2026:** Replaced the deeply nested provider response example with a flat continuity-flat-v1 wire format and deterministic decoding into existing evidence/semantic gates. Verifier v13 requires analysis refresh. Two unusable received replies now yield explicit unavailable/uncertain comparisons after the existing single repair, with native/draft review preserving unavailable status and incomplete coverage. Valid siblings remain intact; no extra retries or punctuation repair; provider failures/truncation still propagate where no usable rows exist. All 774 app/backend tests, 408 grammar checks, targeted lint and build pass. A zero-live-call replay preserves both malformed first replies and historical hashes without semantic rescue. Live response-validity and detection improvement remain unmeasured; see [the response fixes report](../CONTINUITY_RESPONSE_FIXES_2026-10-21.md). Release gates remain open.

**M3 comprehensive pre-live fix pass — 22 October 2026:** Completed the requested implementation review before more live calls. Candidate v8 / constraint v3 / retrieval v2 / verifier v14 add a bounded 24-comparison native allowance, six-comparison verification batches, row-level response isolation, duplicate-key rejection, retained results across later batch failure, direct-source proof for conflicts/exceptions, unresolved lexical identity, sentence/name boundaries, hyphenated-age retrieval and evidence-preserving duplicate-warning consolidation. The short evaluator now records failed/unavailable/unrun cases and freezes a 24-call / 750k-estimated-token cap for batching; historical protocols remain unchanged. All 790 app/backend tests, 408 grammar checks, targeted lint, formatting and build pass. Zero-call recorded-output replay retains both exact target facts and reduces thumb constraint-stage omissions from 15 to 3 with the expanded allowance; this is not a live detection score or full coverage. No new provider calls. See [the pre-live report](../PRELIVE_CONTINUITY_FIXES_2026-10-22.md). Remaining interpretation/coverage uncertainty, human review and release gates stay open.

**M3 short live detection check — 22 October 2026:** Four component cases completed under verifier v14 in 16 calls / 167,466 reported tokens / 102 seconds. All sixteen replies parsed and all 41 final comparison contracts were valid; two incomplete age-control assessments were repaired within bounds. Neither edit produced an accepted warning: direct thumb comparison was withheld for unknown time despite a conflict verdict (0/1 strict physical target), and direct age comparisons remained temporally inconsistent or requested missing evidence. Both controls had zero warnings; all four checks remained partial. Some self-reported supported meanings still mix unrelated entities/claims, so response-format success is not semantic accuracy. The short runner used its default 12-comparison nomination allowance, historical automatic original evidence and fresh nomination/verification; no fresh retrieval/indexing/native publication or independent grading. No cap exhaustion, truncation, provider failure or favorable rerun; integrity matched. See [the live report](../LIVE_CONTINUITY_2026-10-22.md). Human review, semantic reliability and release gates remain open.

**App gap review — 22 October 2026:** Reviewed non-continuity reliability and fixed project-scoped recovery/late acknowledgement, session-store false success and dotted-key collisions, project-bound reentry IPC, watcher error/close generations, stale/formatting-aware bounded workspace search with visible unreadable-source coverage, renderer AI cancellation on successful project transitions and asynchronous auth-persistence ordering. All 813 app/backend tests, 408 grammar checks, targeted lint, correctness lint (234 sources), build/preload/chunk checks pass. A separate synthetic benchmark preserves the historical baseline. Native and cloud walkthroughs remain pending; no paid model/service calls were made. See [the app review and remaining priorities](../APP_GAP_AUDIT_2026-10-22.md). M3 semantic reliability, distributed allowance coordination and platform acceptance remain open.

**App reliability follow-up — 22 October 2026:** Added SQLite transactions for allowance reservations/settlements across processes sharing one local database, one-time preserved JSON migration, safe-count validation and explicit storage failures. Consolidated snapshot worker implementations; invalid content, corrupt/missing baselines and invalid changes now fail while preserving files. Added ordered change records, restart replay without a base, correct revert checkpoints and queued cache-aware history deletion. Serialized create/open/close in renderer and native IPC. All 832 app/backend tests, 408 grammar checks, targeted lint, correctness lint (236 sources), formatting and build/preload/chunk checks pass; a minified worker bundle also survives create/restart/read. No live AI/cloud calls or deployment. [Report and upgrade requirements](../APP_RELIABILITY_FOLLOWUP_2026-10-22.md). Supported deployment remains one backend process; distributed coordination, reconciliation, native acceptance and M3 semantic gates remain open.
