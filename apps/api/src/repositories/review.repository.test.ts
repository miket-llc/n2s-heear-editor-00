import { describe, it, expect, beforeAll, afterAll } from "vitest";
import postgres from "postgres";
import {
  upsertReviewState,
  clearFlag,
  getReviewsByEntity,
  getReviewSummary,
  getReviewQueue,
} from "./review.repository.js";

// These tests run against the real dev database.
// Prerequisite: `make setup` has been run (DB is up, migrated, seeded).

let testBpId: string;
let testOcId: string;
let testSql: ReturnType<typeof postgres>;

beforeAll(async () => {
  const dbUrl = process.env["DATABASE_URL"] ?? "postgresql://heear:heear@localhost:5432/heear_editor";
  testSql = postgres(dbUrl);

  // Get a real BP and its parent OC for testing
  const bps = await testSql`
    SELECT bp.id AS bp_id, bp.operational_capability_id AS oc_id
    FROM business_processes bp
    WHERE bp.deleted_at IS NULL
    LIMIT 1
  `;
  const row = bps[0];
  if (!row) throw new Error("No business processes found — run make seed first");
  testBpId = row.bp_id as string;
  testOcId = row.oc_id as string;

  // Reset test field to unreviewed state
  await testSql`
    UPDATE content_reviews
    SET state = 'unreviewed', flag_note = NULL, reviewer_id = NULL,
        resolved_at = NULL, resolved_by = NULL
    WHERE entity_type = 'business_process'
      AND entity_id = ${testBpId}
      AND field_name = 'description'
  `;
});

afterAll(async () => {
  // Clean up: reset to unreviewed
  await testSql`
    UPDATE content_reviews
    SET state = 'unreviewed', flag_note = NULL, reviewer_id = NULL,
        resolved_at = NULL, resolved_by = NULL
    WHERE entity_type = 'business_process'
      AND entity_id = ${testBpId}
      AND field_name = 'description'
  `;
  await testSql.end();
});

const REVIEWER_ID = "00000000-0000-0000-0000-000000000001";

describe("review.repository", () => {
  it("confirms an unreviewed field", async () => {
    const review = await upsertReviewState({
      entityType: "business_process",
      entityId: testBpId,
      fieldName: "description",
      state: "confirmed",
      reviewerId: REVIEWER_ID,
    });

    expect(review.state).toBe("confirmed");
    expect(review.reviewer_id).toBe(REVIEWER_ID);
    expect(review.flag_note).toBeNull();
  });

  it("upsert semantics: confirming same field twice creates one row", async () => {
    await upsertReviewState({
      entityType: "business_process",
      entityId: testBpId,
      fieldName: "description",
      state: "confirmed",
      reviewerId: REVIEWER_ID,
    });

    const reviews = await getReviewsByEntity("business_process", testBpId);
    const descReviews = reviews.filter((r) => r.field_name === "description");
    expect(descReviews).toHaveLength(1);
  });

  it("flags a field with a note", async () => {
    const review = await upsertReviewState({
      entityType: "business_process",
      entityId: testBpId,
      fieldName: "description",
      state: "flagged",
      reviewerId: REVIEWER_ID,
      flagNote: "This description needs updating.",
    });

    expect(review.state).toBe("flagged");
    expect(review.flag_note).toBe("This description needs updating.");
  });

  it("resolves a flag — state returns to unreviewed, flag_note cleared", async () => {
    // Ensure flagged first
    await upsertReviewState({
      entityType: "business_process",
      entityId: testBpId,
      fieldName: "description",
      state: "flagged",
      reviewerId: REVIEWER_ID,
      flagNote: "Needs correction.",
    });

    const review = await clearFlag({
      entityType: "business_process",
      entityId: testBpId,
      fieldName: "description",
      reviewerId: REVIEWER_ID,
    });

    if (!review) throw new Error("expected resolved review");
    expect(review.state).toBe("unreviewed");
    expect(review.flag_note).toBeNull();
    expect(review.resolved_at).not.toBeNull();
    expect(review.resolved_by).toBe(REVIEWER_ID);
  });

  it("getReviewSummary returns correct counts for an OC", async () => {
    const summary = await getReviewSummary(testOcId);
    expect(summary.total).toBeGreaterThan(0);
    expect(summary.confirmed + summary.flagged + summary.unreviewed).toBe(summary.total);
  });

  it("getReviewQueue returns grouped OCs for a user", async () => {
    const queue = await getReviewQueue(REVIEWER_ID);

    expect(queue).toHaveProperty("flagged");
    expect(queue).toHaveProperty("in_progress");
    expect(queue).toHaveProperty("not_started");
    expect(queue).toHaveProperty("complete");

    const allOcs = [
      ...queue.flagged,
      ...queue.in_progress,
      ...queue.not_started,
      ...queue.complete,
    ];
    expect(allOcs.length).toBeGreaterThan(0);

    // Each OC has the expected shape
    for (const oc of allOcs) {
      expect(oc).toHaveProperty("id");
      expect(oc).toHaveProperty("title");
      expect(oc).toHaveProperty("breadcrumb");
      expect(oc.breadcrumb).toHaveProperty("vs");
      expect(oc.breadcrumb).toHaveProperty("bc");
      expect(typeof oc.progress_pct).toBe("number");
      expect(oc.progress_pct).toBeGreaterThanOrEqual(0);
      expect(oc.progress_pct).toBeLessThanOrEqual(100);
    }
  });
});
