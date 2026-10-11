**Implementation plan — 11 October 2026**

This plan turns the [application review](</home/ahmed/Downloads/Programming Projects/Writing App/docs/APP_REVIEW_2026-10-11.md>) into milestones with testable checkpoints. The first delivery goal is reliable saving and trustworthy AI evidence. Performance improvements and author-facing features follow. Electron stays in place; scene-level knowledge and a web version are separate extensions.

All milestones below are **planned**. Creating this document does not implement their changes. The review describes the current working tree, which already contains unrelated edits; implementation must preserve those edits.

**Delivery sequence and dependencies**

| Milestone | Deliverable | Depends on | Completion checkpoint |
| --- | --- | --- | --- |
| M0 | Reproducible baseline and passing CI | None | Strict checks pass without suppressing genuine errors |
| M1 | Safe manuscript and AI draft saves | Baseline recorded | Failed writes and concurrent edits cannot produce false success |
| M2 | Fresh, scoped and traceable retrieval | M1 for save-driven invalidation | Current-source, boundary and permission regressions pass |
| M3 | Reliable AI execution and quality baseline | M2 for end-to-end evidence checks | Auth refresh, stream completion and full-chapter coverage pass |
| M4 | Consistent allowance and background controls | M3 request identities | Enforced and displayed usage agree; background work respects author controls |
| M5 | Measured search and UI performance | M1–M4 contracts | Benchmarks improve without losing evidence or recovery |
| M6 | Evidence navigation and reviewable AI edits | M1–M3; M4 for cost visibility | An author can verify a claim and accept an individual change safely |
| M7 | External Word edits and accessible workflows | M1, M6 | External changes are reviewable; core workflows work by keyboard |
| M8 | Scene knowledge and reveal tracking, optional | M2, M3, M6 | Character knowledge respects scene boundaries and source revisions |
| M9 | Production and distribution readiness | M0–M7; M8 only if included | Supported deployment and packaged-app checks pass |
| M10 | Web foundation and browser pilot, optional | Reliable desktop contracts through M7 | Shared UI works through desktop and browser adapters |

Implement M1–M4 before expanding AI autonomy or changing the default model. M0 cleanup can proceed alongside urgent fixes, but must pass before any release checkpoint. M9 can follow M7 directly; M8 is not a prerequisite for distributing the reliability improvements.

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

- [ ] Strict lint has zero errors and warnings; correctness lint, tests and build pass.
- [ ] Both dependency audits are run and their results recorded; blocking findings have an explicit resolution.
- [ ] The baseline includes the review's 207 passing Node tests and 408 grammar checks, without treating those counts as a ceiling for future tests.
- [ ] CI scopes still include maintained application and backend source.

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

- [ ] Simulated disk and snapshot failures leave recoverable content and show no save-success notification.
- [ ] Typing immediately before Rewrite appears in the saved snapshot.
- [ ] Editing while generation runs prevents the older draft from silently replacing newer text.
- [ ] Switching projects, closing and reopening preserve successful saves; failed saves retain the existing close protection.
- [ ] A successful retry does not create duplicate chapters or duplicate application events.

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

- [ ] Editing, removing and reordering earlier chapters excludes obsolete observations and downstream state.
- [ ] An arc covering chapters 1–5 is excluded at boundaries 1–4.
- [ ] Missing checkpoints cannot expose later character attributes as earlier state.
- [ ] Every context-switch combination obeys its documented source policy.
- [ ] Expanding a result reads the correct source; reported coverage matches the reads actually performed.
- [ ] Approved decisions survive source edits with visible citation freshness.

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

- [ ] A stale caller header cannot override a refreshed token; simultaneous 401s use one refresh.
- [ ] Every response path rejects false completion after truncation or a missing terminal status.
- [ ] Failed synthesis preserves beginning and ending events and supports a synthesis-only retry.
- [ ] Malformed nested output leaves committed analysis unchanged.
- [ ] Fictional dialogue cannot become an author preference solely because it appeared in an attachment.
- [ ] Writing review exposes evidence coverage and unavailable checks.
- [ ] Deterministic integrity cases pass with zero temporal leakage or unsupported completion; quality metrics have a recorded baseline and explicit release thresholds.

Primary areas: [request helper](</home/ahmed/Downloads/Programming Projects/Writing App/src/renderer/src/utils/aiRequest.js>), aiStore, [chat controller](</home/ahmed/Downloads/Programming Projects/Writing App/server/src/controllers/chatController.js>), [chapter extraction](</home/ahmed/Downloads/Programming Projects/Writing App/server/src/services/chapterExtraction.js>), chapterWorkflow, memoryExtractor and extraction caches. Extend provider, streaming, memory and extraction-recovery suites.

Record evidence-supported accuracy, contradiction precision/recall, outline adherence, human voice preference, latency and tokens. Live-provider quality runs use a bounded test budget and human review; mocks establish pipeline behavior only. A stronger model becomes a separate evaluated decision.

Review checkpoint: expire authentication, interrupt a response, and fail synthesis after extracting several sections. The app must keep useful work while clearly identifying incomplete results.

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

| Scenario | Owning milestone | Required result |
| --- | --- | --- |
| Disk failure during Create Chapter/Rewrite | M1 | Draft retained; no false save success |
| Immediate typing followed by Rewrite | M1 | Latest edits included in snapshot |
| Editing during generation | M1 | Stale replacement becomes a conflict |
| Chapter edit/removal/reorder after analysis | M2 | Stale/dependent observations excluded |
| Chapter 1 context with a chapter 5 secret | M2 | No future arc/state leakage |
| Facts disabled; summaries enabled | M2 | Extracted facts cannot bypass the switch |
| Summary expansion and coverage | M2 | Correct source coordinates and honest counts |
| Expired auth with explicit old headers | M3 | Retry uses refreshed token once |
| Truncated fallback or interrupted stream | M3 | Partial/incomplete output stays explicit |
| Multi-section chapter synthesis failure | M3 | Ending facts retained; synthesis-only retry |
| Malformed extraction or quoted fiction | M3 | No invalid merge or false author preference |
| Midnight/restart/usage-storage outage | M4 | Consistent, idempotent accounting |
| Background work while the author chats | M4 | Interactive scheduling and pause work |
| Large manuscript and long streamed chat | M5 | Measured budgets and recovery pass |
| Selective edit after source changes | M6 | Reviewable conflict; unrelated edits preserved |
| External DOCX edit with unsaved app text | M7 | Both versions recoverable |
| Live backup interruption and second-device restore | M9 | Last committed backup restores correctly |

**Recommended first implementation batch**

Start with M0 baseline capture and M1 save contracts/application fixes. Then deliver M2 retrieval integrity and M3 AI completion/auth/summary fixes. Complete M4 before pursuing the larger author features. This addresses all six reproduced P1 defects and the reproduced context-switch bypass, with explicit release evidence.

Calendar estimates should be set after M0 and M1 confirm the actual change size and available development time. The plan defines scope and checkpoints without presenting an unsupported delivery date.

