# IRONFRAME AI

**Private AI-Assisted Short-Form Video Production Platform**

IRONFRAME AI is a full-stack internal media production workspace combining content planning, AI-assisted scriptwriting, private media asset management, FFmpeg video clipping & scene assembly, team review & approval, and multi-brand expansion — built to operate with a **₹0 initial software budget**.

---

## Key Capabilities

1. **Production Control Room (Overview)** — Real database-backed KPIs, 9-stage pipeline distribution, active FFmpeg job progress, pending reviews, and clean onboarding empty state.
2. **Create Video** — Guided 6-step workflow supporting **Hybrid** (default), **Clipping**, and **AI Faceless** production modes.
3. **AI Script Studio** — English, Hindi, and Hinglish scriptwriting with 3 hooks, scene breakdown, version history, section-level AI regeneration (when configured), and full manual editing.
4. **Clip Studio** — Authorised video preview, playhead timestamp capture, strict duration validation, `9:16` / `16:9` / `1:1` reframing (`CROP`, `BLUR_PAD`, `BLACK_PAD`), SRT/plain-line subtitle burn-in, audio mixing, and real FFmpeg worker rendering.
5. **AI Video Studio** — Scene-by-scene storyboard, per-scene visual replacement without affecting other scenes, voiceover/music tracks, and hybrid FFmpeg video assembly.
6. **Trend Research** — Manual trend capture, internal relevance scores, opportunity classification, and one-click conversion into a project.
7. **Media Library** — Private local storage with MIME/size validation, `ffprobe` metadata extraction, folder/tag organization, and authenticated HTTP byte-range streaming.
8. **Projects & Review Workflow** — Validated server-side status transitions, project duplication, export history, and role-enforced Reviewer approval / change requests.
9. **Content Calendar & Analytics** — Month/Week/List publication planning, live DB production analytics, and explicitly labelled manual social performance records.
10. **Team Workspace & Multi-Brand Support** — Administrator, Editor, and Reviewer roles enforced on the backend, workspace isolation, and multi-brand filtering.

---

## Architecture Overview

- **Frontend (`client/`)**: React 19, TypeScript, Vite, Tailwind CSS v4, TanStack Query, React Router.
- **API Server (`server/`)**: Node.js, Express, TypeScript, JWT HTTP-only cookies, `bcryptjs`, Zod validation, `multer`, `ffprobe-static`.
- **Database**: PostgreSQL (`pg`). Out-of-the-box zero-budget local development uses embedded PostgreSQL via `@electric-sql/pglite` + `@electric-sql/pglite-socket` (`npm run dev:db`). Set `DATABASE_URL` in `.env` to connect to any hosted PostgreSQL (Neon, Supabase, local Postgres).
- **Worker (`worker/`)**: Independent background process polling `processing_jobs` and executing real FFmpeg pipelines (`ffmpeg-static` or `FFMPEG_PATH`) with live `-progress` updates.
- **Shared (`packages/shared/`)**: Shared Zod schemas, enums, and status transition rules.

---

## Quick Start (Zero-Budget Local Setup)

### Prerequisites
- Node.js 20+ (`v26.5.0` verified)
- npm 10+

### 1. Configure Environment
```bash
cp .env.example .env
```
Update `JWT_SECRET` in `.env` with a strong random string. Leave `DATABASE_URL` empty to use the built-in local PostgreSQL server (`./data/pgdata`), or provide your PostgreSQL connection string.

### 2. Install Dependencies & Build Shared Package
```bash
npm install
npm --workspace=packages/shared run build
```

### 3. Start All Services (DB + API + FFmpeg Worker + React UI)
```bash
npm run dev
```
- Web UI: `http://localhost:5173`
- API Server: `http://localhost:4000/api/v1/health`

On first visit, IRONFRAME AI presents the **Initial Studio Setup** form to create your Administrator account, initial Workspace, and first Brand.

---

## Environment Variables

See [`.env.example`](.env.example) for all options:
- `PORT`, `CLIENT_ORIGIN`, `COOKIE_SECURE`, `JWT_SECRET`, `SESSION_TTL_HOURS`
- `DATABASE_URL` (optional; defaults to embedded local PGlite socket on `PGLITE_PORT`)
- `STORAGE_ROOT` (private local storage directory, default `./storage`), `MAX_UPLOAD_MB`
- `FFMPEG_PATH`, `FFPROBE_PATH` (optional overrides; defaults to `ffmpeg-static` / `ffprobe-static`), `WORKER_POLL_MS`
- Optional AI providers: `GEMINI_API_KEY`, `GEMINI_MODEL`, `OPENAI_COMPAT_BASE_URL`, `OPENAI_COMPAT_API_KEY`, `OPENAI_COMPAT_MODEL`, `TTS_PROVIDER`, `TTS_API_KEY`, `IMAGE_PROVIDER`, `IMAGE_API_KEY`

---

## Scripts

- `npm run dev` — Starts local PGlite PostgreSQL server, API server, FFmpeg worker, and Vite dev server.
- `npm run db:migrate` — Runs SQL migrations (`server/src/db/migrations/`).
- `npm run typecheck` — Typechecks `shared`, `server`, `worker`, and `client`.
- `npm run build` — Production build across all workspaces.
- `npm test` — Runs API, RBAC, workspace isolation, FFmpeg upload/probe, and workflow integration tests.

---

## Additional Documentation

- [Architecture & Data Model](docs/architecture.md)
- [Backup & Restore Guide](docs/backup-and-restore.md)
