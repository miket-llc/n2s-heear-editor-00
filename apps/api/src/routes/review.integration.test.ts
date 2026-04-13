import { describe, it, expect, beforeAll, afterAll } from "vitest";
import Fastify from "fastify";
import type { FastifyInstance } from "fastify";
import supertest from "supertest";
import postgres from "postgres";
import { registerPlugins } from "../plugins/index.js";
import { registerRoutes } from "./index.js";

let app: FastifyInstance;
let testBpId: string;
let testSql: ReturnType<typeof postgres>;

beforeAll(async () => {
  const dbUrl = process.env["DATABASE_URL"] ?? "postgresql://heear:heear@localhost:5432/heear_editor";
  testSql = postgres(dbUrl);

  // Pick a BP under one of the dev reviewer's assigned OCs so the
  // R-06 assignment guard lets mutations through. Falls back to any
  // BP + seeded assignment if the dev user has no assignments yet.
  const devReviewerId = "00000000-0000-0000-0000-000000000001";
  const assigned = await testSql`
    SELECT bp.id
    FROM review_assignments ra
    JOIN business_processes bp ON bp.operational_capability_id = ra.oc_id
    WHERE ra.reviewer_id = ${devReviewerId}
      AND bp.deleted_at IS NULL
    LIMIT 1
  `;
  if (assigned[0]) {
    testBpId = assigned[0].id as string;
  } else {
    const bps = await testSql`
      SELECT id, operational_capability_id AS oc_id
      FROM business_processes WHERE deleted_at IS NULL LIMIT 1
    `;
    const row = bps[0];
    if (!row) throw new Error("No BPs — run make seed");
    testBpId = row.id as string;
    await testSql`
      INSERT INTO review_assignments (oc_id, reviewer_id, status)
      VALUES (${row.oc_id as string}, ${devReviewerId}, 'not_started')
      ON CONFLICT (oc_id, reviewer_id) DO NOTHING
    `;
  }

  // Reset to clean state
  await testSql`
    UPDATE content_reviews
    SET state = 'unreviewed', flag_note = NULL, reviewer_id = NULL,
        resolved_at = NULL, resolved_by = NULL
    WHERE entity_type = 'business_process'
      AND entity_id = ${testBpId}
  `;

  // Create Fastify instance
  app = Fastify({ logger: false });
  await registerPlugins(app);
  await registerRoutes(app);
  await app.ready();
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
  await app.close();
});

describe("review integration tests", () => {
  it("PUT /api/review/state — confirms a field", async () => {
    const res = await supertest(app.server)
      .put("/api/review/state")
      .send({
        entity_type: "business_process",
        entity_id: testBpId,
        field_name: "description",
        state: "confirmed",
      })
      .expect(200);

    expect(res.body.review.state).toBe("confirmed");
    expect(res.body.review.entity_id).toBe(testBpId);
  });

  it("PUT /api/review/flag — flags a field with note", async () => {
    const res = await supertest(app.server)
      .put("/api/review/flag")
      .send({
        entity_type: "business_process",
        entity_id: testBpId,
        field_name: "description",
        flag_note: "Integration test flag note.",
      })
      .expect(200);

    expect(res.body.review.state).toBe("flagged");
    expect(res.body.review.flag_note).toBe("Integration test flag note.");
  });

  it("PUT /api/review/flag — returns 400 without flag_note", async () => {
    await supertest(app.server)
      .put("/api/review/flag")
      .send({
        entity_type: "business_process",
        entity_id: testBpId,
        field_name: "description",
        flag_note: "",
      })
      .expect(400);
  });

  it("DELETE /api/review/flag — resolves a flag", async () => {
    // Ensure flagged first
    await supertest(app.server)
      .put("/api/review/flag")
      .send({
        entity_type: "business_process",
        entity_id: testBpId,
        field_name: "description",
        flag_note: "To be resolved.",
      })
      .expect(200);

    const res = await supertest(app.server)
      .delete("/api/review/flag")
      .send({
        entity_type: "business_process",
        entity_id: testBpId,
        field_name: "description",
      })
      .expect(200);

    expect(res.body.review.state).toBe("unreviewed");
    expect(res.body.review.flag_note).toBeNull();
    expect(res.body.review.resolved_at).not.toBeNull();
  });

  it("GET /api/review/queue — returns grouped OCs", async () => {
    // R-03: queue now reads request.user.id. Under AUTH_BYPASS=true the
    // dev admin user (00000000-...-001) is injected, so no query param.
    const res = await supertest(app.server)
      .get(`/api/review/queue`)
      .expect(200);

    expect(res.body).toHaveProperty("flagged");
    expect(res.body).toHaveProperty("in_progress");
    expect(res.body).toHaveProperty("not_started");
    expect(res.body).toHaveProperty("complete");
    expect(Array.isArray(res.body.not_started)).toBe(true);
  });

  it("GET /api/reviews — returns reviews for an entity", async () => {
    const res = await supertest(app.server)
      .get(`/api/reviews?entity_type=business_process&entity_id=${testBpId}`)
      .expect(200);

    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(0);
    for (const review of res.body) {
      expect(review.entity_id).toBe(testBpId);
      expect(["unreviewed", "confirmed", "flagged"]).toContain(review.state);
    }
  });

  it("GET /api/reviews/summary — returns OC aggregate counts", async () => {
    // Get the OC for our test BP
    const ocs = await testSql`
      SELECT operational_capability_id FROM business_processes WHERE id = ${testBpId}
    `;
    const firstOc = ocs[0];
    if (!firstOc) throw new Error("expected one OC for the test BP");
    const ocId = firstOc.operational_capability_id as string;

    const res = await supertest(app.server)
      .get(`/api/reviews/summary?oc_id=${ocId}`)
      .expect(200);

    expect(res.body).toHaveProperty("confirmed");
    expect(res.body).toHaveProperty("flagged");
    expect(res.body).toHaveProperty("unreviewed");
    expect(res.body).toHaveProperty("total");
    expect(res.body.total).toBeGreaterThan(0);
    expect(res.body.confirmed + res.body.flagged + res.body.unreviewed).toBe(res.body.total);
  });
});
