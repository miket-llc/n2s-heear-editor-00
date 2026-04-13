import { describe, it, expect, beforeAll, afterAll } from "vitest";
import Fastify from "fastify";
import type { FastifyInstance } from "fastify";
import supertest from "supertest";
import postgres from "postgres";
import { registerPlugins } from "../plugins/index.js";
import { registerRoutes } from "./index.js";

let app: FastifyInstance;
let testBpId: string;
let testCiId: string;
let testDrcId: string;
let testOcId: string;
let originals: { bp: Record<string, unknown>; ci: Record<string, unknown>; drc: Record<string, unknown> };
let testSql: ReturnType<typeof postgres>;

beforeAll(async () => {
  const dbUrl = process.env["DATABASE_URL"] ?? "postgresql://heear:heear@localhost:5432/heear_editor";
  testSql = postgres(dbUrl);

  // Get test entities
  const bps = await testSql`
    SELECT bp.id AS bp_id, bp.description, bp.notes, bp.workflow_steps,
           bp.operational_capability_id AS oc_id
    FROM business_processes bp WHERE bp.deleted_at IS NULL
    ORDER BY bp.id OFFSET 3 LIMIT 1
  `;
  const bpRow = bps[0];
  if (!bpRow) throw new Error("seed DB must contain at least 4 business processes");
  testBpId = bpRow.bp_id as string;
  testOcId = bpRow.oc_id as string;

  const cis = await testSql`
    SELECT id, notes, configuration_object FROM configuration_items
    WHERE business_process_id = ${testBpId} AND deleted_at IS NULL LIMIT 1
  `;

  const drcs = await testSql`
    SELECT id, checkpoint_question, remediation_hint FROM delivery_readiness_checkpoints
    WHERE business_process_id = ${testBpId} AND deleted_at IS NULL LIMIT 1
  `;

  const firstCi = cis[0];
  const firstDrc = drcs[0];
  testCiId = firstCi ? (firstCi.id as string) : "";
  testDrcId = firstDrc ? (firstDrc.id as string) : "";

  originals = {
    bp: { description: bpRow.description, notes: bpRow.notes, workflow_steps: bpRow.workflow_steps },
    ci: firstCi ? { notes: firstCi.notes, configuration_object: firstCi.configuration_object } : {},
    drc: firstDrc ? { checkpoint_question: firstDrc.checkpoint_question, remediation_hint: firstDrc.remediation_hint } : {},
  };

  // Reset review states
  await testSql`
    UPDATE content_reviews
    SET state = 'unreviewed', flag_note = NULL, reviewer_id = NULL,
        resolved_at = NULL, resolved_by = NULL
    WHERE entity_type = 'business_process' AND entity_id = ${testBpId}
  `;

  app = Fastify({ logger: false });
  await registerPlugins(app);
  await registerRoutes(app);
  await app.ready();
});

afterAll(async () => {
  // Restore originals
  await testSql`
    UPDATE business_processes
    SET description = ${originals.bp.description as string | null},
        notes = ${originals.bp.notes as string | null},
        workflow_steps = ${originals.bp.workflow_steps as string | null},
        updated_at = now()
    WHERE id = ${testBpId}
  `;
  if (testCiId) {
    await testSql`
      UPDATE configuration_items
      SET notes = ${originals.ci.notes as string | null},
          configuration_object = ${originals.ci.configuration_object as string | null},
          updated_at = now()
      WHERE id = ${testCiId}
    `;
  }
  if (testDrcId) {
    await testSql`
      UPDATE delivery_readiness_checkpoints
      SET checkpoint_question = ${originals.drc.checkpoint_question as string | null},
          remediation_hint = ${originals.drc.remediation_hint as string | null},
          updated_at = now()
      WHERE id = ${testDrcId}
    `;
  }
  await testSql`
    UPDATE content_reviews
    SET state = 'unreviewed', flag_note = NULL, reviewer_id = NULL,
        resolved_at = NULL, resolved_by = NULL
    WHERE entity_type = 'business_process' AND entity_id = ${testBpId}
  `;
  await testSql.end();
  await app.close();
});

describe("content integration tests", () => {
  it("PUT /api/content/business-processes/:id — updates description", async () => {
    const res = await supertest(app.server)
      .put(`/api/content/business-processes/${testBpId}`)
      .send({ description: "Integration test update" })
      .expect(200);

    expect(res.body.entity.description).toBe("Integration test update");
    expect(res.body.reset_fields).toEqual([]);
  });

  it("PUT /api/content/business-processes/:id — resets confirmed field on edit", async () => {
    // First confirm the description
    await supertest(app.server)
      .put("/api/review/state")
      .send({
        entity_type: "business_process",
        entity_id: testBpId,
        field_name: "description",
        state: "confirmed",
      })
      .expect(200);

    // Then edit the content
    const res = await supertest(app.server)
      .put(`/api/content/business-processes/${testBpId}`)
      .send({ description: "Edited after confirm" })
      .expect(200);

    expect(res.body.entity.description).toBe("Edited after confirm");
    expect(res.body.reset_fields).toContain("description");
  });

  it("PUT /api/content/business-processes/:id — preserves flagged state on edit", async () => {
    // Flag the description
    await supertest(app.server)
      .put("/api/review/flag")
      .send({
        entity_type: "business_process",
        entity_id: testBpId,
        field_name: "description",
        flag_note: "Needs work.",
      })
      .expect(200);

    // Edit the content
    const res = await supertest(app.server)
      .put(`/api/content/business-processes/${testBpId}`)
      .send({ description: "Fixed content" })
      .expect(200);

    expect(res.body.entity.description).toBe("Fixed content");
    expect(res.body.reset_fields).not.toContain("description");
  });

  it("PUT /api/content/business-processes/:id — updates workflow_steps", async () => {
    const steps = "Step 1: Initiate\nStep 2: Process\nStep 3: Complete";
    const res = await supertest(app.server)
      .put(`/api/content/business-processes/${testBpId}`)
      .send({ workflow_steps: steps })
      .expect(200);

    expect(res.body.entity.workflow_steps).toBe(steps);
  });

  it("PUT /api/content/business-processes/:id — returns 404 for invalid id", async () => {
    await supertest(app.server)
      .put("/api/content/business-processes/00000000-0000-0000-0000-000000000099")
      .send({ description: "nope" })
      .expect(404);
  });

  it("PUT /api/content/business-processes/:id — returns 400 for invalid body", async () => {
    await supertest(app.server)
      .put(`/api/content/business-processes/${testBpId}`)
      .send({ description: 123 })
      .expect(400);
  });

  if (testCiId) {
    it("PUT /api/content/configuration-items/:id — updates notes", async () => {
      const res = await supertest(app.server)
        .put(`/api/content/configuration-items/${testCiId}`)
        .send({ notes: "CI test notes" })
        .expect(200);

      expect(res.body.entity.notes).toBe("CI test notes");
    });
  }

  if (testDrcId) {
    it("PUT /api/content/delivery-readiness-checkpoints/:id — updates checkpoint_question", async () => {
      const res = await supertest(app.server)
        .put(`/api/content/delivery-readiness-checkpoints/${testDrcId}`)
        .send({ checkpoint_question: "Is the system ready?" })
        .expect(200);

      expect(res.body.entity.checkpoint_question).toBe("Is the system ready?");
    });
  }

  it("PUT /api/content/operational-capabilities/:id — updates title and description", async () => {
    // Get original values first
    const origOc = await testSql`
      SELECT title, description FROM operational_capabilities WHERE id = ${testOcId}
    `;
    const origOcRow = origOc[0];
    if (!origOcRow) throw new Error("expected OC row for testOcId");
    const origTitle = origOcRow.title as string;
    const origDesc = origOcRow.description;

    const res = await supertest(app.server)
      .put(`/api/content/operational-capabilities/${testOcId}`)
      .send({ title: "Updated OC Title", description: "Updated OC desc" })
      .expect(200);

    expect(res.body.entity.title).toBe("Updated OC Title");
    expect(res.body.entity.description).toBe("Updated OC desc");

    // Restore
    await testSql`
      UPDATE operational_capabilities
      SET title = ${origTitle}, description = ${origDesc as string | null}, updated_at = now()
      WHERE id = ${testOcId}
    `;
  });
});
