# App gap review and fixes — 22 October 2026

Reviewed project transitions, saving/recovery, session persistence, filesystem watching, search, authentication retry, exports, backups and existing verification records. Fixed the concrete issues below while preserving existing workspace changes. This was a focused source review with automated behavioral checks, not a complete security audit or native desktop certification. No live model calls or cloud writes were made.

## Fixed

| Area | Gap and resulting behavior |
| --- | --- |
| Crash recovery | Copies used only a chapter ID, allowing copied projects with the same IDs to overwrite each other's recovery. New records use project path plus chapter ID. Old unscoped copies remain accessible with an explicit identity warning and text preview. Ordinary saves do not delete those legacy records. |
| Late saves and recovery | A completed save could clear a newer checkpoint from another editor pane. Cleanup now checks both the saved content and the exact stored record. Restore/discard acknowledgement cannot delete a replacement checkpoint. Project changes prevent late saves from acknowledging another project's recovery. |
| Reading-position persistence | Session saving could return true when storage initialization failed. It now returns false, retries initialization on a later operation and shares one initialization across concurrent callers. Encoded project keys avoid dotted-path collisions. Legacy positions migrate without destructive deletion, and clearing a position cannot resurrect its legacy copy. |
| Session project boundaries | Delayed session requests lacked project identity and reentry state was loaded only once. The preload/main boundary now carries and checks project path. Reentry reloads by project, ignores obsolete responses and does not show the previous project's position while loading. Editor session writes are awaited/caught. |
| Filesystem watching | Watchers had no error listener, asynchronous close failures were unobserved, and queued events could arrive after project replacement. Watcher generations now reject stale events, close/callback failures are handled and real errors reach the author. Startup failures also return a warning through project opening so the notification cannot be lost before renderer state updates. |
| Workspace search | Older requests could overwrite newer results and loading state, including across projects. A request generation and project boundary now gate publication. Search handles inline formatting without inserting spaces into words, reads at most four documents concurrently, preserves result order and reports unreadable files as incomplete coverage. The sidebar displays those gaps and ignores obsolete errors/results. |
| Project AI cancellation | A successful project switch/close did not cancel renderer AI work using the previous project signal. Successful transitions now abort that work. A rejected open or failed manuscript flush retains the current project and does not cancel its work. |
| Authentication helper | The retry helper did not await an asynchronous session persistence callback. It now waits before retrying and does not retry if persistence fails. The current main caller updates renderer state synchronously; this hardens the helper's asynchronous contract rather than demonstrating an existing cloud authentication incident. |

Recovery storage now includes project paths; moving a project directory leaves its earlier scoped copies preserved under the original path rather than automatically associating them with a new location. Legacy unscoped recovery still requires the author's explicit decision. No manuscript file format or accepted story canon changed.

## Validation

- **813 application/backend tests and 408 grammar checks passed.** Twenty-three new tests cover session failure/retry/migration, project-key isolation, watcher generations/errors, recovery races/legacy preservation, asynchronous authentication persistence, real IPC/preload project boundaries, formatting-aware bounded search, stale result rejection and project AI cancellation.
- Targeted lint passed. Correctness lint reported **zero errors across 234 source files**. The production build, preload API check, renderer chunk limits and changed-file whitespace checks passed. The final static recovery-preview addition was also linted and built.
- A new synthetic performance run was saved separately; the historical benchmark was not overwritten. Its cached editor-projection assertion passed. These CPU-only timings exclude actual editor rendering, disk, network and AI latency, and do not establish a universal responsiveness improvement.
- [Verification record](docs/milestones/APP_GAP_AUDIT_2026-10-22/VERIFICATION.json) and [synthetic benchmark](docs/milestones/APP_GAP_AUDIT_2026-10-22/SYNTHETIC_BENCHMARK.json).

No native packaged-app walkthrough, live cloud/auth roundtrip or fresh dependency vulnerability audit was performed. Those checks remain pending. The source review did not establish an additional import/export or backup data-loss defect beyond the fixed findings; passing regression tests are not proof that these areas have no remaining defects.

## Remaining priorities

Follow-up: [the next reliability pass](APP_RELIABILITY_FOLLOWUP_2026-10-22.md) adds transactional allowance coordination for processes sharing one local database, consolidates the snapshot worker, fixes recovery failures and serializes project transitions. Cross-host coordination, production acceptance and AI semantic gates remain open. The findings and validation below describe this original review checkpoint.

1. **AI continuity interpretation remains the largest verified quality gap.** The last live component run completed with valid responses but accepted neither edited target; the definite physical case was 0/1. Unknown chronology, unsupported meanings and weak exception handling still block reliable detection. Historical results remain unchanged; see [the live report](LIVE_CONTINUITY_2026-10-22.md).
2. **Coordinate allowance accounting before multiple backend processes or replicas.** The durable allowance ledger performs file-based read/modify/write. Atomic replacement protects file integrity, but does not provide a cross-process transaction or shared reservation lock. This is a deployment constraint, not a reproduced single-process billing incident. A shared transactional ledger and reconciliation need separate implementation and deployment validation.
3. **Complete native and live-service acceptance.** Verify recovery dialogs, watcher notifications, project switching, Word changes, backup restore and installer behavior on supported platforms. Earlier native startup failures and distribution gates remain open; this review does not supersede them.
4. **Reduce maintenance drift and profile real workloads.** Snapshot behavior exists both in an inline worker and an older standalone worker; the active facade uses the inline implementation. Consolidating this duplication and benchmarking real large projects would reduce future divergence. No claim is made that the unused standalone code caused a current runtime failure.

Implementation: [project recovery](src/renderer/src/utils/crashRecovery.js), [session storage](src/main/sessionStore.js), [watchers](src/main/services/watcherService.js), [project search](src/main/services/projectSearch.js), [search response ordering](src/renderer/src/utils/projectSearch.js), [regression tests](test/app-gap-audit.test.mjs).
