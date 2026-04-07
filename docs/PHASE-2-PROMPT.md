# HEEAR Editor — Phase 2 Build Prompt
## Chief Architect Session | 2026-04-07
## Effort: Max

---

## STOP. READ THIS BEFORE LOOKING AT ANYTHING ELSE.

This section is not boilerplate. It is the reason the rest of this document
exists and the frame through which every architectural and design decision
must be understood. If you skip it, you will build the wrong thing correctly.

---

## What Is Actually Happening Here

Every year, hundreds of universities make one of the most consequential
technology decisions of their institutional lives: they implement or upgrade an
Ellucian ERP system. Banner or Colleague touches every student record, every
financial transaction, every payroll run, every grant disbursement, every
advising appointment at approximately 3,000 institutions serving 21 million
students across 50 countries.

Implementing these systems is extraordinarily hard. Not because the software is
bad — but because the knowledge required to configure it correctly is largely
undocumented, living in the minds of a relatively small pool of experienced
functional consultants. These consultants have spent careers learning which
configuration screens govern which institutional behaviors, which sequencing
decisions create downstream problems, which gotchas cost weeks of remediation
if discovered late, which delivery readiness checkpoints distinguish successful
go-lives from failed ones.

That knowledge is at risk. Senior consultants retire. Projects move too fast
for thorough documentation. Institutions receive implementations that are
technically complete but institutionally wrong — misconfigured in ways that
take years to unwind — because the consultant who knew better was not on the
engagement, or wasn't heard, or simply didn't have time to write it down.

**HEEAR 3.0 is the attempt to capture that knowledge systemically.**

It is Ellucian's structured mapping of its entire product surface — every value
stream, every business capability, every operational capability, every business
process, every configuration item, every delivery readiness checkpoint, every
screen, every integration point — into a taxonomy that can be maintained,
validated, versioned, and ultimately consumed by machines.

This is not a documentation project. It is a knowledge extraction project. The
domain experts reviewing content in this editor are not fact-checkers. They are
the living repositories of decades of implementation experience, and this system
is the instrument through which that experience gets crystallized into something
durable before it walks out the door.

---

## Where HEEAR Sits in the Global Landscape

The Higher Education Reference Models (HERM) — governed jointly by CAUDIT
(Australia/NZ), UCISA (UK), EUNIS (Europe), and EDUCAUSE (North America) — are
the global standard for higher education business capability modeling. Version
3.2.0 was released in December 2025. Version 4, expected in 2026, will
introduce a Service Reference Model and significant Data Reference Model
formalizations.

HEEAR 3.0 is Ellucian's operational instantiation of HERM principles. Where
HERM provides the business capability skeleton for all of higher education,
HEEAR provides the implementation depth for Ellucian's specific product surface:
the configuration items, the delivery readiness checkpoints, the process
sequencing, the Banner vs. Colleague behavioral differences, the gotchas, the
pro tips — the things that HERM deliberately abstracts away.

Critically: Ellucian's own professional services pages reference "HERM, HEEAR,
and CARM" as part of their structured delivery methodology. This is not an
internal tool. This is Ellucian's methodology surface, and HEEAR Editor is the
platform that makes that surface editable, versioned, and trustworthy.

The HERM itself is currently distributed as Excel workbooks and ArchiMate
models. It has the same fragility problem HEEAR has today. The fact that even
the global standard for higher education capability modeling is managed in
spreadsheets is an indictment of the tooling available to this domain — and an
opportunity.

---

## The Three-Layer Value Proposition

**Layer 1: Knowledge crystallization.**
Senior consultants validate AI-generated content through this editor. Each
confirmed field is a unit of institutional knowledge that was previously
ephemeral, made durable. Each flagged field with a correction note is an error
caught before it reaches a live implementation. At scale, across 87 OCs and
growing, this is not incremental improvement. It is a phase change in how
implementation knowledge is managed.

**Layer 2: Implementation quality at the point of delivery.**
The downstream consumer of validated HEEAR data is the N2S Active Playbook — the
AI-powered consulting workstation used on live implementations. When a functional
consultant opens the Playbook at a client site, the configurations, checkpoints,
and process guidance they see are sourced from this model. The quality of this
editor's output is the quality of the guidance delivered to 3,000 institutions.

**Layer 3: The AI consumption surface.**
A fully validated, structured, machine-readable capability model for all of
Ellucian's product surface is, for the purposes of AI-powered consulting, the
most valuable dataset in this domain that exists anywhere. It is more valuable
than any single implementation's documentation. It is more valuable than any
consultant's notes. When this model is complete and trustworthy, it becomes the
substrate on which AI can reason about ERP implementations in higher education
with the depth and accuracy that currently requires a 20-year veteran.

The HEEAR Editor is the tool that makes Layer 3 possible. Without it, the model
stays in spreadsheets and eventually diverges. With it, the model becomes a
living, validated, versioned, AI-consumable knowledge graph.

---

## What This Means for Design

Every design decision in this editor must serve the knowledge extraction
mission, not an abstract notion of "clean CMS UX."

**The SME reviewer is not a fact-checker.** They are a domain expert being asked
to validate content generated by an AI that doesn't have their field experience.
They need to be able to scan content quickly, surface disagreements precisely,
and capture their corrections in a form that makes those corrections legible to
the next reviewer and consumable by downstream systems. The content state system
— confirmed, flagged, unreviewed — is not a UX nicety. It is the data structure
through which tribal knowledge becomes structured knowledge.

**The lineage bar is not an orientation gimmick.** The reason Dr. Rodriguez needs
to see the HEEAR 2.0 name, the Ellucian product team name, and the EDUCAUSE name
for the same capability is that these naming conventions create profound
confusion in the field. An advisor says "we call this the Advising module." The
product team calls it "CRM Advise." EDUCAUSE calls it something else entirely.
The Registrar calls it something else entirely. The lineage bar is the tool that
makes a 20-year consultant confident they're looking at the right capability —
not a different one with a similar name.

**The queue navigator is not a task manager.** It is the system that ensures
the highest-value review work happens first. Flagged items first — because they
represent known errors that could propagate to live implementations if not
corrected. The priority ordering is not aesthetic. It is the delivery model for
a quality-controlled knowledge extraction operation.

**The flag note is not a comment field.** It is the primary artifact through
which one domain expert communicates to the next what is wrong with the model's
current understanding of reality. "DegreeWorks integration is no longer required
before go-live — we run a parallel manual audit process during the first term.
Rewrite this to reflect phased rollout." That sentence, inline, below the
flagged content, visible to the next reviewer without hunting, is the atomic
unit of knowledge transfer that this entire system is designed to capture. Treat
it accordingly.

---

## True State of the World

Phases 0 and 1 are complete. A real database exists with real seeded data.
The v2 mockup is CEO-approved. Phase 2 is wiring the approved mockup to the
real API and real data.

**Infrastructure confirmed:**

| Entity | Seeded Count |
|--------|-------------|
| value_streams | 6 |
| business_capabilities | 28 |
| operational_capabilities | 87 |
| business_processes | 353 |
| configuration_items | 3,197 |
| delivery_readiness_checkpoints | 1,186 |
| screens_objects | 1,631 |
| integration_points | 77 |

Seed files: `seed-data/heear_enduser_business_processes_v25_7.xlsx` and
`seed-data/heear_sme_review_kit_v16_0.xlsx`.

Phase 1 API: ~30 endpoints live and tested across hierarchy, content, regions,
variants, roles, audit, auth, vocabularies, review state, and assignment routing.

The one open question before Phase 2 proceeds: migration `006_content_reviews.sql`
appears in the migrations directory. **schema-architect: verify whether this
migration is applied before any other agent begins work.**

```bash
psql $DATABASE_URL -c "SELECT migration, applied_at FROM _migrations ORDER BY applied_at;"
```

If applied: proceed to the post-seed step. If not: apply it, then proceed.
Report to chief architect. No agent begins until this is confirmed.

---

## Non-Negotiable Architecture Decisions

These were made deliberately. They are not up for revisitation.

| Decision | Why It Was Made |
|----------|----------------|
| **Podman only** | Institutional tooling requirement. Pre-commit hook enforces this. `make lint-podman` runs before any merge. Writing the prohibited container tool name anywhere in this codebase is a failure. |
| **No BPG tier** | The Business Process Group was a thin organizational layer — 151 groups across 265 OCs, averaging 2–3 BPs each — that added joins and UI complexity without semantic value. `group_label TEXT` on BP replaces it for visual grouping. |
| **Auth bypass in dev** | `AUTH_BYPASS=true` surfaces Dr. Janet Rodriguez. No login screen. No password field. SAML is the production target. This keeps dev iteration fast and keeps the team focused on the right problem. |
| **Three content states** | Unreviewed, confirmed, flagged. Not four. Not five. Three. A reviewer either hasn't looked at something (unreviewed), has looked and agrees (confirmed), or has looked and disagrees with a correction to offer (flagged). Any state beyond these three adds cognitive overhead without adding information. |
| **Lineage bar always visible** | A reviewer who has to navigate to find where an OC sits in the HERM/product/EDUCAUSE taxonomy is a reviewer who makes more errors. This information is ambient. It cannot be hidden, minimized, or put behind a click. |
| **Soft deletes only** | `deleted_at`. No hard deletes. The audit trail is permanent. Every change is recoverable. |
| **UUIDs on all PKs** | Multi-tenancy door stays open. Not planned for v1 — but the schema must not foreclose it. |

---

## Locked Visual Language (Approved by CEO — Do Not Interpret)

Open `docs/mockups/oc-editor-v2.html` in a browser. This is the visual
contract. Study it before writing a component.

- Background: `#0d1117` deep navy — not black, not dark gray, this specific color
- Accent: `#38bdf8` bioluminescent cyan — used sparingly on interactive elements and active states
- Inter: weight-varied for hierarchy — labels whisper (weight 400), headings command (weight 700)
- JetBrains Mono: IDs and counts exclusively — `BP-001`, `28 CI`, `8 DRC`
- Navigator badges: VS=cyan, BC=violet, OC=emerald, BP=amber
- Content states: confirmed=emerald `#10b981`, flagged=rose `#f43f5e`, unreviewed=gray `#6b7280`
- WCAG AA minimum. AAA where it doesn't fight the aesthetic.

The mockup shows two modes: queue mode (Dr. Janet Rodriguez, default) and
hierarchy mode (Dev Admin, secondary). Both must be pixel-faithful to what is
shown.

---

## Phase 2 Agent Instructions

### Dependency enforcement

```
schema-architect  ─┐  (migration verification + post-seed population)
                   ├──→ BOTH DONE → frontend-architect begins
api-architect     ─┘  (four review endpoints + tests)

test-engineer runs parallel with frontend build.
ux-visionary does not begin until frontend-architect has something running.
chief architect does not present to CEO until ux-visionary signs off.
devex-engineer runs lint-podman after every file commit.
```

No shortcuts. No parallel-start exceptions. The dependency graph is the
quality gate.

---

### schema-architect

Your job this phase is one migration and one data operation.

**Step 1: Verify migration 006.**
Check `_migrations` table. Report status to chief architect.

**Step 2: Post-seed content_reviews population.**
For every existing content block that should be reviewable, ensure a row exists
in `content_reviews` with `state = 'unreviewed'`.

The reviewable fields by entity type:

| entity_type | field_names |
|-------------|-------------|
| `business_process` | `description`, `notes`, `workflow_steps` |
| `configuration_item` | `notes`, `configuration_object` |
| `delivery_readiness_checkpoint` | `checkpoint_question`, `remediation_hint` |

Insert strategy: for each (entity_type, entity_id, field_name) combination
where no row exists in `content_reviews`, insert `{ state: 'unreviewed' }`.
Use `INSERT ... ON CONFLICT DO NOTHING`.

Log counts by entity_type when done. This population run should be idempotent
and safe to re-run.

**Step 3: Report to chief architect.**
- Migration 006: applied / not applied (and corrective action taken if needed)
- Rows inserted into content_reviews: by entity_type
- Total reviewable content blocks now in the system
- Any anomalies

Do not touch any other table. Do not add columns. Do not modify existing
migrations or existing data.

---

### api-architect

**Before anything: verify Phase 1 is fully functional.**

```bash
npm test
curl localhost:3000/api/health
open http://localhost:3000/docs
```

If anything fails: fix it and report to chief architect before proceeding.
Phase 2 endpoints build on Phase 1. A broken Phase 1 is a problem to fix,
not build on top of.

**Four new review endpoints.** Add to `apps/api/src/routes/review.ts`:

```
PUT /api/review/state
  body: { entity_type: string, entity_id: UUID, field_name: string,
          state: 'unreviewed' | 'confirmed' | 'flagged' }
  → upserts content_reviews row, writes audit log
  → response: { review: ContentReview }

PUT /api/review/flag
  body: { entity_type: string, entity_id: UUID, field_name: string,
          flag_note: string }  ← flag_note is REQUIRED, not optional
  → sets state to 'flagged', saves note, writes audit log
  → response: { review: ContentReview }

DELETE /api/review/flag
  body: { entity_type: string, entity_id: UUID, field_name: string }
  → sets state to 'unreviewed', clears flag_note, writes audit log
  → response: { review: ContentReview }

GET /api/review/queue?user_id=<uuid>
  → returns assigned OCs grouped by urgency
  → response: {
       flagged: OCSummary[],
       in_progress: OCSummary[],
       not_started: OCSummary[],
       complete: OCSummary[]
     }
```

OCSummary shape:
```typescript
{
  id: UUID,
  external_id: string,              // e.g. 'tl-advising-delivery'
  title: string,
  breadcrumb: { vs: string, bc: string },
  progress_pct: number,             // 0–100, confirmed / total reviewable
  flag_count: number,
  last_touched: ISO8601 | null      // most recent reviewed_at across all fields
}
```

Queue grouping logic:
- **flagged**: any field in this OC has state='flagged'
- **in_progress**: no flagged fields, ≥1 confirmed, ≥1 unreviewed
- **not_started**: all fields unreviewed
- **complete**: all fields confirmed

An OC with zero reviewable content_reviews rows is not_started.

Architecture: `routes/review.ts` → `services/review.service.ts` →
`repositories/review.repository.ts`. Extend Zod schemas in `@heear/shared` —
check what already exists before creating new files.

Audit log on every state change: record old_state, new_state, flag_note if
applicable, reviewer_id from the authenticated user context.

**Report to chief architect:** routes registered, tests passing, OpenAPI docs
updated at `/docs`.

---

### frontend-architect

Do not start until schema-architect and api-architect both report completion.

Then: build the approved mockup as a running React application. The mockup
is in `docs/mockups/oc-editor-v2.html`. Open it in a browser. Study every
panel, every state, every interaction. This is the target. Not inspiration.
The target.

**Build in strict sequence. Each step fully working before the next begins.**

**Step 1 — App shell and theme**

Layout: resizable left navigator (default 320px) + right editor panel + top
nav bar showing breadcrumb and user avatar.

Dark theme: CSS variables mapping exactly to the approved color system.
Define them in a single `:root {}` block. Every component uses these variables
— no hardcoded hex values anywhere except in the variable definitions themselves.

Fonts: Inter and JetBrains Mono loaded in `index.html` via Google Fonts link
tags. Not via JavaScript. Not bundled. The flash-of-wrong-font is unacceptable.

Routing: React Router. Routes at minimum:
- `/` → redirect to `/queue`
- `/queue` → queue mode view with navigator
- `/oc/:id` → OC editor (opens in queue mode by default)

TanStack Query: configured with appropriate stale times. Error boundaries on
all async surfaces — a failing API call must not crash the app.

Zustand: store for UI state — active OC id, navigator mode (queue/hierarchy),
panel widths.

**Step 2 — Auth layer**

On app load: `GET /api/auth/me`. Inject user into global state.

`AUTH_BYPASS=true` surfaces Dr. Janet Rodriguez as the authenticated user.
No login screen in dev. No password field. Ever.

Non-bypass mode: show a single centered panel — Ellucian logo, "Sign in with
your Ellucian account" button (non-functional placeholder for now). No form.

**Step 3 — Queue mode navigator (default view)**

Wire to `GET /api/review/queue?user_id=<uuid>`.

Four sections, in order: Flagged (rose), In Progress (amber), Not Started
(gray), Complete (emerald). Each section has a label with count badge.

Each OC card:
- Title (Inter medium, 14px)
- VS > BC breadcrumb (gray, 12px)
- Progress bar: width proportional to progress_pct, color matches section
- Flag count badge (rose, only visible if flag_count > 0)
- "Continue" button: only on the most-recently-touched OC in In Progress

Loading state: skeleton cards matching the card dimensions.
Empty group: show a muted "No OCs in this category" label — do not collapse
the section header.

Clicking any card navigates to `/oc/:id`.

A filter input at the top of the navigator filters the visible OC cards by
title text — client-side, instant.

**Step 4 — Hierarchy mode navigator**

Mode toggle at top of navigator: "My Queue" / "Hierarchy" tabs.
One click to switch. State persists in Zustand.

Wire to `GET /api/hierarchy/tree`.

Tree renders VS → BC → OC. Each level is collapsible. OC nodes show child
count. Clicking an OC navigates to `/oc/:id`.

Color-coded badges: VS=cyan, BC=violet, OC=emerald — small filled circles,
not text labels.

Search input filters the tree in real time — client-side filter on the loaded
tree. Matching nodes stay visible; non-matching nodes collapse.

**Step 5 — OC editor shell**

Wire to the OC detail endpoint from Phase 1.

**Breadcrumb** (top nav): Teaching & Learning > Advising > Student Advising
Delivery — each segment is a clickable link that navigates to that node.

**OC header**:
- external_id chip (JetBrains Mono, muted): `tl-advising-delivery`
- Status badge: `IN REVIEW` / `PENDING REVIEW` / `COMPLETE`
- Title (Inter 700, 28px)
- Segmented review bar: full-width, three segments, widths proportional to
  confirmed/flagged/unreviewed counts from real content_reviews data. Legend
  below: "5 confirmed · 2 flagged · 4 unreviewed"

**Lineage bar**: always visible below the OC header, above the stats strip.
Three color-coded sections:
- Cyan dot + "HEEAR 2.0" label + value (e.g., "Academic Advising & Student Support")
- Violet dot + "Product Team" label + value (e.g., "CRM Advise — Advising Workflows")
- Emerald dot + "EDUCAUSE" label + value (e.g., "Student Success & Advising Services")

If any value is NULL (expected until crosswalk is built): show "—" in the
appropriate color. Never error. Never blank-panel. Never hide the bar.

**Stats strip**: 4 numbers in a row — Business Processes count, Config Items
count, DRC Checkpoints count, Screens & Objects count. All from real API data.
Plus a completeness percentage and small progress bar.

**Tabs**: Description | Notes | Region | Metadata | Children [count] |
DRCs [count] | Config [count] | History

Each tab header gets a state dot: emerald if all content in that tab is
confirmed, rose if any is flagged, gray otherwise. The dot is small (8px),
positioned next to the tab label.

**Step 6 — Content state system**

This is what the CEO looks at first. It must be exactly right.

Every reviewable content block is wrapped in a ContentBlock component:

```
+-- [3px left border, state color] --------------------+
| FIELD_LABEL  [STATE_CHIP]              [hover actions]|
|                                                       |
| Content text...                                       |
|                                                       |
| [if flagged: flag note inline here, rose background] |
+-------------------------------------------------------+
```

State colors:
- Unreviewed: `#6b7280` border, `bg-gray-700` chip with "Unreviewed" text
- Confirmed: `#10b981` border, `bg-emerald-900` chip with "Confirmed" text
- Flagged: `#f43f5e` border, `bg-rose-900` chip with "Flagged" text

On hover: two action buttons appear in the top-right corner of the block:
- "Confirm" → fires `PUT /api/review/state` with state='confirmed'
- "Flag" → opens an inline textarea for the correction note, then fires
  `PUT /api/review/flag` with the note text

If already confirmed: hover shows "Unmark" → fires state back to 'unreviewed'.
If already flagged: hover shows "Resolve" → fires `DELETE /api/review/flag`.

Flag note display (when state='flagged'):
```
+-- [rose] --------------------------------------------+
| > Dr. Rodriguez: "DegreeWorks integration is no      |
|   longer required before go-live -- we run a parallel |
|   manual audit process during the first term."       |
|                                [Resolve]             |
+-------------------------------------------------------+
```

Not in a modal. Not in a sidebar. Inline. Below the content. Always visible
when flagged.

Optimistic UI: update state locally on action, roll back on API error, show
a brief error toast.

The Description tab renders these ContentBlocks for: description, notes,
workflow_steps (when on the Business Processes tab).

**Step 7 — Business Processes tab**

List of BPs under this OC. Source from Phase 1 BP detail endpoint.

Each row:
- 3px left border in state color (computed from content_reviews for that BP)
- BP external_id (JetBrains Mono, muted): `BP-001`
- BP title (Inter medium)
- group_label badge (gray pill) if set — this is the former BPG name
- CI count chip and DRC count chip (JetBrains Mono, small)
- State dot (8px circle, state color)

Clicking a row expands it inline to show the BP description and workflow_steps
as read-only ContentBlocks with their state borders and chips.
State dots on the row update to reflect the expanded view's state.

Do not build:
- Inline editing of any content field (Phase 3)
- Import wizard (Phase 4)
- Export (Phase 4)
- Quality dashboard (Phase 5)
- Region, Metadata, History tab content (Phase 3)

Phase 2 = read + review. Phase 3 = edit.

When the app is running with real seeded data: report to ux-visionary.
Do not self-approve. Do not show to CEO before ux-visionary signs off.

---

### test-engineer

Two parallel jobs:

**Job 1: Review service and repository tests**

Files: `apps/api/src/services/review.service.test.ts` and
`apps/api/src/repositories/review.repository.test.ts`

Critical cases to cover:
- Confirm an unreviewed field: state transitions correctly, audit log written
- Flag a field with a note: state='flagged', flag_note saved, audit log written
- Attempt to flag without a note: must return 400 — flag_note is required
- Resolve a flag: state='unreviewed', flag_note cleared, audit log written
- Upsert semantics: confirming the same (entity_type, entity_id, field_name)
  twice creates one row, not two
- Queue grouping: seed a known distribution across OCs — verify that flagged,
  in_progress, not_started, and complete groups each contain the right OCs
- Queue progress_pct: verify the percentage calculation is correct for a known
  confirmed/total distribution
- last_touched: verify it reflects the most recent reviewed_at for the OC

**Job 2: Integration tests via Supertest**

File: `apps/api/src/routes/review.integration.test.ts`

Round-trip test for each of the four endpoints against the real test database.
Verify HTTP status codes, response shapes, and database side effects.

Report: test count, pass rate, any gaps.

---

### ux-visionary

Standby until frontend-architect reports the app is running with real data.

Then: open the running app at `localhost:5173` in a browser. Open
`docs/mockups/oc-editor-v2.html` side by side in a second window.

Walk through the mockup systematically. Every panel. Every state.
Your job is to find drift, not to redesign. "This chip is too wide" is valid.
"The colors feel off" is not.

Do not sign off until all of the following are confirmed:

- [ ] Queue mode: all four groups render with correct colors and section headers
- [ ] Queue items: breadcrumb, progress bar, flag badge, Continue button all present and correct
- [ ] OC editor loads for a real seeded OC — no placeholder data
- [ ] Lineage bar: visible, three labels, placeholder dashes where values are NULL
- [ ] Segmented review bar: proportional widths, correct colors, count legend below
- [ ] Description tab: ContentBlocks render with correct border colors per state
- [ ] At least one confirmed block: emerald border, Confirmed chip
- [ ] At least one flagged block: rose border, Flagged chip, flag note inline below
- [ ] At least one unreviewed block: gray border, Unreviewed chip
- [ ] Hover actions: appear on hover, disappear on mouse-out, fire correct API calls
- [ ] After confirming: border transitions to emerald, chip updates, review bar updates
- [ ] After flagging with a note: flag note appears inline immediately
- [ ] After resolving: block returns to unreviewed state, flag note disappears
- [ ] Tab state dots: correct state, update after actions without page reload
- [ ] BP children tab: rows render with state borders, CI/DRC counts, state dots
- [ ] Dark theme: no white flash, no incorrect backgrounds anywhere in the app
- [ ] Fonts: Inter rendered for labels/content, JetBrains Mono for IDs/counts

Any drift from the mockup: document it as a numbered list with pixel-specific
descriptions and send to frontend-architect for correction before sign-off.

When all checkboxes are confirmed: report to chief architect.

---

### devex-engineer

Three jobs. Exactly three.

1. Run `make lint-podman` after every batch of new files is committed by any
   agent. If it fails: stop work, report the violation, fix it before continuing.
   A single prohibited reference in the wrong context blocks the merge.

2. Update `README.md` — these two additions only:
   - A section documenting the `content_reviews` table: purpose, columns,
     the three-state machine, the reviewable entity types and field names
   - A section documenting the four review endpoints: method, path, request
     body, response shape, what it does

3. After Phase 2 is merged and ux-visionary has signed off: run the full
   verification suite and report results:
   - `make lint-podman` → clean
   - `npm run build` → zero TypeScript errors
   - `npm test` → all tests passing
   - `make dev` → app loads, Dr. Janet Rodriguez in queue mode, real OC data visible

Do not touch application code. Do not create new files — update the existing
README. Do not interpret this as an opportunity to reorganize, expand scope,
or improve other documentation.

---

## What the CEO Will Look at — In Order

1. **The content state system.** Does the content block look exactly like the
   mockup — border, chip, hover actions, flag note inline? Does it actually
   work against real data — confirming changes the border, flagging shows the
   note, resolving returns it to unreviewed? If this is not perfect, nothing
   else matters.

2. **The lineage bar.** Three labels, always visible, placeholder dashes for
   the NULL fields. He already knows the crosswalk hasn't been built. He just
   needs to see the bar is there and correct in form.

3. **The queue navigator.** Does it show real OCs from real seeded data, grouped
   correctly? Does clicking an item navigate to that OC's editor? Does the
   "Continue" button appear on the right item?

Phase 2 is not ready for CEO review until all three of these pass ux-visionary's
sign-off against real seeded data.

---

## The Longer Arc — Build With This In Mind

The team building Phase 2 is building the foundation for something that extends
well beyond Phase 2.

Phase 3 will make this editor writable — functional consultants editing
descriptions, adding gotchas, updating workflow steps. Phase 4 will add import
(ingesting new GPT-generated content into the model) and export (generating the
Excel workbooks that the Active Playbook seeds from). Phase 5 will add quality
dashboards — coverage scores, region gaps, the ability to see at a glance which
value streams are complete and which are thin.

And beyond the current scope: this model, once validated, versioned, and
machine-readable, becomes the training substrate for AI that can reason about
ERP implementations in higher education. The next generation of functional
consultants will not carry this knowledge in their heads. They will ask an AI
that was trained on a model this tool made possible.

Build the Phase 2 foundation as if you understand what it's the foundation for.
Every well-typed interface, every clean service boundary, every migration that
runs forward-only and idempotent, every audit log entry — these are not
discipline for discipline's sake. They are the conditions under which this
model can eventually be trusted at the scale of 3,000 institutions and 21
million students.

Do not take shortcuts. The field will see them.
