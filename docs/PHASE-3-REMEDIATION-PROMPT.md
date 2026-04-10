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
- `GET /api/assignments?reviewer_id=` — assignments for a reviewer.
- `GET /api/assignments/me` — assignments for `request.user`.
- `POST /api/assignments` (admin only) — assign an OC to a reviewer.
- `PUT /api/assignments/:id` — update status (`not_started` →
  `in_progress` → `complete`).
- Wire `GET /api/review/queue` to read from `review_assignments`, not from
  all OCs. Non-admin users only see their own queue.
- Repository, service, route split as per the existing pattern. Zod on
  every input. Audit log on every mutation.

**R-04. Assignment admin UI**
- Admin-only `/assignments` page. Table: OC, reviewer, status, assigned
  date, started date. Bulk assign by VS or BC. Simple, not pretty.
- Gated on `request.user.role === 'admin'`.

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
7. Log in as the admin. Go to `/assignments`. Reassign an OC from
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
