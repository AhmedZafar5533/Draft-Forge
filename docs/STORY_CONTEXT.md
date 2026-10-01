# Story context and chapter summaries

AI chat offers three independent per-conversation controls: **Use story facts**, **Use narrative summaries**, and **Include draft**. Story facts include approved canon and current extracted manuscript facts. Narrative context includes arc summaries and individual chapter summaries. These controls do not erase information already present in conversation history. Existing conversations inherit their former Story Brain Memory preference for both new controls; new conversations enable both.

## Building context

Open AI chat and select **Build story context**. The app saves pending edits, processes manuscript chapters in their binder order, and shows each chapter's progress. The Send button becomes Stop during analysis. Cancellation or a failed chapter preserves the previous committed analysis. Completed context replaces the prior version atomically. Extracted observations remain separate from approved story canon; a build does not approve or change canon. This workflow uses the configured AI service and its normal authentication and usage allowance.

For an existing project, use **Rebuild story context** to regenerate observations and summaries. A continuity check can also rebuild a selected chapter and replay dependent chapters; when an earlier chapter is outdated, replay starts from that earlier chapter. Both use the same summary policy.

Extraction processes sections of at most 12,000 characters, carrying forward facts from completed sections. An output-limit failure splits the affected section further instead of repeating the same input. All sections must succeed before the chapter is saved; their notes then form one chapter summary. Extraction requests use a 4,096-token output budget and a 60-second provider timeout. Structured requests to the official DeepSeek endpoint default to disabled thinking; `AI_STRUCTURED_THINKING=enabled` overrides this. Other compatible endpoints receive no provider-specific thinking option. These limits bound individual calls, not total manuscript processing time.

After a failed or cancelled context build, fully completed chapters are saved privately in `.context-build-progress`. Select Build/Rebuild again to resume. The app verifies the ordered chapter IDs, titles and source hashes before reusing that progress; changed manuscript input starts a fresh build. The previous committed context remains available until the entire new build succeeds. Progress is saved when the build exits normally through failure or cancellation; abrupt process termination is not guaranteed to retain it. A failed chapter's sections are reprocessed on retry.

## Summary policy

Each analyzed chapter requests a 100–200-word synopsis covering events, character choices, motivations and emotional changes, with a title and key events. Once eight unconsolidated chapters exist, the oldest five become an arc synopsis targeting approximately 200 words. At thirteen chapters, chapters 6–10 form the next arc. Three recent chapters remain after each consolidation; that count grows to seven before the next batch.

| Analyzed chapters | Arc summaries used | Individual recent summaries used |
| ----------------- | ------------------ | -------------------------------- |
| 5                 | None               | 1–5                              |
| 8                 | 1–5                | 6–8                              |
| 12                | 1–5                | 6–12                             |
| 13                | 1–5, 6–10          | 11–13                            |

All original chapter summaries remain stored in SQLite and are available in the story bible's summary tab. Consolidation changes prompt selection rather than deleting the originals. Existing shorter summaries remain readable; rebuild context to generate summaries with the new targets. Word lengths are model instructions, not guaranteed exact counts. If arc synthesis fails, the original constituent summaries are joined to preserve information; that fallback can exceed the target length.

## Edits and partial context

The desktop compares each stored summary's chapter identity and source hash with the saved manuscript. Changed, reordered, deleted or unverifiable chapters invalidate their dependent context. Affected arc summaries and later chapter observations are excluded from chat until rebuilt. The UI shows current coverage and marks outdated summaries. Old data remains stored for recovery. Legacy summaries without verifiable source hashes require a rebuild.

Before a chat request, pending saves are flushed and freshness is checked again. Current approved canon can still be used when extracted manuscript context is unavailable. Chat carries a context limitation notice when project analysis is incomplete. An earlier active chapter limits context to that chapter even when draft attachment is disabled, excluding future summaries, arcs and retrieval results.

When narrative summaries are enabled, chat includes available arcs and recent individual summaries. Explicit chapter references or overlapping query terms can retrieve up to two relevant original summaries. The desktop also attaches bounded manuscript excerpts of up to 2,000 characters each. Excerpts are labeled partial; lexical retrieval does not guarantee that every relevant passage has been found. Existing 100,000-character chapter-analysis and aggregate context limits still apply.

## Manual checks

1. Open a manuscript with no analysis; verify partial coverage appears, build context, and watch progress.
2. Build eight chapters and confirm one arc plus chapters 6–8. At thirteen, confirm two arcs plus chapters 11–13. Original summaries should remain accessible.
3. Toggle facts and summaries independently, restart, and verify the choices persist for that conversation.
4. Edit chapter 3 and let it save. Confirm outdated coverage, affected arc exclusion and a rebuild action. Rebuild and verify current coverage returns.
5. Ask about an older chapter and inspect the answer against the manuscript. Open an earlier chapter and confirm later events are unavailable as manuscript context.
6. Cancel a rebuild midway or force an AI failure; confirm the previous committed analysis remains available.
7. After at least one chapter completes, cancel or fail a build and retry without editing. Confirm the completed count starts at the saved checkpoint. Edit a chapter and retry; confirm cached progress is not reused.
8. Build a chapter longer than 12,000 characters and verify facts from its beginning and end appear. Check elapsed progress, provider failure messages and Stop. Live completion time depends on the configured provider and manuscript.
