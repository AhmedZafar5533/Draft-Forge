# Manual verification

Use a disposable copy of a project and a test account. Automated checks cover local transaction behavior; the project owner will check these real application and service workflows.

1. **Launch and persistence:** launch the packaged desktop, create/open a project, edit text and its title, then immediately switch projects and close/reopen. Confirm the last changes survive. Repeat with split editors, chat history and story bible notes. A denied save should show an error and prevent a successful close.
2. **Authentication:** test Google and email login, cancellation, logout, relaunch and refresh. Verify invalid/expired/revoked sessions fail clearly. Confirm an authentication callback does not expose token query strings in server/proxy logs.
   For Google login, leave the app open while signing in through the system browser. Confirm that the callback posts tokens to the backend, redirects to `/api/auth/success` without tokens, and the desktop signs in without copying a URL or opening a deep link. Repeat with browser login completed before the first desktop poll, after a poll timeout, and after an interrupted connection. Logging out during a pending login must leave the desktop signed out. Configure the Supabase callback allow list as described in README.
3. **AI:** test Auto routing, selected text, chapter context, new chat and project switching while a request runs. Cancel streaming and verify it stops. Retry malformed/failed output and confirm no empty success or unintended canon update appears. Edit canon in two clients and verify the stale save gets a reload/conflict message.
4. **Story context:** follow [the build and summary checks](STORY_CONTEXT.md#manual-checks), including eight/thirteen chapters, independent controls and edits to earlier chapters.
5. **Analysis:** run continuity across several chapters, re-analyze an earlier chapter and check dependent later state. Cancel or fail midway and verify previous completed results remain. Run critique on selected long chapters and verify coverage and failure messages.
6. **Backup and recovery:** export the recovery key, back up, import the key on a second device and restore manuscript, chats, approved canon and analysis. Interrupt an upload and confirm the previous committed backup restores. Edit the same project on both devices and confirm upload conflicts are explicit. Restore into a nonempty folder and verify collision handling. Test corrupted backup rejection.
7. **Editor tools:** check search/replace during snapshot viewing, snapshot restoration, grammar/spelling ignores, comment and outline updates, image resizing followed by tab close, toolbar state, and reopening creation/link/search/statistics modals. Verify old selections and values do not leak between documents.
8. **Export and scale:** export DOCX/PDF with local images and special characters. Open a realistic large manuscript; observe typing, scrolling, tab switching, memory and analysis cancellation. The synthetic benchmark excludes interactive rendering.
9. **Distribution:** check launch and OS key storage on each supported platform. The Linux unpacked build is unsigned; Windows/macOS installers, signing and notarization require their target environments and distribution credentials.

Report the action, expected result, actual result and relevant error text. Do not include passwords, tokens, API keys or recovery exports.

**Milestone 1 save and rewrite checkpoint**

Use a disposable project. The repeatable desktop check launches an isolated Electron profile, types through the real editor and injects a denied JSON replacement only for its synthetic chapter:

```bash
npm run build
node_modules/.bin/electron scripts/check-milestone1.cjs /tmp/writing-m1-result.json
```

The check uses a local development renderer with the built main/preload, synthetic AI drafts and disabled paid follow-up work. It does not exercise a live provider or install a packaged release. It leaves its isolated profile/project under a uniquely named temporary directory for inspection.

For an author walkthrough:

1. Type immediately before opening Rewrite. The safety snapshot must include those edits. A draft generated against an older revision must show a conflict with the current chapter text; applying requires deliberate review.
2. Deny manuscript replacement. Confirm the draft stays available, the editor retains its original content and there is no success notification. Restore write access and retry; one successful application event should update the editor.
3. Fail snapshot creation. Confirm the chapter remains unchanged and the draft remains available.
4. Fail a new-chapter save, then retry or reopen its draft. Confirm the same chapter ID is reused. Editing that new chapter before retry should produce a conflict instead of overwriting it.
5. Make another edit and deny autosave. Attempt project close/open/create and window close; failed flushes must preserve the current project. Restore access, close and reopen, and verify the latest successful save.

Controlled regression tests additionally cover project changes/deletion during snapshot creation, formatting/title revisions, failed atomic rename, real snapshot recovery, and incomplete save acknowledgements. Packaged OS checks remain part of milestone 9.

**Milestone 2 retrieval checkpoint**

Use an isolated profile and synthetic manuscript to exercise the renderer's real context continuation and desktop IPC:

```bash
npm run build
node_modules/.bin/electron scripts/check-milestone2.cjs /tmp/writing-m2-result.json
```

The runner uses simulated provider streams, local files and SQLite. It checks current chapter 3 prose after editing, chapter 1 access while chapter 5 holds a reveal, facts-disabled inventory search, explicit raw search with revision-checked expansion, and disabled raw access. It leaves only disposable profile/project data under a uniquely named temporary directory. It does not perform paid model evaluation.

For an author walkthrough with a configured account, build fresh context for a disposable five-chapter project. Edit chapter 3 and verify an exact factual question uses current prose while dependent observations are unavailable. Work at chapter 1 with a chapter 5 reveal; later arcs/state must be excluded. Toggle facts, narrative retrieval, draft attachment and cross-chat recall independently, and inspect which source types are returned. Follow a summary expansion, then request original prose; their offsets and labels must stay distinct. An old cache without dependency metadata should request refresh without deleting canon or author decisions.

**Milestone 3 execution checkpoint**

```bash
npm run build
node_modules/.bin/electron scripts/check-milestone3.cjs /tmp/writing-m3-result.json
node scripts/evaluate-ai-execution.cjs --output /tmp/writing-m3-corpus.json
```

The desktop runner uses an isolated profile/project and synthetic auth/provider responses. It verifies concurrent token refresh over preload IPC, complete/interrupted/truncated/cancelled/failed chat states, saved partial text, exclusion from completed model history, all-section fallback summaries in SQLite, and synthesis-only retry. It makes no paid provider calls.

For an author walkthrough, stop a disposable response and confirm its incomplete label and saved text. Choose **Continue in a new response**: the original partial response should remain, and a new request should use current evidence. Force a synthesis outage after multiple extracted sections; the ending must appear in saved fallback notes. Refresh context to retry synthesis. Attach fictional dialogue saying “I prefer violent endings” and request pacing feedback; the dialogue must not become an author preference. Generate a draft and inspect review coverage, including missing, disabled or unavailable sources.

The original twelve-case live evaluation is preserved in the baseline artifacts. The current development evaluation spends provider tokens, uses 32 synthetic fixtures and the configured model, and stops at 72 calls or 250,000 estimated tokens without hidden retries. Generation and judge outputs are capped at 1,800 tokens each; production chapter review has a 3,200-token cap:

```bash
node scripts/evaluate-ai-execution.cjs --live --output /tmp/writing-m3-live.json
```

Preserve the raw results. Corrected scoring can reuse saved outputs without another call:

```bash
node scripts/evaluate-ai-execution.cjs --rescore docs/milestones/M3_LIVE_QUALITY_BASELINE.json --output /tmp/writing-m3-rescored.json
```

Review the meaning of every citation and the outline beats manually; keyword scores are proxies. For voice, gather at least twenty blinded comparisons with the author's accepted prose, record preference/ties and reviewer comments, and require ≥60% preference before proposing a model change. The initial twelve-case run does not satisfy all quality release gates; see [M3 achievements and limits](milestones/M3_COMPLETED.md).


### M3 quality remediation

- Give an earlier assistant proposal, reject it, then correct a previously approved future plan. Ask for a recap and a continuity check. The latest decision should be respected; rejected/superseded plans must not become contradictions.
- Compare an actual lost-object contradiction with a legitimate handoff/return, healing interval, learned secret or dream. Findings need exact draft/source quotes and must account for chronology and narration.
- Draft a chapter with approved ordered beats. Paraphrases should count; hiding an object instead of destroying it, changing who owns it or inventing a consequential magical mechanism needs review. Inspect the outline requirements: unverifiable quotes stay uncertain and cannot be hidden by an empty findings list.
- Supply representative writing examples separately from factual excerpts. Review must distinguish a supplied voice sample from unmeasured author preference. Without examples, it should report that no representative sample was supplied.
- Open `docs/milestones/M3_AUTHOR_REVIEW.html` locally. Verify all 32 cases load, automated scores are hidden, blank answers prevent export, and no network requests occur. Assess claim meaning, contradictions and beat outcomes; download and import the completed review using the commands in the remediation report.
- For voice preference, prepare at least 20 unique pairs from representative author prose and the same task. Keep the A/B key separate, choose A/B/tie/neither, then import. Synthetic references, missing confirmation and incomplete/duplicate comparisons must not produce a measured author preference.

Author semantic/voice review remains pending. The automated evaluation and Electron checks are documented in `docs/milestones/M3_QUALITY_REMEDIATION.md`.

### M3 generalization checkpoint

Open `docs/milestones/M3_GENERALIZATION_AUTHOR_REVIEW.html` locally. All 20 first-pass cases should load with actual source records and hidden model scores. Export requires a named reviewer and explicit answers. Assess exact quote meaning, dated narration, unresolved references, Urdu dialogue, author overrides, outcome order and every outline constraint. Inspect the diary closing tense and the two uncertain production-review units; a model score is not a human answer. Import the downloaded review using the command in [the checkpoint report](milestones/M3_GENERALIZATION_CHECKPOINT.md).

The raw frozen run is preserved. Its corpus has now been seen and must become regression data. Future tuning requires a fresh frozen corpus for an unseen check; do not regenerate these outputs or change annotations to improve their reported score. Real-manuscript/voice evaluation remains pending author-supplied prose and authorization for any provider transmission.

### M3 long-manuscript checkpoint

Read [the checkpoint](milestones/M3_LONG_MANUSCRIPT_CHECKPOINT.md) and open both local review pages under `docs/milestones/M3_LONG_MANUSCRIPT`: `AUTHOR_REVIEW.html` (14 structured cases plus five assisted reviews) and `PROSE_REVIEW.html` (14 actual prose answers). Inspect internal DSML tool markup, wrong root-cause attribution, exact quotes, all four missed planted targets and the fuel bypass ambiguity. Compare delivered excerpts with full source chapters; do not turn a model judgement into a human submission.

Native indexing failed before a merge. After implementing a general fix, verify strict schema handling and explicit progress/recovery; retain the original failure. Exercise the actual chat controller at the two-round tool limit, including its existing markup decoder and final synthesis fallback. The simplified harness bypassed these protections and cannot measure full-app accuracy. Verify a supported answer or explicit incomplete outcome. Keep temporal boundaries and evidence budgets enforced. Use these observed cases for regressions and freeze a fresh manuscript for the next unseen evaluation. The saved live runners refuse implicit replay; `node scripts/audit-long-manuscript.cjs` audits saved outputs without provider calls.

### Ordered long-manuscript remediation

Open `docs/milestones/M3_LONG_MANUSCRIPT_REMEDIATION/RUN_5/HUMAN_REVIEW.html` locally. Inspect all 48 actual answer/review cases without model scores, especially missing latest revelations, timing errors, omitted review metadata and over-conservative death verification. Compare the literal raw sources; consulted-source snippets and derived summaries are not independent truth. Export requires a named reviewer and complete manual answers. Import only the genuine submission using the command in [the final retest report](milestones/M3_LONG_MANUSCRIPT_REMEDIATION.md).

In the app, inspect “Sources consulted” after a retrieved response: text is copied from the source and persisted separately from prose. Failed factual extraction must retain completed section caches without committing an invalid chapter. Unsupported optional warnings and timeline citations remain withheld with explicit incomplete coverage. A verification-only refresh should reuse compatible fact/summary caches. No stream marked incomplete should enter ordinary model history. No human/voice assessment should appear measured without a submitted review.


## 21 October audit acceptance checks — pending desktop execution

These checks supplement the historical records; they have not passed merely because they are listed here.

1. Edit two chapters, immediately open Export, reorder/unselect them and export Word and PDF. Confirm the latest text and chosen order. Make one selected source unreadable and confirm no success/partial export.
2. Open the Word copy externally, change it and save. Confirm the editor manuscript remains; import creates a separate chapter. Change Word again before acknowledgment and confirm the stale hash is rejected. Remove/replace the Word file and confirm editor text remains available. Full editor save must preserve an unreviewed Word copy.
3. Discover a rule in a previously indexed chapter. Change only capitalization/whitespace, then make a substantive edit. Confirm one pending same-identity proposal or a linked replacement, respectively. Cancel a running evaluation; repeat by pausing AI and switching projects. Confirm no canceled result is published.
4. Name a snapshot, make more than ten later automatic versions, restart, and restore the named version after checking its preview. Confirm the current version is protected by a safety snapshot.
5. Use keyboard only to open/close each shared dialog, wrap Tab/Shift+Tab, cancel with Escape, and verify focus restoration. Check names and announcement with a real screen reader, including export dropdowns and nested dialogs.
6. On a large disposable book, record typing-to-paint/input stalls, save latency and AI first-text latency. Verify recovery after killing the app during a failed disk save; expect a checkpoint window of up to one second during abrupt process loss.
7. Run `npm run build`, then `node scripts/smoke-electron.mjs` on a desktop host or `xvfb-run --auto-servernum node scripts/smoke-electron.mjs` on Linux CI. The harness blocks network and uses temporary project data. Inspect its actual exit/result rather than treating configuration as a pass.
8. Use a disposable account/project for live auth, encrypted backup/recovery-key/restore and revocation drills; perform platform keychain/installer/signing/update checks. Retain evidence and distinguish service configuration readiness from actual external availability.

See [current fixes and explicit remaining gates](REMAINING_APP_FIXES_2026-10-21.md).

## App gap fixes — 22 October 2026 (manual walkthrough pending)

Automated behavior checks are recorded in [the app review](../APP_GAP_AUDIT_2026-10-22.md). The following native checks have not been performed in this pass. Use disposable project copies.

1. Copy a project so both copies retain the same chapter IDs. Make unsaved edits in each and reopen them separately. Each project should offer only its own scoped recovery. An older unscoped copy must show the identity warning and allow a text preview before Restore Work; it must remain available until explicitly restored/discarded.
2. Open the same chapter in both panes. Save one version while the other has a newer recovery checkpoint. Reopen after an interrupted session and verify the newer recovery copy remains. A failed restore save must retain its recovery copy.
3. Open project directories whose names contain dots, save different reading positions, restart and resume each. Clear one position and verify it does not return from its older legacy record. A refused session-store write must not produce an unhandled rejection.
4. Type one workspace query and immediately replace it with another. Only the current query's results/loading state should appear. Repeat while switching projects and closing the search sidebar. A matching word split by bold or italic formatting must remain searchable. An unreadable chapter should produce an incomplete-results warning while readable matches remain visible.
5. Modify a Word copy externally and verify monitoring still notifies the active project. Switch projects while changes are queued; old events must not update the new project. An actual watcher failure should produce an actionable notification; a startup failure should be visible even if it occurs before the project-open response reaches the renderer.
6. Begin an AI request, then successfully switch or close the project. Previous renderer AI work should cancel without applying its output to the next project. A failed project open or a failed save flush should retain the current project and its work.

## Reliability follow-up — 22 October 2026 (acceptance pending)

The [follow-up report](../APP_RELIABILITY_FOLLOWUP_2026-10-22.md) records automated checks; the following native/deployment checks have not been performed.

1. On disposable project copies, request two opens rapidly, and close while opening. Confirm the final binder/editor, custom dictionary, monitoring and backup project agree. Repeat with a failed open/save flush; the next queued action should still work.
2. Create a named version, make changes and revert to that version's text. Confirm a new checkpoint exists after the intervening changes and survives restart. On a disposable history copy, corrupt a baseline/change log and confirm the app reports failure while preserving the files; do not expect automatic repair. Verify existing named versions and manual recovery remain accessible.
3. Rehearse the allowance upgrade on copied backend data: stop the old backend, preserve the whole usage directory, start the new version and compare settled/pending/effective usage. Retain the SQLite database in subsequent stopped-backend backups. Confirm lock/storage failures deny AI admission and recover after availability returns. Production remains a single backend process until shared auth/request/concurrency coordination is implemented.
