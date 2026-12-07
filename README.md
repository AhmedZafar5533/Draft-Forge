# Zen Writer (`my-zen-app`)

A local-first desktop writing workspace for long-form fiction and manuscripts, built with **Electron**, **React**, **TipTap**, **Zustand**, and **SQLite (`sql.js`)**, paired with an **Express** backend for **Supabase** authentication, **AI companion & continuity workflows ("Muse AI" / Story Brain)**, and end-to-end **encrypted Cloudflare R2 backups**.

> **Offline-first by design:** Creating projects, writing and formatting chapters, offline grammar and spellchecking, version snapshots, Scrivener imports, writing statistics, and DOCX/PDF exports all run locally without an account, backend server, or internet connection. Authenticated accounts enable Muse AI workflows, server-backed Story Bibles, continuity analysis, and encrypted cloud sync.

---

## Table of Contents

- [Architecture Overview](#architecture-overview)
- [Repository Layout](#repository-layout)
- [Core Features](#core-features)
  - [Manuscript Editor & Writing Workspace](#manuscript-editor--writing-workspace)
  - [Offline Grammar & Spellchecking](#offline-grammar--spellchecking)
  - [Binder, Notes & Local Durability](#binder-notes--local-durability)
  - [Version Snapshots & Diffs](#version-snapshots--diffs)
  - [Import & Export](#import--export)
  - [AI Companion (Muse AI), Memory & Chapter Workflow](#ai-companion-muse-ai-memory--chapter-workflow)
  - [Story Bible, Story Brain Continuity & Dynamic Story Rules](#story-bible-story-brain-continuity--dynamic-story-rules)
  - [Authentication & Encrypted Cloud Backups](#authentication--encrypted-cloud-backups)
  - [Marketing Landing Site](#marketing-landing-site)
- [On-Disk Project & Data Layout](#on-disk-project--data-layout)
- [Backend API Reference](#backend-api-reference)
- [Development Setup](#development-setup)
  - [Prerequisites](#prerequisites)
  - [1. Install Dependencies & Environment Templates](#1-install-dependencies--environment-templates)
  - [2. Environment Variables](#2-environment-variables)
  - [3. Supabase Google OAuth Setup](#3-supabase-google-oauth-setup)
  - [4. Running Locally](#4-running-locally)
- [Keyboard Shortcuts](#keyboard-shortcuts)
- [Testing, Linting, Benchmarking & Packaging](#testing-linting-benchmarking--packaging)
- [Operations, Backups & Migration](#operations-backups--migration)
- [Additional Documentation](#additional-documentation)

---

## Architecture Overview

The repository is split into three runtime surfaces plus shared policies and tooling:

```text
┌────────────────────────────────────────────────────────────────────────────┐
│ Electron Desktop App (src/)                                                │
│                                                                            │
│  Renderer (React 19 + Vite + Tailwind CSS v4 + TipTap 3 + Zustand 5)       │
│  ├── Rich manuscript editor, split view, binder, themes, sidebars & modals │
│  ├── Offline rule-based grammar engine (GrammerChecker.js)                 │
│  └── Web Worker spellcheck client (spellcheck.worker.js)                   │
│         │                                                                  │
│         ▼ contextBridge (src/preload/index.js -> window.api)               │
│  Main Process (src/main/index.js + src/main/services/)                     │
│  ├── Atomic JSON + DOCX file I/O, chokidar watcher, custom media:// scheme │
│  ├── Worker-thread JSON-diff snapshots (snapshotManager + snapshotWorker)  │
│  ├── Local SQLite via sql.js (projects.db & .consistency/story_brain.db)   │
│  ├── nspell (dictionary-en-us) & compromise NLP character extraction       │
│  ├── Scrivener (.scriv/.scrivx) importer, mammoth/docx & sandboxed PDF     │
│  └── safeStorage key store + AES-256-GCM R2 sync & restore                 │
└───────────────────────────────────────┬────────────────────────────────────┘
                                        │ HTTPS + Bearer JWT (+ optional X-Client-Secret)
                                        ▼
┌────────────────────────────────────────────────────────────────────────────┐
│ Express Backend (server/) — Single-process deployment                      │
│                                                                            │
│  ├── /api/auth/*   Supabase JWT verification, email login, Google OAuth    │
│  ├── /api/sync/*   Presigned Cloudflare R2 upload/download/list/delete     │
│  ├── /api/chat     SSE streaming, routerAgent, 2-round contextLoop tools   │
│  ├── /api/bible*   Owner- & UUID-scoped canon store + changelog            │
│  ├── /api/rules/*  Story rule evaluation + HMAC-signed evaluation receipts │
│  ├── /api/consistency/*  Sectioned chapter extraction & arc consolidation  │
│  ├── /api/critique Segmented manuscript critique & synthesis               │
│  ├── /api/memory/* Quote-anchored memory extraction, style & embeddings    │
│  └── Persistence: SQLite (allowance.sqlite), MongoDB (User/Usage), JSON    │
└────────────────────────────────────────────────────────────────────────────┘
                                        ▲
                                        │
┌───────────────────────────────────────┴────────────────────────────────────┐
│ Marketing Landing Site (landing/ & landing/zen-writer/)                    │
│ Static HTML/CSS/JS (+ Vite preview/build) showcasing the workspace         │
└────────────────────────────────────────────────────────────────────────────┘
```

---

## Repository Layout

| Path | Purpose |
| :--- | :--- |
| `src/main/` | Electron main process entry (`index.js`), capabilities detection, `electron-store` session & writing-stats stores, and all native/filesystem/SQLite/sync services (`src/main/services/`). |
| `src/preload/index.js` | Sandboxed `contextBridge` exposing typed `window.api` namespaces (`project`, `dialog`, `file`, `note`, `folder`, `snapshot`, `item`, `export`, `spell`, `session`, `stats`, `auth`, `sync`, `import`, `characters`, `bible`, `memory`, `chat`, `rules`, `consistency`, `window`, `debug`). |
| `src/renderer/src/` | React 19 UI: TipTap editor (`components/editor/`), sidebars (`components/layout/`), modals (`components/modals/`), Muse AI & Story Rules UI (`components/ui/`), TipTap extensions (`extensions/`), hooks (`hooks/`), Zustand stores (`store/`), Web Worker (`workers/`), and client utilities (`utils/`). |
| `src/shared/` | Cross-process policies and utilities shared between main, renderer, and server: atomic writes, project tree validation, AI context budgets/ranking, progress tracking, author-evidence filtering, transition queues, and story rule policies. |
| `server/` | Express 5 API backend (`index.js`, `src/app.js`), controllers, routes, Mongoose models (`User`, `UserAIUsage`), services (OpenAI-SDK client, SQLite allowance ledger, R2 presigning, Supabase auth, Story Bible store, continuity & rule evaluators), and CLI maintenance scripts (`server/scripts/`). |
| `landing/` | Standalone responsive landing pages (`index.html`, `pricing.html`, `support.html`, `privacy.html`, `terms.html`) with a Vite build config (`landing/vite.config.mjs`) and a mirrored static bundle in `landing/zen-writer/`. |
| `resources/` | Desktop app icon (`icon.png`), license text, and startup splash screen (`splash.html`). |
| `scripts/` | Build contract checks (`check-preload.mjs`, `check-renderer-size.mjs`, `check-correctness.mjs`), synthetic benchmark (`benchmark-project.mjs`), Electron smoke harness (`smoke-electron.mjs`), and AI/continuity evaluation scripts. |
| `test/` & `server/test/` | Node built-in `node --test` regression suites covering desktop integrity, workspace safety, Scrivener import, snapshots, AI memory/retrieval, story rules, security, and token allowances, plus `test-grammar-checker.mjs`. |
| `docs/` | Architecture guides, retention & manual-test runbooks, milestone reports (`docs/milestones/`), and `docs/performance-baseline.json`. |
| `.github/workflows/checks.yml` | Cross-platform CI (Ubuntu, Windows, macOS) running lint, dependency audits, correctness checks, tests, production build checks, and headless Electron smoke tests. |

---

## Core Features

### Manuscript Editor & Writing Workspace
- **Rich Text & Long-Document Editing (`src/renderer/src/components/editor/`):** Built on TipTap 3 (`StarterKit`, `Typography`, `Underline`, `Link`, `Table`, `TextAlign`, `TextStyle`/`Color`/`BackgroundColor`, `FontFamily`, plus custom `FontSize`, `LineHeight`, `ResizableImage`, `FocusContext`, `AutoCapitalize`, `CommentExtension`, `PasteFormatting`, `Search`, `SpellHighlight`, `GrammarHighlight`, and `WordLimit`). Includes `ChunkEditor.jsx` and `useEditorProjection.js` for projected/chunked document handling.
- **Flexible Workspace Modes:** Multi-tab editing (`TabBar.jsx`), resizable split-pane editing (`EditorPane.jsx`), distraction-free **Focus Mode**, centered **Typewriter Mode**, collapsible left **Binder** (`Binder.jsx`), document heading **Outline** (`OutlineSidebar.jsx`), inline **Comments** (`CommentsSidebar.jsx`), **Project Search** (`SearchSidebar.jsx`), and **Quick Open** (`FileSearchModal.jsx`).
- **Themes & Branding:** Seven built-in color themes in `ThemeModal.jsx`: **Paper**, **Midnight**, **Sage**, **Nordic**, **Sakura**, **Carbon**, and **Zenith**.
- **Session Re-entry & Writing Stats:** `ReentryCard.jsx` (`useSessionReentry.js`) summarizes where you left off in a project (`session_state` via `electron-store`), while `WritingStatsModal.jsx` (`writingStatsStore.js`) tracks daily word counts, deleted words, minutes, sessions, and streaks.
- **Privacy & AI Controls:** Header **Human-Only** privacy toggle (`Header.jsx`) and per-project AI controls (`ProjectAIControls.jsx`) to pause project AI, toggle automatic post-save story-context refreshes, or cap automatic chapter indexing.

### Offline Grammar & Spellchecking
- **Grammar & Style Checker (`src/renderer/src/extensions/GrammerChecker.js`):** Extensive offline rule-based engine tailored to creative writing (contractions/apostrophes, phonetic `a`/`an` including acronyms, common homophones and usage mistakes, punctuation/typography, and optional style checks). Supports `Ignore once`, `Ignore in document`, and toggling optional style rules via `WritingAssistantSidebar.jsx`.
- **Off-Main-Thread Spellcheck (`SpellCheckService.js`, `spellcheck.worker.js`):** Runs paragraph/word tokenization in a Web Worker against `nspell` + `dictionary-en-us` in the Electron main process, with per-project custom words persisted in `custom-dictionary.txt` and context-menu suggestions (`SpellCheckMenu.jsx`).

### Binder, Notes & Local Durability
- **Hierarchical Binder:** Supports nested folders, manuscript documents (`Documents/`), priority-tagged notes (`Notes/` with `low`, `medium`, `high`, `critical` levels), drag-and-drop reordering with sibling name-conflict handling, and a project Trash folder.
- **Dual-File Manuscript Storage & External Word Protection:** Each manuscript chapter stores an editor-canonical `.json` cache alongside a `.docx` file (`fileManager.js`). A `chokidar` watcher (`watcherService.js`) monitors `Documents/` and `Notes/` for external edits (`wordCopies.js`), keeping editor state protected and allowing deliberate import or acknowledgment of external `.docx` changes.
- **Crash-Safe Atomic Persistence:** Writes use temporary files + `fsync` + atomic rename (`src/shared/atomicFile.js`), `.bak` recovery fallbacks on `manifest.json` and SQLite `projects.db`, per-document save queues (`pendingSaves.js`), project-scoped crash recovery checkpoints, and close/switch flush guards (`projectTransitions.js`, `emergencyFlushAll`).
- **Local SQLite Tracking (`database.js`):** Stores `recent_projects`, NLP-extracted `characters` and `character_mentions` (`compromise` via `characterExtractor.js`), `chat_sessions`, `snapshots`, `chat_messages`, and account-scoped `author_preferences` in `<userData>/data/projects.db`. Includes a `DatabaseExplorerModal` (`Ctrl+Alt+D`) for inspecting tables.

### Version Snapshots & Diffs
- **Off-Thread Versioning (`snapshotManager.js`, `snapshotWorker.js`):** Stores per-document version history in `.snapshots/<fileId>/` using gzipped baseline documents and `rfc6902` JSON patches (`index.json`), supporting both automatic checkpoints (retaining up to 10 automatic versions) and named manual snapshots.
- **Visual Diff & Safe Restore (`VersionHistorySidebar.jsx`, `SnapshotDiffView.jsx`):** Uses `diff` to preview snapshot changes and creates a safety snapshot of current text before restoring an older version.

### Import & Export
- **Scrivener Import (`scrivenerImporter.js`, `scrivenerRtf.js`):** Imports Scrivener 3 (`Files/Data/<UUID>`) and legacy (`Files/Docs/<ID>`) projects from `.scriv` / `.scrivx` into a clean destination folder, preserving binder hierarchy, rich RTF formatting, tables, embedded PNG/JPEG images, synopsis/inspector notes, templates, trash, and snapshots while archiving the original package in `.scrivener/source` and generating `.scrivener/import-report.json`. See [`SCRIVENER_IMPORT.md`](SCRIVENER_IMPORT.md).
- **Word & PDF Export (`ExportModal.jsx`, `docxService.js`, `pdfService.js`, `exportService.js`):** Drag-and-drop chapter selection and ordering, optional titles, page breaks, and chapter separators (`none`, `line`, `ornamental`, `spaced`). Word exports preserve formatting, tables, links, embedded images, and comments via `docx`; PDF exports render escaped HTML inside a sandboxed hidden `BrowserWindow` with JavaScript disabled (`printToPDF`).

### AI Companion (Muse AI), Memory & Chapter Workflow
- **Context-Aware Modes (`routerAgent.js`, `AIChatTab.jsx`):** Supports `auto`, `brainstormer`, `editor`, `critique`, and `character-drafting` modes. In `brainstormer` mode, commit phrases trigger `bibleDiffAgent.js` and `BibleDiffModal.jsx` so the author explicitly reviews and confirms canon additions/edits before saving.
- **Outline → Approve → Draft → Review (`chapterWorkflow.js`, `ChapterOutlineCard.jsx`, `ManuscriptDraftModal.jsx`):** Chapter planning requests create versioned outlines that can be edited in place or revised in chat. Explicit approval unlocks chapter drafting into a draft card, followed by an evidence-checked draft review. Drafts require explicit **Create Chapter** or **Rewrite** action (with revision-conflict protection) before modifying the manuscript.
- **Bounded Retrieval & Tool Loop (`contextLoop.js`, `ToolCallStream`, `projectContextTools.js`):** Keeps initial prompts compact and equips the model with read-only context tools (`search_story_bible`, `search_project_memory`, `search_previous_chats`, `search_manuscript`, `read_manuscript_passage`, `get_story_state`, `load_approved_outline`), supporting both native OpenAI-compatible tool calls and streamed DSML fallback (up to 2 rounds and 6 tools per round). A collapsible **Process / Sources consulted** disclosure (`ResponseProgress.jsx`) displays live steps and retrieved evidence.
- **Independent Per-Chat Controls (`ChatSettings.jsx`) & Project Memory (`ProjectMemoryPanel.jsx`):** Each conversation independently toggles **Current draft**, **Story facts**, **Chapter context**, and **Cross-chat memory**, plus pinned instructions. Project memory in `.ai/context.json` tracks `preference`, `decision`, `question`, `style`, and `fact` entries with `proposed` / `approved` / `established` / `rejected` / `superseded` statuses; automatic extraction accepts only entries backed by an exact quote from the user's message.
- **Optional Semantic Embeddings (`semanticIndex.js`, `embeddingController.js`):** Works out of the box with local lexical search and query expansion; when `AI_EMBEDDING_BASE_URL`, `AI_EMBEDDING_API_KEY`, and `AI_EMBEDDING_MODEL` are configured on the backend, incrementally caches 16-item batches of embeddings in `.ai/retrieval-index.json`.

See [`docs/AI_CONTEXT_ARCHITECTURE.md`](docs/AI_CONTEXT_ARCHITECTURE.md) for the full design and token-budget specification.

### Story Bible, Story Brain Continuity & Dynamic Story Rules
- **Story Bible (`AIStoryBibleTab.jsx`, `bibleStore.js`):** Full-tab management of **Metadata**, **Characters**, **World**, **Story Rules**, **Plot**, **Summaries**, and **Changelog**, stored on the backend under `server/data/owned-bibles/` keyed by owner and project UUID with optimistic revision checks.
- **Story Brain & Continuity Engine (`StoryBrainManager.js`, `consistencyController.js`, `chapterExtraction.js`):**
  - Stores structured continuity state per project in `.consistency/story_brain.db` (plus JSON projections): `story_framework`, `entities`, `entity_aliases`, temporal `entity_state_deltas`, `plot_threads`, `timeline_beats`, `contradictions`, `chapter_summaries`, and `consolidated_arcs`.
  - Cold-start and incremental builds process chapters in binder order in ≤ 12,000-character sections (with adaptive splitting on truncation), checkpoint completed chapters in `.context-build-progress`, and publish atomically so cancellation/failure preserves the prior committed context.
  - Hierarchical summary consolidation (`summaryPolicy.js`): once 8 unconsolidated chapters exist, the oldest 5 consolidate into a macro arc summary while keeping 3–7 recent individual chapter summaries in prompt context (all originals stay in SQLite).
  - Temporal scoping prevents chapters earlier in the manuscript from leaking future reveals or later state. See [`docs/STORY_CONTEXT.md`](docs/STORY_CONTEXT.md).
- **Dynamic Story Rules (`storyRuleStore.js`, `storyRuleEvaluator.js`, `ruleEvaluationReceipt.js`, `StoryRulesPanel.jsx`):** Discovers candidate world/character constraints anchored to exact quotes and offsets in `.ai/story-rules.json`, guides new projects through opening-chapter rule review before full analysis, handles `add` / `explain` / `replace` / `exception` operations and conflicts, and verifies backend evaluations with HMAC-signed receipts (`RULE_EVALUATION_SECRET`). See [`docs/DYNAMIC_RULES_IMPLEMENTATION_STATUS.md`](docs/DYNAMIC_RULES_IMPLEMENTATION_STATUS.md).
- **Segmented Chapter Critique (`critiqueController.js`):** Critiques selected chapters in 20,000-character segments (up to 40 segments / 800,000 characters total) and synthesizes strengths, weaknesses, character observations, pacing, continuity notes, and recommendations only when all segments succeed.

### Authentication & Encrypted Cloud Backups
- **Supabase Authentication (`authController.js`, `SupabaseAuthService.js`, `AuthModal.jsx`):** Supports email/password sign-up & login and Google OAuth via the user's system browser with a backend `/api/auth/callback` session-poll handoff, 30-day session refresh, and server-side JWT verification (`tokenVerifier.js`).
- **Client-Side Encrypted R2 Backups (`SyncManager.js`, `R2SyncService.js`, `CryptoService.js`, `BackupKeyStore.js`, `backupCapture.js`, `restoreProject.js`):**
  - Generates a random 32-byte account backup key stored in OS secure storage (`electron.safeStorage`). Users can export/import a recovery key JSON file for multi-device restores.
  - Compresses (`zlib.deflate`) and encrypts (`AES-256-GCM`) project artifacts (`manifest.json`, `custom-dictionary.txt`, `Documents/`, `Notes/`, `assets/`, `.snapshots/`, `.consistency/`, `.ai/`) before uploading immutable content-addressed blobs (`.backup-content/<sha256>`) directly to Cloudflare R2 via presigned URLs, publishing `manifest.json` last with conditional ETag checks.
  - Restore downloads to a temporary staging directory, verifies every SHA-256 file hash and rule-commit integrity, and publishes locally only after every required file succeeds.

### Marketing Landing Site
- `landing/` (with a Vite multi-page config at `landing/vite.config.mjs`) and `landing/zen-writer/` provide static marketing, pricing, support, privacy, and terms pages featuring an interactive workspace preview (`index.html`, `styles.css`, `script.js`, `assets/mark.svg`). See [`landing/README.md`](landing/README.md).

---

## On-Disk Project & Data Layout

### Per-Project Folder (`<ProjectDirectory>/`)
```text
<ProjectDirectory>/
├── manifest.json                # Project UUID, binder tree, metadata, aiSettings
├── custom-dictionary.txt        # Project-specific spellcheck dictionary words
├── Documents/
│   ├── Chapter 1.docx           # Word-compatible chapter document
│   └── Chapter 1.json           # Canonical TipTap JSON used by the editor
├── Notes/
│   └── Character Note.json      # Binder notes with priority & rich/plain content
├── assets/                      # Content-hashed images extracted from documents
├── .snapshots/
│   └── <fileId>/                # index.json + gzipped baselines & rfc6902 patches
├── .consistency/
│   ├── story_brain.db           # Per-project Story Brain SQLite database
│   ├── master_file.json         # Story framework, entities, plot threads, timeline
│   ├── entity_ledger.json       # Entity aliases & state deltas
│   ├── contradictions_log.json  # Logged continuity contradictions
│   └── chapter_summaries.json   # Chapter & arc summaries
├── .ai/
│   ├── context.json             # Project memory entries, versioned outlines, style profile
│   ├── story-rules.json         # Dynamic story rule registry & evaluation history
│   └── retrieval-index.json     # Cached embedding vectors (when embedding service enabled)
└── .scrivener/                  # Created on Scrivener import only
    ├── source/                  # Unmodified copy of imported .scriv source
    └── import-report.json       # Item ID mapping and compatibility warnings
```

### App User Data & Server Storage
- **Desktop `<userData>`:** `data/projects.db` (recent projects, character mentions, chat sessions/snapshots/messages, global author preferences), `backup-keys/` (`safeStorage`-encrypted R2 backup keys), and `electron-store` JSON files (`session_state`, `writing_stats`).
- **Backend `server/data/`:**
  - `usage/allowance.sqlite`: Transactional SQLite ledger for daily reserved/settled token allowances.
  - `owned-bibles/`: Owner- and project-UUID-scoped Story Bible JSON records + changelogs.
  - `metrics/`: Daily JSONL AI request/token/latency metrics.

---

## Backend API Reference

All `/api/sync/*` and AI endpoints require `requireClientSecret` (when `CLIENT_APP_SECRET` is configured) and `requireAuth` (valid Supabase Bearer JWT), and are rate-limited (150 requests / 15 min per IP in `server/src/app.js`).

| Endpoint | Description |
| :--- | :--- |
| `GET /health`, `GET /ready` | Liveness and readiness checks (MongoDB state, provider/service config). |
| `GET /api/auth/me`, `GET /api/auth/usage` | Authenticated user profile and daily/historical AI usage summary. |
| `POST /api/auth/email-login`, `POST /api/auth/email-signup`, `POST /api/auth/refresh` | Email credentials auth and 30-day session refresh via Supabase. |
| `GET /api/auth/login-url`, `GET/POST /api/auth/callback`, `GET /api/auth/session-poll`, `GET/POST /api/auth/logout` | System-browser Google OAuth flow and one-time desktop session handoff. |
| `POST /api/chat` | SSE streaming AI chat with intent routing, tool continuation loop, and chapter workflow. |
| `POST /api/snapshot`, `POST /api/summarize` | Conversation turn-chunk archiving and session summarization. |
| `POST /api/memory/extract`, `POST /api/memory/style` | Quote-anchored memory extraction and manuscript writing-style analysis. |
| `GET /api/memory/embedding-config`, `POST /api/memory/embeddings` | Optional OpenAI-compatible embedding status and 16-text batch embedding proxy. |
| `POST /api/consistency/extract`, `POST /api/consistency/consolidate` | Chapter fact/continuity extraction and multi-chapter macro-arc synthesis. |
| `POST /api/rules/evaluate`, `POST /api/rules/verify` | Dynamic story rule evaluation and signed evaluation-receipt verification. |
| `GET /api/bible`, `POST /api/bible`, `POST /api/bible/patch` | Owner-scoped Story Bible retrieval, full save, and diff patch application. |
| `POST /api/critique` | Segmented chapter/manuscript critique and synthesis. |
| `POST /api/sync/url`, `POST /api/sync/list`, `POST /api/sync/delete`, `GET /api/sync/projects` | Presigned Cloudflare R2 URL generation and encrypted project namespace listing/deletion. |

---

## Development Setup

### Prerequisites
- **Node.js `>=24.0.0`** (enforced in `package.json` and `server/package.json`) and **npm**
- **Optional external services** (only needed for AI, auth, and cloud sync; the local editor runs standalone):
  - **AI Provider:** DeepSeek or another OpenAI-compatible chat completions endpoint (plus optional embeddings endpoint)
  - **Supabase:** Project URL & anon key (plus Google OAuth provider if using Google login)
  - **MongoDB:** Running instance for `User` and `UserAIUsage` documents
  - **Cloudflare R2:** Bucket and S3-compatible API credentials for encrypted cloud backups

### 1. Install Dependencies & Environment Templates

```bash
npm ci
npm ci --prefix server
cp .env.example .env
cp server/.env.example server/.env
```

### 2. Environment Variables

#### Desktop Client (`.env` at repository root)
Embedded at build time by `electron.vite.config.mjs`. **Never place provider keys, database credentials, or R2 secrets in the root `.env`.**

| Variable | Description | Default / Example |
| :--- | :--- | :--- |
| `VITE_API_URL` | Backend base URL ending in `/api` (also updates CSP in `index.html`) | `http://localhost:3001/api` |
| `VITE_APP_SECRET` | Optional compatibility header (`X-Client-Secret`) matching `CLIENT_APP_SECRET` on the backend; visible in the shipped client, not authentication | `""` |

#### Backend Server (`server/.env`)

| Variable | Description | Default / Example |
| :--- | :--- | :--- |
| `DEEPSEEK_API_KEY` | API key for the configured OpenAI-compatible AI provider | — |
| `AI_BASE_URL` | Chat completions base URL | `https://api.deepseek.com` |
| `AI_MODEL` | Primary chat/drafting/critique model ID enabled in your provider account | `deepseek-v4-flash` |
| `AI_SMALL_MODEL` | Lighter model ID used for router, topic, memory, and snapshot tasks | `deepseek-v4-flash` |
| `AI_STRUCTURED_THINKING` | Thinking mode (`disabled` or `enabled`) on `api.deepseek.com` for structured tasks | `disabled` |
| `AI_EMBEDDING_BASE_URL` / `AI_EMBEDDING_API_KEY` / `AI_EMBEDDING_MODEL` | Optional OpenAI-compatible embedding service (if unset, uses local lexical search) | `""` |
| `AI_CONTEXT_INPUT_TOKENS` | Upper input-context token ceiling for explicit long requests (on-demand targets: `8000` chat/planning, `18000` chapter writing) | `32000` |
| `AI_DAILY_TOKEN_LIMIT` | Reserved-token allowance per authenticated user per UTC day | `5000000` |
| `AI_METRICS_RETENTION_DAYS` / `AI_USAGE_RETENTION_DAYS` | Retention windows for `server/data/metrics` and dated usage records | `30` / `7` |
| `PORT` / `BACKEND_URL` | Express listen port and externally reachable backend origin | `3001` / `http://localhost:3001` |
| `SUPABASE_URL` / `SUPABASE_ANON_KEY` | Supabase project credentials for auth and JWT verification | — |
| `MONGODB_URI` | MongoDB connection string | `mongodb://localhost:27017/zenwriter` |
| `R2_ENDPOINT` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` / `R2_BUCKET_NAME` | Cloudflare R2 S3-compatible endpoint, credentials, and bucket name | `zen-writer-backups` |
| `CLIENT_APP_SECRET` | Optional matching header check paired with `VITE_APP_SECRET` | `""` |
| `RULE_EVALUATION_SECRET` | Private server-only HMAC signing key for story-rule evaluation receipts (without it, receipts expire on server restart) | Process-local fallback |

> **Single-process backend requirement:** Pending Google OAuth logins, request deduplication, concurrency controls, file-backed `owned-bibles`, and `allowance.sqlite` coordination currently assume **one backend process** on persistent local storage. Multiple workers/servers require shared distributed state before deployment.

### 3. Supabase Google OAuth Setup
Google desktop sign-in opens the system browser and hands the session back through the backend:
1. Enable the Google provider in your Supabase project.
2. Add both `https://your-backend/api/auth/callback` and `https://your-backend/api/auth/callback?state=*` to Supabase's redirect allow list (using `http://localhost:3001` for local development).
3. Ensure `BACKEND_URL` in `server/.env` matches the externally reachable backend origin (use HTTPS in production and configure reverse-proxy logs not to record token query strings).

### 4. Running Locally

Start the Express backend and the Electron desktop workspace in separate terminals from the repository root:

```bash
# Terminal 1: Start backend API server (or `npm run dev --prefix server` for --watch)
npm start --prefix server

# Terminal 2: Start Electron + Vite dev workspace
npm run dev
```

To preview or build the static marketing landing site:

```bash
npm run dev:landing     # Vite dev server for landing/
npm run build:landing   # Outputs static bundle to dist/landing/
```

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl+P` | Quick Open File modal |
| `Ctrl+Shift+N` / `Ctrl+Shift+O` / `Ctrl+Shift+W` | New Project / Open Project / Close Project |
| `Ctrl+S` | Save active document |
| `Ctrl+F` / `Alt+F` | Find in Document / Toggle Find Widget (`Enter` / `Shift+Enter` next/prev) |
| `Ctrl+Shift+F` | Project-wide Search sidebar |
| `Ctrl+1` / `Ctrl+2` | Toggle Focus Mode / Toggle Typewriter Mode |
| `Ctrl+\` | Toggle Binder sidebar |
| `Ctrl+Shift+L` | Toggle Document Outline sidebar |
| `Ctrl+Alt+C` | Toggle Muse AI chat |
| `Ctrl+Alt+D` | Toggle Database Explorer modal |
| `Ctrl+B` / `Ctrl+I` / `Ctrl+U` / `Ctrl+Shift+X` | Bold / Italic / Underline / Strikethrough |
| `Ctrl+Shift+7` / `Ctrl+Shift+8` | Numbered List / Bullet List |

*(Use `Cmd` in place of `Ctrl` on macOS where applicable.)*

---

## Testing, Linting, Benchmarking & Packaging

Run verification commands from the repository root:

```bash
# Formatting & ESLint (CI enforces zero warnings)
npm run lint -- --max-warnings=0
npm run lint:correctness

# Full automated test suite (server tests + desktop tests + grammar rules)
npm test

# Individual test groups
npm test --prefix server
npm run test:grammar

# Production build + preload sandbox verification + 500 kB renderer chunk budget check
npm run build

# Headless Electron smoke check (Linux CI uses xvfb-run)
node scripts/smoke-electron.mjs
# xvfb-run --auto-servernum node scripts/smoke-electron.mjs

# Synthetic 50-chapter (~5.12M chars) data-path benchmark -> docs/performance-baseline.json
npm run benchmark:project

# Dependency vulnerability audits
npm audit --audit-level=high
npm audit --prefix server --audit-level=high
```

### Desktop Packaging
Packaging is configured via [`electron-builder.yml`](electron-builder.yml) (ASAR enabled, source maps stripped, `en-US` locale only, Linux `AppImage`, Windows `NSIS` installer, macOS `DMG`):

```bash
npm run build:unpack   # Unpacked directory build under dist/
npm run build:linux    # Linux AppImage
npm run build:win      # Windows NSIS installer (run on Windows / compatible host)
npm run build:mac      # macOS DMG (run on macOS with build/icon.icns & entitlements)
```

> **Release note:** Code signing, macOS notarization, and auto-update publishing are disabled by default and require your release configuration before public distribution.

---

## Operations, Backups & Migration

- **Recovery Keys for Cloud Backups:** Cloud backup keys are random 32-byte keys stored in OS secure storage (`safeStorage`) and cannot be reconstructed from your email or user ID. Export your recovery key from the toolbar and keep it private; import it on any second device before restoring a cloud backup.
- **Upgrading Allowance Storage (JSON → SQLite):** Stop all older backend processes and back up `server/data/usage/` before upgrading. Accounts/days import automatically into `server/data/usage/allowance.sqlite` on first access, after which SQLite is authoritative. Never run old and new versions concurrently, and always stop the backend before taking filesystem backups of `server/data/usage/`.
- **Migrating Legacy Server Story Bibles:** Legacy bible JSON files without owner/project bindings are not auto-assigned. After confirming ownership and the target project's `manifest.json` UUID, migrate from `server/`:
  ```bash
  node scripts/migrate-bible.cjs --source /absolute/path/to/legacy.json --owner SUPABASE_USER_ID --project MANIFEST_PROJECT_UUID
  ```
- **Retention & Cloud Cleanup:** The backend automatically prunes daily metrics and dated usage ledgers according to `AI_METRICS_RETENTION_DAYS` / `AI_USAGE_RETENTION_DAYS`, while the desktop keeps at least the 5 newest `.consistency-backup-*` folders and all backups under 30 days after a successful continuity scan. For manual cloud orphan-blob cleanup using an exported recovery key (`--apply --writers-paused` only after stopping upload writers), see [`docs/RETENTION.md`](docs/RETENTION.md).

---

## Additional Documentation

- [`SCRIVENER_IMPORT.md`](SCRIVENER_IMPORT.md) — Scrivener `.scriv` / `.scrivx` conversion rules, preservation guarantees, and limits
- [`docs/AI_CONTEXT_ARCHITECTURE.md`](docs/AI_CONTEXT_ARCHITECTURE.md) — Memory integrity, on-demand retrieval tools, token budgets, DSML fallback, and semantic indexing
- [`docs/STORY_CONTEXT.md`](docs/STORY_CONTEXT.md) — Cold-start context builds, resumable checkpoints, hierarchical summary consolidation, and staleness detection
- [`docs/DYNAMIC_RULES_IMPLEMENTATION_STATUS.md`](docs/DYNAMIC_RULES_IMPLEMENTATION_STATUS.md) — Dynamic story rules architecture, opening discovery, conflict resolution, and signed receipts
- [`docs/RETENTION.md`](docs/RETENTION.md) — Metrics/usage retention and Cloudflare R2 orphaned-blob cleanup runbook
- [`docs/MANUAL_TESTS.md`](docs/MANUAL_TESTS.md) — Manual QA checklists for desktop, auth, AI, continuity, backups, and exports
- [`docs/SYSTEM_IMPROVEMENTS.md`](docs/SYSTEM_IMPROVEMENTS.md) — Comprehensive system review, durability fixes, and deployment notes
- [`docs/milestones/STATUS.md`](docs/milestones/STATUS.md) — Milestone progress and historical evaluation checkpoints
- [`landing/README.md`](landing/README.md) — Static landing site notes
