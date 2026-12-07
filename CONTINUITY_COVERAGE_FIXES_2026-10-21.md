# Continuity coverage fixes — 21 October 2026

Implemented changes for the retrieval, comparison and recovery failures exposed by the [live continuity test](CONTINUITY_ACCURACY_2026-10-21.md). These changes do not force incomplete checks to pass. **The revised code passes local validation; live model accuracy has not been remeasured.**

## Changes

**Retrieve older constraints relevant to the current chapter.** The desktop analysis flow now supplies the current prose to evidence retrieval. A bounded search locates recurring entities and relevant properties in original earlier chapters, reserving up to six of the existing twelve evidence slots before recent timeline events. Property types take turns, and constraint-centered windows avoid cutting the relevant assertion at a chunk boundary. State and aliases are search hints only; evidence remains original prose with its chapter, source revision and exact coordinates. Existing freshness, chapter-boundary and concurrent-edit checks remain enforced.

The added search is limited to 64 historical files, 500,000 scanned characters, 128 matching labels and six passages. Omitted scope is reported. Total admitted continuity evidence remains limited to twelve passages and 12,000 characters. Matching uses English lexical cues; unknown entities, paraphrases and other languages can still need better retrieval.

**Compare anatomical claims independently of an unreliable normalized value.** Injury and capability descriptions of the same explicitly labeled body part now share a comparison property, including variants such as “left glove thumb” and “left thumb.” Different sides, body parts, characters and causal attributes remain distinct. Nonidentical anatomy assertions can reach the verifier even when normalization incorrectly assigns both `absent`. Original quotations and values remain preserved, and nominations still require the existing contextual verifier before publication. Common building-age slot variants also align.

**Give malformed propositions one bounded repair.** Only rejected rows or custody rows missing required roles are sent for repair against unchanged sources. Valid first-pass propositions and the first response are preserved. Repairs must use the requested row indices, stay within the original source window and pass the same literal/schema checks. Null, fabricated, misplaced or failed repairs leave coverage partial. Normalization is not replayed for a more favorable answer. This can add one provider call to a chapter or draft review that produces malformed propositions.

**Refresh stale cached review results.** Candidate version is now `continuity-candidates-v5`; the analysis basis also records retrieval version `draft-relevant-originals-v1`. Existing contexts are therefore recognized as outdated. On an upgrade, cached chapters get a fresh review; sections with previously invalid source provenance are extracted again. Obsolete failure rows are replaced only through that actual new processing. Compatible factual sections remain reusable, and original response history remains available. Current-policy unresolved problems remain partial rather than disappearing on cache reuse.

**Make incomplete checking explicit.** Native results include separate reasons for missing prior evidence, input/comparison limits, unresolved propositions, unverified findings, invalid provenance and unresolved verification. Candidate status now agrees with its incomplete evidence flag. The chapter list displays “Continuity check incomplete” rather than leaving a plain “done” label as the only status. Also corrected source offsets when trimming native finding context.

## Validation

- **721 app/backend tests passed; 408 grammar checks passed.**
- **Build passed**, including sandboxed preload validation and renderer size limits.
- **Targeted lint passed** for all changed code and tests.
- Eighteen new focused regressions cover anatomy distinctions, incorrect equal-value normalization, bounded repair success/failure, unchanged first-pass facts, older evidence retrieval, stale/future fences, search limits, window boundaries and cached-review upgrades.
- Historical-evaluation tests now verify rejection of incompatible checkpoints rather than assuming the application must forever match an old frozen run. Historical protocols, provider responses and scores were not modified.

The [offline development replay](docs/milestones/M3_AI_QUALITY/CONTINUITY_COVERAGE_FIXES_2026-10-21/OFFLINE_REPLAY.json) confirms that both earlier target facts are retrieved from the existing manuscript. Revalidating the recorded thumb propositions now nominates the edited thumb claim despite the model's recorded `absent` value. The old age extraction contained no age proposition, so pairing alone cannot invent one; new model extraction is still necessary to measure that case.

This replay uses known regression material, makes **zero provider calls**, and is not a fresh accuracy test or a final-verifier result. It does not relabel historical checkpoints as current.

## Remaining limits

Genuine uncertainty, source omissions, rejected claims and exhausted comparison budgets still warrant partial coverage. The existing strict verifier can also leave compatible contextual comparisons unresolved; its rules were not loosened in this change. More anatomy nominations can increase verifier work, although the existing candidate caps still apply.

After updating, refresh story context so the new policy is used. A new frozen live evaluation with clean controls is required before claiming improved detection accuracy or complete continuity coverage. The previous live failure remains the last measured model result.

## Subsequent live validation

The user subsequently authorized the [live recheck](LIVE_CONTINUITY_RECHECK_2026-10-21.md). It refreshed the required checkpoints, completed all four trials within separate budgets, detected the missing-thumb target and produced no warnings on either clean control. The age edit still produced no warning, duplicate thumb warnings appeared, and all four trials retained partial coverage. This narrows the remaining failure to omitted current assertions and other unresolved stages; it does not certify complete checking.
