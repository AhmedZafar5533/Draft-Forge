# App reliability follow-up — 22 October 2026

Continued the app review with fixes to allowance accounting, version-history recovery and project transitions. Existing manuscript formats and historical AI evaluations were preserved. This pass made no provider calls, cloud writes or deployment changes.

## Allowance accounting

Replaced uncoordinated JSON read/modify/write with SQLite transactions covering the complete balance read, allowance check and reservation/settlement write. Competing local backend processes sharing the same database cannot independently spend the same remaining allowance. Duplicate settlements release a reservation once. Missing provider usage retains the full reservation; committed known usage and request counts survive reopening.

Account/day JSON ledgers import inside the transaction on first access. Both the old conservative format and version-two settled metrics/pending identities are retained, and the original files remain untouched. Corrupt files, invalid shapes, unsafe counts and database contention fail closed. Lock waiting is bounded to 250 ms by default; unavailable accounting returns a service error rather than permitting an unrecorded provider call. The backend now explicitly declares the same Node 24 minimum already documented for the app. The implementation uses the built-in [Node SQLite API](https://nodejs.org/download/release/latest-v24.x/docs/api/sqlite.html).

**Upgrade requirements:** stop all old backend processes, back up `server/data/usage/`, then start the updated backend. Once imported, SQLite is authoritative; old binaries/JSON files do not contain later usage. Do not mix versions or perform a JSON-only rollback. Stop the backend before filesystem backups so the database and any recovery journal remain consistent.

**Limits:** this coordinates one local database on one host. Separate servers need a shared transactional service; network-mounted SQLite is not the proposed solution. Request deduplication, authentication handoffs and concurrency limits remain process-local, so this change does not authorize a multi-worker deployment. Pending reservations owned by another process are conservatively displayed as unresolved by the observing process; they still count fully against admission. Automatic reconciliation of unknown provider outcomes remains pending.

## Version history and project transitions

- Consolidated the active inline snapshot code and the obsolete standalone implementation into one shared worker source. Runtime execution remains inline, avoiding a new packaged worker-file lookup.
- Invalid JSON or non-document input now fails instead of becoming an empty snapshot. When reconstructing history, corrupt/missing baselines, malformed change records and unappliable patches block extension and preserve the files rather than silently reconstructing incomplete content. Corrupt history needs recovery/review; this pass does not invent missing text or automatically discard a damaged log.
- Change records now carry version sequence numbers and are flushed before success. New same-millisecond changes replay in sequence. A journal without a full snapshot reconstructs after worker restart. Existing timestamp-only records remain readable; unknowable ordering in old records is not retroactively repaired.
- Reverting to the last full snapshot after intervening changes now creates a new checkpoint, rather than incorrectly skipping the save. History deletion runs through the worker queue and clears only the selected project's cached baseline.
- Project create/open/close operations now run in order in both renderer actions and the main IPC boundary. A slow open cannot finish after a later close and leave the two sides on different projects. Failed transitions release the queue; save-flush failures continue to retain the current manuscript/project. Ordinary IPC reads remain available while transitions wait.

## Validation

- **832 application/backend tests and 408 grammar checks passed.** Nineteen new tests cover competing real processes, exactly-once settlement, abrupt writer termination/rollback, lock failure/recovery, both migration formats, invalid ledger data, real snapshot-worker recovery, queue deletion, same-millisecond changes, renderer transitions and execution of the real main IPC wrapper.
- The contention test started four processes against one allowance: exactly ten 100-token reservations were admitted against a 1,000-token balance; thirty requests were rejected with the allowance response. Concurrent duplicate settlements committed each of ten reservations once. These are local concurrency tests, not deployed load/latency measurements.
- Targeted lint and formatting passed; correctness lint reported zero errors across 236 source files. Production build, preload validation and renderer chunk limits passed. A separately minified snapshot-manager bundle created a version, restarted its worker and read the same document successfully.
- [Verification record](docs/milestones/APP_RELIABILITY_FOLLOWUP_2026-10-22/VERIFICATION.json), [accounting tests](server/test/ai-allowance-concurrency.test.cjs), [snapshot tests](test/snapshot-recovery.test.mjs), [project-transition tests](test/project-transitions.test.mjs).

Native packaged-app interaction, real cloud/auth acceptance, deployment upgrades and filesystem/power-loss drills remain unperformed. AI continuity interpretation still has the failures documented in [the latest live evaluation](LIVE_CONTINUITY_2026-10-22.md); these app fixes do not change that score. Real editor profiling and snapshot duplicate-pruning maintenance remain separate work.
