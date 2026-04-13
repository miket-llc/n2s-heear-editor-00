import { describe, it, expect } from "vitest";
import {
  buildReviewableFields,
  nextReviewableField,
  reviewProgress,
} from "./use-reviewable-fields";
import type {
  OcDetail,
  CiWithReviews,
  DrcWithReviews,
  ContentReview,
} from "./hooks";

/**
 * R-05 — Pure selector tests for the Review Workspace field cursor.
 * Exercises traversal order, skip-confirmed filtering, direction wrap,
 * and progress counting. No rendering — keeps the cursor contract
 * pinned independent of the workspace shell.
 */

function review(
  entityId: string,
  field: string,
  state: "unreviewed" | "confirmed" | "flagged" = "unreviewed",
): ContentReview {
  return {
    id: `${entityId}-${field}`,
    entity_type: "business_process",
    entity_id: entityId,
    field_name: field,
    state,
    reviewer_id: null,
    flag_note: null,
    created_at: "2026-04-01T00:00:00.000Z",
    updated_at: "2026-04-01T00:00:00.000Z",
  };
}

const OC: OcDetail = {
  id: "oc-1",
  external_id: "OC01",
  title: "Sample OC",
  description: "OC description",
  heear_v2_name: null,
  product_team_name: null,
  educause_name: null,
  business_capability_id: "bc-1",
  bc_title: "BC 1",
  bc_id: "bc-1",
  vs_title: "VS 1",
  vs_id: "vs-1",
  child_counts: {
    business_processes: 2,
    configuration_items: 1,
    delivery_readiness_checkpoints: 1,
    screens_objects: 0,
    integration_points: 0,
  },
  review_summary: { confirmed: 0, flagged: 0, unreviewed: 0, total: 0 },
  business_processes: [
    {
      id: "bp-1",
      external_id: "BP01",
      title: "First BP",
      description: "desc 1",
      notes: "notes 1",
      workflow_steps: "step 1",
      group_label: null,
      display_order: 1,
      ci_count: 1,
      drc_count: 1,
      so_count: 0,
      ip_count: 0,
      reviews: [
        review("bp-1", "description", "unreviewed"),
        review("bp-1", "workflow_steps", "confirmed"),
        review("bp-1", "notes", "unreviewed"),
      ],
    },
    {
      id: "bp-2",
      external_id: "BP02",
      title: "Second BP",
      // No description → should NOT appear in field list
      description: null,
      notes: "notes 2",
      workflow_steps: null,
      group_label: null,
      display_order: 2,
      ci_count: 0,
      drc_count: 0,
      so_count: 0,
      ip_count: 0,
      reviews: [review("bp-2", "notes", "unreviewed")],
    },
  ],
};

const CIS: CiWithReviews[] = [
  {
    id: "ci-1",
    external_id: "CI01",
    title: "Account setup",
    configuration_object: "config blob",
    notes: "ci notes",
    display_order: 1,
    business_process_id: "bp-1",
    bp_title: "First BP",
    product_labels: ["Banner"],
    reviews: [
      {
        id: "ci-1-config",
        entity_type: "configuration_item",
        entity_id: "ci-1",
        field_name: "configuration_object",
        state: "unreviewed",
        reviewer_id: null,
        flag_note: null,
        created_at: "2026-04-01T00:00:00.000Z",
        updated_at: "2026-04-01T00:00:00.000Z",
      },
    ],
  },
];

const DRCS: DrcWithReviews[] = [
  {
    id: "drc-1",
    external_id: "DRC01",
    title: "Data ready",
    checkpoint_question: "Is data clean?",
    remediation_hint: "Run validation",
    display_order: 1,
    business_process_id: "bp-1",
    bp_title: "First BP",
    reviews: [
      {
        id: "drc-1-q",
        entity_type: "delivery_readiness_checkpoint",
        entity_id: "drc-1",
        field_name: "checkpoint_question",
        state: "flagged",
        reviewer_id: null,
        flag_note: "needs rework",
        created_at: "2026-04-01T00:00:00.000Z",
        updated_at: "2026-04-01T00:00:00.000Z",
      },
    ],
  },
];

describe("buildReviewableFields", () => {
  it("traverses BPs in display_order with BP → CI → DRC per BP", () => {
    const fields = buildReviewableFields(OC, CIS, DRCS);
    const seq = fields.map(
      (f) => `${f.entity_type}:${f.entity_id}:${f.field_name}`,
    );
    // Expected visual reading order:
    //   bp-1 description → workflow_steps → notes
    //   ci-1 configuration_object → notes
    //   drc-1 checkpoint_question → remediation_hint
    //   bp-2 notes  (bp-2 has no description / workflow_steps)
    expect(seq).toEqual([
      "business_process:bp-1:description",
      "business_process:bp-1:workflow_steps",
      "business_process:bp-1:notes",
      "configuration_item:ci-1:configuration_object",
      "configuration_item:ci-1:notes",
      "delivery_readiness_checkpoint:drc-1:checkpoint_question",
      "delivery_readiness_checkpoint:drc-1:remediation_hint",
      "business_process:bp-2:notes",
    ]);
  });

  it("omits fields whose entity has null content", () => {
    const fields = buildReviewableFields(OC, CIS, DRCS);
    // bp-2 has null description and null workflow_steps
    expect(
      fields.find(
        (f) => f.entity_id === "bp-2" && f.field_name === "description",
      ),
    ).toBeUndefined();
    expect(
      fields.find(
        (f) => f.entity_id === "bp-2" && f.field_name === "workflow_steps",
      ),
    ).toBeUndefined();
  });

  it("hydrates state from the joined reviews array", () => {
    const fields = buildReviewableFields(OC, CIS, DRCS);
    const workflowStepsField = fields.find(
      (f) => f.entity_id === "bp-1" && f.field_name === "workflow_steps",
    );
    const drcQuestionField = fields.find(
      (f) =>
        f.entity_id === "drc-1" && f.field_name === "checkpoint_question",
    );
    expect(workflowStepsField?.state).toBe("confirmed");
    expect(drcQuestionField?.state).toBe("flagged");
  });

  it("returns an empty list when the OC detail is null", () => {
    expect(buildReviewableFields(null, CIS, DRCS)).toEqual([]);
  });
});

describe("nextReviewableField", () => {
  it("skips confirmed fields by default", () => {
    const fields = buildReviewableFields(OC, CIS, DRCS);
    // Start at bp-1.description, advance → workflow_steps is confirmed,
    // so the cursor must land on bp-1.notes.
    const next = nextReviewableField(
      fields,
      {
        entity_type: "business_process",
        entity_id: "bp-1",
        field_name: "description",
      },
      "next",
    );
    expect(next?.field_name).toBe("notes");
    expect(next?.entity_id).toBe("bp-1");
  });

  it("includes confirmed fields when the shift variant is requested", () => {
    const fields = buildReviewableFields(OC, CIS, DRCS);
    const next = nextReviewableField(
      fields,
      {
        entity_type: "business_process",
        entity_id: "bp-1",
        field_name: "description",
      },
      "next",
      true,
    );
    expect(next?.field_name).toBe("workflow_steps");
  });

  it("walks backwards with direction='prev'", () => {
    const fields = buildReviewableFields(OC, CIS, DRCS);
    const prev = nextReviewableField(
      fields,
      {
        entity_type: "business_process",
        entity_id: "bp-1",
        field_name: "notes",
      },
      "prev",
    );
    // description is unreviewed so the cursor lands there (workflow_steps
    // is confirmed and skipped).
    expect(prev?.field_name).toBe("description");
  });

  it("auto-seeds to the first unreviewed field when cursor is null", () => {
    const fields = buildReviewableFields(OC, CIS, DRCS);
    const seed = nextReviewableField(fields, null);
    expect(seed?.entity_id).toBe("bp-1");
    expect(seed?.field_name).toBe("description");
  });

  it("wraps around at the end of the list", () => {
    const fields = buildReviewableFields(OC, CIS, DRCS);
    // Start at the last unreviewed field and advance — should wrap to
    // the first unreviewed field in the list.
    const last = fields[fields.length - 1];
    if (!last) throw new Error("expected fields");
    const wrapped = nextReviewableField(
      fields,
      {
        entity_type: last.entity_type,
        entity_id: last.entity_id,
        field_name: last.field_name,
      },
      "next",
    );
    // First unreviewed is bp-1 description.
    expect(wrapped?.entity_id).toBe("bp-1");
    expect(wrapped?.field_name).toBe("description");
  });

  it("returns null when every field is confirmed and skip is on", () => {
    const firstBp = OC.business_processes[0];
    if (!firstBp) throw new Error("fixture BP missing");
    const allConfirmed: OcDetail = {
      ...OC,
      business_processes: [
        {
          ...firstBp,
          reviews: [
            review("bp-1", "description", "confirmed"),
            review("bp-1", "workflow_steps", "confirmed"),
            review("bp-1", "notes", "confirmed"),
          ],
        },
      ],
    };
    const fields = buildReviewableFields(allConfirmed, [], []);
    expect(nextReviewableField(fields, null)).toBeNull();
  });
});

describe("reviewProgress", () => {
  it("counts each state bucket", () => {
    const fields = buildReviewableFields(OC, CIS, DRCS);
    const progress = reviewProgress(fields);
    expect(progress.total).toBe(8);
    // workflow_steps = confirmed, drc checkpoint = flagged, rest unreviewed
    expect(progress.confirmed).toBe(1);
    expect(progress.flagged).toBe(1);
    expect(progress.unreviewed).toBe(6);
  });
});
