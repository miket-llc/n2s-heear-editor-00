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

/**
 * R-03 acceptance tests — assignment API.
 *
 * Run with `authBypass: false` so the real session login + role checks
 * + read-only-while-impersonating guard all fire. The surrounding test
 * suite uses AUTH_BYPASS=true (vitest.config.ts), so we override per-app.
 *
 * Test data: rather than building hermetic fixtures, the suite picks a
 * VS that has 2+ OCs from the global seed and works against the OCs
 * inside it. `beforeEach` clears any review_assignments referencing the
 * test OC pool so the assertions are deterministic regardless of order.
 */

let app: FastifyInstance;
let testSql: ReturnType<typeof postgres>;

const REVIEWER_A_EMAIL = "j.rodriguez@ellucian.dev";
const REVIEWER_A_ID = "00000000-0000-0000-0000-000000000001";
const REVIEWER_B_ID = "00000000-0000-0000-0000-000000000002";
const ADMIN_EMAIL = "admin@ellucian.dev";

let testVsId: string;
let testOcPool: string[]; // 3+ OCs from testVsId we own for the suite
let bulkVsId: string; // VS with 2+ OCs used for bulk-assign tests

beforeAll(async () => {
  const dbUrl =
    process.env["DATABASE_URL"] ??
    "postgresql://heear:heear@localhost:5432/heear_editor";
  testSql = postgres(dbUrl);
  await seedUsers(testSql);

  app = Fastify({ logger: false });
  await registerPlugins(app, { authBypass: false });
  await registerRoutes(app);
  await app.ready();

  // Pick a VS that has at least 3 OCs we can claim for the suite. The
  // join via business_capabilities matches the production query path.
  const vsRows = await testSql<{ vs_id: string; oc_count: bigint }[]>`
    SELECT bc.value_stream_id AS vs_id, COUNT(*) AS oc_count
    FROM operational_capabilities oc
    JOIN business_capabilities bc ON bc.id = oc.business_capability_id
    WHERE oc.deleted_at IS NULL
    GROUP BY bc.value_stream_id
    HAVING COUNT(*) >= 3
    ORDER BY bc.value_stream_id
    LIMIT 1
  `;
  if (vsRows.length === 0) {
    throw new Error("No VS with 3+ OCs found in dev DB; run `make seed` first");
  }
  const firstVs = vsRows[0];
  if (!firstVs) throw new Error("VS query unexpectedly empty");
  testVsId = firstVs.vs_id;

  const ocRows = await testSql<{ id: string }[]>`
    SELECT oc.id
    FROM operational_capabilities oc
    JOIN business_capabilities bc ON bc.id = oc.business_capability_id
    WHERE bc.value_stream_id = ${testVsId}
      AND oc.deleted_at IS NULL
    ORDER BY oc.external_id
    LIMIT 4
  `;
  testOcPool = ocRows.map((r) => r.id);
  if (testOcPool.length < 3) {
    throw new Error("Test VS unexpectedly returned <3 OCs");
  }

  // Pick a *different* VS for bulk-assign tests so the bulk insert
  // doesn't trample the targeted-OC tests above.
  const bulkVsRows = await testSql<{ vs_id: string }[]>`
    SELECT bc.value_stream_id AS vs_id
    FROM operational_capabilities oc
    JOIN business_capabilities bc ON bc.id = oc.business_capability_id
    WHERE oc.deleted_at IS NULL
      AND bc.value_stream_id != ${testVsId}
    GROUP BY bc.value_stream_id
    HAVING COUNT(*) >= 2
    ORDER BY bc.value_stream_id
    LIMIT 1
  `;
  if (bulkVsRows.length === 0) {
    throw new Error("No second VS with 2+ OCs found for bulk-assign test");
  }
  const firstBulkVs = bulkVsRows[0];
  if (!firstBulkVs) throw new Error("Bulk VS query unexpectedly empty");
  bulkVsId = firstBulkVs.vs_id;
});

afterAll(async () => {
  // Final cleanup so re-runs don't accumulate test data.
  await testSql`
    DELETE FROM review_assignments
    WHERE oc_id IN (
      SELECT oc.id FROM operational_capabilities oc
      JOIN business_capabilities bc ON bc.id = oc.business_capability_id
      WHERE bc.value_stream_id IN (${testVsId}, ${bulkVsId})
    )
  `;
  await app.close();
  await testSql.end();
});

beforeEach(async () => {
  // Clear any rows from the targeted OC pool AND the bulk VS so each
  // test starts from a known state.
  await testSql`
    DELETE FROM review_assignments
    WHERE oc_id = ANY(${testOcPool})
       OR oc_id IN (
         SELECT oc.id FROM operational_capabilities oc
         JOIN business_capabilities bc ON bc.id = oc.business_capability_id
         WHERE bc.value_stream_id = ${bulkVsId}
       )
  `;
});

// ─── Test 1 ─────────────────────────────────────────────────────────────
describe("POST /api/assignments — admin creates", () => {
  it("admin POST creates an assignment; reviewer GET /me returns it", async () => {
    const ocId = testOcPool[0];
    if (!ocId) throw new Error("test OC missing");

    const adminAgent = supertest.agent(app.server);
    await adminAgent.post("/api/auth/login").send({ email: ADMIN_EMAIL });

    const create = await adminAgent
      .post("/api/assignments")
      .send({ oc_id: ocId, reviewer_id: REVIEWER_A_ID });
    expect(create.status).toBe(200);
    expect(create.body.assignment.oc_id).toBe(ocId);
    expect(create.body.assignment.reviewer_id).toBe(REVIEWER_A_ID);
    expect(create.body.assignment.status).toBe("not_started");

    const reviewerAgent = supertest.agent(app.server);
    await reviewerAgent
      .post("/api/auth/login")
      .send({ email: REVIEWER_A_EMAIL });
    const me = await reviewerAgent.get("/api/assignments/me");
    expect(me.status).toBe(200);
    expect(Array.isArray(me.body.assignments)).toBe(true);
    const ocIds = me.body.assignments.map(
      (a: { oc_id: string }) => a.oc_id,
    );
    expect(ocIds).toContain(ocId);
  });
});

// ─── Test 2 ─────────────────────────────────────────────────────────────
describe("POST /api/assignments — idempotent on (oc_id, reviewer_id)", () => {
  it("two POSTs of the same pair both return 200 with the same row", async () => {
    const ocId = testOcPool[0];
    if (!ocId) throw new Error("test OC missing");

    const adminAgent = supertest.agent(app.server);
    await adminAgent.post("/api/auth/login").send({ email: ADMIN_EMAIL });

    const first = await adminAgent
      .post("/api/assignments")
      .send({ oc_id: ocId, reviewer_id: REVIEWER_A_ID });
    expect(first.status).toBe(200);
    const firstId = first.body.assignment.id;

    const second = await adminAgent
      .post("/api/assignments")
      .send({ oc_id: ocId, reviewer_id: REVIEWER_A_ID });
    expect(second.status).toBe(200);
    expect(second.body.assignment.id).toBe(firstId);
  });
});

// ─── Test 3 ─────────────────────────────────────────────────────────────
describe("PUT /api/assignments/:id — ownership", () => {
  it("Reviewer A cannot PUT status on Reviewer B's assignment (403 + body)", async () => {
    const ocId = testOcPool[0];
    if (!ocId) throw new Error("test OC missing");

    // Admin creates an assignment for Reviewer B.
    const adminAgent = supertest.agent(app.server);
    await adminAgent.post("/api/auth/login").send({ email: ADMIN_EMAIL });
    const create = await adminAgent
      .post("/api/assignments")
      .send({ oc_id: ocId, reviewer_id: REVIEWER_B_ID });
    expect(create.status).toBe(200);
    const assignmentId = create.body.assignment.id;

    // Reviewer A logs in and tries to PUT.
    const aAgent = supertest.agent(app.server);
    await aAgent.post("/api/auth/login").send({ email: REVIEWER_A_EMAIL });
    const put = await aAgent
      .put(`/api/assignments/${assignmentId}`)
      .send({ status: "in_progress" });
    expect(put.status).toBe(403);
    // Distinct body shape — three different 403 strings exist across the
    // stack and this one is the assignment-ownership variant. When the
    // wrong guard fires, the body string says which.
    expect(put.body.error).toBe("Forbidden: not your assignment");
  });

  // ─── Test 3b ───────────────────────────────────────────────────────────
  it("admin (not impersonating) CAN PUT any reviewer's assignment", async () => {
    const ocId = testOcPool[0];
    if (!ocId) throw new Error("test OC missing");

    const adminAgent = supertest.agent(app.server);
    await adminAgent.post("/api/auth/login").send({ email: ADMIN_EMAIL });
    const create = await adminAgent
      .post("/api/assignments")
      .send({ oc_id: ocId, reviewer_id: REVIEWER_B_ID });
    const assignmentId = create.body.assignment.id;

    const put = await adminAgent
      .put(`/api/assignments/${assignmentId}`)
      .send({ status: "in_progress" });
    expect(put.status).toBe(200);
    expect(put.body.assignment.status).toBe("in_progress");
    expect(put.body.assignment.started_at).not.toBeNull();
  });
});

// ─── Test 4 ─────────────────────────────────────────────────────────────
describe("GET /api/assignments?reviewer_id= — admin only", () => {
  it("non-admin gets 403 even when reviewer_id matches their own id", async () => {
    const aAgent = supertest.agent(app.server);
    await aAgent.post("/api/auth/login").send({ email: REVIEWER_A_EMAIL });
    const res = await aAgent.get(
      `/api/assignments?reviewer_id=${REVIEWER_A_ID}`,
    );
    expect(res.status).toBe(403);
  });
});

// ─── Test 5 ─────────────────────────────────────────────────────────────
describe("PUT /api/assignments/:id — completed_at side effects", () => {
  it("PUT to complete sets completed_at; PUT back to in_progress clears it", async () => {
    const ocId = testOcPool[1];
    if (!ocId) throw new Error("test OC missing");

    const adminAgent = supertest.agent(app.server);
    await adminAgent.post("/api/auth/login").send({ email: ADMIN_EMAIL });
    const create = await adminAgent
      .post("/api/assignments")
      .send({ oc_id: ocId, reviewer_id: REVIEWER_A_ID });
    const assignmentId = create.body.assignment.id;

    const toComplete = await adminAgent
      .put(`/api/assignments/${assignmentId}`)
      .send({ status: "complete" });
    expect(toComplete.status).toBe(200);
    expect(toComplete.body.assignment.status).toBe("complete");
    expect(toComplete.body.assignment.completed_at).not.toBeNull();
    expect(toComplete.body.assignment.started_at).not.toBeNull();

    const back = await adminAgent
      .put(`/api/assignments/${assignmentId}`)
      .send({ status: "in_progress" });
    expect(back.status).toBe(200);
    expect(back.body.assignment.status).toBe("in_progress");
    expect(back.body.assignment.completed_at).toBeNull();
    // started_at preserved across the reverse — once you've started, the
    // start timestamp doesn't get re-stamped.
    expect(back.body.assignment.started_at).not.toBeNull();
  });
});

// ─── Test 6 ─────────────────────────────────────────────────────────────
describe("POST /api/assignments/bulk — by vs_id", () => {
  it("creates one assignment per OC under the VS; second call is a no-op on existing pairs", async () => {
    const adminAgent = supertest.agent(app.server);
    await adminAgent.post("/api/auth/login").send({ email: ADMIN_EMAIL });

    const expectedOcs = await testSql<{ id: string }[]>`
      SELECT oc.id FROM operational_capabilities oc
      JOIN business_capabilities bc ON bc.id = oc.business_capability_id
      WHERE bc.value_stream_id = ${bulkVsId}
        AND oc.deleted_at IS NULL
    `;
    const expectedCount = expectedOcs.length;
    expect(expectedCount).toBeGreaterThanOrEqual(2);

    const first = await adminAgent
      .post("/api/assignments/bulk")
      .send({
        reviewer_id: REVIEWER_A_ID,
        scope: { vs_id: bulkVsId },
      });
    expect(first.status).toBe(200);
    expect(first.body.created.length).toBe(expectedCount);
    expect(first.body.skipped).toBe(0);
    expect(first.body.skipped_oc_ids).toEqual([]);

    // Re-run with the same scope; everything is a skip now.
    const second = await adminAgent
      .post("/api/assignments/bulk")
      .send({
        reviewer_id: REVIEWER_A_ID,
        scope: { vs_id: bulkVsId },
      });
    expect(second.status).toBe(200);
    expect(second.body.created).toEqual([]);
    expect(second.body.skipped).toBe(expectedCount);
    expect(second.body.skipped_oc_ids.length).toBe(expectedCount);
  });
});

// ─── Test 7 ─────────────────────────────────────────────────────────────
describe("Impersonation guard — POST /api/assignments", () => {
  it("admin impersonating a reviewer cannot POST; 403 with the read-only body shape", async () => {
    const ocId = testOcPool[2];
    if (!ocId) throw new Error("test OC missing");

    const adminAgent = supertest.agent(app.server);
    await adminAgent.post("/api/auth/login").send({ email: ADMIN_EMAIL });
    const start = await adminAgent
      .post("/api/auth/impersonate")
      .send({ user_id: REVIEWER_A_ID });
    expect(start.status).toBe(200);

    const create = await adminAgent
      .post("/api/assignments")
      .send({ oc_id: ocId, reviewer_id: REVIEWER_A_ID });
    expect(create.status).toBe(403);
    // Body must be the impersonation guard shape, NOT the role-check
    // shape — the impersonation guard runs first in the auth onRequest
    // hook so it owns the rejection.
    expect(create.body.error).toBe("Read-only while impersonating");
    expect(create.body.impersonating_as).toBeDefined();
    expect(create.body.impersonated_by).toBeDefined();
  });
});

// ─── Test 8 ─────────────────────────────────────────────────────────────
describe("Impersonation read — GET /api/assignments/me", () => {
  it("admin impersonating a reviewer gets the acting reviewer's queue", async () => {
    const ocId = testOcPool[0];
    if (!ocId) throw new Error("test OC missing");

    // Pre-seed an assignment for Reviewer A so the impersonated GET has
    // something to return.
    const adminAgent = supertest.agent(app.server);
    await adminAgent.post("/api/auth/login").send({ email: ADMIN_EMAIL });
    await adminAgent
      .post("/api/assignments")
      .send({ oc_id: ocId, reviewer_id: REVIEWER_A_ID });

    // Now impersonate Reviewer A and read /me.
    const start = await adminAgent
      .post("/api/auth/impersonate")
      .send({ user_id: REVIEWER_A_ID });
    expect(start.status).toBe(200);

    const me = await adminAgent.get("/api/assignments/me");
    expect(me.status).toBe(200);
    const ocIds = me.body.assignments.map(
      (a: { oc_id: string }) => a.oc_id,
    );
    expect(ocIds).toContain(ocId);
  });
});

// ─── R-07 cross-surface coverage ─────────────────────────────────────────
// These tests exercise the same reviewer-boundary guard but viewed from
// the review API layer, using the shared seedDisjointAssignments helper
// so both files drive fixtures identically.
describe("R-07 assignment boundary on review mutations", () => {
  let fx: DisjointFixtures;

  beforeEach(async () => {
    fx = await seedDisjointAssignments(testSql, REVIEWER_A_ID, REVIEWER_B_ID);
  });

  afterAll(async () => {
    if (fx) {
      await clearDisjointAssignments(testSql, [fx.ocA, fx.ocB]);
    }
  });

  it("Reviewer B cannot bless a field on Reviewer A's OC (403)", async () => {
    const bAgent = supertest.agent(app.server);
    await bAgent
      .post("/api/auth/login")
      .send({ email: "m.okonkwo@ellucian.dev" });
    const res = await bAgent.put("/api/review/state").send({
      entity_type: "business_process",
      entity_id: fx.bpA,
      field_name: "description",
      state: "confirmed",
    });
    expect(res.status).toBe(403);
  });

  it("Reviewer A's /review/queue excludes OCs assigned only to B", async () => {
    const aAgent = supertest.agent(app.server);
    await aAgent.post("/api/auth/login").send({ email: REVIEWER_A_EMAIL });
    const res = await aAgent.get("/api/review/queue");
    const allIds = [
      ...res.body.flagged,
      ...res.body.in_progress,
      ...res.body.not_started,
      ...res.body.complete,
    ].map((o: { id: string }) => o.id);
    expect(allIds).toContain(fx.ocA);
    expect(allIds).not.toContain(fx.ocB);
  });

  it("admin bypasses the guard and can bless any reviewer's OC", async () => {
    const adminAgent = supertest.agent(app.server);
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

  it("admin impersonating Reviewer A cannot mutate (read-only guard)", async () => {
    const adminAgent = supertest.agent(app.server);
    await adminAgent.post("/api/auth/login").send({ email: ADMIN_EMAIL });
    await adminAgent
      .post("/api/auth/impersonate")
      .send({ user_id: REVIEWER_A_ID });

    const res = await adminAgent.put("/api/review/state").send({
      entity_type: "business_process",
      entity_id: fx.bpA,
      field_name: "description",
      state: "confirmed",
    });
    expect(res.status).toBe(403);
    expect(res.body.error).toBe("Read-only while impersonating");
  });
});
