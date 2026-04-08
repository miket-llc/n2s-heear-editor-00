import { describe, it, expect, beforeAll, afterAll } from "vitest";
import postgres from "postgres";
import {
  getBpContext,
  insertGeneratedCis,
  insertGeneratedDrcs,
} from "./ai-generate.repository.js";

let testBpId: string;
let testSql: ReturnType<typeof postgres>;
const createdCiIds: string[] = [];
const createdDrcIds: string[] = [];

beforeAll(async () => {
  const dbUrl =
    process.env["DATABASE_URL"] ??
    "postgresql://heear:heear@localhost:5432/heear_editor";
  testSql = postgres(dbUrl);

  // Find a BP that has at least one CI and one DRC
  const bps = await testSql`
    SELECT bp.id
    FROM business_processes bp
    WHERE bp.deleted_at IS NULL
      AND EXISTS (SELECT 1 FROM configuration_items ci WHERE ci.business_process_id = bp.id AND ci.deleted_at IS NULL)
      AND EXISTS (SELECT 1 FROM delivery_readiness_checkpoints drc WHERE drc.business_process_id = bp.id AND drc.deleted_at IS NULL)
    LIMIT 1
  `;
  const row = bps[0];
  if (!row) throw new Error("No BP with CIs and DRCs — run make seed");
  testBpId = row.id as string;
});

afterAll(async () => {
  // Clean up created test entities
  if (createdCiIds.length > 0) {
    await testSql`DELETE FROM content_reviews WHERE entity_type = 'configuration_item' AND entity_id = ANY(${createdCiIds}::uuid[])`;
    await testSql`DELETE FROM configuration_items WHERE id = ANY(${createdCiIds}::uuid[])`;
  }
  if (createdDrcIds.length > 0) {
    await testSql`DELETE FROM content_reviews WHERE entity_type = 'delivery_readiness_checkpoint' AND entity_id = ANY(${createdDrcIds}::uuid[])`;
    await testSql`DELETE FROM delivery_readiness_checkpoints WHERE id = ANY(${createdDrcIds}::uuid[])`;
  }
  await testSql.end();
});

describe("ai-generate.repository", () => {
  describe("getBpContext", () => {
    it("returns full context for a valid BP", async () => {
      const ctx = await getBpContext(testBpId);
      expect(ctx).not.toBeNull();
      if (!ctx) return;
      expect(ctx.bp.id).toBe(testBpId);
      expect(ctx.bp.title).toBeTruthy();
      expect(ctx.lineage.oc_title).toBeTruthy();
      expect(ctx.lineage.bc_title).toBeTruthy();
      expect(ctx.lineage.vs_title).toBeTruthy();
      expect(ctx.existing_cis.length).toBeGreaterThan(0);
      expect(ctx.existing_drcs.length).toBeGreaterThan(0);
      expect(typeof ctx.max_ci_display_order).toBe("number");
      expect(typeof ctx.max_drc_display_order).toBe("number");
    });

    it("returns null for non-existent BP", async () => {
      const ctx = await getBpContext("00000000-0000-0000-0000-000000000099");
      expect(ctx).toBeNull();
    });
  });

  describe("insertGeneratedCis", () => {
    it("inserts CIs with correct fields and display_order", async () => {
      const results = await insertGeneratedCis([
        {
          businessProcessId: testBpId,
          title: "Test AI CI 1",
          configurationObject: "TESTFORM001",
          notes: "Test notes for CI",
          displayOrder: 9990,
        },
        {
          businessProcessId: testBpId,
          title: "Test AI CI 2",
          configurationObject: null,
          notes: null,
          displayOrder: 9991,
        },
      ]);

      expect(results).toHaveLength(2);
      createdCiIds.push(...results.map((r) => r.id));

      const ci1 = results[0];
      const ci2 = results[1];
      expect(ci1).toBeDefined();
      expect(ci2).toBeDefined();
      if (!ci1 || !ci2) return;

      expect(ci1.title).toBe("Test AI CI 1");
      expect(ci1.configuration_object).toBe("TESTFORM001");
      expect(ci1.notes).toBe("Test notes for CI");
      expect(ci1.display_order).toBe(9990);
      expect(ci2.title).toBe("Test AI CI 2");
      expect(ci2.display_order).toBe(9991);
    });

    it("creates content_reviews for non-null fields", async () => {
      const ciId = createdCiIds[0];
      expect(ciId).toBeDefined();
      if (!ciId) return;

      const reviews1 = await testSql`
        SELECT field_name, state FROM content_reviews
        WHERE entity_type = 'configuration_item' AND entity_id = ${ciId}
        ORDER BY field_name
      `;
      expect(reviews1).toHaveLength(2);
      expect(reviews1.map((r) => r.field_name).sort()).toEqual([
        "configuration_object",
        "notes",
      ]);
      expect(reviews1.every((r) => r.state === "unreviewed")).toBe(true);
    });

    it("skips content_reviews for null fields", async () => {
      const ciId = createdCiIds[1];
      expect(ciId).toBeDefined();
      if (!ciId) return;

      const reviews2 = await testSql`
        SELECT field_name FROM content_reviews
        WHERE entity_type = 'configuration_item' AND entity_id = ${ciId}
      `;
      expect(reviews2).toHaveLength(0);
    });
  });

  describe("insertGeneratedDrcs", () => {
    it("inserts DRCs with correct fields and creates content_reviews", async () => {
      const results = await insertGeneratedDrcs([
        {
          businessProcessId: testBpId,
          title: "Test AI DRC 1",
          checkpointQuestion: "Has the test been run?",
          remediationHint: "Run the test.",
          productScope: "Banner",
          area: "Student",
          displayOrder: 9990,
        },
      ]);

      expect(results).toHaveLength(1);
      createdDrcIds.push(...results.map((r) => r.id));

      const drc = results[0];
      expect(drc).toBeDefined();
      if (!drc) return;

      expect(drc.title).toBe("Test AI DRC 1");
      expect(drc.checkpoint_question).toBe("Has the test been run?");
      expect(drc.remediation_hint).toBe("Run the test.");
      expect(drc.display_order).toBe(9990);

      // Check content_reviews created
      const reviews = await testSql`
        SELECT field_name, state FROM content_reviews
        WHERE entity_type = 'delivery_readiness_checkpoint' AND entity_id = ${drc.id}
        ORDER BY field_name
      `;
      expect(reviews).toHaveLength(2);
      expect(reviews.map((r) => r.field_name).sort()).toEqual([
        "checkpoint_question",
        "remediation_hint",
      ]);
      expect(reviews.every((r) => r.state === "unreviewed")).toBe(true);
    });
  });
});
