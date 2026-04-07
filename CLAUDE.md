# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

HEEAR Editor is a web-based content management platform for Ellucian's HEEAR 3.0 Unified Capability Model — a hierarchical taxonomy of ~6,500 higher education ERP capability nodes. The primary user is an SME reviewer who reviews AI-generated content, confirms or flags it, and works through a queue of assigned Operational Capabilities.

## Tech Stack

- **Monorepo:** npm workspaces (`apps/api`, `apps/web`, `packages/shared`)
- **API:** Fastify 5, Drizzle ORM, PostgreSQL 16, Zod validation
- **Web:** React 18, Vite 6, TanStack Query, Zustand, Tailwind CSS
- **Shared:** Zod schemas as single source of truth for the API contract
- **Container:** Podman (never Docker — pre-commit hook enforces this)
- **Testing:** Vitest + Supertest

## Common Commands

```bash
make setup            # Install deps, start DB, migrate, seed (first run)
make dev              # Start DB + API (:3000) + Web (:5173) dev servers
make db               # Start PostgreSQL container only
make migrate          # Run SQL migrations
make seed             # Seed from Excel workbooks (idempotent)
make test             # Run vitest
make build            # Build all packages
make lint-podman      # Verify no prohibited container tool references
make clean            # Remove containers, volumes, node_modules
make install-hooks    # Install git pre-commit hook (required after cloning)
```

```bash
# Run a single workspace
npm run dev -w apps/api       # API only (tsx watch)
npm run dev -w apps/web       # Web only (vite)
npm run build -w packages/shared  # Shared package only

# Lint and typecheck
npm run lint                  # ESLint (flat config, strict TS)
npm run typecheck             # tsc -b (project references)

# Run a single test file
npx vitest run path/to/file.test.ts
```

## Architecture

### Hierarchy Model (5 levels)

```
Value Stream (6)
  └── Business Capability (28)
        └── Operational Capability (87, self-nesting via parent_oc_id)
              └── Business Process (353, with group_label for visual grouping)
                    ├── Configuration Items (3,197)
                    ├── Delivery Readiness Checkpoints (1,186)
                    ├── Screens & Objects (1,631)
                    └── Integration Points (77)
```

Entity types: `value_stream`, `business_capability`, `operational_capability`, `business_process`, `configuration_item`, `delivery_readiness_checkpoint`, `screen_object`, `integration_point`

### API Layer Pattern (Non-Negotiable)

```
Route handler (thin) → Service (business logic) → Repository (DB queries)
```

- **Routes** (`apps/api/src/routes/`): Zod validation, call services. No SQL, no business logic.
- **Services** (`apps/api/src/services/`): Business rules, audit log writes. No direct DB access.
- **Repositories** (`apps/api/src/repositories/`): Drizzle ORM queries only. Each function gets a test.
- Use raw SQL via `db.execute(sql\`...\`)` for complex queries (recursive CTEs, etc). Don't fight Drizzle on complex queries.

### Database

- Custom migration runner (`apps/api/src/migrate.ts`) — forward-only, transactional, tracks applied migrations in `_migrations` table.
- Migration SQL files in `apps/api/migrations/` (6 files, numbered sequentially).
- No Drizzle schema files — raw SQL migrations are source of truth.

### Shared Package (`@heear/shared`)

Zod schemas for all 8 entity types with Create/Update variants, content variants, auth types (`User`, `UserRole`), review state types, and constants (`ENTITY_TYPES`, `REGION_CODES`, `HEEAR_ID_PREFIXES`). Build order matters: shared must build before apps.

### Web App (`apps/web`)

- Path alias: `@/*` maps to `./src/*`
- API proxy: `/api` routes to `localhost:3000` in dev
- State: Zustand for UI state, TanStack Query for server state (5min stale time)
- Dark mode by default, shadcn/ui-compatible Tailwind config with HSL CSS variables

## Non-Negotiable Standards

1. **TypeScript strict mode.** No `any` (ESLint enforces `@typescript-eslint/no-explicit-any: error`).
2. **Zod validation on every API route.** No unvalidated inputs reach business logic.
3. **Audit log on every mutation.** user_id, entity_type, entity_id, operation, old/new JSONB values.
4. **Soft deletes only.** `deleted_at` column. All queries must filter `WHERE deleted_at IS NULL`.
5. **Podman exclusively.** No Docker references anywhere. `make lint-podman` + pre-commit hook enforce this.
6. **UUIDs on all primary keys.**
7. **AUTH_BYPASS for dev.** No password UI. Production target is SAML SSO.
8. **12-factor config.** All config via env vars.

## Approved UX Design

The approved UI mockup is at `docs/mockups/oc-editor-v2.html` (open in browser). Key design decisions:

- Deep navy background (`#0d1117`), bioluminescent cyan accent (`#38bdf8`)
- **Lineage bar**: always-visible orientation bar below OC title with color-coded reference labels (HEEAR 2.0 name, Product team name, EDUCAUSE name)
- **Content state system**: Three states — unreviewed (gray), confirmed (emerald), flagged (rose) — visible via left borders, chips, state dots
- **Navigator**: Queue mode (default, grouped by status) and Hierarchy mode toggle
- Color-coded badges: VS=cyan, BC=violet, OC=emerald, BP=amber

## Key Reference Files

| File | Purpose |
|------|---------|
| `docs/PHASE-1-HANDOFF.md` | Complete API specification (~30 endpoints) |
| `docs/HANDOFF.md` | Full project context and phase plan |
| `apps/api/migrations/001_schema.sql` | Complete database schema |
| `packages/shared/src/schemas/hierarchy.ts` | Entity Zod schemas (API contract) |
| `apps/api/src/seed/index.ts` | Seed orchestrator (Excel → DB) |

## Environment

Copy `.env.example` to `.env`. Key vars: `DATABASE_URL`, `API_PORT` (3000), `AUTH_BYPASS` (true for dev), `VITE_API_URL`.
