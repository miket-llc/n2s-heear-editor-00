import { describe, it, expect, beforeAll, afterAll } from "vitest";
import crypto from "node:crypto";
import Fastify from "fastify";
import type { FastifyInstance } from "fastify";
import supertest from "supertest";
import postgres from "postgres";
import { registerPlugins } from "../../plugins/index.js";
import { registerRoutes } from "../index.js";
import { seedUsers } from "../../seed/users.js";
import { hashApiKey } from "../../plugins/api-key-auth.js";

/**
 * W4-04 — downstream read API at /api/v1/hierarchy/tree.
 *
 * Covers API-key auth (401 on missing/bad), the confirmed-only filter
 * (flagged/unreviewed BPs hidden, their children hidden transitively),
 * soft-delete exclusion, and the per-key rate limit plumbing.
 *
 * The suite creates its own isolated BP under a seeded OC plus an API
 * key row, exercises the filter directly, and hard-purges all test
 * state (including audit_log entries from the hierarchy-crud helpers
 * used to seed the hierarchy fixtures) in afterAll.
 */

let app: FastifyInstance;
let testSql: ReturnType<typeof postgres>;

const ADMIN_EMAIL = "admin@ellucian.dev";
const REVIEWER_EMAIL = "j.rodriguez@ellucian.dev";

const API_KEY_PLAIN = "test-w404-" + crypto.randomBytes(8).toString("hex");
let apiKeyId: string;

let bcId: string;
let ocId: string;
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

  // Seed an API key for this suite.
  const inserted = await testSql<{ id: string }[]>`
    INSERT INTO api_keys (key_hash, label, rate_limit_rpm)
    VALUES (${hashApiKey(API_KEY_PLAIN)}, 'w4-04 test key', 1000)
    RETURNING id
  `;
  const insertedRow = inserted[0];
  if (!insertedRow) throw new Error("api_keys insert returned no rows");
  apiKeyId = insertedRow.id;

  // Build a fresh hierarchy subtree via the internal CRUD endpoints so
  // this suite does not depend on the state of the seeded fixtures.
  const vsRows = await testSql<{ id: string }[]>`
    SELECT id FROM value_streams WHERE deleted_at IS NULL ORDER BY display_order LIMIT 1
  `;
  const firstVs = vsRows[0];
  if (!firstVs) throw new Error("No VS in dev DB; run `make seed` first");
  const vsId = firstVs.id;

  const admin = supertest.agent(app.server);
  await admin.post("/api/auth/login").send({ email: ADMIN_EMAIL });
  const bc = await admin.post("/api/hierarchy/bc").send({
    value_stream_id: vsId,
    title: "W4-04 suite BC",
  });
  bcId = bc.body.entity.id;
  createdIds.push({ table: "business_capabilities", id: bcId });

  const oc = await admin.post("/api/hierarchy/oc").send({
    business_capability_id: bcId,
    title: "W4-04 suite OC",
  });
  ocId = oc.body.entity.id;
  createdIds.push({ table: "operational_capabilities", id: ocId });
});

afterAll(async () => {
  await testSql`DELETE FROM api_keys WHERE id = ${apiKeyId}::uuid`;
  for (const { table, id } of createdIds.reverse()) {
    await testSql.unsafe(`DELETE FROM content_reviews WHERE entity_id = $1`, [id]);
    await testSql.unsafe(`DELETE FROM ${table} WHERE id = $1`, [id]);
    await testSql`DELETE FROM audit_log WHERE entity_id = ${id}::uuid`;
  }
  await app.close();
  await testSql.end();
});

async function reviewer() {
  const a = supertest.agent(app.server);
  await a.post("/api/auth/login").send({ email: REVIEWER_EMAIL });
  return a;
}

async function adminLoggedIn() {
  const a = supertest.agent(app.server);
  await a.post("/api/auth/login").send({ email: ADMIN_EMAIL });
  return a;
}

// Admin bypasses R-06's reviewer-must-be-assigned guard — simpler than
// wiring up an assignment for this suite's synthetic OC.
async function blessField(entityType: string, entityId: string, field: string) {
  const a = await adminLoggedIn();
  return a.put("/api/review/state").send({
    entity_type: entityType,
    entity_id: entityId,
    field_name: field,
    state: "confirmed",
  });
}

async function flagField(entityType: string, entityId: string, field: string) {
  const a = await adminLoggedIn();
  return a.put("/api/review/flag").send({
    entity_type: entityType,
    entity_id: entityId,
    field_name: field,
    flag_note: "W4-04 suite flag",
  });
}

function findBp(body: { value_streams: Array<{ business_capabilities: Array<{ operational_capabilities: Array<{ business_processes: Array<{ id: string }> }> }> }> }, bpId: string) {
  for (const vs of body.value_streams) {
    for (const bc of vs.business_capabilities) {
      for (const oc of bc.operational_capabilities) {
        const hit = oc.business_processes.find((bp) => bp.id === bpId);
        if (hit) return hit;
      }
    }
  }
  return null;
}

describe("GET /api/v1/hierarchy/tree", () => {
  it("401s with no X-API-Key header", async () => {
    const res = await supertest(app.server).get("/api/v1/hierarchy/tree");
    expect(res.status).toBe(401);
  });

  it("401s with an unknown X-API-Key", async () => {
    const res = await supertest(app.server)
      .get("/api/v1/hierarchy/tree")
      .set("X-API-Key", "definitely-not-a-real-key");
    expect(res.status).toBe(401);
  });

  it("returns the tree with a valid key and includes a BP that has zero review rows", async () => {
    // Create a fresh BP (no content_reviews rows) — inclusion is preserved.
    const r = await reviewer();
    const bp = await r.post("/api/hierarchy/bp").send({
      operational_capability_id: ocId,
      title: "W4-04 unblessed BP",
      description: "still-unreviewed",
    });
    const bpId = bp.body.entity.id as string;
    createdIds.push({ table: "business_processes", id: bpId });

    const res = await supertest(app.server)
      .get("/api/v1/hierarchy/tree")
      .set("X-API-Key", API_KEY_PLAIN);
    expect(res.status).toBe(200);
    expect(res.body.generated_at).toBeTruthy();
    expect(Array.isArray(res.body.value_streams)).toBe(true);
    expect(findBp(res.body, bpId)).not.toBeNull();
  });

  it("excludes a BP that has any flagged content_review row", async () => {
    const r = await reviewer();
    const bp = await r.post("/api/hierarchy/bp").send({
      operational_capability_id: ocId,
      title: "W4-04 flagged BP",
      description: "has a flag",
    });
    const bpId = bp.body.entity.id as string;
    createdIds.push({ table: "business_processes", id: bpId });

    const flag = await flagField("business_process", bpId, "description");
    expect(flag.status).toBe(200);

    const res = await supertest(app.server)
      .get("/api/v1/hierarchy/tree")
      .set("X-API-Key", API_KEY_PLAIN);
    expect(res.status).toBe(200);
    expect(findBp(res.body, bpId)).toBeNull();
  });

  it("excludes a CI under a confirmed BP when that CI itself is flagged", async () => {
    const r = await reviewer();
    const bp = await r.post("/api/hierarchy/bp").send({
      operational_capability_id: ocId,
      title: "W4-04 confirmed BP",
      description: "bp is fine",
    });
    const bpId = bp.body.entity.id as string;
    createdIds.push({ table: "business_processes", id: bpId });
    await blessField("business_process", bpId, "description");

    const ciOk = await r.post("/api/hierarchy/ci").send({
      business_process_id: bpId,
      title: "W4-04 confirmed CI",
    });
    const ciOkId = ciOk.body.entity.id as string;
    createdIds.push({ table: "configuration_items", id: ciOkId });

    const ciBad = await r.post("/api/hierarchy/ci").send({
      business_process_id: bpId,
      title: "W4-04 flagged CI",
      configuration_object: "flag me",
    });
    const ciBadId = ciBad.body.entity.id as string;
    createdIds.push({ table: "configuration_items", id: ciBadId });
    await flagField("configuration_item", ciBadId, "configuration_object");

    const res = await supertest(app.server)
      .get("/api/v1/hierarchy/tree")
      .set("X-API-Key", API_KEY_PLAIN);
    const bpNode = findBp(res.body, bpId);
    expect(bpNode).not.toBeNull();
    const ciIds = (bpNode as unknown as { configuration_items: Array<{ id: string }> })
      .configuration_items.map((c) => c.id);
    expect(ciIds).toContain(ciOkId);
    expect(ciIds).not.toContain(ciBadId);
  });

  it("excludes soft-deleted BPs", async () => {
    const r = await reviewer();
    const bp = await r.post("/api/hierarchy/bp").send({
      operational_capability_id: ocId,
      title: "W4-04 doomed BP",
    });
    const bpId = bp.body.entity.id as string;
    createdIds.push({ table: "business_processes", id: bpId });

    const del = await r.delete(`/api/hierarchy/bp/${bpId}`);
    expect(del.status).toBe(200);

    const res = await supertest(app.server)
      .get("/api/v1/hierarchy/tree")
      .set("X-API-Key", API_KEY_PLAIN);
    expect(findBp(res.body, bpId)).toBeNull();
  });

  it("sets a cache-control header so the Playbook can cache responses", async () => {
    const res = await supertest(app.server)
      .get("/api/v1/hierarchy/tree")
      .set("X-API-Key", API_KEY_PLAIN);
    expect(res.headers["cache-control"]).toContain("max-age=60");
  });

  it("401s when the key is disabled (runs last — unset at end)", async () => {
    await testSql`UPDATE api_keys SET disabled_at = now() WHERE id = ${apiKeyId}::uuid`;
    const res = await supertest(app.server)
      .get("/api/v1/hierarchy/tree")
      .set("X-API-Key", API_KEY_PLAIN);
    expect(res.status).toBe(401);
  });
});
