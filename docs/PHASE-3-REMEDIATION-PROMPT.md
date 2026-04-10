# HEEAR Editor — Phase 3 Remediation Prompt
## Issued: 2026-04-10
## Status: Wave 3 PAUSED until R-01..R-10 close with sign-off

---

## STOP. READ THIS BEFORE LOOKING AT ANYTHING ELSE.

Wave 2 shipped. A review against the product vision surfaced three structural
problems that, left alone, will compound into the wrong product. Wave 3 is
paused. This document is the only source of truth for the remediation sprint.
Do not infer scope from `PHASE-2-PROMPT.md`, Slack threads, or prior wave
handoffs. Close R-01 through R-10 in order and ship one demoable milestone.

---

## What the four modes actually mean

The ActivityBar has drifted. Lock these definitions now; every decision in
this sprint references them.

| Mode | Purpose | Primary user | In scope for Phase 3 |
|------|---------|--------------|----------------------|
| **Explore** | Read-only traversal of the full VS → BC → OC → BP → leaf hierarchy. "Show me the model." | Anyone | Unchanged. |
| **Review** | Work through assigned OCs, field by field, blessing or flagging AI-generated content. "Do my assigned work." | Authenticated reviewer | **Rebuild.** Must be a real workspace, not a Navigator rename. |
| **Heal** | Surface model-wide data quality signal so an admin can steer the fleet. **Phase 3 = Pulse + Orphans only.** | Admin / model steward | **Rescope.** Gaps, conflicts, and Import Log move to Wave 5. |
| **Amplify** | AI-driven bulk generation and enrichment across many OCs at once. | Admin | **Not in this sprint.** Remove from ActivityBar until it has a real destination. |

Review is not Explore with a queue default. Heal is not a tab bar for every
model-health feature anyone ever proposed. Amplify is not a placeholder we
keep in the sidebar because the icon looks nice. If a mode does not have a
distinct workflow and a distinct primary user, it does not ship.

---

## The three root problems

### 1. Review mode is a rename, not a mode

`apps/web/src/components/AppLayout.tsx` line 129:

```ts
const showNavigator = activeMode === "explore" || activeMode === "review";
```

Both Explore and Review mount the same `<Navigator>` component. The only
difference is the default of the queue/hierarchy toggle inside the Navigator.
There is no distinct Review workspace, no assigned-work surface, no
bless/reject affordances beyond the content-state dots already present in
the document panel.

This is the same failure mode corrected in Wave 1. We are not repeating it.

### 2. Heal scope is unbounded

`HealSidebar.tsx` exposes three tabs: `orphans`, `gaps`, `imports`, with an
always-on Pulse summary. `HealMode.tsx` fans out to `OrphanWorkspace`,
`GapHeatmap`, and `ImportLogView`. Gap heatmap, conflicts, and the import
log are Wave 5 features. They should not be visible in Phase 3.

Phase 3 Heal = Pulse + Orphans. Period.

### 3. Multi-user is a phantom

`apps/api/src/plugins/auth.ts` hardcodes `DEV_ADMIN_USER` (Dr. Janet
Rodriguez) on every request. The `users` table (migration 001) has no real
seed. There is no login endpoint, no session, no route-level role check,
no user switcher. `review_assignments` (migration 006) exists but has zero
API surface.

Review mode cannot work without identity. Assignments cannot work without
identity. Audit logging is meaningless without identity. Ship identity
first; everything else is downstream.

---

## Remediation Sprint — R-01..R-10

Order matters. R-01..R-04 (identity foundation) must land before R-05..R-07
(review rebuild) can be reviewed. R-08 (heal rescope) and R-09..R-10
(guardrails) can land in parallel with the review rebuild.

### Identity foundation

**R-01. Users, sessions, and route-level auth (API)**
- Seed `users` with at least three real reviewer records plus one admin.
  Seed script in `apps/api/src/seed/users.ts`. Idempotent.
- `GET /api/auth/me` returns the authenticated user from `request.user`
  (already exists — verify it reads from session, not from the hardcoded
  constant).
- `POST /api/auth/login { email }` — dev-mode login. Looks up the user by
  email in the seeded `users` table, issues a signed session cookie. No
  passwords. `AUTH_BYPASS` remains for CI and integration tests only; it
  is not the dev default after this item lands.
- `POST /api/auth/logout` — clears the session cookie.
- Route-level role check: new `requireRole('admin' | 'reviewer')` helper in
  `apps/api/src/plugins/auth.ts`, applied to every mutating route.
- Zod schemas for login/logout in `packages/shared`.

**R-02. User picker (web) + credential plumbing**

The smallest thing that proves R-01 actually works end-to-end from the
browser. Keep this PR tight; do not start any Review-mode rebuild work here.

*API additions (small, still part of R-02 because R-02 is the consumer):*
- `GET /api/auth/users` — returns `id`, `email`, `display_name`, `role` for
  every seeded user. Public route (add to the allowlist in `auth.ts`) so
  the login page can render before there is a session. Guard the endpoint
  with a new `DEV_LOGIN_ENABLED` config flag (default `true` in dev, hard
  `false` whenever `NODE_ENV==="production"`). When disabled, return 404
  so prod-ish environments cannot enumerate users.
- Email normalization: seed writes emails `.toLowerCase()`; `findUserByEmail`
  already lowercases the input. Match them on insert too so an admin UI
  added later can't introduce a latent lookup mismatch.

*Web additions:*
- `/login` page. Hit `GET /api/auth/users`, render each as a card (avatar
  initials, display name, role chip). Click → `POST /api/auth/login { email }`
  → on 200, `queryClient.clear()` then navigate to `/`. Handle 401 (unknown
  user) and network errors inline.
- `apiFetch` in `apps/web/src/lib/api.ts` **must set `credentials: "same-origin"`**.
  Today it omits `credentials` entirely. The Vite proxy keeps things same-
  origin in dev so it accidentally works without it, but the cookie story
  is fragile and will silently break the moment anyone runs the web build
  against a separate API host. Fix it now.
- 401 interceptor. When `apiFetch` sees a 401, invalidate
  `["auth", "me"]` and navigate to `/login`. One place, not per-query.
- `<RequireAuth>` route guard wrapping every route in `App.tsx` except
  `/login`. Reads `useCurrentUser()`; on loading shows a skeleton, on
  401/error redirects to `/login`.
- `TopBar.tsx` gains a user menu (keep the current avatar + name, add a
  click-through dropdown): **Switch user** (→ `/login` without logout, so
  admin debugging keeps the option to come back), **Log out**
  (→ `POST /api/auth/logout` → `queryClient.clear()` → `/login`).
- TanStack Query cache keyed on `user.id` — on login and logout, call
  `queryClient.clear()` before refetching. Anything less leaks per-user
  state between sessions (queue, assignment list, review history).

*Acceptance test:*
- Integration test on `GET /api/auth/users`: returns all four seed users
  when `DEV_LOGIN_ENABLED=true`, 404 when disabled.
- React Testing Library test on `/login`: renders four cards from a
  mocked response, clicking one calls the login endpoint.

*Creative extension — do not skip, do not expand:*
- **Admin impersonation.** When an admin is logged in, the user menu
  shows an extra **"Impersonate reviewer…"** entry that opens a picker of
  reviewer accounts. Selecting one calls a new `POST /api/auth/impersonate`
  which stores `{ user: reviewer, impersonated_by: admin }` on the
  session. A red banner locks to the top of the page ("Viewing as Marcus
  Okonkwo — exit impersonation") until clicked. This is cheap given the
  R-01 foundation, dramatically improves the demo (admin can walk the
  CEO through every reviewer's experience live), and lets the admin
  debug assignment routing without juggling browsers. If this pushes the
  R-02 PR past two days, split the impersonation work to R-02b — but
  plan the session shape for it now so R-03 assignment UI can
  distinguish "acting as X" from "is X".

**R-03. Assignment API**

R-03 is the load-bearing seam for R-04..R-07. Get the contract right, get
the seed right, and the rest is rendering.

*New file layout (follow the existing pattern; no shortcuts):*
- `apps/api/src/repositories/assignments.repository.ts`
- `apps/api/src/services/assignments.service.ts`
- `apps/api/src/routes/assignments.ts` (registered in `routes/index.ts`)
- `packages/shared/src/schemas/assignments.ts` (export from package index)
- `apps/api/src/seed/assignments.ts` (called from `seed/index.ts`)

*Routes:*
- `GET /api/assignments/me` — assignments for `request.user`. **Reads
  `request.user.id`, not a query param.** When an admin is impersonating
  a reviewer, `request.user` IS the reviewer, so the acting reviewer's
  queue comes back automatically. This is the path you wire R-05's left
  pane to.
- `GET /api/assignments?reviewer_id=&status=` — admin-only cross-reviewer
  view. Apply `requireRole("admin")`. Non-admin requests get 403, even
  when `reviewer_id` matches the caller (use `/me` for self).
- `POST /api/assignments` (admin only) — body `{ oc_id, reviewer_id }`.
  Insert into `review_assignments` with status `not_started`. Idempotent
  on the existing unique constraint `(oc_id, reviewer_id)`: return 200
  with the existing row instead of 409, so bulk-assign in R-04 can be
  re-run safely.
- `POST /api/assignments/bulk` (admin only) — body
  `{ reviewer_id, scope: { vs_id?, bc_id? } }`. Resolves the scope to
  every OC under it and creates the assignments in one transaction.
  R-04 needs this for the bulk-assign UI; defining it here keeps the
  contract honest.
- `PUT /api/assignments/:id` — update `status`. Body
  `{ status: "not_started" | "in_progress" | "complete" }`. Side effects:
  set `started_at = now()` on first transition out of `not_started`; set
  `completed_at = now()` on transition to `complete`; clear them on the
  reverse direction. Authorization: admin OR the assigned reviewer
  (acting user). No one else.
- `DELETE /api/assignments/:id` (admin only) — hard delete is fine here;
  `review_assignments` is bookkeeping, not source-of-truth content. The
  audit log entry is the durable record.

*Queue rewire (smaller than it sounds):*
- `getReviewQueue` already reads from `review_assignments`. The change
  is at the route layer: drop `?user_id=` from `GET /api/review/queue`
  and read `request.user.id` instead. Add a 410 Gone or just delete the
  query-param branch — there is no caller in the web app today that
  passes `user_id` for someone other than the current user. Update the
  one `useReviewQueue(userId)` call site to drop the argument.

*Repository helper R-06 will need:*
- `isReviewerAssignedToOC(reviewerId, ocId): Promise<boolean>` — used by
  the R-06 service-layer guard so a reviewer cannot bless content on an
  OC they were never assigned. Add it now in
  `assignments.repository.ts` even though it has no caller in R-03; it
  unblocks R-06 without forcing a cross-PR refactor. Keep it pure (no
  audit log writes).

*Seed data — non-optional:*
- R-03 also seeds `review_assignments`. Without seed data, R-04 ships an
  empty admin table and R-05/R-07 have nothing to test against. Spec:
  - 12 OCs assigned to Janet (`reviewer-1` UUID), 8 to Marcus, 5 to
    Sara, distributed across at least 3 different value streams so the
    R-04 bulk-assign UI has variety.
  - 2 of Janet's OCs in `in_progress`, 1 in `complete`, the rest
    `not_started`. Marcus and Sara stay `not_started` so the queue
    grouping in R-05 has every bucket populated.
  - Idempotent on the `(oc_id, reviewer_id)` unique constraint.
  - Pin OC selection by `external_id`, not by `id`, so the seed survives
    a re-import.

*Impersonation interaction (test these explicitly):*
- An admin impersonating a reviewer:
  - `GET /api/assignments/me` → reviewer's queue (acting user). PASS.
  - `GET /api/assignments?reviewer_id=...` → 403 (acting role is
    reviewer; the read-only-while-impersonating guard is for mutations,
    but `requireRole("admin")` catches this on the read side). PASS.
  - `POST /api/assignments` → 403 from the impersonation guard
    (mutation while impersonating), not from the role check. The 403
    body should still be `{ error: "Read-only while impersonating", … }`
    so the UI can show "exit impersonation" hint instead of "you are
    not an admin." Verify the ordering in `auth.ts` is right.
  - `PUT /api/assignments/:id` → 403 from the impersonation guard.
- Admin not impersonating: full access. Reviewer not impersonated: only
  `/me` and `PUT` on own assignments.

*Zod schemas (export from `@heear/shared`):*
- `ReviewAssignmentSchema` (mirrors the row + ISO timestamps)
- `AssignmentStatusSchema` (`"not_started" | "in_progress" | "complete"`)
- `CreateAssignmentRequestSchema`
- `BulkCreateAssignmentRequestSchema`
- `UpdateAssignmentRequestSchema`
- Response wrappers: `AssignmentListResponseSchema`,
  `AssignmentResponseSchema`

*Audit log on every mutation* — `user_id` is the acting user (reviewer
during impersonation, but mutations are blocked anyway), `entity_type =
"review_assignment"`, `entity_id = assignment.id`, old/new JSONB values
with the full row before/after. Bulk creates write one audit row per
inserted assignment (not one for the bulk call) so the audit trail
matches reality.

*Acceptance tests (`apps/api/src/routes/assignments.integration.test.ts`):*
1. Admin POSTs an assignment, GET /me as that reviewer returns it.
2. POST is idempotent: same `(oc_id, reviewer_id)` returns 200 with the
   existing row, not 409.
3. Reviewer A cannot PUT status on Reviewer B's assignment (403).
4. Non-admin GET `/api/assignments?reviewer_id=...` is 403 even for own id.
5. PUT to `complete` sets `completed_at`; PUT back to `in_progress`
   clears it.
6. Bulk-assign by VS creates assignments for every OC under that VS,
   skipping any already-assigned `(oc_id, reviewer_id)` pair.
7. Impersonating admin: `POST /api/assignments` returns 403 with the
   "Read-only while impersonating" body shape.
8. Impersonating admin: `GET /api/assignments/me` returns the acting
   reviewer's queue.

**R-04. Assignment admin UI**
- Admin-only `/assignments` page. Table: OC (with VS/BC breadcrumb),
  reviewer, status, assigned date, started date, completed date. Sort
  by reviewer + status. Filter by reviewer dropdown (populated from
  `GET /api/auth/impersonate-targets`, which is already the reviewer
  whitelist). Bulk assign by VS or BC via a modal. Simple, not pretty.
- Gated at the `<RequireAdmin>` route guard layer (new sibling to
  `<RequireAuth>`, not a per-page check). Reads
  `useCurrentUser().data.role !== "admin"` and renders the
  acting-as-reviewer empty state described below.
- **Acting-as-reviewer behavior** (resolves the two R-02b open
  questions): when the current user is impersonating, every admin-only
  route — `/assignments` plus any future admin pages — does NOT
  navigate away. It renders an inline empty-state panel:
  > "This page requires admin role. You are currently viewing as
  > {reviewer.display_name}. Exit impersonation to continue."
  with a single CTA button that calls `useExitImpersonation()`. This
  preserves the admin's location across an impersonation round-trip
  (auto-redirect would erase it) and makes the read-only guard's
  intent visible to the admin instead of looking like a generic 403.
- The `<RequireAdmin>` component lives in
  `apps/web/src/components/RequireAdmin.tsx`. Use it as
  `<Route element={<RequireAdmin />}><Route path="/assignments" … /></Route>`.
  Do NOT spread admin checks across page components — one gate, one
  audit point.

### Review mode rebuild

**R-05. Review mode is distinct from Explore**
- Delete the `showNavigator = explore || review` shortcut in
  `AppLayout.tsx`.
- New `ReviewWorkspace` component renders for `activeMode === "review"`:
  - **Left pane:** assigned-to-me queue, grouped by assignment status
    (not by VS/BC). Pulls from `GET /api/assignments/me`.
  - **Center pane:** active OC doc panel with a persistent review toolbar
    (bless all in field, flag field, jump to next unreviewed field,
    mark assignment complete).
  - **Right pane:** field-level review history (who blessed what, when,
    notes). Pulls from a new `GET /api/review/history?entity_id=`.
- The Navigator with VS/BC/OC tree remains in Explore mode only.

**R-06. Field-level bless/reject with identity**
- Every `content_reviews` insert records the real `reviewer_id` from
  `request.user`. Verify at the service layer — no route may pass a
  client-supplied reviewer id.
- Review history endpoint returns reviewer display name joined from
  `users`.
- `flag_note` writes capture the reviewer id too.

**R-07. Review mode acceptance test**
- Integration test in `apps/api/src/routes/review.integration.test.ts`:
  - Two reviewers, each with a disjoint set of assigned OCs.
  - Reviewer A cannot bless or flag a field on an OC assigned only to
    Reviewer B (HTTP 403).
  - `GET /api/review/queue` returns only the caller's assigned OCs.
  - Admin user can bless anything.

### Heal rescope

**R-08. Heal = Pulse + Orphans only**
- `HealMode.tsx` renders `HealthPulse` (always, at the top) and
  `OrphanWorkspace` (default and only tab body). Remove the Gaps and
  Imports branches.
- `HealSidebar.tsx` removes the tab strip entirely; it shows only the
  Orphans navigation tree. No `gaps` or `imports` tabs.
- `GapHeatmap.tsx` and `ImportLogView.tsx` are kept on disk but
  unreferenced. Add a one-line comment at the top of each file:
  `// Wave 5 — not wired into any route in Phase 3. Do not import.`
- ESLint or a grep-gate in CI: fail the build if either file is imported
  anywhere other than `HealMode.tsx` (and they are removed from there).

### Dead code and guardrails

**R-09. Kill dead code**
- Delete `apps/web/src/components/OcEditor.tsx` (CLAUDE.md already flags
  it as dead code). Remove any stale imports.
- Remove `Amplify` from `ActivityBar.tsx` until Phase 4 gives it a
  destination. Keep `AmplifyDocPlaceholder.tsx` and
  `AmplifyNavigatorPanel.tsx` on disk but unreferenced.
- Remove the `activeMode === "amplify"` branch from `AppLayout.tsx`.

**R-09b. Lint baseline burn-in** *(added 2026-04-10 post-R-01 review)*
- R-01 surfaced 68 pre-existing `@typescript-eslint/no-non-null-assertion`
  violations in Wave 2 files the R-01 author did not touch
  (`crosswalk.service.ts`, `import.service.ts`, `workbook-parser.ts`,
  `hierarchy.repository.ts`, several `*.test.ts`, `ImportPage.tsx`,
  `WorkflowStepsEditor.tsx`, others). CLAUDE.md still claims "lint clean"
  — this is stale and must be true again before R-10 can enforce it.
- Burn the 68 down to zero. Prefer replacing `foo!.bar` with explicit
  narrowing or an early-return guard over silencing the rule. Do not
  blanket-disable the rule.
- No behavior changes. One PR, one commit, green `npm run lint` at the
  end. This is gate-blocking for R-10.
- Out of scope: the pre-existing `content.service.test.ts:84` parallel
  flake. Track it as its own item after the sprint closes; do not expand
  R-09b to chase it.

**R-10. Regression fence**
- Integration test: Review mode does not mount the generic `<Navigator>`
  component (assert via a test id or a rendered landmark).
- Integration test: every mutating API route rejects requests with no
  user in context (`AUTH_BYPASS=false`, no session cookie → 401).
- CI gate: fail the build if `DEV_ADMIN_USER` is referenced outside
  `apps/api/src/plugins/auth.ts`.
- CI gate: fail the build if `AUTH_BYPASS=true` appears in any file under
  `apps/web/`.

---

## What ships

A single demoable milestone when R-01..R-10 land:

1. Start `make dev`. Land at `/login`. Three reviewer names and one admin
   listed.
2. Log in as Reviewer A. Land in Review mode. See only the OCs assigned
   to Reviewer A in the left pane.
3. Open an assigned OC. Bless a field. See the bless in the right-pane
   history with Reviewer A's name.
4. Log out. Log in as Reviewer B. Confirm the queue is disjoint. Try to
   navigate directly to Reviewer A's OC url — the bless/flag controls are
   disabled, and the API rejects a direct mutation with 403.
5. Switch to Explore mode. See the full hierarchy tree, read-only-feeling
   (unchanged from today).
6. Switch to Heal mode. See Pulse at the top and the Orphans workspace
   below. No Gaps tab. No Imports tab.
7. Log in as the admin. Go to `/admin/assignments`. Reassign an OC from
   Reviewer A to Reviewer B. Log back in as Reviewer B and confirm the
   new assignment appears in the queue.

If any step in this script fails, R-01..R-10 are not done.

---

## Out of scope for Phase 3 (explicitly Wave 5 or later)

- Gap heatmap UI, conflicts resolver, import log viewer
- Downstream Read API with API key auth
- SAML SSO (dev-mode login only in Phase 3)
- Audit log query endpoint and UI
- Hierarchy CRUD (`POST/PUT/DELETE` for VS/BC/OC/BP)
- SME Kit v16 parser
- Amplify mode workflow
- User stories seeding
- Product taxonomy migration (`PHASE-A-PRODUCT-TAXONOMY.md`)

Do not scope-creep into any of these. If one becomes blocking, stop and
raise it; do not extend the sprint silently.

---

## Non-negotiables

- Podman only. Pre-commit hook enforces; `make lint-podman` must pass.
- TypeScript strict. `no-explicit-any: error`. No new `any`.
- Zod validation on every new route. No unvalidated inputs reach services.
- Audit log on every new mutation. `user_id` must be the real reviewer id.
- Soft deletes on any new table (`deleted_at`, filter on every read).
- Minimum one integration test per new endpoint.
- One R-item per PR. No stacked PRs across the identity boundary
  (R-01..R-04 must merge before R-05..R-07 open).

---

## Definition of done

- [ ] R-01..R-10 closed and merged.
- [ ] The seven-step demo script above runs end-to-end with no errors.
- [ ] `make test` green. `npm run lint` green. `npm run typecheck` green.
- [ ] CLAUDE.md "Current State" section updated with the remediation close
      date and a one-line summary of what changed.
- [ ] The merge that closes R-10 has sign-off recorded in the commit body.

---

## Reference files

| File | Why it matters |
|------|----------------|
| `apps/web/src/components/AppLayout.tsx` | Mode routing — delete the Explore/Review shortcut here (R-05) |
| `apps/web/src/components/ActivityBar.tsx` | Mode list — remove Amplify (R-09) |
| `apps/web/src/components/HealMode.tsx` | Heal fanout — remove gaps/imports branches (R-08) |
| `apps/web/src/components/HealSidebar.tsx` | Heal tab strip — remove entirely (R-08) |
| `apps/web/src/components/OcEditor.tsx` | Dead code — delete (R-09) |
| `apps/api/src/plugins/auth.ts` | Hardcoded user — real identity lands here (R-01) |
| `apps/api/migrations/001_schema.sql` | `users` table already exists, seed only |
| `apps/api/migrations/006_content_reviews.sql` | `review_assignments` table exists, needs API (R-03) |
| `apps/api/src/routes/review.ts` | Queue endpoint rewire (R-03) |
| `docs/PHASE-1-HANDOFF.md` | Original API spec — assignment endpoints noted as gap |
| `docs/PHASE-2-PROMPT.md` | Wave 1 vision and acceptance criteria for reference only |
| `docs/PHASE-2B-HANDOFF.md` | Wave 2 scope — the baseline this sprint remediates |

---

## Execution log

### 2026-04-10 — R-01 closed, R-02 expanded, R-09b inserted

**R-01 landed.** Session-based login with `@fastify/secure-session`, seeded
four users (Janet's original UUID pinned so existing `audit_log` and
`content_reviews` FKs stay valid), `requireRole(...)` preHandler exported
but not yet wired to routes (rolls out in R-03/R-04), 88 tests green over
four runs, new 8-case auth integration test. AUTH_BYPASS fenced to CI +
legacy test suite via `apps/api/vitest.config.ts`. `DEV_ADMIN_USER` is
the R-10 grep-gate target and is now isolated to `auth.ts`.

**Four fixes required before the R-01 commit lands:**

1. **Makefile claim is wrong.** The R-01 author reported "no Makefile in
   the repo — every `make` reference in CLAUDE.md is broken." This is
   factually incorrect; `Makefile` exists at the repo root and is tracked
   by git. The author's `git ls-files | grep -i makefile` must have run
   from a subdirectory. Do not fold an incorrect "CLAUDE.md is stale"
   claim into R-10. Re-verify from the repo root.
2. **`.env.example` ships a real-looking SESSION_KEY** (a valid 64-char
   hex string). Replace with a placeholder that fails the config Zod
   check, e.g. `SESSION_KEY=REPLACE_ME_openssl_rand_hex_32`. Every
   developer must generate their own; no shared key by default.
3. **Public-route allowlist in `auth.ts:42-48`** — hook-level URL match
   is fine for three exceptions, keep it. Promote the list to a
   top-of-file `PUBLIC_ROUTES` const so it is trivially auditable. Route-
   level config (`{ config: { public: true } }`) is not worth the
   plumbing for three routes.
4. **Email normalization on the write side.** `findUserByEmail`
   lowercases the input but `seedUsers` inserts the raw string. Today
   every seed email is already lowercase so it works, but the moment a
   real admin UI writes mixed-case email the lookup silently fails.
   Lowercase on insert in both `seedUsers` and anywhere a future user
   row is written.

Nits the R-01 author flagged and their resolutions:
- **"Want me to add the 68-error lint cleanup as R-9.5?"** — Yes, but
  labeled **R-09b**, scoped to `no-non-null-assertion` only, one PR, one
  commit, gate-blocking for R-10. See R-09b above.
- **"Commit or inspect first?"** — Commit R-01 after the four fixes
  above land on the same branch. Do not wait for more review.
- **"`content.service.test.ts:84` parallel flake."** — Real, pre-
  existing, not part of R-01, not part of R-09b. Track as a post-sprint
  issue; do not expand any R-item to chase it.

**Design carry-forwards — do not close these doors in R-02/R-03:**
- Session payload stores the full `User` object. Acceptable for Phase 3
  (12h stale window for role changes). When R-03 adds admin role toggles,
  add a note in the admin UI that the target user must log out and back
  in for the new role to take effect.
- `users` table (migration 001) has no `deleted_at` column — a
  pre-existing violation of the "soft deletes only" non-negotiable. When
  a user deactivation story shows up (Wave 4+), a new migration adds
  `deleted_at` plus the matching partial index. Do not add user CRUD in
  Phase 3 without that migration.
- `users.repository.ts` should lowercase on both read and write (see fix
  #4 above).

**R-02 is next.** Its scope grew in response to R-01 findings — the
frontend needs a `credentials` fix, a 401 interceptor, a `<RequireAuth>`
route guard, and a real `GET /api/auth/users` endpoint (R-01 shipped the
repository helper but not the route). The impersonation feature is a
deliberate creative extension: cheap on this foundation, high-value for
the CEO demo, and forces the session shape to distinguish "is X" from
"acting as X" before R-03 builds assignment UI on top. Read the expanded
R-02 section above before starting.

### 2026-04-10 — R-02 + R-02b closed, R-03 expanded

**R-02 landed** (commit `1615b55`). Login picker, `<RequireAuth>` route
guard, `apiFetch` credentials fix, 401 interceptor, full impersonation
backend including the read-only mutation guard, nested-impersonation
409, `requireRole("admin")` preHandler exported and applied to
`/auth/impersonate-targets`. Session shape carries `{ user: actingUser,
impersonated_by: Impersonator | null }` so R-03 can distinguish "is X"
from "acting as X" without rework.

**R-02b landed** (commit `c52b840`). 7 files / 673 insertions of pure
frontend on top of the R-02 backend. ImpersonationBanner, picker modal,
UserMenu admin item, RequireAuth banner mount, three new hooks
(`useImpersonateTargets`, `useImpersonate`, `useExitImpersonation`),
globals.css `.impersonating` offset rule. Cache hygiene confirmed: cache
clear + `/auth/me` prime on enter, cache clear + refetch on exit. Web
vitest 7/7, API auth integration 25/25, typecheck + scoped lint + build
all green.

**Verdict on R-02b:**
- Server is the trust boundary; UI consumes. Right call.
- `UserMenu` correctly belt-and-braces — both `role === "admin"` AND
  `impersonated_by === null` checks. Either alone is sufficient given
  the session shape, but the explicit pair makes intent obvious to the
  next reader and is cheap.
- `ImpersonationBanner` toggles `html.impersonating` via `useEffect`
  with cleanup. The CSS offset rule scopes to `.app-shell` and
  `.auth-shell`, leaving `.login-page` untouched — correct, because
  impersonation cannot persist across logout.
- `RequireAuth` mounts the banner alongside `<Outlet />` so every
  authenticated route inherits the gate without per-route plumbing.
  This is exactly the seam R-04 will reuse for `<RequireAdmin>`.

**Two open questions from the R-02b dev — both resolved in R-04, not
R-03:**

1. *"Should impersonating FROM admin-only routes navigate away?"* —
   No. Render an inline empty-state panel with a single
   "Exit impersonation" CTA that calls `useExitImpersonation()`.
   Auto-redirect would erase the admin's location across the
   round-trip; the panel preserves it. Spec'd in R-04 above.
2. *"Should admin-gated routes bounce acting reviewers or render a
   panel?"* — Same answer. Render the panel. One gate, one audit
   point: a new `<RequireAdmin>` layout route with the panel as its
   only "denied" branch. R-04 owns the implementation.

**R-03 expanded** (read the section above; this is just the why):

- **Seed data is now in scope.** Without it, R-04 ships an empty admin
  table and R-05/R-07 have nothing to drive. Spec is in the R-03
  section: 25 assignments across 3 reviewers, 3+ value streams, every
  status bucket populated, idempotent on the unique constraint, pinned
  by `external_id` so re-imports don't drift.
- **`POST /api/assignments/bulk` is part of R-03, not R-04.** Defining
  the bulk contract while writing the unit-create contract keeps R-04
  honest — the admin UI consumes a real endpoint instead of inventing
  client-side fan-out.
- **`isReviewerAssignedToOC()` repository helper lands in R-03 with no
  caller.** R-06's content-review service-layer guard needs it. Adding
  it now avoids a cross-PR refactor and forces the contract to be
  thought through (does deletion of an assignment invalidate prior
  blesses? No — the audit log is the durable record).
- **POST is idempotent on the unique constraint.** Returns 200 with
  the existing row, not 409. R-04 bulk-assign needs to be re-runnable
  without the UI tracking what's already assigned.
- **Queue rewire is smaller than it sounds.** `getReviewQueue` already
  reads `review_assignments`. R-03's only change at the SQL layer is
  zero — the work is dropping `?user_id=` from the route and reading
  `request.user.id`. One call site in `useReviewQueue` updates.
- **Impersonation interaction is testable.** Acceptance tests 7 and 8
  pin the behavior: `POST /api/assignments` while impersonating
  returns 403 with the `"Read-only while impersonating"` body shape
  (not the role-check shape), and `GET /api/assignments/me` returns
  the acting reviewer's queue. Both follow from the existing R-02
  guard ordering — verifying it in R-03 is the only place this behavior
  gets tested before R-05's review workspace consumes it.

**R-03 workflow:** same as R-02 — discovery pass first (10 mins;
`assignments.repository.ts`, `assignments.service.ts`,
`assignments.routes.ts`, the seed file, the integration test), then plan
+ open questions back to PM, then code on green light. Do not commit
until the 8 acceptance tests are green and `npm run lint` is clean
(scoped to the new files; R-09b owns the global cleanup).

Two soft-landing items the R-03 author should check off pre-commit:
- The `/api/review/queue` rewire breaks any existing test that passes
  `?user_id=`. Update or delete those tests in the same PR.
- `seed/index.ts` order: assignments must seed AFTER OCs and AFTER
  users. Add the call at the end of the orchestrator, not the middle.

Carry-forward from R-02b that R-03 should NOT touch:
- Do not refactor `auth.ts` plugin. The guard ordering is load-bearing
  for R-03 acceptance test 7. If you find yourself wanting to move the
  `requireRole` check before the impersonation guard, stop and ask.
- Do not add an `impersonation_log` table. The audit log already
  captures impersonation enter/exit (R-02). One audit trail is enough.

### 2026-04-10 — R-04 closed (Completion Control Tower)

**R-04 landed.** Admin-only `/admin/assignments` page composed of seven
new web files plus one route wire-up in `App.tsx`. The PM-approved
discovery report's four success-criteria commitments all shipped:

1. **Program visibility** — `PulseHeader` derives "OCs at SME bar"
   client-side from `useQualityHealth()` (≥3 BPs ∧ avg ≥10 CIs ∧ avg ≥5
   DRCs ∧ 0 flags ∧ has_lineage), per-status assignment counts, and a
   "completed this week" scalar from `completed_at` ≥ 7 days ago. No
   new endpoints. Three KPI cards mirroring `MetricCard` from
   `QualityPage.tsx` for visual consistency.
2. **Routing intelligence (capacity + shape)** — `BulkAssignModal` shows
   the target scope's OC count + aggregate density (sum BPs, mean CI/BP,
   mean DRC/BP, total flag_count) and the reviewer-side panel shows each
   reviewer's current open load + completion rate side-by-side, sorted
   lightest-loaded first. Specialty match deferred — no signal in the
   data, will revisit when production reviewer history is dense.
3. **Trust in mutations** — Inline trash + 10-second `UndoToast`. Status
   distinguishes "Removed" from "Removed (had progress)" so the admin
   sees the stakes. Undo state machine: DELETE → POST recreate → (if old
   status was not `not_started`) PUT to restore status. Timestamp drift
   bounded by the 10s window; `audit_log` preserves the truth.
4. **Acting-as-reviewer respect** — New `<RequireAdmin>` layout route
   sibling to `<RequireAuth>`. When impersonating, renders an inline
   panel with the reviewer's display name and a one-click "Exit
   impersonation" CTA. URL is preserved across the round-trip. Same
   gate for any future `/admin/*` page.

**What didn't ship (deliberate, deferred):**
- Critical-path flagging (criterion 3) — no Playbook downstream signal.
  PM owns sourcing for Wave 5.
- Product-badge per-OC mix in the bulk-assign scope preview — would
  require extending `getFullTree()` or a new endpoint. Backlogged.

**R-10 demo script step 7 updated** in this prompt to reference the new
URL `/admin/assignments` (was `/assignments`). The `/admin/*` namespace
reservation lets Phase 4 add user management and the audit log viewer
behind the same `<RequireAdmin>` gate without a rename.

**Two pre-existing tooling issues fixed in passing — please review:**

1. **`make test` was broken across the board.** Root `npm test` ran
   `vitest run --passWithNoTests` from the root, which uses vitest 2.x
   with no config and no jsdom env, so every web test failed with
   `document is not defined` and api tests failed mid-collection. Both
   workspaces have their own vitest configs (apps/web on 4.x with jsdom,
   apps/api on 2.x with explicit env). Fixed by changing the root
   `test` script to `npm test -w apps/api && npm test -w apps/web` so
   each workspace runs against its own config. `make test` now runs
   all 124 tests (114 api + 10 web) green. `dfeec4b` (the recent
   jest-dom matcher restoration commit) clearly intended this — the
   delegate was just never wired.
2. **`apps/web/vitest.config.ts` had no `dist/**` exclude.** With
   `composite: true` in `apps/web/tsconfig.json`, every `tsc -b` run
   emits compiled `.test.js` files into `apps/web/dist/`. Vitest's
   default discovery picks up both the source `.test.tsx` and the stale
   compiled counterpart, which causes flake whenever a test was edited
   after the last typecheck. Added `exclude: ["**/node_modules/**",
   "**/dist/**"]`. Two-line config change; affects nothing else.

These were both pre-existing — R-04 just couldn't ship without them
because the plan committed to "make test green." Surfacing here so PM
can decide whether to fold them into R-04 or ask for a separate
infra-fix PR.

**Numbers:**
- 7 new web files (RequireAdmin, AssignmentsPage, PulseHeader,
  AssignmentsToolbar, AssignmentsTable, BulkAssignModal, UndoToast)
  + 1 test file (AssignmentsPage.test.tsx).
- 5 new hooks in `lib/hooks.ts` (useAssignments, useCreateAssignment,
  useBulkCreateAssignments, useUpdateAssignmentStatus,
  useDeleteAssignment), all consuming the frozen R-03 contract via
  `apiFetch` and `@heear/shared` types. Zero changes to backend or
  shared schemas.
- `App.tsx`: one nested route block (5 lines) wiring `<RequireAdmin>`
  → `<AssignmentsPage>`.
- `UserMenu.tsx`: admin-only **Assignments** menu item (hidden while
  impersonating, same belt-and-braces gate as the existing
  Impersonate item).
- `globals.css`: new R-04 section (~600 lines) for admin gate panel,
  Pulse header, toolbar, table, bulk-assign modal, undo toast.
  Mirrors the existing `.impersonate-modal-*`, `.health-card`, and
  `.quality-table` visual primitives.
- 124 tests passing (114 api + 10 web). Zero new lint errors. Typecheck
  clean. The 65 pre-existing `no-non-null-assertion` errors are
  unchanged and remain R-09b's responsibility.

**Carry-forwards for R-05..R-10:**
- The `<RequireAdmin>` panel gracefully handles impersonation. When R-05
  rebuilds the review workspace, do NOT add a parallel admin gate to it
  — Review mode is reviewer-facing. Admin-only routes use the new
  `/admin/*` subtree.
- The 5 assignment hooks invalidate `["assignments"]`, `["review",
  "queue"]`, and `["quality"]` on every mutation. R-05's review queue
  will already see fresh data when an admin reroutes an OC.
- `useFullTree()` is loaded on the admin page for the bulk-assign scope
  picker. R-05's review workspace does NOT need to load it (the assigned
  queue is the only navigation surface). Don't accidentally hoist it.
- The undo-toast pattern is scoped to `AssignmentsPage` only (page-level
  state, no global store). If a future page needs a similar affordance,
  generalize to a context provider then. Don't pre-extract.
