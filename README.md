# My Zen App

A desktop writing workspace built with Electron, React, TipTap and Zustand. It stores manuscripts locally, supports AI chat and approved story canon, analyzes chapter continuity, and creates encrypted Cloudflare R2 backups. The Express backend verifies Supabase users and calls the configured AI provider.

## Development setup

Use Node.js 24 or newer. Install both dependency sets:

```bash
npm ci
npm ci --prefix server
cp .env.example .env
cp server/.env.example server/.env
```

Set `VITE_API_URL` in the root `.env` to the backend URL ending in `/api`. Root configuration is embedded when the desktop app is built; keep provider keys and storage credentials exclusively in `server/.env`.

Configure Supabase, the AI provider key and model, and MongoDB in `server/.env`. Set `BACKEND_URL` to the externally reachable backend origin. For Google sign-in, configure the provider in Supabase and allow the backend's `/api/auth/callback` redirect. R2 credentials and bucket configuration are needed for cloud backups. The editor works without these services; authenticated AI and cloud features require them.

Run these commands in separate terminals from the repository root:

```bash
npm start --prefix server
```

```bash
npm run dev
```

`VITE_APP_SECRET` and `CLIENT_APP_SECRET` are optional matching compatibility headers visible in the shipped client. Supabase authentication provides account access control.

## Checks and packaging

```bash
npm run lint -- --max-warnings=0
npm test
npm run build
npm run benchmark:project
```

`npm test` runs backend and desktop regression tests plus the grammar suite. CI enforces full lint, tests, dependency audits, the production build and a 500 kB renderer chunk budget. See [manual checks](docs/MANUAL_TESTS.md) for live-service and desktop verification and [retention](docs/RETENTION.md) for storage maintenance.

Use `npm run build:linux`, `npm run build:win`, or `npm run build:mac` in the appropriate build environment. Signing, notarization and publishing require release configuration; automatic publishing is disabled.

## Backups and migration

Cloud backup keys are random account keys protected by the operating system's secure storage. Export a backup recovery key from the toolbar and store it privately before restoring on another device. Import it on that device before cloud restore. A lost key cannot be reconstructed from your email or account identifier.

Projects have stable UUIDs. Backups include manuscripts, assets, snapshots, approved canon, continuity state and portable chat history. Uploads publish the manifest after immutable file versions are uploaded; restore validates file hashes and publishes locally only after every required file succeeds.

Old server story bibles require explicit account and project ownership migration. The migration command, deployment requirements, fixes and outstanding validation are in [the system review](docs/SYSTEM_IMPROVEMENTS.md).

See [story context](docs/STORY_CONTEXT.md) for cold-start builds, independent context controls, summary consolidation and freshness checks.
