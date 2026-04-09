# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

HEEAR Editor is a web-based content management platform for Ellucian's HEEAR 3.0 Unified Capability Model — a hierarchical taxonomy of ~6,500 higher education ERP capability nodes. The primary user is an SME reviewer who reviews AI-generated content, confirms or flags it, and works through a queue of assigned Operational Capabilities.

## Why This Exists

3,000 institutions. 21 million students. Every Ellucian ERP implementation touches financial aid, student records, payroll, advising. When implementations go wrong — misconfigured chart of accounts, wrong fee assessment sequencing — students feel it. The consultants who prevent those failures are a small, aging population. Their knowledge lives in their heads. HEEAR 3.0 extracts that knowledge before it retires.

The loop: **AI generates** draft content → **domain expert corrects** it in this editor → **model improves** → **AI gets better** → better implementations → better outcomes for students. The downstream consumer is the N2S Active Playbook, used by consultants on live implementations.

## Strategic Priorities

Three capabilities close the loop. Build them in this order:

### 1. AI Authoring Panel ✅ BUILT
Per-BP "Generate CIs & DRCs" button in OcDoc. Calls Anthropic API with full hierarchy context (VS→BC→OC→BP lineage + existing content for dedup), inserts entities with unreviewed `content_reviews`, refreshes UI via TanStack Query invalidation. Feature-gated by `ANTHROPIC_API_KEY` env var.

- **Route:** `GET /api/ai-generate/status`, `POST /api/ai-generate/bp/:bpId`
- **Service:** `ai-generate.service.ts` — prompt construction, Zod response validation, entity insertion, audit logging
- **Frontend:** `AiGenerateButton.tsx` rendered inside each expanded BP in `OcDoc.tsx`
- **Config:** optional `ANTHROPIC_API_KEY` + `ANTHROPIC_MODEL` (default claude-sonnet-4-20250514)

### 2. Downstream Read API
The Active Playbook currently seeds from exported Excel. The editor should expose a read-only API surface with API key auth so the Playbook queries live data. When a reviewer confirms a correction at 2pm, a consultant sees it at 3pm.

### 3. SME Assignment Workflow
OC assignments exist as a DB concept (`review_assignments` table) but there are no API endpoints to create/update them. No admin UI. Build: assignment manager, deadline tracking, progress dashboard, notification polling.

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
- Migration SQL files in `apps/api/migrations/` (9 files, numbered sequentially 001–009).
- No Drizzle schema files — raw SQL migrations are source of truth.

### Shared Package (`@heear/shared`)

Zod schemas for all 8 entity types with Create/Update variants, content variants, auth types (`User`, `UserRole`), review state types, and constants (`ENTITY_TYPES`, `REGION_CODES`, `HEEAR_ID_PREFIXES`). Build order matters: shared must build before apps.

### API Route Groups

Routes registered in `apps/api/src/routes/index.ts`, all under `/api` prefix. Swagger UI available at `/docs` in dev.

| Route file | Scope |
|------------|-------|
| `health.ts` | Health check |
| `auth.ts` | Current user (`/auth/me`) |
| `hierarchy.ts` | Tree, node detail, OC detail, CI/DRC lists, documents |
| `review.ts` | Content reviews, state changes, flags, queue, summaries |
| `content.ts` | Field-level updates for BP, CI, DRC, OC |
| `import-export.ts` | Workbook parse, commit, history, crosswalk, export |
| `quality.ts` | Coverage, flags, health metrics |
| `references.ts` | External source references CRUD |
| `variants.ts` | Region-specific content variants, region endpoints |
| `ai-generate.ts` | AI content generation status + per-BP generation |
| `documents.ts` | Node documents CRUD (rich content at every tier) |
| `diagrams.ts` | Node diagrams CRUD (SVG/BPMN per ArchiMate mapping) |
| `stories.ts` | User stories by OC and BP (paginated) |
| `test-cases.ts` | BP test cases CRUD + AI generation |

### Web App (`apps/web`)

- Path alias: `@/*` maps to `./src/*`
- API proxy: `/api` routes to `localhost:3000` in dev (Vite proxy)
- State: Zustand for UI state (`store/app-store.ts`), TanStack Query for server state (5min stale time)
- Dark mode by default, shadcn/ui-compatible Tailwind config with HSL CSS variables

**Routes** (react-router-dom v7 in `App.tsx`):
- `/` → redirects to `/queue`
- `/queue` → AppLayout with QueueNavigator (default view)
- `/oc/:id` → AppLayout with OC editor
- `/import` → Workbook upload + diff preview + commit
- `/export` → Export scope/region selector
- `/quality` → Quality metrics dashboard

**Key layout**: `AppLayout` = resizable Navigator panel (left) + document panel (right). Navigator toggles between Queue mode (grouped by review status) and Hierarchy mode (tree view). Document panel renders entity-specific views (`OcDoc`, `BPDoc`, `ValueStreamDoc`, `BusinessCapabilityDoc`).

### Content Review System

Field-level 3-state machine (`content_reviews` table): **unreviewed** → **confirmed** | **flagged**. Reviewable entity types: `business_process`, `configuration_item`, `delivery_readiness_checkpoint`. Reviewable fields: `description`, `notes`, `workflow_steps`, `checkpoint_question`, `remediation_hint`, `configuration_object`. Flags carry a `flag_note` and can be resolved. Review assignments tie an OC to a reviewer with status tracking (`not_started` → `in_progress` → `complete`).

### Auth Dev User

When `AUTH_BYPASS=true`, the auth plugin injects a hardcoded user on every request:
- ID: `00000000-0000-0000-0000-000000000001`, Role: `reviewer`
- Name: Dr. Janet Rodriguez, Email: `j.rodriguez@ellucian.dev`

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

- Deep navy background (`#060a12`–`#0c1018`), bioluminescent cyan accent (`#3ecfff`), glass-morphism topbar
- **Lineage bar**: always-visible orientation bar below OC title with color-coded reference labels (HEEAR 2.0 name, Product team name, EDUCAUSE name)
- **Content state system**: Three states — unreviewed (gray), confirmed (emerald), flagged (rose) — visible via left borders, chips, state dots
- **Navigator**: Queue mode (default, grouped by status) and Hierarchy mode toggle
- Color-coded badges: VS=cyan, BC=violet, OC=emerald, BP=amber

## Current State (as of 2026-04-09)

**What works:** Content review 3-state machine, inline editing (BP/CI/DRC/OC), import/export pipeline, quality dashboard (real queries, not stubs), markdown rendering, references system (7 source types), screens & objects in BP docs, AI authoring panel (per-BP generation of CIs/DRCs via Anthropic API), product badges on CIs (2,317 CIs tagged with Banner/Colleague modules), 80 tests passing, lint clean, zero TS errors.

**Phase 2B (2026-04-09):** Four-tier navigator tree (VS → BC → OC → BP with group labels, density indicators), rich documentation at every tier (`node_documents` table + Documentation tab), diagram storage per ArchiMate mapping (`node_diagrams` table + SVG viewer/upload), user stories endpoint infrastructure (`user_stories` table + paginated API), AI test case generation for BPs (`bp_test_cases` table + Anthropic API integration + Test Cases tab with review controls).

**Known issues:**
- `OcEditor.tsx` is dead code — `OcDoc.tsx` is the active editor
- Two routing systems coexist: `activeOcId` (legacy) and `selectedNode` (new) — causes confusing branching in AppLayout
- All BPs + CIs + DRCs load upfront per OC, even when collapsed — no pagination
- Flag notes are write-once (must resolve and re-flag to change)
- No visible audit trail in UI (audit_log table exists but no query endpoint or UI)
- SQL injection risk in `export.service.ts` (region string interpolation) and `hierarchy.repository.ts` (`sql.raw()` with interpolated id in `getNodeById`)
- **User stories table exists but is empty** — needs seed data from Excel import or external source
- **Seed parser behind:** only reads v25 BP workbook. SME Review Kit v16 (per-OC sheets with SME corrections, Banner/Colleague notes) is not ingested yet. Latest is `seed-data/heear_sme_review_kit_v16_5.xlsx`.

**API gaps vs Phase 1 spec:** ~65% built. Missing: hierarchy CRUD (POST/PUT/DELETE), leaf entity create/delete, assignment management endpoints, audit log query, vocabulary/role lookups, integration points in BP document response.

## Phase 2B Architecture (2026-04-09)

### New Tables (migration 009)
- **`node_documents`** — Rich content at every hierarchy tier. Polymorphic (entity_type + entity_id). Typed doc slots (description, notes, pro_tips, gotchas, risks, migration_notes, implementation_guidance, testing_guidance, archimate_context). Unique constraint on (entity_type, entity_id, doc_type).
- **`node_diagrams`** — SVG/BPMN storage per ArchiMate mapping. `diagram_type` constrained per tier (VS=capability_map, BC=function_cooperation, OC=process_cooperation, BP=bpmn_process, all=custom). Both `svg_content` and `bpmn_xml` fields coexist.
- **`bp_test_cases`** — AI-generated or SME-authored test cases linked to BPs. Steps as JSONB. Review state follows same 3-state pattern (unreviewed/confirmed/flagged + rejected).
- **`user_stories`** — Linked to OCs and BPs. Currently empty, needs seeding.

### ArchiMate-to-BPMN Mapping (Locked)
| Tier | Diagram Type | Format |
|------|-------------|--------|
| Value Stream | Capability Map | SVG |
| Business Capability | Function Cooperation | SVG |
| Operational Capability | Process Cooperation | SVG/BPMN |
| Business Process | BPMN Process | BPMN 2.0 XML + SVG |

### New API Endpoints
- `GET/PUT /api/documents/:entityType/:entityId[/:docType]` — Documents CRUD
- `GET/POST /api/diagrams/:entityType/:entityId`, `PUT/DELETE /api/diagrams/:id` — Diagrams CRUD with tier-based type validation
- `GET /api/hierarchy/oc/:ocId/stories`, `GET /api/hierarchy/bp/:bpId/stories` — Paginated user stories
- `GET /api/test-cases/bp/:bpId`, `POST /api/ai/generate-test-cases`, `PUT /api/test-cases/:id/review` — Test cases + AI generation

### New Frontend Components
- **`DocumentationTab`** — Per-tier document sections with inline markdown editor, auto-saves
- **`DiagramsTab`** — SVG viewer with zoom/pan, file upload (SVG/BPMN), multi-diagram tab strip
- **`UserStoriesTab`** — Paginated table with module/triage filters
- **`TestCasesTab`** — AI generation with scope selector, expandable test case cards, review controls

### Full Tree Enhancement
`getFullTree()` now loads all 4 tiers (VS → BC → OC → BP) with BP children nested under OCs. BPs include `ci_count`, `drc_count`, `story_count` for density indicators. Group labels render as non-clickable headers within OC children.

## Next: Remaining Gaps

- **User stories seeding** — The `user_stories` table exists but is empty. Need to import from Excel or external source.
- **SME Kit ingestion** — SME Review Kit v16 parser to replace/supplement v25 BP workbook parser.
- **Downstream Read API** — Read-only API with API key auth for Active Playbook.
- **SME Assignment Workflow** — Assignment manager, deadline tracking, progress dashboard.
- **Hierarchy CRUD** — POST/PUT/DELETE for all entity types.
- **Audit log UI** — Query endpoint + viewer for the existing audit_log table.

## Key Reference Files

| File | Purpose |
|------|---------|
| `docs/PHASE-1-HANDOFF.md` | Complete API specification (~30 endpoints) |
| `docs/PHASE-2B-HANDOFF.md` | Phase 2B gaps, execution plan, locked decisions |
| `docs/HANDOFF.md` | Full project context and phase plan |
| `apps/api/migrations/001_schema.sql` | Complete database schema |
| `apps/api/migrations/009_phase2b_tables.sql` | node_documents, node_diagrams, bp_test_cases, user_stories |
| `packages/shared/src/schemas/hierarchy.ts` | Entity Zod schemas (API contract) |
| `apps/api/src/seed/index.ts` | Seed orchestrator (Excel → DB) |
| `apps/api/src/services/ai-generate.service.ts` | AI generation: prompt, API call, entity insertion |
| `apps/api/src/services/test-cases.service.ts` | AI test case generation for BPs |
| `seed-data/heear_sme_review_kit_v16_5.xlsx` | Latest SME Review Kit (not yet ingested) |

## Testing

- **Framework:** Vitest 2 + Supertest for HTTP-level integration tests
- **Prerequisites:** Database must be running, migrated, and seeded (`make db && make migrate && make seed`)
- **Run all:** `make test` or `npm test`
- **Run single file:** `npx vitest run apps/api/src/routes/review.integration.test.ts`
- **Watch mode:** `npm run test:watch`
- **File conventions:** `*.test.ts` for unit/repository tests, `*.integration.test.ts` for full route tests (colocated next to the file being tested)
- Tests connect to the real dev database (no mocks) — test files import `postgres` directly and query against `DATABASE_URL`

## TypeScript

- **Strict mode** with `noUncheckedIndexedAccess: true` — array/object index access returns `T | undefined`, requiring explicit narrowing
- **Project references:** root `tsconfig.json` references shared → api + web. Run `tsc -b` for incremental builds
- **Build order:** `packages/shared` must build first (`npm run build -w packages/shared`). The root `npm run build` handles this automatically
- **ESLint:** flat config (`eslint.config.js`), extends `tseslint.configs.strict`. `no-explicit-any: error`, unused vars allowed only with `_` prefix

## Environment

Copy `.env.example` to `.env`. Key vars: `DATABASE_URL`, `API_PORT` (3000), `AUTH_BYPASS` (true for dev), `VITE_API_URL`.

Config validated at startup via Zod in `apps/api/src/config.ts`.

## Success Criteria

The model is complete when every one of 87 OCs has:
- At least 3 BPs with descriptions, notes, and workflow steps confirmed
- CI density: average 10+ CIs per BP
- DRC density: average 5+ DRCs per BP
- Lineage bar populated (HEEAR 2.0, Product Team, EDUCAUSE names)
- Region applicability set
- Zero flagged content blocks

The AI authoring panel is the only path to closing that gap at scale.
