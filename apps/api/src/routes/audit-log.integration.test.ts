import { describe, it, expect, beforeAll, afterAll } from "vitest";
import Fastify from "fastify";
import type { FastifyInstance } from "fastify";
import supertest from "supertest";
import postgres from "postgres";
import { registerPlugins } from "../plugins/index.js";
import { registerRoutes } from "./index.js";
import { seedUsers } from "../seed/users.js";

/**
 * W4-02 — audit-log query endpoint.
 *
 * Drives hierarchy-CRUD endpoints (from W4-01) to produce INSERT,
 * UPDATE, DELETE rows, then asserts the audit-log query surface
 * returns them in reverse-chronological order with derived field-level
 * diffs and joined user display names.
 */

let app: FastifyInstance;
let testSql: ReturnType<typeof postgres>;

const ADMIN_EMAIL = "admin@ellucian.dev";
const REVIEWER_EMAIL = "j.rodriguez@ellucian.dev";

let testVsId: string;
const createdIds: { table: string; id: string }[] = [];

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

  const vsRows = await testSql<{ id: string }[]>`
    SELECT id FROM value_streams WHERE deleted_at IS NULL ORDER BY display_order LIMIT 1
  `;
  const firstVs = vsRows[0];
  if (!firstVs) throw new Error("No VS in dev DB; run `make seed` first");
  testVsId = firstVs.id;
});

afterAll(async () => {
  for (const { table, id } of createdIds.reverse()) {
    await testSql.unsafe(`DELETE FROM ${table} WHERE id = $1`, [id]);
    await testSql`DELETE FROM audit_log WHERE entity_id = ${id}::uuid`;
  }
  await app.close();
  await testSql.end();
});

async function adminAgent() {
  const a = supertest.agent(app.server);
  await a.post("/api/auth/login").send({ email: ADMIN_EMAIL });
  return a;
}
async function reviewerAgent() {
  const a = supertest.agent(app.server);
  await a.post("/api/auth/login").send({ email: REVIEWER_EMAIL });
  return a;
}

describe("GET /api/audit-log", () => {
  let bcId: string;

  it("401s when unauthenticated", async () => {
    const res = await supertest(app.server).get("/api/audit-log");
    expect(res.status).toBe(401);
  });

  it("rejects invalid operation enum", async () => {
    const admin = await adminAgent();
    const res = await admin.get("/api/audit-log").query({ operation: "BOGUS" });
    expect(res.status).toBe(400);
  });

  it("produces an INSERT row when hierarchy CRUD creates a BC", async () => {
    const admin = await adminAgent();
    const res = await admin
      .post("/api/hierarchy/bc")
      .send({ value_stream_id: testVsId, title: "W4-02 audit BC", description: "initial" });
    expect(res.status).toBe(201);
    bcId = res.body.entity.id as string;
    createdIds.push({ table: "business_capabilities", id: bcId });

    const log = await admin
      .get("/api/audit-log")
      .query({ entityType: "business_capability", entityId: bcId });
    expect(log.status).toBe(200);
    expect(log.body.total).toBe(1);
    const entry = log.body.entries[0];
    expect(entry.operation).toBe("INSERT");
    expect(entry.entity_id).toBe(bcId);
    expect(entry.user_display_name).toBeTruthy();
    expect(entry.old_values).toBeNull();
    expect(entry.new_values).toMatchObject({ title: "W4-02 audit BC" });
  });

  it("produces an UPDATE row with derived field-level diff", async () => {
    const admin = await adminAgent();
    const upd = await admin
      .put(`/api/hierarchy/bc/${bcId}`)
      .send({ title: "W4-02 audit BC (renamed)", description: "updated" });
    expect(upd.status).toBe(200);

    const log = await admin
      .get("/api/audit-log")
      .query({ entityType: "business_capability", entityId: bcId, operation: "UPDATE" });
    expect(log.status).toBe(200);
    expect(log.body.entries.length).toBe(1);
    const entry = log.body.entries[0];
    const titleDiff = entry.changes.find((c: { field: string }) => c.field === "title");
    expect(titleDiff).toBeDefined();
    expect(titleDiff.old).toBe("W4-02 audit BC");
    expect(titleDiff.new).toBe("W4-02 audit BC (renamed)");
    const descDiff = entry.changes.find((c: { field: string }) => c.field === "description");
    expect(descDiff).toBeDefined();
    expect(descDiff.old).toBe("initial");
    expect(descDiff.new).toBe("updated");
  });

  it("filters by userId (only reviewer-authored rows)", async () => {
    // Reviewer creates a BP under an OC so we have a reviewer-authored INSERT.
    const admin = await adminAgent();
    const oc = await admin.post("/api/hierarchy/oc").send({
      business_capability_id: bcId,
      title: "W4-02 audit OC",
      description: null,
    });
    expect(oc.status).toBe(201);
    const ocId = oc.body.entity.id as string;
    createdIds.push({ table: "operational_capabilities", id: ocId });

    const reviewer = await reviewerAgent();
    const meRes = await reviewer.get("/api/auth/me");
    const reviewerId = meRes.body.id as string;

    const bp = await reviewer.post("/api/hierarchy/bp").send({
      operational_capability_id: ocId,
      title: "W4-02 audit BP",
    });
    expect(bp.status).toBe(201);
    const bpId = bp.body.entity.id as string;
    createdIds.push({ table: "business_processes", id: bpId });

    const log = await admin
      .get("/api/audit-log")
      .query({ userId: reviewerId, operation: "INSERT" });
    expect(log.status).toBe(200);
    const hit = log.body.entries.find((e: { entity_id: string }) => e.entity_id === bpId);
    expect(hit).toBeDefined();
    expect(hit.user_id).toBe(reviewerId);
  });

  it("timeline for an entity lists INSERT then UPDATE in reverse-chron order", async () => {
    const admin = await adminAgent();
    const log = await admin
      .get("/api/audit-log")
      .query({ entityType: "business_capability", entityId: bcId });
    expect(log.status).toBe(200);
    expect(log.body.total).toBe(2);
    const ops = log.body.entries.map((e: { operation: string }) => e.operation);
    expect(ops).toEqual(["UPDATE", "INSERT"]);
  });

  it("respects limit + offset pagination", async () => {
    const admin = await adminAgent();
    const page1 = await admin
      .get("/api/audit-log")
      .query({ entityType: "business_capability", entityId: bcId, limit: 1, offset: 0 });
    const page2 = await admin
      .get("/api/audit-log")
      .query({ entityType: "business_capability", entityId: bcId, limit: 1, offset: 1 });
    expect(page1.body.entries.length).toBe(1);
    expect(page2.body.entries.length).toBe(1);
    expect(page1.body.entries[0].id).not.toBe(page2.body.entries[0].id);
    expect(page1.body.total).toBe(2);
  });

  it("captures DELETE with old_values containing the pre-delete row", async () => {
    // Create a throw-away CI to delete, parented under a fresh BP/OC tree.
    const admin = await adminAgent();
    const oc2 = await admin.post("/api/hierarchy/oc").send({
      business_capability_id: bcId,
      title: "W4-02 audit delete OC",
    });
    const ocId = oc2.body.entity.id as string;
    createdIds.push({ table: "operational_capabilities", id: ocId });

    const reviewer = await reviewerAgent();
    const bp = await reviewer
      .post("/api/hierarchy/bp")
      .send({ operational_capability_id: ocId, title: "W4-02 audit delete BP" });
    const bpId = bp.body.entity.id as string;
    createdIds.push({ table: "business_processes", id: bpId });

    const ci = await reviewer
      .post("/api/hierarchy/ci")
      .send({ business_process_id: bpId, title: "doomed CI" });
    const ciId = ci.body.entity.id as string;
    createdIds.push({ table: "configuration_items", id: ciId });

    const del = await reviewer.delete(`/api/hierarchy/ci/${ciId}`);
    expect(del.status).toBe(200);

    const log = await reviewer
      .get("/api/audit-log")
      .query({ entityType: "configuration_item", entityId: ciId, operation: "DELETE" });
    expect(log.body.entries.length).toBe(1);
    const entry = log.body.entries[0];
    expect(entry.old_values).toMatchObject({ title: "doomed CI" });
    expect(entry.new_values).toBeNull();
  });
});
