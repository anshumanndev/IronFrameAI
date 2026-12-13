# IRONFRAME AI — Technical Architecture & Decisions

## 1. Architecture Decision Record (ADR-001)
- **Topology**: Modular monolith (`server/`) + independent background processing worker (`worker/`) + React SPA (`client/`) + shared validation package (`packages/shared/`).
- **Database Strategy**: Real PostgreSQL SQL (`server/src/db/migrations/001_init.sql`). When `DATABASE_URL` is omitted for zero-budget local development, `server/src/db/pglite-host.ts` serves PostgreSQL wire protocol over `127.0.0.1:54329` backed by `./data/pgdata`, allowing both API and Worker to connect with standard `pg` pools and row locking (`FOR UPDATE SKIP LOCKED`).
- **Private Media Strategy**: Media bytes are never stored in database blobs or exposed via static public URLs. Files are saved under `STORAGE_ROOT/<workspaceId>/...` and served exclusively through authenticated workspace-checked routes (`/api/v1/assets/:id/stream` with HTTP Byte Range support, `/download`, `/thumbnail`).
- **Modular AI Providers**: All AI providers sit behind server-side adapters (`server/src/providers/`). Credentials never reach the browser. When no provider is configured, the API reports `PROVIDER_NOT_CONFIGURED` (`503`) and all manual workflows remain 100% functional.

## 2. Database Entities
`users`, `workspaces`, `workspace_members`, `team_invitations`, `brands`, `trends`, `projects`, `scripts`, `media_assets`, `project_assets`, `scenes`, `processing_jobs`, `video_exports`, `reviews`, `review_comments`, `calendar_entries`, `analytics_records`, `ai_provider_configs`, `notifications`, `audit_logs`.

## 3. REST API Surface (`/api/v1`)
- `/health` — DB, storage, ffprobe, and queue depth check
- `/auth` — Bootstrap status, initial admin bootstrap, login, logout, invite acceptance, profile
- `/workspaces` — Workspace & multi-brand CRUD
- `/team` — Members, invitations, role management, audit logs
- `/projects` — Dashboard summary, project CRUD, validated status transitions, duplicate, asset linking
- `/scripts` — Versioned script saving, optional AI generation & section regeneration
- `/scenes` — Scene CRUD, batch replace, reordering
- `/assets` — Secure upload + ffprobe inspection, search/filter, authenticated stream/download/thumbnail
- `/jobs` — Clip Studio (`CLIP_TRIM`) & Hybrid Assembly (`ASSEMBLE_SCENES`) queueing, status, retry, cancel
- `/reviews` — Submit for review, reviewer decision (`APPROVED` / `CHANGES_REQUESTED`), comments
- `/trends` — Manual trend tracking & trend-to-project conversion
- `/calendar` — Planned publication entries
- `/analytics` — Live DB production analytics & manual social metrics
- `/providers` — AI provider capability registry & workspace toggles
- `/notifications` — User notifications
