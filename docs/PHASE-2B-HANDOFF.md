# HEEAR Editor — Agent Handoff: Phase 2B
> Date: 2026-04-09 | Prepared by: PM (Claude) | For: All Agents
> Supersedes: Phase 2 handoff (2026-04-07) for new scope items only. Phase 2 content state work continues in parallel.

---

## Context

Mike has completed a styling overhaul (pending checkin). The functional gaps below are now blocking. These are not nice-to-haves. The editor needs to actually display and manipulate the data that exists in the database, support the full hierarchy with BP as the clear fourth tier, and provide document-level content at every level.

Read this entire document before starting. Dependencies matter.

---

## Gap 1: Business Process as the Clear Fourth Tier

**Problem:** The navigator tree does not make BP visually obvious as the fourth tier. Users should see VS → BC → OC → BP as a clean four-level hierarchy in the tree, with BPs displayed as first-class children of OCs.

**What to do:**

### schema-architect
No schema changes needed. BPs already exist in `heear_business_process_details` (347 rows) with `oc_id` FK. The `business_processes` table (151 rows) represents BPGs with `bpg_id` slugs. These are two different tables. For the navigator:

- The tree should load BPs from `heear_business_process_details` as children of each OC
- The `group_label` field (from the former BPG name) should be used for visual grouping within the OC, not as a tree tier
- Each BP node in the tree should show: title, product badge (Banner/Colleague/Shared), BPMN status indicator

### api-architect
Verify that the hierarchy tree endpoint returns BPs nested under OCs. If the current `/api/hierarchy/tree` only goes to OC depth, extend it:

```
GET /api/hierarchy/tree?depth=bp
```

Response shape per OC node:
```json
{
  "id": "uuid",
  "title": "Application Processing",
  "oc_id": "OC-STU-ADM-001",
  "children_bp": [
    {
      "id": "uuid",
      "title": "Process Undergraduate Application",
      "product": "Banner",
      "group_label": "Application Receipt",
      "bpmn_status": "complete",
      "ci_count": 12,
      "drc_count": 5,
      "story_count": 34
    }
  ]
}
```

Include child entity counts (CIs, DRCs, stories) per BP so the tree can show density indicators.

### lead-dev (frontend-architect)
Implement the four-tier tree. Requirements:

1. **Tree structure:** VS → BC → OC → BP. Each level is expandable/collapsible, lazy-loaded.
2. **BP nodes:** Show title, product badge (small colored chip: blue for Banner, green for Colleague, gray for Shared), BPMN status dot (red/yellow/green).
3. **Grouping within OC:** When multiple BPs share a `group_label`, show a non-clickable group header above them (subtle, italic, smaller text). This is a display-only grouping, not a tree tier.
4. **Selection:** Clicking any node at any level opens the editor panel on the right for that entity.
5. **Breadcrumb:** Always show the full path: `Student Lifecycle > Admissions > Application Processing > Process Undergrad App`

---

## Gap 2: Document Properties at Every Tier

**Problem:** There are no rich-text description/documentation fields visible in the editor at each level. The HEEAR model has rich content but the editor only shows structural metadata. Every tier needs a documentation surface.

**What to do:**

### schema-architect
Add a `node_documents` table for rich content that doesn't already live in a dedicated column:

```sql
CREATE TABLE IF NOT EXISTS node_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  doc_type TEXT NOT NULL
    CHECK (doc_type IN (
      'description', 'notes', 'pro_tips', 'gotchas',
      'risks', 'migration_notes', 'implementation_guidance',
      'testing_guidance', 'archimate_context'
    )),
  content TEXT NOT NULL DEFAULT '',
  content_format TEXT NOT NULL DEFAULT 'markdown'
    CHECK (content_format IN ('markdown', 'html', 'plaintext')),
  last_edited_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (entity_type, entity_id, doc_type)
);

CREATE INDEX idx_node_documents_entity
  ON node_documents(entity_type, entity_id);
```

This gives every entity in the hierarchy a set of typed document slots. Seed with empty rows for all existing VS, BC, OC, and BP entities for the `description` doc_type at minimum.

### api-architect
Two new endpoints:

```
GET  /api/documents/:entityType/:entityId
     → returns all node_documents for that entity

PUT  /api/documents/:entityType/:entityId/:docType
     body: { content: "markdown string", content_format: "markdown" }
     → upserts the document. Writes audit log.
```

### lead-dev
Add a **Documentation tab** to the editor panel at every level. The tab contains:

1. **Description** — TipTap rich text editor (markdown storage, rendered preview). This is the primary content field.
2. **Notes** — Secondary rich text field for implementation notes.
3. **Additional sections** vary by level:

| Level | Document Sections |
|-------|------------------|
| Value Stream | Description, Strategic Context (ArchiMate Motivation/Capability narrative) |
| Business Capability | Description, Notes, Implementation Guidance |
| Operational Capability | Description, Notes, Pro Tips, Gotchas, Risks, Migration Notes, Testing Guidance |
| Business Process | Description, Notes, Workflow Steps (structured), Failure Points, Audit Significance |

At the OC level, the existing SME review content (from `heear_sme_*` tables) should also surface here as read-only panels labeled "SME Validated" with the reviewer name and date.

---

## Gap 3: User Stories Visible in the Editor

**Problem:** 9,006 user stories exist in the database. They need to be visible and navigable from within the editor, not just from a separate `/user-stories` browser page.

### api-architect
Ensure the OC detail endpoint includes story counts and the BP detail endpoint includes the actual stories:

```
GET /api/hierarchy/oc/:ocId/stories
    → paginated list of user stories linked to this OC
    → include: story_id, title, module, persona, application, tier, triage_action

GET /api/hierarchy/bp/:bpId/stories
    → stories linked to this specific BP
```

### lead-dev
1. **On the OC editor panel:** Add a "User Stories" tab showing the count badge and a filterable, paginated table of stories. Columns: Story ID, Title, Module, Persona, Application, Triage Action. Allow filtering by module and triage status.

2. **On the BP editor panel:** Add a "Stories" tab showing stories linked to this BP. Same columns.

3. **Story count badges** should appear on tree nodes for OCs and BPs (small gray badge, e.g., "34 stories").

---

## Gap 4: BPMN Diagram Support

**Problem:** BPs should support BPMN diagrams. OCs should support a composite/cooperation BPMN. Higher levels need ArchiMate-compatible diagrams.

### The ArchiMate-to-BPMN Mapping

This is the standard our diagrams follow. Every tier gets a diagram type consistent with ArchiMate layer conventions:

| Tier | ArchiMate Element | Diagram Type | Format | Notes |
|------|-------------------|-------------|--------|-------|
| Value Stream | Capability (Strategy Layer) | Capability Map | SVG/PNG | Static overview showing all BCs within the VS. ArchiMate Capability Map Viewpoint. |
| Business Capability | Business Function | Function Cooperation Diagram | SVG/PNG | Shows OCs within the BC and their relationships. ArchiMate Business Function Cooperation Viewpoint. |
| Operational Capability | Business Process (umbrella) | Process Cooperation Diagram | SVG/BPMN | Shows how the BPs within this OC cooperate. Can be BPMN Collaboration diagram. |
| Business Process | Business Process (detailed) | BPMN Process Diagram | BPMN 2.0 XML + SVG | Full BPMN 2.0 process with lanes, gateways, tasks, events. This is where detailed process modeling lives. |

### schema-architect
Add diagram storage:

```sql
CREATE TABLE IF NOT EXISTS node_diagrams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  diagram_type TEXT NOT NULL
    CHECK (diagram_type IN (
      'capability_map',
      'function_cooperation',
      'process_cooperation',
      'bpmn_process',
      'custom'
    )),
  title TEXT NOT NULL DEFAULT 'Primary Diagram',
  svg_content TEXT,
  bpmn_xml TEXT,
  source_tool TEXT,
  archimate_viewpoint TEXT,
  sort_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_node_diagrams_entity
  ON node_diagrams(entity_type, entity_id);
```

Key design decisions:
- `svg_content` stores the rendered SVG for display (all diagram types)
- `bpmn_xml` stores BPMN 2.0 XML source (only for `bpmn_process` type)
- Both fields can coexist: SVG for rendering, BPMN XML for future editing
- `archimate_viewpoint` records which ArchiMate viewpoint this diagram represents
- `source_tool` tracks where the diagram was created (Archi, Signavio, Visio, hand-drawn, etc.)

### api-architect

```
GET    /api/diagrams/:entityType/:entityId
       → returns all diagrams for that entity

POST   /api/diagrams/:entityType/:entityId
       body: { diagram_type, title, svg_content?, bpmn_xml?, source_tool?, archimate_viewpoint? }
       → creates a new diagram. Validates diagram_type matches entity level.

PUT    /api/diagrams/:id
       → updates an existing diagram

DELETE /api/diagrams/:id
       → soft delete (or hard delete with audit log)
```

Validation rules:
- Value Streams can only have `capability_map` or `custom`
- Business Capabilities can only have `function_cooperation` or `custom`
- Operational Capabilities can have `process_cooperation` or `custom`
- Business Processes can have `bpmn_process` or `custom`

### lead-dev
Add a **Diagrams tab** to the editor panel at every level:

1. **SVG rendering:** Display `svg_content` inline, full-width, with zoom/pan controls. Use a lightweight SVG viewer (not a full BPMN editor for v1).

2. **Upload:** Allow SVG file upload. Parse and store as `svg_content`. For BPs, also accept `.bpmn` files and extract/store as `bpmn_xml`.

3. **Diagram metadata:** Show `diagram_type`, `archimate_viewpoint`, `source_tool` as read-only labels below the diagram.

4. **Multiple diagrams:** An entity can have multiple diagrams (e.g., an OC might have both a process cooperation diagram and a custom context diagram). Show as a horizontal tab strip within the Diagrams tab.

5. **Empty state:** When no diagram exists, show the expected diagram type for that level with an upload prompt: "This Operational Capability expects a Process Cooperation Diagram (ArchiMate Business Process Cooperation Viewpoint). Upload an SVG or BPMN file."

6. **BPMN status integration:** For BPs that already have a `bpmn_status` field, show it as a badge on the Diagrams tab. Status progression: Not Started → In Progress → Mapped → Validated.

**Do not build a BPMN editor.** Diagrams are authored in external tools (Archi, Visio, Signavio, draw.io) and uploaded as SVG/BPMN. The editor displays and stores them.

---

## Gap 5: AI Test Case Generation for Business Processes

**Problem:** Given a BP with its CIs, DRCs, workflow steps, and failure points, the system should be able to generate test cases using AI.

### api-architect
New endpoint:

```
POST /api/ai/generate-test-cases
body: {
  bp_id: "uuid",
  scope: "full" | "regression" | "smoke",
  include_ci_validation: true,
  include_drc_verification: true
}

Response: {
  test_cases: [
    {
      id: "TC-001",
      title: "Verify undergraduate application fee assessment",
      preconditions: "Student record exists with PIDM, term activated",
      steps: [
        { step: 1, action: "Navigate to SFAREGS", expected: "Registration form loads" },
        ...
      ],
      expected_result: "Fee assessment completes with correct charges",
      ci_refs: ["CI-STU-001-B-001", "CI-STU-001-B-003"],
      drc_refs: ["DRC-STU-001-001"],
      priority: "P1",
      test_type: "functional"
    }
  ]
}
```

### schema-architect
Add test case storage:

```sql
CREATE TABLE IF NOT EXISTS bp_test_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bp_id UUID NOT NULL REFERENCES heear_business_process_details(id),
  test_case_id TEXT NOT NULL,
  title TEXT NOT NULL,
  preconditions TEXT,
  steps JSONB NOT NULL DEFAULT '[]',
  expected_result TEXT,
  ci_refs JSONB DEFAULT '[]',
  drc_refs JSONB DEFAULT '[]',
  priority TEXT DEFAULT 'P2'
    CHECK (priority IN ('P1', 'P2', 'P3')),
  test_type TEXT DEFAULT 'functional'
    CHECK (test_type IN ('functional', 'regression', 'smoke', 'integration', 'uat')),
  source TEXT DEFAULT 'ai_generated'
    CHECK (source IN ('ai_generated', 'sme_authored', 'imported')),
  review_state TEXT DEFAULT 'unreviewed'
    CHECK (review_state IN ('unreviewed', 'confirmed', 'flagged', 'rejected')),
  generated_by TEXT,
  reviewed_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_bp_test_cases_bp ON bp_test_cases(bp_id);
```

### lead-dev
On the BP editor panel, add a **Test Cases** tab:

1. **Generate button:** "Generate Test Cases" button with scope selector (Full / Regression / Smoke). Calls the AI endpoint, shows a spinner, then renders results.
2. **Test case list:** Each test case as an expandable card showing title, priority badge, test type badge, review state dot.
3. **Expanded view:** Preconditions, numbered steps with action/expected columns, CI/DRC reference links (clickable, navigate to those entities).
4. **Review controls:** Same content state system as other content (unreviewed/confirmed/flagged). SMEs review AI-generated test cases just like they review BP narratives.
5. **Manual add:** Button to add a manually authored test case (same form, source = 'sme_authored').

---

## Execution Sequence

```
schema-architect:
  1. node_documents table + seed
  2. node_diagrams table
  3. bp_test_cases table
  → report to chief-architect when all three are applied

api-architect (can start items 1-2 in parallel with schema work):
  1. Verify/extend hierarchy tree to include BPs with counts
  2. Documents CRUD endpoints
  3. Diagrams CRUD endpoints (after schema)
  4. Stories endpoints for OC and BP
  5. AI test case generation endpoint (after schema)
  → report to chief-architect when all five are live

lead-dev (starts after schema + API are verified):
  1. Four-tier tree with BP nodes, grouping, badges
  2. Documentation tab at every level
  3. User Stories tab on OC and BP panels
  4. Diagrams tab at every level with SVG viewer + upload
  5. Test Cases tab on BP panel with generate + review
  → internal review, then ux-visionary QA

test-engineer (parallel with lead-dev):
  1. Tests for documents CRUD
  2. Tests for diagrams CRUD
  3. Tests for test case generation + storage
  4. Tests for hierarchy tree with BP depth

ux-visionary:
  → QA all new surfaces against design language (Navy, cyan, Inter, JetBrains Mono)
  → Verify information density: no truncation, no hidden data
  → Verify diagram viewer UX: zoom, pan, responsive sizing
```

---

## Decisions That Are Locked

| Decision | What it is |
|----------|-----------|
| ArchiMate alignment | Diagram types per tier follow the ArchiMate mapping above. Not negotiable. |
| No BPMN editor | Diagrams are authored externally and uploaded. We render SVGs, store BPMN XML. |
| Content state on test cases | AI-generated test cases go through the same unreviewed/confirmed/flagged flow as all other content. |
| BPG is dead | `group_label` on BP is display-only. Not a tree tier. Not a navigation level. |
| User stories visible in editor | Not just on a separate page. Stories appear on OC and BP editor panels. |
| Document properties at every level | Rich text (TipTap/markdown) documentation is a first-class concern, not an afterthought. |
