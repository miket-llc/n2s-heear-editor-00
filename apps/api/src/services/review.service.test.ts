import { describe, it, expect, beforeAll, afterAll } from "vitest";
import postgres from "postgres";
import { setReviewState, flagContent, resolveFlag } from "./review.service.js";

let testBpId: string;
let testSql: ReturnType<typeof postgres>;

const REVIEWER_ID = "00000000-0000-0000-0000-000000000001";

beforeAll(async () => {
  const dbUrl = process.env["DATABASE_URL"] ?? "postgresql://heear:heear@localhost:5432/heear_editor";
  testSql = postgres(dbUrl);

  const bps = await testSql`
    SELECT id FROM business_processes WHERE deleted_at IS NULL LIMIT 1
  `;
  const row = bps[0];
  if (!row) throw new Error("No BPs — run make seed");
  testBpId = row.id as string;

  // Reset to clean state
  await testSql`
    UPDATE content_reviews
    SET state = 'unreviewed', flag_note = NULL, reviewer_id = NULL,
        resolved_at = NULL, resolved_by = NULL
    WHERE entity_type = 'business_process'
      AND entity_id = ${testBpId}
  `;
});

afterAll(async () => {
  await testSql`
    UPDATE content_reviews
    SET state = 'unreviewed', flag_note = NULL, reviewer_id = NULL,
        resolved_at = NULL, resolved_by = NULL
    WHERE entity_type = 'business_process'
      AND entity_id = ${testBpId}
  `;
  await testSql.end();
});

describe("review.service", () => {
  it("setReviewState confirms a field and writes audit log", async () => {
    const review = await setReviewState({
      entityType: "business_process",
      entityId: testBpId,
      fieldName: "description",
      state: "confirmed",
      reviewerId: REVIEWER_ID,
      role: "admin",
    });

    expect(review.state).toBe("confirmed");

    // Verify audit log was written
    const logs = await testSql`
      SELECT * FROM audit_log
      WHERE entity_type = 'content_review' AND entity_id = ${review.id}
      ORDER BY created_at DESC LIMIT 1
    `;
    const log = logs[0];
    if (!log) throw new Error("expected audit log row");
    expect(log.operation).toBe("UPDATE");
    expect((log.new_values as Record<string, unknown>).state).toBe("confirmed");
  });

  it("flagContent sets state to flagged with note and writes audit log", async () => {
    const review = await flagContent({
      entityType: "business_process",
      entityId: testBpId,
      fieldName: "description",
      flagNote: "Process description is outdated.",
      reviewerId: REVIEWER_ID,
      role: "admin",
    });

    expect(review.state).toBe("flagged");
    expect(review.flag_note).toBe("Process description is outdated.");

    const logs = await testSql`
      SELECT * FROM audit_log
      WHERE entity_type = 'content_review' AND entity_id = ${review.id}
      ORDER BY created_at DESC LIMIT 1
    `;
    const log = logs[0];
    if (!log) throw new Error("expected audit log row");
    expect((log.new_values as Record<string, unknown>).state).toBe("flagged");
    expect((log.new_values as Record<string, unknown>).flag_note).toBe("Process description is outdated.");
  });

  it("resolveFlag clears flag and writes audit log", async () => {
    // Ensure flagged
    await flagContent({
      entityType: "business_process",
      entityId: testBpId,
      fieldName: "description",
      flagNote: "Wrong info.",
      reviewerId: REVIEWER_ID,
      role: "admin",
    });

    const review = await resolveFlag({
      entityType: "business_process",
      entityId: testBpId,
      fieldName: "description",
      reviewerId: REVIEWER_ID,
      role: "admin",
    });

    if (!review) throw new Error("expected resolved review");
    expect(review.state).toBe("unreviewed");
    expect(review.flag_note).toBeNull();

    const logs = await testSql`
      SELECT * FROM audit_log
      WHERE entity_type = 'content_review' AND entity_id = ${review.id}
      ORDER BY created_at DESC LIMIT 1
    `;
    const log = logs[0];
    if (!log) throw new Error("expected audit log row");
    expect((log.new_values as Record<string, unknown>).state).toBe("unreviewed");
  });
});
