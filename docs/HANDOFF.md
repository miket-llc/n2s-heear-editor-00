# HEEAR Editor — Team Handoff

> **Date:** 2026-04-07
> **Author:** Phase 0 build team (Claude Code)
> **Status:** Phase 0 complete. Phase 1 (API) and Phase 2 (Frontend) ready to begin in parallel.

---

## What This Project Is

HEEAR Editor is a web-based content management and editing platform for Ellucian's HEEAR 3.0 Unified Capability Model — a hierarchical taxonomy of higher education ERP capabilities (~6,500 nodes). Think Contentful, but purpose-built for a deeply nested, multi-region capability model reviewed by domain experts (SME reviewers).

The primary user is an **SME reviewer** — a domain expert (e.g., Financial Aid director, Registrar) who reviews AI-generated content, confirms or flags it, and fills gaps. They work through a queue of assigned Operational Capabilities.

---

## What's Built (Phase 0)

### Monorepo Structure

```
heear-editor/
├── apps/api/          — Fastify 5 backend (TypeScript, Drizzle ORM, PostgreSQL)
├── apps/web/          — React 18 + Vite frontend shell (placeholder only)
├── packages/shared/   — Zod schemas + shared types (API contract source of truth)
├── seed-data/         — Canonical Excel workbooks (HEEAR model + SME review kit)
├── scripts/           — Git hooks, Podman policy enforcement
├── docs/              — Phase 1 handoff, approved UI mockups
├── podman-compose.yml — PostgreSQL 16 via Podman
└── Makefile           — dev, migrate, seed, test, build, clean, setup, lint-podman
```

npm workspaces. TypeScript strict mode. ESLint 9 flat config. Zero build errors.

### Database — 31 Tables, 6 Migrations

```
apps/api/migrations/
├── 001_schema.sql                      — Full hierarchy + leaf tables, vocabularies, audit log
├── 002_seed_regions.sql                — US, CA, UK, LAC + sub-regions
├── 003_seed_vocabularies.sql           — Config types, BPMN statuses, 13 roles, 13 products
├── 004_external_ids_and_sme_tables.sql — external_id on all entities + 8 SME review tables
├── 005_add_missing_roles.sql           — 5 additional roles (TA, CSM, CE, AE, EA)
└── 006_content_reviews.sql             — Field-level review state + reviewer assignments
```

Custom migration runner at `apps/api/src/migrate.ts` — tracks applied migrations in `_migrations` table. Forward-only, transactional.

### HEEAR Hierarchy (no BPG tier — eliminated in v1.1)

```
Value Stream (6)
  └── Business Capability (28)
        └── Operational Capability (87, self-nesting via parent_oc_id)
              └── Business Process (353, carries group_label for visual grouping)
                    ├── Configuration Items (3,197)
                    ├── Delivery Readiness Checkpoints (1,186)
                    ├── Screens & Objects (1,631)
                    └── Integration Points (77)
```

### Seeded Data

Two Excel workbooks parsed by `apps/api/src/seed/` via ExcelJS:

| Source File | What It Seeds |
|-------------|--------------|
| `heear_enduser_business_processes_v25_7.xlsx` | Full hierarchy (VS → BC → OC → BP), all leaf entities (CI, DRC, S&O, IP), role assignments |
| `heear_sme_review_kit_v16_0.xlsx` | SME review data per OC — business processes, config corrections, risks, deliverables, migration steps, gotchas, pro tips |

**Row counts after seed:**

| Table | Rows | Table | Rows |
|-------|------|-------|------|
| value_streams | 6 | sme_reviews | 75 |
| business_capabilities | 28 | sme_business_processes | 300 |
| operational_capabilities | 87 | sme_config_corrections | 2,311 |
| business_processes | 353 | sme_risks | 1,230 |
| configuration_items | 3,197 | sme_deliverables | 1,868 |
| delivery_readiness_checkpoints | 1,186 | sme_migration_steps | 2,544 |
| screens_objects | 1,631 | sme_gotchas | 2,077 |
| integration_points | 77 | sme_notes | 1,829 |
| bp_roles | 1,240 | roles | 18 |
| users | 1 | products | 13 |

**Seed is fully idempotent.** `make seed` can be re-run without duplicating data (upserts on external_id, delete-then-insert on SME child tables).

**Known orphans** (42 total, logged to `seed-data/orphans.log`): 41 Screens & Objects and 1 Integration Point have no BP reference in the workbook. Not a data problem — these entities exist in the model but aren't linked to any BP row.

### API App (Fastify)

Running at `localhost:3000`. One endpoint exists:

```
GET /api/health → { status: "ok", db: true }
```

Plugins registered: CORS, Swagger (OpenAPI at `/docs`), Auth (bypass mode).

**Auth model:** `AUTH_BYPASS=true` injects a hardcoded dev admin user. No password UI. Production target is Ellucian SAML SSO.

### Web App (React + Vite)

Running at `localhost:5173` with API proxy to `:3000`. Contains only the layout shell — sidebar placeholder + main panel. No functional components yet. shadcn/ui-compatible Tailwind config with dark mode CSS variables in place.

### Shared Package (`@heear/shared`)

Zod schemas for all entities (with Create/Update variants), content variants, auth types, and review state types. These are the **single source of truth** for the API contract.

Entity types: `value_stream`, `business_capability`, `operational_capability`, `business_process`, `configuration_item`, `delivery_readiness_checkpoint`, `screen_object`, `integration_point`

---

## What's Approved (UX Design)

Two mockups at `docs/mockups/`. **v2 is the approved design.**

Open `docs/mockups/oc-editor-v2.html` in a browser to see the full mockup.

### Approved Design Decisions

**Visual language:**
- Deep navy background (`#0d1117`), bioluminescent cyan accent (`#38bdf8`)
- Inter (weight-varied) + JetBrains Mono (IDs/counts)
- Color-coded navigator badges: VS=cyan, BC=violet, OC=emerald, BP=amber
- Dark by default. WCAG AA minimum.

**Lineage bar** (ambient orientation — the signature UX moment):
- Always visible below OC title. Three color-coded reference labels:
  - Cyan: HEEAR 2.0 name
  - Violet: Product team name
  - Emerald: EDUCAUSE name
- No interaction required. Ambient wayfinding.

**Content state system** (three states, three visual treatments):
- **Unreviewed** — gray left border, muted chip
- **Confirmed** — emerald left border, emerald chip
- **Flagged** — rose left border, rose chip, inline flag note with SME correction text
- Visible on: content blocks (left border + chip), tabs (state dot), BP child rows (state dot + left border), OC header (segmented review bar)
- Confirm/Flag buttons appear on hover within each content block

**Navigator queue mode:**
- Mode toggle: "My Queue" (default) / "Hierarchy"
- Queue groups assigned OCs by: Flagged → In Progress → Not Started → Complete
- Each item shows: title, VS › BC breadcrumb, progress bar, flag count
- "Continue" button for last-touched OC

**Reference persona:** Dr. Janet Rodriguez (SME reviewer)

---

## What's Next

### Phase 1 — API Layer

Full specification in `docs/PHASE-1-HANDOFF.md`. Summary:

10 route groups, ~30 endpoints. Architecture: Route → Service → Repository. Every mutation writes audit log. Every repository function gets a test.

| Route Group | Endpoints | Purpose |
|-------------|-----------|---------|
| `/api/hierarchy` | tree, CRUD by type | Navigator data, node editing |
| `/api/business-processes` | detail, role assignment | BP with all children |
| `/api/content` | CRUD for CI/DRC/S&O/IP | Leaf entity management |
| `/api/regions` + `/api/variants` | region list, content variant CRUD | i18n support |
| `/api/roles` | list | Controlled vocabulary |
| `/api/audit` | paginated history | Change tracking |
| `/api/auth` | `/me` only | Current user |
| `/api/vocabularies` | list by type | Config types, BPMN statuses, products |
| `/api/reviews` | get/set state, OC summary | Content state system |
| `/api/assignments` | reviewer queue, assign, status | Queue mode navigator |

**Start with:** `GET /api/hierarchy/tree` — most complex query, most important for frontend.

### Phase 2 — Frontend Shell

Build the v2 mockup as a real React application. Depends on Phase 1 API being available for at least hierarchy + review state endpoints.

Key components to build:
- Navigator with queue/hierarchy mode toggle
- OC editor with Lineage bar, content state indicators, tabbed panel
- Content blocks with confirm/flag actions and inline flag notes
- BP child list with state dots

---

## How to Run

### Prerequisites

- Node.js >= 20
- [Podman](https://podman.io/) + podman-compose
- npm

```bash
# macOS
brew install podman podman-compose
podman machine init && podman machine start
```

### First Run

```bash
cp .env.example .env
make install-hooks    # git pre-commit hook (Podman policy enforcement)
make setup            # starts DB, installs deps, runs 6 migrations, seeds from Excel
make dev              # API on :3000, Web on :5173
```

### Verify

```bash
curl localhost:3000/api/health          # → {"status":"ok","db":true}
open http://localhost:3000/docs         # → Swagger UI
npm run build                           # → zero TypeScript errors
npm test                                # → passes (no test files yet)
make lint-podman                        # → Podman policy clean
```

### Re-seed (idempotent)

```bash
make seed     # safe to re-run — upserts, never truncates
```

---

## Non-Negotiable Standards

1. **TypeScript strict mode everywhere.** No `any`.
2. **Every API route has Zod validation.** No unvalidated inputs reach business logic.
3. **Service layer pattern.** Routes → Services → Repositories. No SQL in route handlers.
4. **Audit log on every mutation.** user_id, entity_type, entity_id, operation, old/new values.
5. **Soft deletes only.** `deleted_at` column, never hard delete. All queries filter `WHERE deleted_at IS NULL`.
6. **Podman exclusively.** No Docker. Pre-commit hook enforces this. `make lint-podman` checks.
7. **Migrations are source of truth.** Drizzle schema generated FROM migrations, never hand-edited.
8. **UUIDs on all PKs.** Multi-tenancy door stays open.
9. **AUTH_BYPASS for dev.** No password UI ever. SAML is the production target.
10. **12-factor app.** All config via env vars. No hardcoded ports, hosts, or paths.

---

## Key Files to Read First

| File | Why |
|------|-----|
| `docs/PHASE-1-HANDOFF.md` | Complete API specification — every endpoint, schema, behavior |
| `docs/mockups/oc-editor-v2.html` | Approved UI mockup — open in browser |
| `apps/api/migrations/001_schema.sql` | Full database schema — every table, column, constraint |
| `packages/shared/src/schemas/hierarchy.ts` | Zod schemas — the API contract |
| `apps/api/src/seed/index.ts` | Seed orchestrator — how Excel data flows into DB |
| `Makefile` | All available commands |

---

## Known Issues & Tech Debt

| Issue | Severity | Notes |
|-------|----------|-------|
| 42 orphaned S&O/IP entities | Low | Logged to `seed-data/orphans.log`. No BP reference in workbook. Investigation deferred. |
| 12 SME kit tabs unmatched | Low | OCs in kit v16.0 that don't exist in model v25.7. Planned OCs not yet in BP sheet. |
| No Drizzle schema files generated | Medium | `drizzle/` directory empty. Run `npx drizzle-kit introspect` after Phase 1 to generate typed schema from live DB. Currently using raw SQL via `db.execute(sql`...`)`. |
| OC mapping fields (heear_v2_name, product_team_name, educause_name) are NULL | Expected | Populated when crosswalk data is available. Schema and Zod types are ready. |
| Web app is shell only | Expected | Placeholder layout. Real components come in Phase 2. |
| No tests yet | Expected | Phase 1 adds repository tests. Phase 2 adds component tests. |
| ExcelJS requires monkey-patch | Low | Null table entries in the HEEAR workbook crash ExcelJS. Patched in `heear-model.ts`. The patch runs once on import. |
