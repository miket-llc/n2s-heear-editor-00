import { describe, it, expect, beforeAll, afterAll } from "vitest";
import postgres from "postgres";
import { getEntityById, updateEntity, resetConfirmedReviews } from "./content.repository.js";
import { upsertReviewState } from "./review.repository.js";

let testBpId: string;
let originalDescription: string | null;
let testSql: ReturnType<typeof postgres>;

const REVIEWER_ID = "00000000-0000-0000-0000-000000000001";

beforeAll(async () => {
  const dbUrl = process.env["DATABASE_URL"] ?? "postgresql://heear:heear@localhost:5432/heear_editor";
  testSql = postgres(dbUrl);

  const bps = await testSql`
    SELECT id, description FROM business_processes WHERE deleted_at IS NULL
    ORDER BY id OFFSET 5 LIMIT 1
  `;
  const row = bps[0];
  if (!row) throw new Error("No BPs — run make seed");
  testBpId = row.id as string;
  originalDescription = row.description as string | null;
});

afterAll(async () => {
  // Restore original description
  await testSql`
    UPDATE business_processes
    SET description = ${originalDescription}, updated_at = now()
    WHERE id = ${testBpId}
  `;
  // Reset review state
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

describe("content.repository", () => {
  it("getEntityById returns a BP by id", async () => {
    const entity = await getEntityById("business_process", testBpId);
    if (!entity) throw new Error("expected BP entity");
    expect(entity.id).toBe(testBpId);
  });

  it("getEntityById returns null for unknown type", async () => {
    const entity = await getEntityById("unknown_type", testBpId);
    expect(entity).toBeNull();
  });

  it("updateEntity updates a BP description", async () => {
    const updated = await updateEntity("business_process", testBpId, {
      description: "Updated by test",
    });
    if (!updated) throw new Error("expected updated BP");
    expect(updated.description).toBe("Updated by test");
  });

  it("updateEntity ignores fields not in the allow-list", async () => {
    const updated = await updateEntity("business_process", testBpId, {
      description: "Valid update",
      title: "Should be ignored for BP",
    });
    if (!updated) throw new Error("expected updated BP");
    expect(updated.description).toBe("Valid update");
  });

  it("updateEntity returns null when no valid fields provided", async () => {
    const updated = await updateEntity("business_process", testBpId, {
      title: "Not allowed for BP",
    });
    expect(updated).toBeNull();
  });

  it("resetConfirmedReviews resets confirmed fields to unreviewed", async () => {
    // First confirm the field
    await upsertReviewState({
      entityType: "business_process",
      entityId: testBpId,
      fieldName: "description",
      state: "confirmed",
      reviewerId: REVIEWER_ID,
    });

    const resetFields = await resetConfirmedReviews(
      "business_process",
      testBpId,
      ["description"],
    );

    expect(resetFields).toContain("description");

    // Verify it's now unreviewed
    const rows = await testSql`
      SELECT state FROM content_reviews
      WHERE entity_type = 'business_process'
        AND entity_id = ${testBpId}
        AND field_name = 'description'
    `;
    const row = rows[0];
    if (!row) throw new Error("expected content_review row");
    expect(row.state).toBe("unreviewed");
  });

  it("resetConfirmedReviews skips flagged fields", async () => {
    // Flag the field
    await upsertReviewState({
      entityType: "business_process",
      entityId: testBpId,
      fieldName: "description",
      state: "flagged",
      reviewerId: REVIEWER_ID,
      flagNote: "Test flag",
    });

    const resetFields = await resetConfirmedReviews(
      "business_process",
      testBpId,
      ["description"],
    );

    expect(resetFields).not.toContain("description");

    // Verify it's still flagged
    const rows = await testSql`
      SELECT state, flag_note FROM content_reviews
      WHERE entity_type = 'business_process'
        AND entity_id = ${testBpId}
        AND field_name = 'description'
    `;
    const row = rows[0];
    if (!row) throw new Error("expected content_review row");
    expect(row.state).toBe("flagged");
    expect(row.flag_note).toBe("Test flag");
  });
});
