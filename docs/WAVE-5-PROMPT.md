# Capability Guides — Wave 5: The Document Surface Redesign

## Issued: 2026-04-13
## Status: OPEN — awaiting Wave 4 close as prerequisite
## Depends on: Wave 4 (W4-01..W4-05) merged with sign-off

---

## STOP. READ THIS FIRST.

Wave 4 turned Capability Guides from a viewer into an editing tool. SMEs
can create, move, delete, and audit nodes. The hierarchy is no longer
frozen. That was the unlock.

But the **document surface itself** — the thing an SME stares at for
8 hours a day — has three structural problems that no amount of CRUD
endpoints can fix:

**1. The information hierarchy is upside down.** The primary navigation
tabs (Documentation, Stories, Diagrams, Test Cases, History) are buried
below the fold, below References, below Notes, below empty Screens &
Objects and Integration Points sections. An SME who wants to check a
BP's test cases scrolls past everything. The tabs that define what *kind*
of work you're doing should be the first thing you see after the title,
not the last.

**2. Product track is invisible.** Banner, Colleague, and Student are
three different ERP products with different screens, different config
objects, and different workflow steps. Right now, product appears as a
tiny violet badge on individual CIs. But when a consultant is configuring
Banner Student Accounts, they need to see "these are the Banner workflow
steps, these are the Banner CIs, here's what's different for Colleague."
Product track is not a metadata badge — it is an **axis of the content
model.** The current design treats it as a tag.

**3. Region/localization is bolted on.** The region model lives on a
single tab at the OC level. It toggles applicability (US/CA/UK/LAC) and
lets you write locale-specific text overrides. But it doesn't thread
through the editing experience. When a Canadian SME is reviewing CIs,
they should see "this CI applies to CA" or "this CI is US-only" inline,
not on a separate tab two levels up. The architecture supports
per-entity region applicability, but the UX hides it.

These are not cosmetic problems. They determine whether Capability
Guides feels like a professional editing environment or a scrollable
wall of gray boxes. The document surface is where SMEs live. It must be
world-class.

This document is the only source of truth for Wave 5. Do not infer
scope from Wave 4 or prior handoffs. Close W5-01 through W5-04 in order
and ship one demoable milestone.

---

## The three outcomes

### W5-01. Document surface information architecture — "Tabs on top, content below"

**The brief is three outcomes.**

1. **Primary tabs govern the view.** When an SME opens a BP, the first
   thing below the title/breadcrumb is a tab bar. The tabs organize
   the entire document experience — not secondary content panels. The
   current bottom tabs (Documentation, Diagrams, Stories, Test Cases,
   History) and the current inline sections (Description, Workflow
   Steps, CIs, DRCs, Screens, Integration Points, Notes, References)
   should be reorganized into a coherent tab structure where tabs
   represent *modes of work*, not *appendices*.

2. **No dead whitespace.** Empty sections (0 Screens & Objects, 0
   Integration Points, 0 References) should not consume full viewport
   blocks with dashed borders and "No items" messages. Empty state
   should be minimal — a single affordance to add, not a monument to
   absence. Dense sections (CIs, DRCs, Workflow Steps) should use
   space efficiently. An SME working a BP with 15 CIs and 8 DRCs
   should not need to scroll 4 screens to reach Notes.

3. **Section reordering and collapse.** Within a tab, content sections
   should be collapsible. An SME who is focused on CIs should be able
   to collapse Workflow Steps and DRCs. Collapsed state should persist
   within the session. The goal is: the SME controls what's visible,
   not the default layout.

**The Friday-afternoon test.** An SME opens a BP with 12 CIs, 6 DRCs,
8 workflow steps, 2 screens, and notes. They click the tab for the
content they need (say, the review/editing surface). They collapse
Workflow Steps because they've already confirmed those. They see CIs and
DRCs without scrolling past empty Integration Points or References.
They switch to the Test Cases tab to check AI-generated test coverage.
They switch to History to see who edited yesterday. At no point do they
scroll past the fold to find a tab. Total wasted scroll: zero.

**Floor and ceiling.** The floor is a top tab bar with a sensible
grouping of the current content, empty-state compression, and
collapsible sections. The ceiling is drag-to-reorder sections within a
tab, pinned sections, and saved layout presets per user. Pick your
altitude.

---

### W5-02. Product track as a first-class dimension — "Show me the Banner view"

**The brief is three outcomes.**

1. **Product-aware content.** CIs, DRCs, Workflow Steps, Screens &
   Objects, and Integration Points can each be tagged with one or more
   product tracks: Banner, Colleague, Student (and potentially
   PowerCampus or other products as the model grows). This is not a new
   concept — `product_labels` already exists on CIs. It needs to extend
   to all leaf content types and become a visible, filterable dimension.

2. **Product filtering on the document surface.** When viewing a BP, an
   SME can filter the entire document to show only Banner content, only
   Colleague content, only shared content, or everything. The filter
   should be persistent within the session and clearly indicated. An
   implementation consultant preparing a Banner-only go-live checklist
   should be able to view the BP through a "Banner lens" and see only
   what's relevant.

3. **Product distinction is visually clear.** When viewing unfiltered
   content, the product track for each item is immediately visible
   without clicking or hovering. Items that apply to all products
   (shared/common) are visually distinct from product-specific items.
   The visual treatment should scale — if a BP has 20 CIs across 3
   products, it should be scannable, not a wall of identical badges.

**The Friday-afternoon test.** A consultant preparing a Banner Student
Accounts implementation opens the BP "Configure Fee Assessment." They
toggle the product filter to "Banner." They see only Banner-specific
CIs, Banner workflow steps, and Banner screens. They switch to "All" and
see everything, with clear product labels distinguishing Banner, Colleague,
and shared items. They can tell at a glance which items are shared vs
product-specific. Total time to find all Banner CIs: 5 seconds.

**Hard constraints:**

- **`product_labels` on CIs is the existing pattern.** Extend it, don't
  replace it. The 2,317 CIs already tagged with Banner/Colleague modules
  must not lose their tags.
- **Shared/common is the default.** An item with no product tag is shared
  across all products. Product tagging is additive, not required.
- **The filter is a view filter, not a data filter.** Toggling "Banner"
  does not hide Colleague items from the database or the API response.
  It filters the rendered document. The underlying data model already
  supports this.

---

### W5-03. Region model rethink — "I know what's different in Canada"

**The brief is two outcomes.**

1. **Region applicability is visible inline.** When an SME is reviewing
   a BP's content, they can see which items are region-specific and
   which are universal. A CI that only applies to Canadian institutions
   should be marked as such *on the CI itself*, not on a separate tab
   two levels up in the hierarchy. The region model should thread through
   the document surface the same way product track does — as a visible,
   filterable dimension on content items.

2. **Region filtering works alongside product filtering.** An SME
   preparing a Canadian Banner implementation can filter to
   "Canada + Banner" and see only the content that applies. Region and
   product are independent axes. The combined filter should feel natural
   — two dimensions of the same content, not two separate systems bolted
   together.

**The Friday-afternoon test.** A Canadian SME opens a BP. They set
their region context to Canada. They see universal CIs plus Canada-specific
CIs, clearly distinguished. US-only CIs are dimmed or hidden based on
their filter preference. They also toggle to "Colleague" product view.
Now they see only Canadian Colleague content. They can review this
filtered slice efficiently without mentally filtering out irrelevant
items. When they encounter a CI that needs a French-Canadian translation,
the locale variant editing is accessible *from the CI*, not from a
separate tab.

**Hard constraints:**

- **The existing region infrastructure is the foundation.** The
  `entity_regions` table, the `content_variants` table, and the variant
  API endpoints exist and work. This wave is about surfacing that data
  on the document surface, not rebuilding the data model.
- **US is canonical, not a variant.** US English content lives on the
  entity itself. Other regions have variants. This is already the
  pattern. Don't invert it.
- **Locale variant editing stays accessible.** The current inline
  variant editing (en-CA, fr-CA, en-GB, es-LAC) must still work. The
  question is *where* it lives in the new information architecture, not
  *whether* it exists.

**What I am NOT telling you:**

- Whether region and product are combined into one filter bar or separate
  controls
- Whether region-specific items are hidden, dimmed, or badged when
  outside the active filter
- Whether locale variant editing is a flyout, a modal, an inline
  expansion, or a tab
- Whether the filter state is URL-driven, store-driven, or both

---

### W5-04. Wave 5 Acceptance & Cross-View Audit

**The brief is two outcomes.**

1. **The document surface redesign works for all entity types.** The
   tab structure, product filtering, and region threading apply not
   just to BPs but to OC documents, BC documents, and VS documents at
   appropriate levels. The redesign is a system, not a one-off BP fix.
   If the information architecture decisions made for BPs create
   inconsistencies at other tiers, resolve them.

2. **No regressions.** Wave 4's CRUD, audit trail, and downstream API
   still work. The review workspace keyboard flow still works.
   Assignment admin still works. Content review state indicators are
   still visible and accurate. Run the Wave 4 acceptance script and the
   Phase 3 seven-step demo. All green.

**The Friday-afternoon test.** Walk the full hierarchy: open a Value
Stream, drill to a BC, drill to an OC, open a BP. At every level, the
document surface uses the new tab structure. Product and region filters
are available where content exists. Collapse and expand sections. Switch
tabs. No dead whitespace. No scroll-to-find-tabs. No information
architecture inconsistencies between tiers. Then run `make test` — all
green.

---

## What ships

A single demoable milestone when W5-01 through W5-04 land:

1. Start `make dev`. Log in as an SME reviewer.
2. Open a BP with dense content (10+ CIs, 5+ DRCs, workflow steps,
   screens). Tabs are at the top. The content view is the default tab.
   No scrolling past empty sections to reach secondary content.
3. Collapse Workflow Steps. Expand CIs. The layout responds. Collapsed
   state persists when switching between BPs.
4. Toggle the product filter to "Banner." See only Banner-tagged content.
   Toggle to "All." See everything with clear product distinction.
5. Set region context to "Canada." See universal + Canada-specific items.
   US-only items are clearly distinguished. Combine with Banner filter.
   The intersection works.
6. Click into a Canada-specific CI. Access the French-Canadian locale
   variant from the CI context, not from a separate tab.
7. Switch to Test Cases tab, then History tab, then Diagrams tab —
   all from the top tab bar, all without scrolling.
8. Navigate to an OC, then a BC. The same information architecture
   applies at every tier (adapted to the content available at that tier).
9. Run `make test`. All green. Run the Wave 4 demo script. Still works.

If any step in this script fails, Wave 5 is not done.

---

## Out of scope for Wave 5 (explicitly Wave 6 or later)

- SAML SSO
- Drag-and-drop section reordering (W5-01 ceiling, not floor)
- Saved layout presets per user (W5-01 ceiling, not floor)
- New product taxonomy beyond Banner/Colleague/Student
- PowerCampus as a product track (add when the model includes it)
- Locale variant AI translation
- Region-specific workflow step branching (entirely different workflow
  for CA vs US — that's a content model change, not a UX change)
- Gap heatmap, conflicts resolver, Amplify mode

Do not scope-creep into any of these. If one becomes blocking, stop and
raise it; do not extend the wave silently.

---

## Non-negotiables (carried forward)

- Podman only. Pre-commit hook enforces.
- TypeScript strict. `no-explicit-any: error`. No new `any`.
- Zod validation on any new routes.
- Audit log on any new mutations (product tag changes, region changes).
- Soft deletes on any new or existing entity.
- Route → Service → Repository. No shortcuts.
- One W5-item per PR. No stacked PRs.

---

## Note on sequencing

This wave is labeled Wave 5, but it could run in parallel with Wave 4's
later items (W4-03, W4-04) if the team has capacity. W5-01 (information
architecture) has no dependency on CRUD — it's a reorganization of
existing rendered content. W5-02 and W5-03 may depend on W4-01 if
product/region tagging requires new mutation endpoints. Evaluate during
discovery and flag if you want to interleave.

---

## Reference files

| File | Why it matters |
|------|----------------|
| `docs/WAVE-4-PROMPT.md` | The prerequisite wave — CRUD, audit, downstream API |
| `docs/mockups/oc-editor-v2.html` | Approved visual language (colors, states, badges) |
| `apps/api/migrations/001_schema.sql` | `product_labels` on CIs, region tables, entity structure |
| `apps/api/migrations/009_phase2b_tables.sql` | node_documents, node_diagrams, bp_test_cases |
| `packages/shared/src/schemas/hierarchy.ts` | Entity schemas — check for product/region fields |

---

## Execution log

*(Empty — Wave 5 has not started.)*
