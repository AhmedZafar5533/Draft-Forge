# AI context, memory and chapter workflow

The desktop app keeps full source material locally and gives the model a bounded working context. The existing provider remains configured through `AI_BASE_URL`, `AI_MODEL`, and `AI_SMALL_MODEL`.

## Using the workflow

- Ask to write or plan a chapter. The response becomes a saved outline with a version number.
- Use **Edit outline** to change it directly, or request revisions in chat. Changes invalidate earlier approval.
- Use **Approve & write chapter**, or say “write it” after reviewing the outline. Approval applies to that version.
- The chapter streams into a draft card. A single review checks it against the outline and available evidence; supported findings appear under the response.
- Save the draft through **Create Chapter** or **Rewrite**. Drafts are not automatically inserted into the manuscript.
- Accepted chapters update inferred style in the background. Saves schedule a story-context refresh after 30 seconds of inactivity; unchanged chapters are reused, and dependent chapters are replayed from the first invalid source. **Stop** cancels a running refresh. Failed refreshes retain previous context and resumable progress.

Explicit requests to skip outlining use direct drafting. Ordinary chat does not run the chapter review pipeline.

The process disclosure above each answer shows actual preparation and retrieval steps, including reading memory, searching the manuscript, reading a passage and reviewing continuity. It opens while preparing, collapses on the first response token and can be reopened while streaming or after completion. Lookup results and cancellation are retained in the step history.

## Memory and source integrity

Project memory lives in `.ai/context.json`, alongside the existing portable conversation backup. It is included by the existing encrypted project backup process. Entries retain type, status, source conversation/turn and a revision fingerprint. Outlines retain version-specific approval.

Automatic extraction accepts only entries supported by an exact quote from the latest user message. It never writes manuscript canon. Statuses distinguish proposed, approved, established, rejected and superseded information. Snapshot summaries do not automatically lock decisions. Legacy locked decisions are identified as requiring source verification.

**Manage memory** allows adding, editing, changing status, forgetting and resuming saved outlines. Author preferences can explicitly apply across books on the same device; these are stored separately in the local database and scoped to the signed-in account. Global preferences are not included in a book’s portable backup.

The **Cross-chat memory** control excludes a conversation from future search and removes memories derived from it. Its private working outline remains usable in that conversation. Deleting the conversation removes its derived entries, outlines and search vectors. Historical manuscript facts remain scoped by chapter; future character knowledge must not be inferred from approved future plans.

Inferred style is linked to manuscript hashes. Changed sources invalidate the old profile. Planning gets brief guidance; writing gets detailed observations and live sample passages. Explicit author instructions override inferred observations.

## Retrieval and token use

The first prompt includes a small canon and chapter index, a bounded selection of relevant preferences, recent conversation and the current task. It does not preload the chapter text, full story bible, story-state crown, entity details, chapter recaps and analysis reports. Chapter writing receives the approved outline once and concise style samples. A model response can answer directly or request read-only context tools:

1. `search_story_bible`
2. `search_project_memory`
3. `search_previous_chats`
4. `search_manuscript`
5. `read_manuscript_passage`
6. `get_story_state`
7. `load_approved_outline`

Canon requests use the authenticated server's bible snapshot, ignoring client-supplied canon results. Project-source requests are resolved by trusted desktop IPC. File IDs must exist in the active manifest and fall within the selected chapter range; they cannot become filesystem paths. Results include source references and manuscript hashes. Manuscript search works even when summaries are absent or stale. No search result does not prove something never occurred.

Searches return at most three previews. Memory IDs expand original memories; conversation IDs and offsets expand original messages; canon paths expand exact records; manuscript IDs and offsets read surrounding prose. Reads default to 2,200 characters for chat/planning and 3,500 for chapter writing. The server admits at most 6,000 total retrieval characters for chat/planning and 12,000 for writing across both rounds, with valid JSON and explicit partial-result markers. Repeated source previews are not resent. Intent classification and the optional bible diff run once per author request, rather than once per continuation.

Chapter review checks the draft against its outline, compact canon guidance, style samples and sources actually retrieved for that request. It does not reload the full open chapter and overlapping story-summary blocks as another prompt.

The server holds tool continuation state for at most five minutes, binds it to the authenticated user and unchanged request, and consumes each continuation once. Each response allows at most two retrieval rounds and six tools per round. Provider reasoning needed for DeepSeek thinking-mode tools is retained only in temporary continuation state, not saved as conversation memory. See [DeepSeek tool-use requirements](https://api-docs.deepseek.com/guides/thinking_mode/).

Native API tool calls are preferred. If a compatible provider instead streams a DSML request as answer text, the server hides the protocol, decodes its arguments, validates it against the enabled tools and resumes the same retrieval workflow. Marker fragments are held across stream boundaries so they cannot flash in chat. Malformed or truncated requests return a retry error instead of becoming a completed answer.

On-demand prompts target 8,000 conservatively estimated input tokens for chat/planning and 18,000 for chapter writing, reserving part of that space for retrieval. Explicit long author requests and approved outlines can raise the target up to `AI_CONTEXT_INPUT_TOKENS`, the upper ceiling (default 32,000); their text is never silently cut. Older conversation turns are compacted when unsummarized history reaches approximately 12,000 estimated tokens. Original messages remain searchable. These are admission estimates, not provider tokenizer measurements; tool-schema and reasoning overhead also contribute to provider usage. Usage is recorded by the existing request metrics. Caching behavior depends on the selected provider and unchanged prompt prefixes.

## Optional semantic retrieval

Exact-term search and model-directed query expansion work without additional credentials. To add semantic search, configure an OpenAI-compatible embedding service on the server:

```dotenv
AI_EMBEDDING_BASE_URL=https://your-provider.example/v1
AI_EMBEDDING_API_KEY=your-server-side-key
AI_EMBEDDING_MODEL=your-embedding-model
```

The desktop incrementally indexes changed chunks in batches of 16. Vectors live in `.ai/retrieval-index.json`; IDs and content hashes validate cached embeddings before reuse. Exact-term and cosine similarity scores rank results together. Query embeddings are reused locally, and semantic-service failures retain exact-term retrieval. Initial indexing runs in the background, so early requests may use keyword retrieval while vectors are being created. Indexing sends selected project source text to the configured embedding provider and incurs that provider’s usage charges.

## Verification and evaluation

`test/ai-memory-workflow.test.mjs` covers approval integrity, exact-quote extraction, project isolation, cross-chat exclusions, superseded decisions, source invalidation, semantic cache freshness, chronology, token-triggered compaction, authenticated tool continuation, DSML lookup/resume, evidence-based review and failure-preserving refreshes. `server/test/tool-call-stream.test.cjs` covers protocol variants, streaming boundaries, malformed requests and native-call precedence. Existing desktop persistence tests also cover workflow settings and account-scoped global preferences.

`server/test/context-efficiency.test.cjs` checks sparse initial context, shared retrieval budgets, source references, deduplication, outline reuse and canon expansion. Its large-context fixture drops from roughly 18,700 to 2,400 estimated initial tokens; this is a synthetic regression comparison, not a live provider benchmark. `test/ai-progress.test.mjs` verifies parallel step history, cancellation and the process disclosure's expanded preparation and collapsed streaming/review states.

Run `npm test`, `npm run lint:correctness`, and `npm run build`.

For live quality evaluation, compare the same requests with the previous flow: recall of decisions from another chat; corrections superseding old decisions; an edited chapter invalidating stale memory; character knowledge before a reveal; rejected ideas remaining non-canon; and prose matching accepted samples. Record supported continuity errors, instruction adherence, author preference, generation/retrieval call count, provider tokens and latency. Automated checks verify orchestration, not literary quality or guaranteed model accuracy.
