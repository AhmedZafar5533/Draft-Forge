# Dynamic story rules: revised implementation plan

Revised: 2026-10-06. Based on the current working tree, including the ongoing AI context and memory work. Implementation and verification are tracked in [DYNAMIC_RULES_IMPLEMENTATION_STATUS.md](DYNAMIC_RULES_IMPLEMENTATION_STATUS.md); this document preserves the design and release requirements.

## 1. Intended behavior

The author reviews the initial story rules once. After setup, well-supported additions and compatible explanations are accepted automatically. Uncertain proposals and anything that conflicts with an active rule require manual verification. A conflicting proposal cannot automatically replace an existing rule or create an exception to it.

The implementation should reuse the app's extraction, author canon, context retrieval, and analysis recovery infrastructure. The most important changes from the previous plan are:

1. Store durable rule decisions outside the rebuildable Story Brain database.
2. Include the authenticated Story Bible in consistency analysis, with its revision recorded.
3. Separate proposed rules, accepted constraints, supporting explanations, and manuscript observations.
4. Collect candidates during existing extraction, then evaluate them together after each chapter.
5. Give automatic acceptance explicit evidence and comparison requirements; do not rely on a confidence score or a short retrieval result.
6. Reuse one analysis runner for manual consistency checks and automatic context refresh.
7. Make history, source invalidation, and recovery part of the first complete implementation.

## 2. What the app currently does, and what that implies

| Current implementation | Finding and required improvement |
| --- | --- |
| `server/src/controllers/consistencyController.js` | A large static prompt combines extraction with checking. It requires explicit on-page explanations for weapon recovery and injury treatment, among other assumptions. Replace story-specific absolutes with evidence-based checking principles; preserve intra-chapter checking and alias resolution. |
| The same controller's `handleExtract` | Receives chapter text, extracted master state, ledger, contradictions, and summaries. It does not load the approved Story Bible or receive the manifest project ID needed to identify it. Add that connection before enabling automatic rules. |
| `server/src/services/bibleStore.js` | Approved canon is an owner-scoped server JSON record with `_revision`, schema validation, and atomic writes. `world.lore` is an array, not a versioned rule registry. Reuse canon and revision checks rather than inventing a second Bible. |
| `bibleDiffAgent.js`, `biblePatchController.js`, `AIStoryBibleTab.jsx`, `aiStore.js` | The app already has proposed Bible changes, explicit confirmation, direct editing, and change history. Reuse these UI patterns and preserve the existing save routes. A model-reported conflict list is not itself an enforced rule-approval policy. |
| `chapterExtraction.js` | Processes sections of up to 12,000 characters, splits truncated responses, merges each section, and requests a separate narrative summary. Collect rule candidates in this existing pass; avoid an additional full-manuscript discovery pass. |
| `continuityState.js` | `mergeMasterFile` assigns new lore directly and deep-merges lore updates; `updateEntityLedger` also admits extracted lore. Both paths need a gate. `pullSlices` mainly finds lore through name matches, which can omit an applicable rule whose title never appears in the prose. |
| `src/main/services/StoryBrainManager.js` | Lore is stored as generic entities with `details_json`; commits mark it `established`, without author approval semantics. Chapter checkpoints support replay, but the fallback historical read rewinds characters and timeline rather than every lore entry. Do not use this fallback as the authority for chapter-scoped rules. |
| `analysisJobs.js` and `StoryBrainManager.rewind/wipe` | A rebuild from chapter zero starts fresh; `wipe` deletes `.consistency`; successful analysis replaces the whole directory. Author decisions cannot safely exist only inside that directory. |
| `storyContextStatus.js` and analysis IPC in `src/main/index.js` | Chapter identities, hashes, ordering, and staged analysis already protect context freshness. Extend these contracts with rule, canon, and extraction-policy revisions. |
| `AIChatTab.jsx` and `utils/storyRefresh.js` | Two callers repeat the extraction/save workflow. Consolidate it so neither can bypass the new rule policy. Fresh chapter summaries alone will no longer mean rule evaluation is current. |
| `contextPolicy.js`, `contextLoop.js`, `projectContextTools.js` | Chat uses bounded, on-demand retrieval and server-owned Bible lookup. Reuse this mechanism. The desktop `get_story_state` currently returns characters and plot, so accepted dynamic rules need an explicit retrieval path. |
| `.ai/context.json`, `projectMemory.js`, `SyncManager.js` | Project memory already demonstrates local revisioned atomic storage; `.ai` is included in cloud backup. Reuse these patterns for durable rules, while keeping rules separate from chat memories and approval statuses. Verify restore behavior rather than assuming backup alone covers it. |

Related extraction correctness work belongs in this change: `normalizeCharacter` currently supplies `alive` and empty inventory defaults for both new entities and partial updates, and `deepMergeEntity` wraps `inventory_and_weapons` inside another array. Preserve absent fields in updates and normalize inventories consistently; otherwise incorrect observations can contaminate rule evaluation.

## 3. Define the information the system manages

### Universal checking principles

Keep a small static prompt that tells the model to:

- Compare established evidence across chapters and within the current chapter.
- Resolve aliases before treating names as different entities.
- Distinguish narration, character belief, rumor, hypothesis, and demonstrated events.
- Respect scope, narrative order, story time, and who knows a fact.
- Treat silence as unknown information, not proof of absence or recovery.
- Consider supported changes, explanations, and intentional narrative devices before reporting a contradiction.

These principles must not impose one world's physics, healing speed, chronology, narrative style, or genre conventions on another story. Code-level guards against unsupported state loss remain useful; rewrite any guards that turn uncertain information into positive facts.

### Persistent rules, observations, and preferences

A rule expresses a lasting constraint: “Healing magic requires contact.” A fact records an event or state: “Mira failed to heal Jon.” A preference expresses author intent: “Use close third-person narration.” Track observations through Story Brain and existing preference/style workflows rather than converting everything into enforceable world rules.

The first release supports story constraints and author-selected narrative conventions. Observed tone, genre, or prose patterns alone must not automatically become mandatory style rules. Categorize rules for retrieval, but do not ship a genre checklist as authoritative canon.

Keep each constraint small enough to compare independently. Separate its core statement from supporting explanation. A repeated example can strengthen evidence without rewriting an author-approved sentence. A new recovery mechanic can become a linked constraint when supported; an exception to an existing requirement requires review.

## 4. Ownership and durable data

### Recommended storage

Add `src/main/services/storyRuleStore.js`, backed initially by `.ai/story-rules.json`, using the existing `writeAtomicFile` and project-path validation patterns. Serialize writes per project and require an expected revision. Keep a recoverable last valid snapshot. Do not silently reset unreadable data.

Use JSON initially because the expected rule collection is modest and the app already uses it for durable project memory. Maintain in-memory lookup maps per revision and write once per review action or committed chapter batch, not once per evidence item. Measure history size and write latency before considering a separate SQLite database in `.ai`; no new database dependency is needed now.

The server Bible remains the owner of existing approved Bible entries. The local rule registry owns dynamic rules and their decisions. A single resolver produces the effective rule view from both sources. Existing Bible rules are referenced by origin rather than copied into a second independently editable record. Their references include Bible revision, field/path, and content hash; an array index alone is not a stable identity.

`masterFile.lore_rules` becomes a compatibility projection of accepted applicable rules. It must never serve as an alternate write path or authoritative copy. A rule-specific read resolves current registry state rather than trusting old exported JSON or checkpoint lore.

### Minimum record model

| Record | Fields and behavior |
| --- | --- |
| Registry | Schema version, manifest project ID, revision, setup status, opening chapter IDs/hashes, policy version, applied operation IDs |
| Rule/version | Stable ID, core statement, category, subject references, scope and conditions, explanation IDs, origin (`author_approved`, `auto_accepted`, or `bible_reference`), active/superseded state |
| Proposal | Stable ID, operation (`add`, `explain`, `replace`, `exception`), target rule/version, normalized meaning fingerprint, pending/approved/rejected/deferred disposition, review reason, known conflicts |
| Evidence | Stable chapter ID, canonical text hash, exact quote, offsets, source kind, speaker/POV where known, evidence-group identity |
| Evaluation | Candidate hash, applicable rule-set hash, Bible revision, comparison coverage, semantic result, policy/prompt/model versions, rationale |
| Decision/history | Operation ID, actor, timestamp, before/after versions, evidence references, rejection/defer/undo reason, resolved conflicts |
| Dependencies | Source-to-rule and rule-version-to-finding links, sufficient to invalidate affected records without rechecking unrelated rules |

Freshness is separate from approval. An author-approved rule remains the author's declared constraint when its original passage changes; show its outdated citation. An automatic rule must be suspended when its remaining current evidence no longer meets acceptance requirements. Preserve it and its history for revalidation.

Separate `introducedAt`/evidence availability from `appliesFrom`/`appliesUntil`. Binder position is not story time. Character knowledge remains a separate observation. An author may intentionally declare a global rule before the manuscript explains it; that does not mean every character already knows it.

## 5. Connect approved canon and rule evaluation

Add the manifest `project_id` to analysis requests; keep it distinct from the local filesystem path and temporary analysis directory. The server loads `getStoryBible(project_id, req.user.id)`, as chat already does. Client-provided canon must not replace this source.

Evaluate against relevant approved facts as well as existing rules. A proposed travel or magic rule can conflict with established character traits or world details outside `world.lore`. Do not turn future plot plans into events that have already happened.

Include relevant current manuscript observations and source excerpts when evaluating evidence and possible exceptions. Summaries can identify where to look, but cannot settle an ambiguity. Load canon and existing accepted rules even for chapter zero: the current `isFirstChapter` prompt branch discards its knowledge-base text, so opening-chapter extraction needs separate rule/canon context.

Record the Bible revision on every evaluation. Reuse a revision-bound normalized canon index within a job. Stop automatic activation if canon cannot be loaded or changes during evaluation; preserve completed extraction for retry. Recheck canon freshness before publishing results and before a later automated run. Cross-device changes are observed through revision refresh, not assumed to arrive instantly.

Present Bible-backed rules and local dynamic rules in one view, with clear origins. Edit a Bible-backed rule through the existing Bible save/patch route; edit a dynamic rule through rule IPC. Author actions resolving a conflict must identify the affected rules explicitly. The current general Bible save remains authoritative; on a Bible revision change, mark incompatible local rules for reconciliation and prevent stale automatic evaluations from committing. Do not silently reconcile the two stores or label automatic rules as Bible-approved.

## 6. Initial setup

Default to the first two available chapters, with a selectable opening range. One chapter is sufficient to start; an empty project waits for content. The author can complete setup with no accepted rules.

1. Read saved chapter text and extract observations plus proposed rules.
2. Verify evidence, combine duplicates, compare proposals with each other and approved canon.
3. Present the initial checklist: wording, scope, short rationale, and clickable supporting passages.
4. Allow approve, edit, reject, defer, and manual addition. Unchecked items remain unresolved rather than silently rejected.
5. On explicit completion, save accepted rules and decisions in one registry transaction. Move remaining unresolved items to deferred with a clear UI explanation.
6. Continue analysis using the accepted foundation.

Treat this as a distinct setup workflow. The existing analysis finish handler requires complete manuscript coverage, so an opening-only setup job must have its own scoped completion contract; do not weaken the full-context commit check. Cache verified opening extraction for reuse by the later full build. Do not hold a long-running analysis transaction open while the author reviews the checklist.

Context building can still extract observations before setup completes. Candidate activation remains disabled. After setup, process cached candidates and perform any missing rule comparisons; do not assume pre-approval consistency findings are current.

## 7. Incremental extraction and automatic acceptance

### Processing order

`Saved chapter → existing section extraction → observations + candidates → chapter-level reconciliation → decisions → validated findings → staged commit`

During section extraction, merge valid observations for subsequent sections. Carry proposed rules forward as provisional context with their sources, never as established rules. Reconcile all proposals at the chapter boundary before activation so an early section cannot install a rule contradicted by a later section.

Remove raw lore writes from both master-state and ledger merges. New structured `rule_candidates` replace the old behavior; legacy lore-shaped model output must be converted to a proposal or rejected, not silently committed. Fact-based continuity findings still work without a rule set; every finding need not invent a persistent rule.

### Decision order

| Check, in order | Action |
| --- | --- |
| Invalid schema, missing quote, unverifiable source | Mark evaluation invalid; keep technical failure separate from an author decision |
| Setup incomplete | Retain for initial/deferred review; never auto-activate |
| Same operation already committed | Return the previous result |
| Equivalent rejection/defer decision, no material new evidence | Preserve the author's decision; do not reopen |
| Known or newly detected conflict with active rules/canon, or incompatible candidates in this chapter | Queue manual verification and preserve existing rules |
| Exact/evaluated semantic duplicate with matching scope | Attach valid new evidence only |
| Supported compatible explanation | Append a versioned explanation without changing the core constraint |
| Supported new compatible constraint with complete comparison | Accept automatically and record why |
| Ambiguous meaning, reliability, scope, or evidence | Queue manual verification |
| Comparison incomplete because of failure or budget | Keep pending evaluation with retry; do not claim compatibility |

A newly added explanation must not narrow, broaden, weaken, or override the original rule. Replacements, exceptions, or changes to existing applicability require review. Never let a newly labeled “clarification” evade that requirement. Check equivalent and rejected candidates by meaning as well as names, while requiring a semantic assessment before merging uncertain paraphrases.

### Sufficient evidence

Use explicit evidence gates rather than a numeric confidence threshold:

- An establishing statement whose context supports treating it as factual, or multiple independent demonstrations supporting the proposed scope.
- Valid, current source text and enough surrounding context to interpret it.
- No unresolved conflicting evidence, approved constraint, or known-conflict marker.
- A complete relevant comparison under current revisions.

The model must explain why a statement establishes a rule and what scope the evidence supports. A narrator label alone does not prove reliability. Repeated dialogue, duplicated passages, retries, or several sentences describing the same event do not count as independent demonstrations. One failed action does not prove impossibility; repeated observations do not automatically justify “always” or “never.”

Application code enforces allowed transitions and blocks conflicts reported by any assessment. It cannot independently prove every natural-language relationship. Once a conflict is known, a later high-confidence compatibility response cannot clear it automatically; author resolution is required. Semantic misses remain an evaluation risk rather than something a unit test can eliminate.

### Evidence anchoring

Use one shared canonical plain-text representation for hashing, sectioning, quote validation, and source navigation. Record its normalization version. Validate offsets as end-exclusive JavaScript string offsets and verify that the quoted text matches exactly. Resolve ambiguous repeated quotes using their section location and surrounding text.

`segmentScenes` injects labels into model input; those labels are not manuscript evidence. Maintain the mapping or anchor returned quotes against the unmodified canonical section. Do not accept a quote merely because it appears somewhere in a summary or previous AI response.

## 8. Cost and context optimizations

1. **Reuse extraction.** Add bounded candidate output to the existing section call. Request empty candidate arrays when there is no evidence. Do not repeat the full chapter in a separate rule-discovery call.
2. **Batch comparison per chapter.** Resolve exact duplicates and known decisions locally, then send the remaining candidates together to a compact semantic evaluator. Preserve section-splitting and cancellation limits; report overflow instead of silently dropping candidates.
3. **Separate lookup from acceptance coverage.** For chat, ranked previews are sufficient retrieval aids. Automatic acceptance needs coverage of all potentially applicable constraints. Include global rules, matching subjects/aliases, relevant domains and scopes, and rules with unknown scope. Exclude only constraints whose scope is demonstrably disjoint. Use complete core statements and conditions, not lossy summaries. If that set is too large, compare bounded batches and require all batches to finish.
4. **Rank for order, not exclusion.** Reuse lexical matching and optional semantic retrieval to prioritize comparisons and evidence expansion. Top-three search results and embedding similarity are not proof that other rules do not conflict.
5. **Cache by dependencies.** Cache comparison results by candidate/evidence hash, relevant rule-set hash, Bible revision, and policy/prompt/model version. Cache extraction separately from rule decisions so a rule change can trigger re-evaluation without rereading every chapter through the model when the cached extraction contains sufficient evidence.
6. **Keep prompts stable.** Maintain a small static system prompt and place changing rule data separately. Preserve cache-friendly prefixes, without promising a particular provider cache-hit rate.
7. **Avoid redundant AI passes.** Existing section analysis can propose continuity findings. Reconcile their rule versions and evidence after rule evaluation, and recheck only affected passages where needed. Keep narrative summarization separate; summaries cannot authorize rules.
8. **Keep chat selective.** Extend the existing context tool contract with accepted-rule search/read by ID and selected chapter boundary. Include a small rule index/count in initial context; return complete requested core rules and expandable evidence. Respect the story-facts toggle and existing retrieval budgets.
9. **Deduplicate findings and reviews.** Use stable fingerprints based on chapter/source, rule version, and evidence. A full rebuild must not repeatedly append the same contradiction or recreate an unchanged rejected proposal.

Suggested call target: no additional semantic comparison when no new or changed candidate needs assessment; normally one compact batch for a chapter with candidates. Large or ambiguous sets may require additional bounded calls. Measure provider tokens, calls, cache reuse, and latency rather than assuming savings.

## 9. Shared orchestration, durability, and freshness

Extract the duplicated renderer workflow into a shared runner used by `AIChatTab.jsx` and `storyRefresh.js`. It owns progress, cancellation, request metadata, stage persistence, and completion. Keep API requests in the existing authenticated request path and filesystem operations behind trusted main-process IPC.

Define the request/response contract before changing either caller. Requests carry manifest project ID, chapter ID/hash, job ID, registry revision, extraction version, and the applicable accepted-rule snapshot. Responses distinguish observations, candidates, semantic assessments, findings, and the exact revisions compared. The server evaluates semantics; the shared pure policy determines eligible transitions, and the main process verifies source/revision freshness and commits them. Neither model output nor renderer-supplied `approved` status is an author decision. Author approval uses a dedicated IPC action referencing the proposal and versions actually reviewed.

Analysis jobs snapshot the rule revision and Bible revision. Staged candidate decisions affect subsequent chapters within the job, but do not overwrite the live registry before successful commit. Initial checklist decisions and direct author edits remain durable user actions independent of extraction jobs.

Because the new durable registry and `.consistency` occupy different locations, two file renames are not one atomic transaction. Extend `analysisJobs.js` with a small recoverable commit journal:

1. Under a per-project commit lock, verify manuscript hashes, expected registry revision, and the evaluated canon revision.
2. Persist prepared metadata, operation IDs, and recoverable previous/next snapshots.
3. Install the staged analysis and registry snapshot, then mark the commit complete.
4. On startup, complete or roll back an interrupted commit before exposing derived results or starting backup; retain enough data for either outcome.

A concurrent author edit invalidates the affected evaluations. Reuse completed source extraction, re-evaluate as necessary, and never overwrite the edit. Cancelled/failed jobs retain the previous committed state. Pending-evaluation status can be reported without accepting rules whose checks did not finish.

Extend resume identity with extraction schema/prompt version and the saved rule/canon basis. When only the latter changes, reuse valid extraction but invalidate its decisions and findings; do not unnecessarily discard all completed chapter work.

Keep fact coverage and rule coverage separate. `refreshStoryContext` currently exits when summaries are complete; the shared runner must also detect outdated rule decisions. Chapter changes invalidate only source-dependent automatic rules initially, plus findings and later context that actually depend on them. Preserve existing conservative chapter replay until finer dependencies are verified.

`wipe`/rebuild of extracted context must preserve `.ai/story-rules.json`. Undo records a durable author decision, rechecks dependent explanations/findings, and prevents immediate reacceptance. Rejection suppresses the same meaning/evidence; materially new evidence may reopen one consolidated proposal with an explanation of what changed.

Verify `.ai` backup/restore and owner/project identity checks. Do not automatically merge divergent decision histories from different restored copies; reuse the app's existing separate-restore/conflict behavior. Do not back up an incomplete cross-file commit as a completed project state.

## 10. Author experience and other consumers

Add a Story Rules section inside the existing Story Bible UI, implemented as a focused component rather than expanding the large tab component further. Reuse existing controls and diff presentation where suitable.

The view contains initial setup, active rules, pending verification, and update history. Show origin, scope, supporting passages, and the last meaningful decision. A small completion notice can say “2 rules added · 1 needs review.” Avoid prompting during typing or forcing the author through the full checklist again.

For conflicts, show the current rule, proposed change, conflicting passages, and available actions: keep the existing rule/reject, edit the proposal, explicitly replace or scope the rule, or defer. A rule decision does not itself fix manuscript text. Before submitting a conflict resolution, recheck the versions the author reviewed.

Manual rule additions do not require manuscript evidence. If a manual addition conflicts, the author must identify the replacement or exception explicitly. A declined proposal, stale quote, technical failure, and unresolved conflict should have different labels.

Update all rule consumers:

- Consistency extraction and final reports use accepted constraints and source-backed observations with version references.
- Chat and chapter generation retrieve the same accepted rules through the existing context loop.
- `chapterWorkflow.review` receives accepted rule evidence already retrieved for the request; it must not turn new draft prose into active rules. Rules are learned from saved manuscript analysis.
- Legacy full-context builders and lore projections preserve origin and exclude pending/rejected rules.
- Reports distinguish a rule violation from an uncertain continuity question. Avoid declaring “no contradictions” when essential comparison coverage is incomplete.

## 11. Delivery sequence and migration

| Phase | Concrete deliverable and exit condition |
| --- | --- |
| 1. Contracts and authority | Canon project identity/revision integration, canonical text contract, pure rule transition policy, durable registry, accepted-rule resolver. Tests establish that no raw lore write can activate a rule. |
| 2. Initial review | Opening-range setup job, checklist, manual rules, rejection/defer persistence, and read-only display of referenced Bible constraints. Setup survives restart and full context rebuild. |
| 3. Incremental maintenance | Candidate extraction, chapter reconciliation, evidence gates, batched comparison, automatic compatible additions/explanations, and conflict queue. Known conflicts never activate. |
| 4. Full integration and recovery | Shared runner, staged commit journal, revision races, resume invalidation, chat/review/report consumers, source navigation, and undo. Neither entry point bypasses policy. |
| 5. Migration and release | Existing-project import, backup/restore checks, quality evaluation, and measured call/latency behavior. Enable only once the complete flow passes. |

Keep development behind a project feature setting. Run a shadow evaluation mode on test manuscripts before enabling automatic acceptance; do not expose a partially connected implementation as the finished feature.

Migration rules:

- Existing explicitly approved Bible text remains approved canon. Reference literal constraints directly; any AI interpretation that adds or changes meaning requires initial review.
- Existing extracted lore becomes a legacy candidate. Missing source evidence requires source verification or direct author approval; an `established` database status does not count as approval.
- Existing memories, outlines, genre labels, and style samples are not silently promoted into rules.
- Once dynamic rules are enabled, stale legacy lore cannot continue influencing checks through a parallel context path. Preserve old data for recovery, but supply the accepted projection to consumers.
- Migration is versioned and idempotent, preserves original records, and can resume after failure. Disabling automatic additions does not delete accepted rules or author decisions.

Proposed new modules: `storyRuleStore.js` in the main process; a shared pure rule schema/transition module usable from Electron and the CommonJS server; a server semantic-evaluation service; one renderer analysis runner; and a focused Story Rules component. Prefer these small modules over another general agent framework or a second memory system.

## 12. Verification and release criteria

Use focused behavioral tests alongside the existing suites. A document-only revision does not require running the application test suite; the following checks are required when implementing it.

| Test area | Required cases |
| --- | --- |
| Policy | Incomplete setup cannot auto-accept; valid compatible additions succeed; known conflicts beat confidence scores; exceptions/replacements need review; unsupported inference stays pending. |
| Extraction | Absent partial-update fields preserve existing observations; inventory shape stays flat; all sections contribute; conflicting candidates in one chapter are reconciled before activation. |
| Evidence | Fabricated and ambiguous quotes, stale hashes, scene labels, Unicode offsets, repeated events, dialogue, and unreliable narration do not bypass evidence requirements. |
| Authority | Server-owned canon is loaded for the correct owner/project; changing Bible/rule revisions invalidates stale evaluations; rejected candidates cannot enter through legacy lore or memory paths. |
| Chronology | Rules learned later do not leak as earlier character knowledge; chapter-scoped reads work even without a full Story Brain checkpoint; explicit global author intent remains distinguishable. |
| Lifecycle | Restart, opening-only setup, full rebuild, partial replay, cancellation, resume, rule undo, chapter deletion/reordering, and concurrent author edits preserve decisions. Inject crashes at each commit-journal step. |
| Integration | Manual check and automatic refresh yield the same rule state; fact freshness does not hide stale rule coverage; chat, draft review, and reports consume the same accepted versions. |
| Efficiency | No extra comparison for unchanged/no-candidate chapters; duplicate/rejected proposals do not create repeat calls; comparison coverage cannot be silently truncated; cache invalidation follows its dependencies. |
| Migration/backup | Legacy lore requires review; imports are idempotent; cloud restore includes durable decisions; incomplete commits and cross-project records are rejected. |

Extend `test/story-context.test.mjs`, `test/extraction-recovery.test.mjs`, `test/ai-memory-workflow.test.mjs`, and `server/test/context-efficiency.test.cjs` where appropriate; add dedicated rule-policy and storage tests for the new behavior. After focused checks, run `npm test`, `npm run lint:correctness`, and `npm run build`.

Evaluate labeled passages covering realistic fiction, fantasy, mystery, flashbacks, unreliable narration, off-page transitions, deliberately withheld explanations, and contradictory rules phrased with different names. Record unsupported automatic acceptance, detected/missed conflicts, author review burden, unnecessary flags, calls/tokens, and latency. Compare with the current static checker on the same material.

Release requires deterministic enforcement of approval and persistence rules, no automatic acceptance of labeled conflicting candidates in the release fixtures, successful recovery tests, and an explicit assessment of semantic errors. The product promise is that detected conflicts require author resolution; it must not imply perfect contradiction detection.
