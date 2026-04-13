import { describe, it, expect, beforeAll, afterAll } from "vitest";
import postgres from "postgres";
import { updateContent } from "./content.service.js";
import { upsertReviewState } from "../repositories/review.repository.js";

let testBpId: string;
let originalDescription: string | null;
let testSql: ReturnType<typeof postgres>;

const REVIEWER_ID = "00000000-0000-0000-0000-000000000001";

beforeAll(async () => {
  const dbUrl = process.env["DATABASE_URL"] ?? "postgresql://heear:heear@localhost:5432/heear_editor";
  testSql = postgres(dbUrl);

  const bps = await testSql`
    SELECT id, description FROM business_processes WHERE deleted_at IS NULL
    ORDER BY id OFFSET 2 LIMIT 1
  `;
  const row = bps[0];
  if (!row) throw new Error("No BPs — run make seed");
  testBpId = row.id as string;
  originalDescription = row.description as string | null;
});

afterAll(async () => {
  await testSql`
    UPDATE business_processes
    SET description = ${originalDescription}, updated_at = now()
    WHERE id = ${testBpId}
  `;
  await testSql`
    UPDATE content_reviews
    SET state = 'unreviewed', flag_note = NULL, reviewer_id = NULL,
        resolved_at = NULL, resolved_by = NULL
    WHERE entity_type = 'business_process'
      AND entity_id = ${testBpId}
  `;
  await testSql.end();
});

describe("content.service", () => {
  it("updates a BP description and writes audit log", async () => {
    const result = await updateContent({
      entityType: "business_process",
      entityId: testBpId,
      fields: { description: "Service test update" },
      userId: REVIEWER_ID,
    });

    if (!result) throw new Error("expected update result");
    expect(result.entity.description).toBe("Service test update");

    // Verify audit log
    const logs = await testSql`
      SELECT * FROM audit_log
      WHERE entity_type = 'business_process' AND entity_id = ${testBpId}
        AND operation = 'UPDATE'
      ORDER BY created_at DESC LIMIT 1
    `;
    const logRow = logs[0];
    if (!logRow) throw new Error("expected audit log row");
    expect((logRow.new_values as Record<string, unknown>).description).toBe("Service test update");
  });

  it("resets confirmed review to unreviewed when content is edited", async () => {
    // Confirm the description field
    await upsertReviewState({
      entityType: "business_process",
      entityId: testBpId,
      fieldName: "description",
      state: "confirmed",
      reviewerId: REVIEWER_ID,
    });

    // Edit the content
    const result = await updateContent({
      entityType: "business_process",
      entityId: testBpId,
      fields: { description: "Edited after confirm" },
      userId: REVIEWER_ID,
    });

    if (!result) throw new Error("expected update result");
    expect(result.resetFields).toContain("description");

    // Verify review state was reset
    const reviews = await testSql`
      SELECT state FROM content_reviews
      WHERE entity_type = 'business_process'
        AND entity_id = ${testBpId}
        AND field_name = 'description'
    `;
    const reviewRow = reviews[0];
    if (!reviewRow) throw new Error("expected content_review row");
    expect(reviewRow.state).toBe("unreviewed");

    // Verify audit log for state reset
    const logs = await testSql`
      SELECT * FROM audit_log
      WHERE entity_type = 'content_review' AND entity_id = ${testBpId}
      ORDER BY created_at DESC LIMIT 1
    `;
    const logRow = logs[0];
    if (!logRow) throw new Error("expected audit log row");
    expect((logRow.new_values as Record<string, unknown>).reason).toBe("content_edited");
  });

  it("preserves flagged state when content is edited", async () => {
    // Flag the field
    await upsertReviewState({
      entityType: "business_process",
      entityId: testBpId,
      fieldName: "description",
      state: "flagged",
      reviewerId: REVIEWER_ID,
      flagNote: "Needs correction.",
    });

    // Edit the content
    const result = await updateContent({
      entityType: "business_process",
      entityId: testBpId,
      fields: { description: "Fixed after flag" },
      userId: REVIEWER_ID,
    });

    if (!result) throw new Error("expected update result");
    expect(result.resetFields).not.toContain("description");

    // Verify flag is preserved
    const reviews = await testSql`
      SELECT state, flag_note FROM content_reviews
      WHERE entity_type = 'business_process'
        AND entity_id = ${testBpId}
        AND field_name = 'description'
    `;
    const reviewRow = reviews[0];
    if (!reviewRow) throw new Error("expected content_review row");
    expect(reviewRow.state).toBe("flagged");
    expect(reviewRow.flag_note).toBe("Needs correction.");
  });

  it("returns null for unknown entity type", async () => {
    const result = await updateContent({
      entityType: "unknown",
      entityId: testBpId,
      fields: { description: "test" },
      userId: REVIEWER_ID,
    });
    expect(result).toBeNull();
  });
});
