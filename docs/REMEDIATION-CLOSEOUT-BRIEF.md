# Phase 3 Remediation — Close-Out Brief

## Issued: 2026-04-13
## Purpose: Get R-05..R-10 committed and merged so Wave 4 can open

---

## Current state

| Item | Status | Evidence |
|------|--------|----------|
| **R-01** Session login + auth | ✅ Merged | Commit `6f5bf6e` |
| **R-02** Login picker + credentials | ✅ Merged | Commit `1615b55` |
| **R-02b** Impersonation UI | ✅ Merged | Commit `c52b840` |
| **R-03** Assignment API + seed + queue | ✅ Merged | Commit `11996a7` |
| **R-04** Assignment admin UI | ✅ Merged | Commit `67a1633` |
| **R-05** Review Workspace | 🟡 Complete but uncommitted | 13 modified/untracked files in working tree |
| **R-06** Identity Trail | 🟡 70% done by existing code | Missing: assignment guard + history endpoint |
| **R-07** Review acceptance tests | ❌ Not started | 7 review tests exist, none cover assignment boundaries |
| **R-08** Heal = Pulse + Orphans | ❌ Not started | GapHeatmap + ImportLogView still imported and rendered |
| **R-09** Kill dead code | ❌ Not started | OcEditor.tsx exists, Amplify still in ActivityBar/AppLayout |
| **R-09b** Lint burn-in | 🟡 Partially staged | `stash@{0}` holds 18-file cleanup (65 violations total) |
| **R-10** Regression fence | 🟡 Partially met | DEV_ADMIN_USER scoped, no AUTH_BYPASS in web. Missing: CI workflow, integration assertions |

**Bottom line:** 5 items merged, 1 complete but uncommitted, 5 need work.
The remaining work is mostly mechanical — no architectural decisions, no
new tables, no contract negotiations.

---

## Close-out plan

The items below are ordered by dependency. Items within a group have no
dependencies on each other and can run in parallel.

### Group 1: Commit what's done

**R-05 — Commit the Review Workspace**

The working tree contains a fully functional, tested Review Workspace
implementation:
- ReviewWorkspace shell (610 lines) with keyboard dispatch
- ReviewQueue pane (228 lines) with merged assignment + queue data
- use-review-workspace-keys.ts (96 lines) — 11 keybindings
- use-reviewable-fields.ts (249 lines) + test (316 lines) — ordered
  cursor traversal in visual reading order
- ReviewWorkspaceBar, ReviewSuccessToast, ReviewHelpOverlay
- ContentBlock refactor: removed local shadow state, added isFocused
- OcDoc: forceExpandedBpIds + focusedField props
- hooks.ts: onMutate + snapshot + rollback optimistic mutations
- app-store.ts: reviewCursor state
- globals.css: 693 lines of workspace visual system

All three R-05 outcomes are met: keyboard velocity (single-keystroke
confirm/flag/resolve with instant feedback), context density (cursor
walks fields in visual reading order with auto-expand), confidence on
click (optimistic patch, no spinners, toast feedback).

**Action:** Stage the 13 files. Commit as R-05. Do NOT include
`.claude/settings.local.json` or `WAVE-4-PROMPT.md` (those are
separate concerns).

---

### Group 2: Can run in parallel after R-05 commits

**R-06 — Identity Trail (50–70 min estimated)**

What exists:
- Routes already derive reviewer_id from `request.user.id` (not body) ✓
- content_reviews.reviewer_id FK to users ✓
- Audit log writes on every review mutation ✓
- `isReviewerAssignedToOC()` helper exists in assignments.repository.ts ✓

What's missing:
1. Service-layer guard: import `isReviewerAssignedToOC` into
   review.service.ts. Before every bless/flag/resolve, derive the
   OC ID from the entity and check assignment. Refuse with 403 if
   not assigned. Admin bypasses the check (admins are not assigned).
2. History endpoint: `GET /api/reviews/:entity_type/:entity_id/history`
   joining audit_log → users for display_name. Paginated. Ordered by
   created_at desc.
3. Zod response schema in `@heear/shared`.
4. Frontend: hydrate R-05's history placeholder with real data from
   the new endpoint (or flag as R-06b if the sprint window is tight).

**R-08 — Heal rescope (30 min estimated)**

- HealMode.tsx: remove GapHeatmap and ImportLogView imports + render
  branches. Keep only HealthPulse + OrphanWorkspace.
- HealSidebar.tsx: remove the 3-tab strip entirely. Render Orphans
  navigation directly.
- Add one-line comment at top of GapHeatmap.tsx and ImportLogView.tsx:
  `// Wave 5 — not wired into any route in Phase 3. Do not import.`
- Verify no other file imports either component.

**R-09 — Kill dead code (45 min estimated)**

- Delete OcEditor.tsx. Remove any stale imports (grep for "OcEditor").
- Remove "amplify" from MODES array in ActivityBar.tsx.
- Remove `activeMode === "amplify"` branches from AppLayout.tsx.
- Keep AmplifyDocPlaceholder.tsx and AmplifyNavigatorPanel.tsx on disk
  but unreferenced.

---

### Group 3: Depends on Groups 1+2

**R-07 — Review acceptance tests (45 min estimated)**

New tests in review.integration.test.ts:
1. Reviewer A cannot bless a field on an OC assigned only to Reviewer B
   (expects 403).
2. `GET /api/review/queue` returns only the caller's assigned OCs (seed
   two reviewers with disjoint assignments, verify each sees only their
   own).
3. Admin can bless any field regardless of assignment.
4. Impersonating admin cannot mutate (expects 403 with "Read-only while
   impersonating" body).

These depend on R-06's assignment guard being in place.

**R-09b — Lint burn-in (30 min estimated)**

`stash@{0}` contains 18 files / 156 insertions fixing non-null-assertion
violations. The stash was explicitly set aside during R-04 as "R-09b's
dowry."

- Pop the stash onto a clean branch.
- Verify it applies cleanly on top of R-05 + R-06 + R-08 + R-09.
- Run `npx eslint apps/ packages/ --rule '{"@typescript-eslint/no-non-null-assertion": "error"}'` — target: 0 errors.
- If the stash doesn't cover all 65, fix the remaining by hand (prefer
  explicit narrowing or early-return guards, not rule suppression).
- `npm run lint` must be fully green.

---

### Group 4: Gate — depends on everything above

**R-10 — Regression fence (30 min estimated)**

Integration tests:
1. Review mode does not mount the generic `<Navigator>` (verify via
   test-id or rendered landmark — R-05 already enforces this
   structurally).
2. Every mutating API route rejects requests with no session
   (`AUTH_BYPASS=false`, no cookie → 401).

CI gates (grep-based, can run as npm scripts or pre-commit checks until
a CI workflow is added):
3. `DEV_ADMIN_USER` not referenced outside `auth.ts`.
4. `AUTH_BYPASS=true` not in any `apps/web/` file.

Note: A `.github/workflows/` CI pipeline does not exist yet. R-10's
spec calls for "CI gate" but the repo has no CI infrastructure. Options:
- Ship R-10 as npm scripts (`make lint-gates` or similar) that the
  pre-commit hook runs. This is sufficient for Phase 3.
- Defer GitHub Actions to Wave 4 infrastructure. Do not block R-10 on
  CI pipeline creation.

---

## Seven-step demo script (unchanged from Remediation Prompt)

When R-05..R-10 land, this must pass end-to-end:

1. `make dev`. Land at `/login`. Three reviewers + one admin listed.
2. Log in as Reviewer A. Land in Review mode. See only Reviewer A's
   assigned OCs.
3. Open an assigned OC. Bless a field. See the bless in the history
   with Reviewer A's name.
4. Log out. Log in as Reviewer B. Confirm disjoint queue. Direct URL
   to Reviewer A's OC → bless/flag controls disabled, API rejects.
5. Switch to Explore. Full tree, read-only.
6. Switch to Heal. Pulse + Orphans only. No Gaps. No Imports.
7. Log in as admin. `/admin/assignments`. Reassign an OC. Log back in
   as the target reviewer — new assignment in queue.

---

## Effort summary

| Item | Effort | Parallel group |
|------|--------|----------------|
| R-05 commit | 10 min (staging + commit) | Group 1 |
| R-06 Identity Trail | 50–70 min | Group 2 |
| R-08 Heal rescope | 30 min | Group 2 |
| R-09 Dead code | 45 min | Group 2 |
| R-07 Acceptance tests | 45 min | Group 3 |
| R-09b Lint burn-in | 30 min | Group 3 |
| R-10 Regression fence | 30 min | Group 4 |
| Demo script verification | 15 min | Group 4 |

**Total: ~4–5 hours of focused work** if the team parallelizes Groups 2
and 3. Critical path is R-05 commit → R-06 → R-07 → R-10. Everything
else is off the critical path.

---

## What opens when this closes

Wave 4 (WAVE-4-PROMPT.md) is staged and waiting. The hierarchy CRUD
surface, audit trail UI, inline leaf entity CRUD, and downstream read
API all depend on the identity and review infrastructure this sprint
delivers.

The seven-step demo script is the gate. When it passes, Wave 4 opens.
