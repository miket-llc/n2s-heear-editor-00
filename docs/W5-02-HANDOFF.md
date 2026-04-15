# W5-02: Product Track as a First-Class Dimension

**Owner:** Dev team
**Prerequisite:** W5-01 committed (d82d4cd)

---

## Outcomes

### 1. Product tagging extends to all leaf content types

CIs and Screens & Objects already use `entity_platforms` for product associations. DRCs, Integration Points — and optionally Workflow Steps — need the same treatment. After this work, every leaf content type that appears in a BP document can carry zero or more product track labels (Banner, Colleague, Student, shared).

The 2,317 existing CI tags must survive intact. DRCs currently have a `product_scope` TEXT field that needs migrating into proper `entity_platforms` associations (or a parallel strategy — team's call on migration risk).

Workflow Steps are stored as TEXT in `business_processes.workflow_steps`, not as discrete entities. The team should decide whether W5-02 is the right time to promote them to a proper entity table, or whether per-step product tagging is deferred. Either way, document the decision.

### 2. Product filter on the document surface

When viewing a BP, the SME can filter the rendered document to show only items tagged with a specific product, only shared items, or everything. The filter is a **view filter** — the API returns full data, the frontend filters what renders. Filter state persists within the session.

### 3. Visual distinction between shared and product-specific

In the unfiltered view, product track is immediately visible on every tagged item without interaction. Shared/common items (no product tag) are visually distinct from product-specific items. The design must scale: a BP with 20 CIs across 3 products should be scannable, not a badge wall.

---

## Friday-Afternoon Test

A consultant opens "Configure Fee Assessment." They toggle product filter to "Banner." They see only Banner CIs, Banner DRCs, Banner screens. They switch to "All" — shared vs. product-specific items are distinguishable at a glance. Total time to isolate all Banner content: 5 seconds.

---

## Hard Constraints

1. **Extend `entity_platforms`, don't replace it.** The polymorphic junction table + platform/module taxonomy is the existing contract. New entity types join the same pattern.
2. **Shared is the default.** No product tag = shared across all. Tagging is additive.
3. **View filter, not data filter.** API responses are unchanged. Frontend filters rendered items.
4. **Migration must be forward-only and idempotent.** Next migration is 012. Must handle the `product_scope` TEXT → `entity_platforms` data migration for existing DRCs.
5. **Audit log on every product-tag mutation.** Same pattern as all other mutations.
6. **No regression on W5-01 tabs or R-05 keyboard review flow.**

---

## Pinned Decisions

- **Filter scope:** per-BP document, not global. Each BP view has its own product filter state.
- **Filter UI location:** within the BP document surface, above content. Not in the navigator or topbar.
- **"All" is the default filter state.** No product pre-selected on load.
- **Product taxonomy is read-only in W5-02.** No admin UI for adding/renaming products. That's a future concern.

---

## Escape Hatch

If Workflow Step product tagging requires a new entity table and the scope threatens the sprint window, defer it to W5-02b. Ship the other four content types + filter + visual treatment as W5-02 and document the WS gap.

---

## What's NOT in This Brief

- File paths, component names, CSS strategies, state library choices — those belong to the architect.
- Region filtering — that's W5-03, a separate axis.
- Product taxonomy CRUD — out of scope.
- Hierarchy CRUD — separate roadmap item (R-06).

---

## Verification

Static checks (tsc, eslint, vitest, vite build) green. Manual walkthrough against the Friday-afternoon test. Existing CI product badges render identically in the unfiltered view.
