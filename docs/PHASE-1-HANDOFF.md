# Phase 1 Handoff — API Layer Implementation

> **Audience:** Claude Code agent team (api-architect lead, schema-architect support)
> **Phase 0 status:** Complete. All gates passed.
> **Date:** 2026-04-07

---

## What Exists (Do Not Rebuild)

Phase 0 delivered a working monorepo with a seeded PostgreSQL database. The following is already built, tested, and passing:

### Infrastructure
- **Monorepo:** npm workspaces — `apps/api`, `apps/web`, `packages/shared`
- **Database:** PostgreSQL 16 via Podman (`podman-compose.yml`). Container name: `heear-db`.
- **Migrations:** 5 SQL files in `apps/api/migrations/`, applied by a custom runner at `apps/api/src/migrate.ts`
- **Seed:** `apps/api/src/seed/index.ts` parses two Excel workbooks and populates 17 tables. Fully idempotent.
- **Build:** `npm run build` compiles all three packages. `npm test` passes. TypeScript strict mode, zero errors.
- **Podman policy:** `scripts/check-podman.sh` enforced via pre-commit hook. No Docker references permitted anywhere.

### Fastify App (apps/api/src/)
- **Entry:** `index.ts` — creates Fastify instance, registers plugins, registers routes, listens on `config.API_PORT`
- **Config:** `config.ts` — Zod-validated env: `DATABASE_URL` (required), `API_PORT` (3000), `API_HOST` (0.0.0.0), `AUTH_BYPASS` (boolean), `LOG_LEVEL` (info)
- **DB:** `db.ts` — `postgres` driver + `drizzle-orm/postgres-js`. Exports `db` (Drizzle instance) and `client` (raw connection).
- **Plugins (registration order):**
  1. `plugins/cors.ts` — `@fastify/cors`, origin: true, credentials: true
  2. `plugins/swagger.ts` — `@fastify/swagger` + `@fastify/swagger-ui` at `/docs`, OpenAPI 3.1
  3. `plugins/auth.ts` — `onRequest` hook. When `AUTH_BYPASS=true`, injects dev admin user (`id: 00000000-0000-0000-0000-000000000001`, role: admin). When false, returns 401. No password UI ever. Future: SAML.
- **Routes:** `routes/index.ts` registers `healthRoutes` at prefix `/api`. Single endpoint: `GET /api/health` returns `{ status: "ok", db: boolean }`.
- **Types:** `types/fastify.d.ts` augments `FastifyRequest` with `user: User | null`.

### Shared Package (packages/shared/)
- **Zod schemas** for all 8 entity types with Create/Update variants: `ValueStream`, `BusinessCapability`, `OperationalCapability`, `BusinessProcess`, `ConfigurationItem`, `DeliveryReadinessCheckpoint`, `ScreenObject`, `IntegrationPoint`
- **Content variant** schema: `ContentVariant`, `ContentVariantCreate`, `ContentVariantUpdate`
- **Auth** schema: `User`, `UserRole` (admin | editor | reviewer | viewer)
- **Constants:** `ENTITY_TYPES` (8 values), `REGION_CODES` (US, CA, UK, LAC), `HEEAR_ID_PREFIXES`
- All schemas include `external_id: z.string().nullable()` — the stable slug from the Excel workbooks
- Create schemas omit `id`, `external_id`, `deleted_at`, `created_at`, `updated_at`

### Database (20 tables + 8 SME tables)

**Hierarchy tables** (all have: id UUID PK, external_id TEXT UNIQUE, display_order INT, deleted_at TIMESTAMPTZ, created_at, updated_at):
- `value_streams` — title, description, mission_statement, icon, color
- `business_capabilities` — value_stream_id FK, title, description, methodology_stage
- `operational_capabilities` — business_capability_id FK, parent_oc_id FK (self-ref), title, description, heear_v2_name, product_team_name, educause_name, quality_score, sme_review_status, cpto_crosswalk
- `business_processes` — operational_capability_id FK, title, description, notes, workflow_steps, screens_objects_summary, group_label, bpmn_source, banner_form_codes, colleague_form_codes, bpmn_status_id FK

**Leaf tables** (all have: id UUID PK, external_id TEXT UNIQUE, business_process_id FK, display_order, deleted_at, created_at, updated_at):
- `configuration_items` — title, config_type_id FK, configuration_object, product_id FK, notes
- `delivery_readiness_checkpoints` — title, checkpoint_question, remediation_hint, product_scope, area
- `screens_objects` — screen_name, product_id FK, primary_user_actions TEXT[], key_objects_displayed TEXT[]
- `integration_points` — title, source_system, target_system, direction CHECK, method

**Controlled vocabulary tables** (all have: id UUID PK, code TEXT UNIQUE, label, created_at, updated_at):
- `config_types` — 6 rows: setting, rule, code_table, security, template, integration
- `bpmn_statuses` — 4 rows: not_started, in_progress, mapped, validated
- `roles` — 18 rows: FC, TE, SA, DC, IE, CTM, CTM-L, PM, OCM, TR, DA, QA, EXE, TA, CSM, CE, AE, EA
- `products` — 13 rows: banner_student through workday_hcm (code, label, vendor, display_order)
- `regions` — 9 rows: US, CA, UK, LAC + CA-QC, CA-ON, UK-SCO, UK-WLS, UK-NIR (code VARCHAR(10) PK, parent_region_code FK)

**Cross-cutting tables:**
- `users` — id, email UNIQUE, display_name, role CHECK (admin|editor|reviewer|viewer)
- `content_variants` — entity_type, entity_id, region_code FK, locale_code DEFAULT 'en', field_name, value; UNIQUE(entity_type, entity_id, region_code, locale_code, field_name)
- `bp_roles` — bp_id FK CASCADE, role_id FK CASCADE, role_type CHECK (primary|secondary); UNIQUE(bp_id, role_id, role_type)
- `node_regions` — entity_type, entity_id, region_code FK CASCADE; UNIQUE(entity_type, entity_id, region_code)
- `node_products` — entity_type, entity_id, product_id FK CASCADE; UNIQUE(entity_type, entity_id, product_id)
- `id_registry` — entity_type, entity_id, heear_id UNIQUE
- `audit_log` — user_id FK SET NULL, entity_type, entity_id, operation CHECK (INSERT|UPDATE|DELETE), old_values JSONB, new_values JSONB, created_at

**SME tables** (Phase 1 does not need to build routes for these — they are seed-only for now):
- `sme_reviews`, `sme_business_processes`, `sme_config_corrections`, `sme_risks`, `sme_deliverables`, `sme_migration_steps`, `sme_gotchas`, `sme_notes`

### Seeded Data Counts
| Table | Rows |
|-------|------|
| value_streams | 6 |
| business_capabilities | 28 |
| operational_capabilities | 87 |
| business_processes | 353 |
| configuration_items | 3,197 |
| delivery_readiness_checkpoints | 1,186 |
| screens_objects | 1,631 |
| integration_points | 77 |
| bp_roles | 1,240 |
| sme_reviews | 75 |

---

## What Phase 1 Builds

The complete read/write API layer. Every route is Zod-validated, follows the service/repository pattern, and writes to the audit log on mutations.

### Architecture Pattern (Non-Negotiable)

```
Route handler (thin) → Service (business logic) → Repository (DB queries via Drizzle)
```

- **Route files** in `apps/api/src/routes/` — register endpoints, validate request/response with Zod, call services. No SQL, no business logic.
- **Service files** in `apps/api/src/services/` — orchestrate business rules, call repositories, write audit log entries. No direct DB access.
- **Repository files** in `apps/api/src/repositories/` — Drizzle ORM queries only. No business logic. Each function has at least one test.

Use raw SQL via `db.execute(sql`...`)` for queries that Drizzle's query builder can't express cleanly (e.g., recursive CTEs for OC tree). Drizzle is there for type safety on simple CRUD — don't fight it on complex queries.

### File Organization

```
apps/api/src/
├── routes/
│   ├── index.ts              # registers all route plugins
│   ├── health.ts             # EXISTS — keep as-is
│   ├── hierarchy.ts          # VS, BC, OC tree + CRUD
│   ├── business-processes.ts # BP CRUD + children management
│   ├── content.ts            # CI, DRC, S&O, IP CRUD
│   ├── regions.ts            # Region + content variant CRUD
│   ├── roles.ts              # Role list + BP-role assignments
│   ├── audit.ts              # Audit log queries
│   └── auth.ts               # /me endpoint
├── services/
│   ├── hierarchy.service.ts
│   ├── business-process.service.ts
│   ├── content.service.ts
│   ├── region.service.ts
│   ├── role.service.ts
│   ├── audit.service.ts
│   └── auth.service.ts
├── repositories/
│   ├── hierarchy.repository.ts
│   ├── business-process.repository.ts
│   ├── content.repository.ts
│   ├── region.repository.ts
│   ├── role.repository.ts
│   └── audit.repository.ts
├── plugins/                  # EXISTS — keep as-is
├── seed/                     # EXISTS — keep as-is
├── types/                    # EXISTS — keep as-is
├── config.ts                 # EXISTS
├── db.ts                     # EXISTS
├── index.ts                  # EXISTS
└── migrate.ts                # EXISTS
```

---

## Route Specifications

All routes are prefixed with `/api`. All mutating routes require `request.user` (enforced by the auth hook). All responses use Zod schemas from `@heear/shared` where they match, or define local response schemas for aggregated/joined shapes.

### 1. Hierarchy Routes (`/api/hierarchy`)

#### `GET /api/hierarchy/tree`
Returns the full hierarchy tree for the navigator. Lazy-loadable by level.

**Query params:**
- `level` (optional): `"vs"` | `"bc"` | `"oc"` | `"bp"` — how deep to load. Default: `"vs"` (top level only).
- `parent_id` (optional, UUID): load children of this node.
- `parent_type` (optional): `"vs"` | `"bc"` | `"oc"` — what type `parent_id` is.
- `region` (optional, string): filter to nodes applicable to this region code.
- `search` (optional, string): full-text search across titles.

**Response:** Array of tree nodes:
```typescript
{
  id: string;
  external_id: string | null;
  type: EntityType; // "value_stream" | "business_capability" | etc.
  title: string;
  display_order: number;
  parent_id: string | null;
  child_count: number; // count of direct children (for expand indicator)
  group_label?: string; // only on BPs
  children?: TreeNode[]; // populated when loading deeper levels
}
```

**Implementation notes:**
- Top-level call returns 6 value streams with child_count of their BCs.
- Expanding a VS returns its BCs. Expanding a BC returns its OCs. Expanding an OC returns its BPs (grouped by `group_label` when present).
- OC self-nesting: if an OC has `parent_oc_id`, it nests under another OC, not directly under BC. The tree query must handle this.
- Region filter: join against `node_regions` where entity matches.
- Search: `WHERE title ILIKE '%' || $search || '%'` across all hierarchy levels, return with breadcrumb path.

#### `GET /api/hierarchy/:type/:id`
Returns a single node with full detail.

**Params:** `type` is one of `vs`, `bc`, `oc`, `bp`. `id` is UUID.

**Response:** The full entity shape from the Zod schema (ValueStream, BusinessCapability, OperationalCapability, or BusinessProcess), plus:
- `regions`: array of region codes this node applies to (from `node_regions`)
- `products`: array of product objects this node relates to (from `node_products` joined to `products`)
- `roles`: array of role objects (only for BP, from `bp_roles` joined to `roles`)
- `heear_id`: string | null (from `id_registry`)

#### `PUT /api/hierarchy/:type/:id`
Updates a single node. Writes audit log.

**Body:** The matching Update schema (e.g., `ValueStreamUpdateSchema` for type `vs`).

**Behavior:**
1. Validate body against the correct Update schema.
2. Call service to update the row.
3. Service writes to `audit_log`: operation `UPDATE`, old_values (fetched before update), new_values (the update payload), user_id from `request.user.id`.
4. Return updated entity.

#### `POST /api/hierarchy/:type`
Creates a new node. Writes audit log.

**Body:** The matching Create schema.

**Behavior:**
1. Validate body.
2. Assign `display_order` = max existing + 1 among siblings.
3. Insert row.
4. Write audit log: operation `INSERT`.
5. Return created entity with generated UUID.

#### `DELETE /api/hierarchy/:type/:id`
Soft-deletes a node. Sets `deleted_at = now()`. Writes audit log.

**Behavior:**
1. Set `deleted_at` on the target row.
2. Cascade soft-delete to all descendant hierarchy nodes (e.g., deleting a BC soft-deletes its OCs, their BPs, and all leaf entities under those BPs).
3. Write audit log for each affected entity.
4. Return `{ deleted: true }`.

### 2. Business Process Detail Routes (`/api/business-processes`)

#### `GET /api/business-processes/:id`
Full BP detail including all child entities.

**Response:**
```typescript
{
  ...BusinessProcess,
  regions: string[],
  products: Product[],
  roles: { role: Role, role_type: "primary" | "secondary" }[],
  configuration_items: ConfigurationItem[],
  delivery_readiness_checkpoints: DeliveryReadinessCheckpoint[],
  screens_objects: ScreenObject[],
  integration_points: IntegrationPoint[],
  heear_id: string | null,
}
```

#### `PUT /api/business-processes/:id/roles`
Replace role assignments for a BP.

**Body:** `{ roles: { role_id: string, role_type: "primary" | "secondary" }[] }`

**Behavior:** Delete existing bp_roles for this BP, insert new ones. Audit log.

### 3. Content Routes (`/api/content`)

CRUD for leaf entities (CI, DRC, S&O, IP). All are children of a BP.

#### `GET /api/content/:type?bp_id=<uuid>`
List all entities of `type` under a BP. `type` is one of `ci`, `drc`, `so`, `ip`.

**Query params:** `bp_id` (required, UUID).

**Response:** Array of the matching entity type, ordered by `display_order`.

#### `POST /api/content/:type`
Create a new leaf entity. Body must include `business_process_id`.

#### `PUT /api/content/:type/:id`
Update a leaf entity.

#### `DELETE /api/content/:type/:id`
Soft-delete a leaf entity.

All mutations write audit log.

### 4. Region & Variant Routes (`/api/regions`, `/api/variants`)

#### `GET /api/regions`
List all regions with sub-regions.

**Response:**
```typescript
{
  regions: {
    code: string;
    name: string;
    parent_region_code: string | null;
    children: { code: string; name: string }[];
  }[]
}
```

#### `GET /api/variants?entity_type=<type>&entity_id=<uuid>`
Get all content variants for an entity.

#### `PUT /api/variants`
Upsert a content variant. Uses the unique constraint on (entity_type, entity_id, region_code, locale_code, field_name).

**Body:** `ContentVariantCreateSchema`

#### `DELETE /api/variants/:id`
Delete a content variant.

#### `PUT /api/node-regions`
Set region applicability for a node.

**Body:** `{ entity_type: string, entity_id: string, region_codes: string[] }`

**Behavior:** Delete existing `node_regions` for this entity, insert new set. Audit log.

#### `PUT /api/node-products`
Set product applicability for a node.

**Body:** `{ entity_type: string, entity_id: string, product_ids: string[] }`

### 5. Role Routes (`/api/roles`)

#### `GET /api/roles`
List all consulting roles from the `roles` table.

### 6. Audit Routes (`/api/audit`)

#### `GET /api/audit?entity_type=<type>&entity_id=<uuid>`
Get audit history for an entity. Paginated.

**Query params:** `entity_type`, `entity_id`, `limit` (default 50), `offset` (default 0).

**Response:** Array of audit entries with `user_name` joined from users table.

### 7. Auth Routes (`/api/auth`)

#### `GET /api/auth/me`
Returns the current user from `request.user`. In bypass mode, returns the dev admin. This is the only auth endpoint for v1.

### 8. Vocabulary Routes (`/api/vocabularies`)

#### `GET /api/vocabularies/:type`
Returns controlled vocabulary entries. `type` is one of: `config-types`, `bpmn-statuses`, `products`, `roles`.

### 9. Review State Routes (`/api/reviews`) — Added post-UX approval

These endpoints power the content state system (unreviewed / confirmed / flagged) visible in the v2 mockup. Schema: `content_reviews` table keyed on (entity_type, entity_id, field_name). Zod types in `@heear/shared`: `ContentReviewSchema`, `SetReviewStateSchema`.

#### `GET /api/reviews?entity_type=<type>&entity_id=<uuid>`
Get all review states for an entity's fields.

**Response:** Array of `ContentReview` objects. Fields with no row are implicitly `unreviewed`.

#### `PUT /api/reviews/state`
Set the review state on a content block.

**Body:** `SetReviewStateSchema` — `{ entity_type, entity_id, field_name, state, flag_note? }`

**Behavior:**
1. Upsert into `content_reviews` on the unique constraint (entity_type, entity_id, field_name).
2. If `state` is `"flagged"`, `flag_note` is required.
3. If `state` is `"confirmed"`, clear `flag_note`, set `resolved_at` and `resolved_by` if previous state was `flagged`.
4. Set `reviewer_id` from `request.user.id`.
5. Write audit log.

#### `GET /api/reviews/summary?oc_id=<uuid>`
Aggregate review state for an OC — counts of confirmed/flagged/unreviewed across all descendant entities. Powers the segmented review bar in the OC header.

**Response:**
```typescript
{
  confirmed: number;
  flagged: number;
  unreviewed: number;
  total: number;
}
```

### 10. Review Assignment Routes (`/api/assignments`)

Power the queue mode navigator. Schema: `review_assignments` table. Zod types: `ReviewAssignmentSchema`, `CreateAssignmentSchema`.

#### `GET /api/assignments?reviewer_id=<uuid>`
Get all OC assignments for a reviewer. Powers "My Queue."

**Response:** Array of assignments with joined OC title, VS/BC breadcrumb, review progress (from `/api/reviews/summary`), and flag count.

#### `POST /api/assignments`
Assign an OC to a reviewer.

**Body:** `CreateAssignmentSchema` — `{ oc_id, reviewer_id }`

#### `PUT /api/assignments/:id/status`
Update assignment status (not_started → in_progress → complete).

**Body:** `{ status: "not_started" | "in_progress" | "complete" }`

---

## Standards Checklist

Before Phase 1 is considered complete, every item must be true:

- [ ] Every route has Zod schema validation on request params, query, and body
- [ ] Every mutating route writes an audit_log entry via the service layer
- [ ] Every repository function has at least one Vitest test (co-located: `*.test.ts` next to source)
- [ ] `GET /api/hierarchy/tree` returns the full 6 VS → 28 BC → 87 OC → 353 BP tree without timeout (< 500ms)
- [ ] Soft deletes cascade correctly: deleting a VS soft-deletes all descendants
- [ ] OpenAPI spec auto-generated and viewable at `http://localhost:3000/docs`
- [ ] `npm run build` passes with zero TypeScript errors
- [ ] `npm test` passes all new tests
- [ ] No business logic in route handlers — all delegated to services
- [ ] All SQL queries filter `WHERE deleted_at IS NULL` by default
- [ ] `make lint-podman` passes clean

---

## What Phase 1 Does NOT Build

- No import/export pipeline (Phase 4)
- No quality dashboard (Phase 5)
- No frontend changes (Phase 2)
- No SME review kit routes (the `sme_*` tables are seed-only; API comes later)
- No SAML integration (AUTH_BYPASS is the only mode in Phase 1)
- No BPMN rendering

---

## Getting Started

```bash
# Ensure Podman machine is running
podman machine start

# Start fresh
make setup    # starts DB, installs deps, migrates, seeds

# Verify baseline
curl http://localhost:3000/api/health
# → {"status":"ok","db":true}

# Run tests
npm test
```

The database is seeded with real HEEAR data. Every route you build can be tested against real entities immediately.

---

## Dependency Notes

**Already installed** (do not add duplicates):
- fastify ^5.0.0, @fastify/cors, @fastify/swagger, @fastify/swagger-ui
- drizzle-orm ^0.38.0, postgres ^3.4.0
- zod ^3.23.0, dotenv ^16.4.0
- vitest ^2.0.0, supertest ^7.0.0

**May need to install:**
- `@fastify/sensible` — if you want `app.httpErrors.*` helpers (currently not installed; the auth plugin uses raw reply.code(401))
- No other dependencies should be needed. Do not add an HTTP client library — this is a backend, not a BFF.

---

## Suggested Implementation Order

1. **Repository layer first** — write and test `hierarchy.repository.ts`, then `business-process.repository.ts`, then `content.repository.ts`. Each with co-located `.test.ts`.
2. **Service layer** — `hierarchy.service.ts` (includes audit log writes), then others.
3. **Routes** — wire up the service calls. Validate schemas. Register in `routes/index.ts`.
4. **Test the full stack** — Supertest integration tests against the running Fastify instance.

Start with `GET /api/hierarchy/tree` — it's the most complex query (recursive OC nesting, child counts, region filtering) and the most important endpoint for the frontend.
