# Capability Guides — Wave 4: The Editing Surface

## Issued: 2026-04-13
## Status: OPEN — awaiting R-06..R-10 close as prerequisite
## Depends on: Phase 3 Remediation Sprint (R-01..R-10) merged with sign-off

---

## STOP. READ THIS FIRST.

Phase 3 Remediation shipped identity, the review workspace, assignment
admin, heal rescope, and the regression fence. The model is no longer
anonymous. Reviewers can bless content at keyboard speed. Admins can
route work. The foundation is solid.

But the app is still a **viewer with annotations**. An SME can confirm
or flag content that already exists. They cannot create a new OC, add a
Business Process, reparent a miscategorized node, delete a stale CI, or
see who changed what last Tuesday. Nodes enter the system only through
the Excel import pipeline. That pipeline is fine for bulk loads; it is
not how a domain expert works when they discover a gap at 3pm on a
Thursday.

Wave 4 turns Capability Guides from a review tool into an editing tool.
When it ships, the SME's daily workflow is: open the app, review what
the AI drafted, fix what's wrong, add what's missing, restructure what's
misplaced, and close the laptop knowing the Active Playbook downstream
is live-current. That is the "editing Word, email, or Slack" bar.

This document is the only source of truth for Wave 4. Do not infer
scope from Phase 3 Remediation, Wave 2, or prior handoffs. Close W4-01
through W4-05 in order and ship one demoable milestone.

---

## The three things SMEs cannot do today

### 1. Create, move, or delete anything in the hierarchy

There are zero POST, PUT (reparent), or DELETE endpoints for VS, BC, OC,
BP, CI, DRC, Screen/Object, or Integration Point. The Zod Create and
Update schemas exist in `@heear/shared`. The database columns support
reparenting (`parent_oc_id`, `operational_capability_id`,
`business_process_id`, `business_capability_id`, `value_stream_id`). But
there is no route, no service, no repository function, and no UI that
lets a user create or restructure a node. Everything is import-only.

### 2. Add leaf entities by hand

AI generation creates CIs and DRCs. But there is no manual "Add CI,"
"Add DRC," "Add Screen/Object," or "Add Integration Point" button. If
the AI hallucinates a bad CI, the SME can edit its text but cannot
delete it or add the correct one. This is the most common complaint
from domain experts who are used to Excel — they expect to add a row.

### 3. See who changed what

The `audit_log` table captures every mutation with old/new JSONB, user
id, timestamp, entity type, and operation. But there is no query
endpoint and no UI. An SME cannot answer "who edited this BP last week?"
A compliance-minded admin cannot produce a change report. For a
multi-user editing environment, this is a trust vacuum.

---

## Wave 4 — W4-01..W4-05

Order matters. W4-01 is the unlock; the rest build on it.

### W4-01. Hierarchy CRUD — "I can build the model"

**The brief is three outcomes. If the answer to all three is yes by
the time the PR lands, W4-01 ships.**

1. **Create anywhere.** An SME viewing an OC can add a new Business
   Process to it. An admin viewing a BC can add a new OC under it. A
   user viewing a BP can add a new CI, DRC, Screen/Object, or
   Integration Point to it. The new entity appears in the tree, in the
   document, and in the correct position in the hierarchy — without a
   page refresh, without an import cycle, and without losing the user's
   place.

2. **Move anything.** An SME discovers a BP categorized under the wrong
   OC. They move it. The tree updates. The old parent loses it; the new
   parent gains it. Display order is maintained at both ends. The same
   applies to reparenting an OC under a different BC, a CI under a
   different BP, etc. The hierarchy is not frozen after import.

3. **Delete safely.** An SME deletes a stale CI. It disappears from the
   UI. It is soft-deleted in the database (`deleted_at` set). The
   audit log records who deleted it and what it contained. If the SME
   made a mistake, an admin can see the deletion in the audit trail
   (W4-02's scope, not this one — but the data must be there). No
   cascade surprises: deleting a BP does not silently delete its CIs
   without warning.

**The Friday-afternoon test.** An SME opens an OC that has 2 BPs from
the last import. They add a 3rd BP, write its description, add 4 CIs
and 2 DRCs to it. They notice one of the original BPs belongs under a
different OC — they move it. They find a duplicate CI and delete it.
They switch to Explore mode and see the hierarchy reflecting all
changes. Total time: 15 minutes. No import needed. No page refresh.

**Floor and ceiling.** The floor is API endpoints for all 8 entity types
(create, reparent, soft-delete) plus inline "Add" affordances and a
menu for move/delete in the frontend. The ceiling is drag-and-drop
reordering, bulk operations, and an undo stack. Pick your altitude
inside the sprint window and escape-hatch the rest to W4-01b.

**Hard constraints (load-bearing; do not negotiate without coming back
to me):**

- **Route → Service → Repository pattern.** No shortcuts. Services own
  business logic (validation, display_order recalculation, cascade
  warnings). Repositories own SQL. Routes own Zod validation.
- **Zod schemas in `@heear/shared` are the contract.** The Create and
  Update schemas already exist for all 8 entity types. Use them. If
  they need adjustment, adjust them — but the shared package remains
  the single source of truth.
- **Audit log on every mutation.** INSERT, UPDATE (reparent), DELETE.
  user_id from `request.user`. old_values and new_values as JSONB.
  The audit trail must be reconstructible from `audit_log` alone.
- **Soft deletes only.** Set `deleted_at`. All existing queries already
  filter `WHERE deleted_at IS NULL` — verify the new queries do too.
- **`display_order` integrity.** When a node is created, it gets the
  next available position under its parent. When a node is moved, both
  the source and target parent's children have their display_order
  compacted. No gaps, no duplicates.
- **Cascade policy: warn, don't cascade.** Deleting a BP that has CIs
  and DRCs should require explicit confirmation (either a force flag
  or a separate "delete children first" step). Do not silently cascade
  soft-deletes through the hierarchy. The API should return a 409 with
  the child count if the node has children and no force flag is passed.
- **R-05's review mutations still work.** The content review system,
  review workspace, and keyboard flow must not break. New nodes start
  with zero content_reviews rows (no unreviewed placeholders needed —
  the review system creates rows on first bless/flag).
- **R-03 assignment contract still works.** Creating or deleting an OC
  does not create or delete assignments. Assignments are a separate
  admin concern. If an assigned OC is deleted, the assignment becomes
  orphaned — flag it in the API response but do not cascade-delete the
  assignment.

**What I am NOT telling you:**

- Which HTTP verbs map to which exact route paths
- Whether reparent is a dedicated endpoint or a field on the update body
- Whether the frontend uses inline forms, modals, popovers, or
  command-palette style creation
- Whether move uses drag-and-drop, a picker modal, or a context menu
- Whether delete shows a confirmation dialog, an undo toast, or both
- How the tree visually updates (optimistic, refetch, or hybrid)
- Whether bulk operations belong in W4-01 or W4-01b

**Tempo.** Discovery report first. Walk the existing shared schemas,
confirm they cover the fields you need, flag any gap. Name the cascade
edge cases you see. Ask the questions. One commit. One branch. PR with
a walkthrough that demonstrates create, move, and delete for at least
OC, BP, and CI.

---

### W4-02. Audit Trail UI — "Show me who changed it"

**The brief is two outcomes.**

1. **Queryable.** Given any node in the hierarchy, a user can see a
   timeline of every mutation — who, when, what operation, what changed.
   Field-level diffs are rendered, not raw JSONB. The query supports
   filtering by user, date range, and operation type.

2. **Navigable.** The audit timeline lives on the node's document view
   (a tab, a panel, a drawer — your call). A reviewer working through
   an OC can check the history of a suspicious CI without leaving
   their context. An admin running a compliance check can scan an
   entire OC's change history in one scrollable view.

**The Friday-afternoon test.** An admin asks "who deleted that CI from
BP-1234 yesterday?" They navigate to BP-1234, open the history, and see
the deletion entry with the SME's name, timestamp, and the CI's content
at time of deletion. Total time: 30 seconds.

**Hard constraints:**

- **Read-only.** No mutations. This is a query surface over the
  existing `audit_log` table.
- **Pagination.** Nodes with heavy edit history (post-AI-generation BPs
  with 30+ CIs) will have hundreds of audit rows. The endpoint must
  paginate. The frontend must handle it.
- **`audit_log` is the source of truth.** Do not build a parallel
  tracking system. If the audit log is missing data that this surface
  needs, the gap is in the writer (W4-01 or earlier), not in a new
  table.

**Floor and ceiling.** The floor is `GET /api/audit-log` with query
params + a "History" tab on every node document showing a paginated
timeline. The ceiling is inline field-level diffs, user avatars, a
global audit search, and export-to-CSV. Pick your altitude.

---

### W4-03. Inline Leaf Entity CRUD — "Add a row"

**The brief is one outcome:** An SME viewing a BP's Configuration Items
table can click "Add CI," fill in the fields, and save — without leaving
the document. Same for DRCs, Screens & Objects, and Integration Points.
Edit and delete are also available inline. This is the "feels like
editing a spreadsheet" moment.

**The Friday-afternoon test.** An SME opens a BP that has 5 AI-generated
CIs. Two are wrong. They delete both, add 3 correct ones, edit a 4th's
configuration_object field, and move on. Total time: 3 minutes.

**Hard constraints:**

- **W4-01 provides the API.** W4-03 is a frontend wave that consumes
  W4-01's POST and DELETE endpoints for leaf entities. If W4-01 did not
  expose inline creation for leaf entities, W4-03 adds the UI that
  calls those endpoints.
- **New entities start with `content_reviews` in unreviewed state.**
  When a CI is manually created, its reviewable fields should appear in
  the review queue as unreviewed, same as AI-generated content. The
  review system does not distinguish between human-authored and
  AI-authored content.
- **Optimistic UI.** Creation and deletion should feel instant. Use the
  same onMutate + rollback pattern established in R-05.

**If W4-01 already ships inline leaf CRUD as part of its ceiling, W4-03
collapses into W4-01. That is fine. This wave exists as a safety net
in case W4-01 focuses on the hierarchy-level operations and defers
leaf-level UI.**

---

### W4-04. Downstream Read API — "The Playbook sees it live"

**The brief is one outcome:** The Active Playbook queries
`/api/v1/hierarchy/tree` with an API key header and gets the full
model with only confirmed content. When a reviewer blesses a CI at 2pm,
a consultant sees it at 3pm.

**The Friday-afternoon test.** A Playbook developer points their staging
instance at the Capability Guides API. They poll `/api/v1/hierarchy/tree`
with their API key. They see confirmed CIs and DRCs. They do not see
flagged or unreviewed content. They do not see soft-deleted nodes. Rate
limiting is in place. The response is stable and cacheable.

**Hard constraints:**

- **Separate `/api/v1/` namespace.** Do not pollute the internal API.
  The internal routes serve the editor UI. The v1 routes serve the
  Playbook.
- **API key auth, not session.** New `api_keys` table (or config-based
  for Phase 4). The key is passed via `X-API-Key` header. Session auth
  does not apply to v1 routes.
- **Confirmed-only filter.** The response excludes entities that have
  any unreviewed or flagged `content_reviews` rows on their reviewable
  fields. This is a content-quality gate, not a permissions gate.
- **Rate limiting.** Basic per-key rate limit. The Playbook polls
  hourly; the limit should be generous but present.
- **No mutations.** v1 is read-only. No POST, PUT, DELETE.

---

### W4-05. Wave 4 Acceptance & Regression

**The brief:** A comprehensive integration test suite that proves
W4-01 through W4-04 work together and do not regress Phase 3.

- **Hierarchy CRUD tests:** Create OC, create BP under it, create CI
  under BP, reparent BP to different OC, soft-delete CI, verify tree
  reflects all changes.
- **Audit trail tests:** Every mutation from the CRUD tests produces
  a queryable audit entry with correct user, operation, and old/new
  values.
- **Review integrity tests:** A newly created BP's fields appear as
  unreviewed. Blessing a field on a node created via CRUD (not import)
  works identically to import-created nodes.
- **Downstream API tests:** v1 tree endpoint returns only confirmed
  content. Soft-deleted nodes are excluded. Invalid API key returns 401.
- **Phase 3 regression:** The seven-step demo script from the
  Remediation Sprint still passes. Review workspace keyboard flow
  still works. Assignment admin still works. Heal mode still shows
  Pulse + Orphans only.

---

## What ships

A single demoable milestone when W4-01 through W4-05 land:

1. Start `make dev`. Log in as an SME reviewer.
2. Navigate to an OC in Explore mode. Click "Add Business Process."
   Name it, write a description, save. See it in the tree.
3. Add 3 CIs and 2 DRCs to the new BP. Edit one CI's configuration
   object. Delete one CI.
4. Move the new BP to a different OC. See both trees update.
5. Switch to Review mode. See the new BP's fields in the queue as
   unreviewed. Bless them with keyboard shortcuts.
6. Open the History tab on the BP. See every creation, edit, move,
   and deletion attributed with real user names and timestamps.
7. Log in as admin. Hit `/api/v1/hierarchy/tree` with an API key.
   See only confirmed content. The newly blessed fields appear. The
   unreviewed ones do not.
8. Run `make test`. All green. Run the Phase 3 seven-step demo
   script. Still works.

If any step in this script fails, Wave 4 is not done.

---

## Out of scope for Wave 4 (explicitly Wave 5 or later)

- SAML SSO (dev-mode login only through Wave 4)
- Gap heatmap UI, conflicts resolver, import log viewer
- Amplify mode workflow
- SME Kit v16 parser
- User stories seeding
- Product taxonomy migration
- Drag-and-drop tree reordering (W4-01b if not in W4-01 ceiling)
- Bulk hierarchy operations (W4-01b)
- Undo stack for hierarchy mutations (W4-01b)
- User/role admin CRUD (needs `deleted_at` migration on `users` table)

Do not scope-creep into any of these. If one becomes blocking, stop and
raise it; do not extend the wave silently.

---

## Non-negotiables (carried from Phase 3)

- Podman only. Pre-commit hook enforces.
- TypeScript strict. `no-explicit-any: error`. No new `any`.
- Zod validation on every new route.
- Audit log on every new mutation.
- Soft deletes on any new or existing entity.
- Minimum one integration test per new endpoint.
- Route → Service → Repository. No shortcuts.
- One W4-item per PR. No stacked PRs that cross the CRUD boundary.

---

## Note on naming

The Phase 3 Remediation Prompt lists "Hierarchy CRUD" under "Out of
scope — explicitly Wave 5 or later." This document reframes that work as
**Wave 4** based on a priority reassessment: hierarchy CRUD is the #1
blocker for SME adoption and must ship before the model can be actively
built by domain experts. The prior "Wave 5" label reflected sequencing
assumptions that are now obsolete. This document supersedes that line
item.

---

## Prerequisite: Phase 3 Remediation must be closed

W4-01 depends on:
- **R-06 (Identity Trail)** — reviewer identity on every mutation
- **R-07 (Acceptance tests)** — disjoint assignment enforcement
- **R-09b (Lint burn-in)** — clean lint baseline
- **R-10 (Regression fence)** — CI gates

If any R-item is still open, do not start W4-01. The CRUD surface will
be built on top of the identity and review infrastructure Phase 3
delivers. Skipping ahead creates the same structural debt that Phase 3
was created to remediate.

---

## Reference files

| File | Why it matters |
|------|----------------|
| `packages/shared/src/schemas/hierarchy.ts` | Create/Update Zod schemas for all 8 entity types — the contract |
| `apps/api/migrations/001_schema.sql` | Table structure, FK relationships, soft-delete columns |
| `apps/api/src/routes/content.ts` | Existing field-level update pattern to extend |
| `apps/api/src/services/content.service.ts` | Existing field whitelist validation pattern |
| `apps/api/src/repositories/hierarchy.repository.ts` | Read-only today; CRUD lands here |
| `docs/PHASE-3-REMEDIATION-PROMPT.md` | Phase 3 scope and execution log |
| `docs/PHASE-1-HANDOFF.md` | Original API spec — hierarchy CRUD noted as gap |

---

## Execution log

*(Empty — Wave 4 has not started.)*
