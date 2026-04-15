import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import Fastify from "fastify";
import type { FastifyInstance } from "fastify";
import supertest from "supertest";
import postgres from "postgres";
import { registerPlugins } from "../plugins/index.js";
import { registerRoutes } from "./index.js";
import { seedUsers } from "../seed/users.js";
import {
  seedDisjointAssignments,
  clearDisjointAssignments,
  type DisjointFixtures,
} from "../test-utils/seed-disjoint.js";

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

/**
 * R-07 — review authorization acceptance tests.
 *
 * Runs against a second Fastify instance with authBypass: false so the real
 * session login path + R-06 assignment guard both fire. Reviewer A gets OC_A,
 * Reviewer B gets OC_B, and every mutation on the other's OC must be 403.
 * Admin must succeed on either.
 */
describe("R-07 review authorization", () => {
  const REVIEWER_A_EMAIL = "j.rodriguez@ellucian.dev";
  const REVIEWER_A_ID = "00000000-0000-0000-0000-000000000001";
  const REVIEWER_B_EMAIL = "m.okonkwo@ellucian.dev";
  const REVIEWER_B_ID = "00000000-0000-0000-0000-000000000002";
  const ADMIN_EMAIL = "admin@ellucian.dev";

  let authzApp: FastifyInstance;
  let authzSql: ReturnType<typeof postgres>;
  let fx: DisjointFixtures;

  beforeAll(async () => {
    const dbUrl =
      process.env["DATABASE_URL"] ??
      "postgresql://heear:heear@localhost:5432/heear_editor";
    authzSql = postgres(dbUrl);
    await seedUsers(authzSql);

    authzApp = Fastify({ logger: false });
    await registerPlugins(authzApp, { authBypass: false });
    await registerRoutes(authzApp);
    await authzApp.ready();
  });

  afterAll(async () => {
    if (fx) {
      await clearDisjointAssignments(authzSql, [fx.ocA, fx.ocB]);
    }
    await authzApp.close();
    await authzSql.end();
  });

  beforeEach(async () => {
    fx = await seedDisjointAssignments(
      authzSql,
      REVIEWER_A_ID,
      REVIEWER_B_ID,
    );
  });

  it("Reviewer A PUT /review/state on B's BP → 403", async () => {
    const agent = supertest.agent(authzApp.server);
    await agent.post("/api/auth/login").send({ email: REVIEWER_A_EMAIL });
    const res = await agent.put("/api/review/state").send({
      entity_type: "business_process",
      entity_id: fx.bpB,
      field_name: "description",
      state: "confirmed",
    });
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/not assigned/i);
  });

  it("Reviewer A PUT /review/flag on B's BP → 403", async () => {
    const agent = supertest.agent(authzApp.server);
    await agent.post("/api/auth/login").send({ email: REVIEWER_A_EMAIL });
    const res = await agent.put("/api/review/flag").send({
      entity_type: "business_process",
      entity_id: fx.bpB,
      field_name: "description",
      flag_note: "nope",
    });
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/not assigned/i);
  });

  it("Reviewer A DELETE /review/flag on B's BP → 403", async () => {
    const agent = supertest.agent(authzApp.server);
    await agent.post("/api/auth/login").send({ email: REVIEWER_A_EMAIL });
    const res = await agent.delete("/api/review/flag").send({
      entity_type: "business_process",
      entity_id: fx.bpB,
      field_name: "description",
    });
    expect(res.status).toBe(403);
  });

  it("GET /review/queue returns only the caller's assigned OCs", async () => {
    const aAgent = supertest.agent(authzApp.server);
    await aAgent.post("/api/auth/login").send({ email: REVIEWER_A_EMAIL });
    const aRes = await aAgent.get("/api/review/queue");
    expect(aRes.status).toBe(200);

    const allA = [
      ...aRes.body.flagged,
      ...aRes.body.in_progress,
      ...aRes.body.not_started,
      ...aRes.body.complete,
    ].map((o: { id: string }) => o.id);
    expect(allA).toContain(fx.ocA);
    expect(allA).not.toContain(fx.ocB);

    const bAgent = supertest.agent(authzApp.server);
    await bAgent.post("/api/auth/login").send({ email: REVIEWER_B_EMAIL });
    const bRes = await bAgent.get("/api/review/queue");
    const allB = [
      ...bRes.body.flagged,
      ...bRes.body.in_progress,
      ...bRes.body.not_started,
      ...bRes.body.complete,
    ].map((o: { id: string }) => o.id);
    expect(allB).toContain(fx.ocB);
    expect(allB).not.toContain(fx.ocA);
  });

  it("admin can bless any field regardless of assignment", async () => {
    const adminAgent = supertest.agent(authzApp.server);
    await adminAgent.post("/api/auth/login").send({ email: ADMIN_EMAIL });
    const res = await adminAgent.put("/api/review/state").send({
      entity_type: "business_process",
      entity_id: fx.bpB,
      field_name: "description",
      state: "confirmed",
    });
    expect(res.status).toBe(200);
    expect(res.body.review.state).toBe("confirmed");
  });

  it("admin can bless CI and DRC regardless of assignment", async () => {
    const adminAgent = supertest.agent(authzApp.server);
    await adminAgent.post("/api/auth/login").send({ email: ADMIN_EMAIL });

    const ci = await adminAgent.put("/api/review/state").send({
      entity_type: "configuration_item",
      entity_id: fx.ciA,
      field_name: "configuration_object",
      state: "confirmed",
    });
    expect(ci.status).toBe(200);

    const drc = await adminAgent.put("/api/review/state").send({
      entity_type: "delivery_readiness_checkpoint",
      entity_id: fx.drcA,
      field_name: "checkpoint_question",
      state: "confirmed",
    });
    expect(drc.status).toBe(200);
  });

  // R-10 regression fence — every mutating route must reject a session-less
  // request when AUTH_BYPASS is off. Uses the same authzApp (authBypass:false)
  // with no login step so no cookie is attached.
  it("R-10: PUT /review/state with no session returns 401", async () => {
    const res = await supertest(authzApp.server)
      .put("/api/review/state")
      .send({
        entity_type: "business_process",
        entity_id: fx.bpA,
        field_name: "description",
        state: "confirmed",
      });
    expect(res.status).toBe(401);
  });

  it("R-10: PUT /review/flag with no session returns 401", async () => {
    const res = await supertest(authzApp.server)
      .put("/api/review/flag")
      .send({
        entity_type: "business_process",
        entity_id: fx.bpA,
        field_name: "description",
        flag_note: "nope",
      });
    expect(res.status).toBe(401);
  });

  it("R-10: DELETE /review/flag with no session returns 401", async () => {
    const res = await supertest(authzApp.server)
      .delete("/api/review/flag")
      .send({
        entity_type: "business_process",
        entity_id: fx.bpA,
        field_name: "description",
      });
    expect(res.status).toBe(401);
  });

  it("GET /reviews/:type/:id/history returns entries after mutations", async () => {
    const adminAgent = supertest.agent(authzApp.server);
    await adminAgent.post("/api/auth/login").send({ email: ADMIN_EMAIL });
    await adminAgent.put("/api/review/state").send({
      entity_type: "business_process",
      entity_id: fx.bpA,
      field_name: "description",
      state: "confirmed",
    });

    const aAgent = supertest.agent(authzApp.server);
    await aAgent.post("/api/auth/login").send({ email: REVIEWER_A_EMAIL });
    const res = await aAgent.get(
      `/api/reviews/business_process/${fx.bpA}/history`,
    );
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.entries)).toBe(true);
    expect(res.body.entries.length).toBeGreaterThan(0);
    const first = res.body.entries[0];
    expect(first.field_name).toBe("description");
    expect(first.new_state).toBe("confirmed");
    expect(first.display_name).toBe("Toolkit Admin");
  });
});
