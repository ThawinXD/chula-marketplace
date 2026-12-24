# System Architecture & Flow Diagrams

Mermaid (`.mmd`) diagrams covering every subsystem of **chula-marketplace**.

| File | Diagram Type | Scope Covered |
| :--- | :--- | :--- |
| [`01-system-architecture.mmd`](01-system-architecture.mmd) | `flowchart TB` | Hybrid Vercel BFF (scaffolded), Cloudflare Edge (Access, CDN, WAF), home-server Docker Compose (`edge` vs `backend` networks), data stores, cron, CI/CD, and external services |
| [`02-api-layer-and-request-pipeline.mmd`](02-api-layer-and-request-pipeline.mmd) | `flowchart TB` | NestJS 12 + Fastify 5 strict 3-layer boundaries, 6-guard request pipeline, `zod(schema)` pipe, all 10 controllers (49 routes), 19 services, 19 repositories, 6 adapters, and target stores |
| [`02a-api-public-and-user-routing.mmd`](02a-api-public-and-user-routing.mmd) | `flowchart LR` | 1-to-1 routing for all 32 Public & User API endpoints (`/v1/auth`, `/v1/meta`, `/v1/announcements`, `/v1/health`, `/v1/uploads`, `/v1/items`, `/v1/me`) -> Services -> Repositories/Adapters -> PostgreSQL, Garage, Meilisearch, Google JWKS, Cloudflare |
| [`02b-api-admin-and-worker-routing.mmd`](02b-api-admin-and-worker-routing.mmd) | `flowchart LR` | 1-to-1 routing for all 18 Admin API endpoints (`/v1/admin`) plus background workers & CLI jobs -> Services -> Repositories/Adapters -> PostgreSQL (`app_api` & `app_owner`), Garage, Meilisearch, Cloudflare, Email, Discord |
| [`03-database-er-diagram.mmd`](03-database-er-diagram.mmd) | `erDiagram` | PostgreSQL 17 tables, relationships, `item_phases` view, partitioned `access_logs`, the private `sales_history` and notification email tables with their erasure triggers, and `app_api` vs `app_owner` role restrictions |
| [`04-auth-and-session-flow.mmd`](04-auth-and-session-flow.mmd) | `sequenceDiagram` | Google OAuth PKCE & ID token verification, Chula verification (`hd`), `FOR UPDATE` upsert, suspicious session detection, SHA-256 opaque sessions, and policy acknowledgement gate |
| [`05-upload-publish-and-search-flow.mmd`](05-upload-publish-and-search-flow.mmd) | `sequenceDiagram` | Presigned POST upload slots, direct-to-Garage uploads, `sharp` WebP re-encoding & EXIF/GPS stripping, atomic publish transaction, Meilisearch search + Postgres fallback, and contact reveal privacy gate |
| [`06-listing-and-media-lifecycle.mmd`](06-listing-and-media-lifecycle.mmd) | `stateDiagram-v2` | Stored `items.status`, derived `item_phases` (`LIVE` 14d, `GRACE` 72h, `DUE_FOR_PURGE`, `UNDER_REVIEW`, `ENDED`), `legal_hold` invariants, the `sales_history` row written on `SOLD`, and immediate/hourly purge triggers |
| [`07-moderation-takedown-erasure-flows.mmd`](07-moderation-takedown-erasure-flows.mmd) | `sequenceDiagram` | Community reports & 3-report auto-hide, admin moderation (`restore`, `remove`, `legal-hold`, `ban`), notice-and-takedown register (`TD-xxxx`), and PDPA account erasure |
| [`08-workers-cron-backup-deploy.mmd`](08-workers-cron-backup-deploy.mmd) | `flowchart TB` | `OutboxLoop`, `PurgeLoop`, host crontab (`hourly`, 13-step `nightly`, `backup`, 15m `erasure-backup`), Discord alerting, off-server freshness check, atomic `restore.sh` + `reapply-erasures`, and `deploy.sh` |

## Previewing `.mmd` files

* **VS Code / IDE:** Install a Mermaid preview extension (such as *Markdown Preview Mermaid Support* or *Mermaid Editor*) to render `.mmd` files directly.
* **CLI (`mermaid-cli`):** Render to SVG or PNG with `npx @mermaid-js/mermaid-cli -i docs/diagrams/01-system-architecture.mmd -o out.svg`.
