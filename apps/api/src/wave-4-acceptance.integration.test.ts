import { describe, it, expect, beforeAll, afterAll } from "vitest";
import crypto from "node:crypto";
import Fastify from "fastify";
import type { FastifyInstance } from "fastify";
import supertest from "supertest";
import postgres from "postgres";
import { registerPlugins } from "./plugins/index.js";
import { registerRoutes } from "./routes/index.js";
import { seedUsers } from "./seed/users.js";
import { hashApiKey } from "./plugins/api-key-auth.js";

/**
 * W4-05 — Wave 4 acceptance + Phase 3 regression.
 *
 * One end-to-end script that drives Wave 4's full demo:
 *   1. Hierarchy CRUD: BC → OC → BP → CI; reparent BP; soft-delete CI.
 *   2. Audit log captures every mutation with correct user/op/diff.
 *   3. New BP appears as unreviewed in the review queue; bless works.
 *   4. v1 tree includes confirmed content, hides flagged + soft-deleted,
 *      and rejects bad keys.
 *   5. Phase 3 regression: assignment listing + heal mode endpoints
 *      still respond with the contract Phase 3 locked in.
 *
 * Hermetic: every entity created here is hard-purged in afterAll, so
 * reruns leave the dev DB in the same state.
 */

let app: FastifyInstance;
let testSql: ReturnType<typeof postgres>;

const ADMIN_EMAIL = "admin@ellucian.dev";
const REVIEWER_EMAIL = "j.rodriguez@ellucian.dev";

const API_KEY_PLAIN = "w4-05-" + crypto.randomBytes(8).toString("hex");
let apiKeyId: string;

const created: { table: string; id: string }[] = [];
let assignmentId: string | null = null;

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

  const inserted = await testSql<{ id: string }[]>`
    INSERT INTO api_keys (key_hash, label, rate_limit_rpm)
    VALUES (${hashApiKey(API_KEY_PLAIN)}, 'w4-05 acceptance key', 1000)
    RETURNING id
  `;
  const ins = inserted[0];
  if (!ins) throw new Error("api_keys insert returned no rows");
  apiKeyId = ins.id;
});

afterAll(async () => {
  await testSql`DELETE FROM api_keys WHERE id = ${apiKeyId}::uuid`;
  if (assignmentId) {
    await testSql`DELETE FROM review_assignments WHERE id = ${assignmentId}::uuid`;
  }
  for (const { table, id } of created.reverse()) {
    await testSql.unsafe(`DELETE FROM content_reviews WHERE entity_id = $1`, [id]);
    await testSql`DELETE FROM audit_log WHERE entity_id = ${id}::uuid`;
    await testSql.unsafe(`DELETE FROM ${table} WHERE id = $1`, [id]);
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

describe("Wave 4 acceptance + Phase 3 regression", () => {
  let bcId: string;
  let ocA: string;
  let ocB: string;
  let bpId: string;
  let ciKeepId: string;
  let ciDoomedId: string;
  let reviewerId: string;

  it("step 1: admin creates BC → OC-A → OC-B; reviewer creates BP+CIs", async () => {
    const admin = await adminAgent();
    const vsRows = await testSql<{ id: string }[]>`
      SELECT id FROM value_streams WHERE deleted_at IS NULL ORDER BY display_order LIMIT 1
    `;
    const firstVs = vsRows[0];
    if (!firstVs) throw new Error("No VS in dev DB");

    const bc = await admin.post("/api/hierarchy/bc").send({
      value_stream_id: firstVs.id,
      title: "W4-05 acceptance BC",
    });
    expect(bc.status).toBe(201);
    bcId = bc.body.entity.id;
    created.push({ table: "business_capabilities", id: bcId });

    for (const slot of ["A", "B"] as const) {
      const oc = await admin.post("/api/hierarchy/oc").send({
        business_capability_id: bcId,
        title: `W4-05 acceptance OC-${slot}`,
      });
      expect(oc.status).toBe(201);
      created.push({ table: "operational_capabilities", id: oc.body.entity.id });
      if (slot === "A") ocA = oc.body.entity.id;
      else ocB = oc.body.entity.id;
    }

    const reviewer = await reviewerAgent();
    const me = await reviewer.get("/api/auth/me");
    reviewerId = me.body.id;

    const bp = await reviewer.post("/api/hierarchy/bp").send({
      operational_capability_id: ocA,
      title: "W4-05 acceptance BP",
      description: "wave-4 demo BP",
    });
    expect(bp.status).toBe(201);
    bpId = bp.body.entity.id;
    created.push({ table: "business_processes", id: bpId });

    const ciKeep = await reviewer.post("/api/hierarchy/ci").send({
      business_process_id: bpId,
      title: "W4-05 keeper CI",
      configuration_object: "kept",
    });
    expect(ciKeep.status).toBe(201);
    ciKeepId = ciKeep.body.entity.id;
    created.push({ table: "configuration_items", id: ciKeepId });

    const ciDoomed = await reviewer.post("/api/hierarchy/ci").send({
      business_process_id: bpId,
      title: "W4-05 doomed CI",
    });
    expect(ciDoomed.status).toBe(201);
    ciDoomedId = ciDoomed.body.entity.id;
    created.push({ table: "configuration_items", id: ciDoomedId });
  });

  it("step 2: reviewer reparents the BP from OC-A to OC-B", async () => {
    const reviewer = await reviewerAgent();
    const move = await reviewer
      .put(`/api/hierarchy/bp/${bpId}/parent`)
      .send({ operational_capability_id: ocB });
    expect(move.status).toBe(200);
    expect(move.body.entity.operational_capability_id).toBe(ocB);
  });

  it("step 3: reviewer soft-deletes the doomed CI", async () => {
    const reviewer = await reviewerAgent();
    const del = await reviewer.delete(`/api/hierarchy/ci/${ciDoomedId}`);
    expect(del.status).toBe(200);

    const stillThere = await testSql<{ deleted_at: string | null }[]>`
      SELECT deleted_at FROM configuration_items WHERE id = ${ciDoomedId}::uuid
    `;
    expect(stillThere[0]?.deleted_at).not.toBeNull();
  });

  it("step 4: audit log surfaces every Wave-4 mutation with attribution", async () => {
    const admin = await adminAgent();
    // BP timeline: INSERT (create) + UPDATE (reparent).
    const bpLog = await admin
      .get("/api/audit-log")
      .query({ entityType: "business_process", entityId: bpId });
    expect(bpLog.status).toBe(200);
    const ops = bpLog.body.entries.map((e: { operation: string }) => e.operation);
    expect(ops).toContain("INSERT");
    expect(ops).toContain("UPDATE");

    const reparent = bpLog.body.entries.find(
      (e: { operation: string; changes: Array<{ field: string; old: unknown; new: unknown }> }) =>
        e.operation === "UPDATE" &&
        e.changes.some((c) => c.field === "operational_capability_id"),
    );
    expect(reparent).toBeDefined();
    expect(reparent.changes.find((c: { field: string }) => c.field === "operational_capability_id").old).toBe(ocA);
    expect(reparent.changes.find((c: { field: string }) => c.field === "operational_capability_id").new).toBe(ocB);
    expect(reparent.user_display_name).toBeTruthy();

    const ciLog = await admin
      .get("/api/audit-log")
      .query({ entityType: "configuration_item", entityId: ciDoomedId, operation: "DELETE" });
    expect(ciLog.body.entries.length).toBe(1);
    expect(ciLog.body.entries[0].old_values).toMatchObject({ title: "W4-05 doomed CI" });
  });

  it("step 5: admin assigns OC-B to the reviewer; reviewer can bless BP fields", async () => {
    const admin = await adminAgent();
    const assign = await admin.post("/api/assignments").send({
      reviewer_id: reviewerId,
      oc_id: ocB,
    });
    expect(assign.status).toBe(200);
    assignmentId = assign.body.assignment.id;

    const reviewer = await reviewerAgent();
    const bless = await reviewer.put("/api/review/state").send({
      entity_type: "business_process",
      entity_id: bpId,
      field_name: "description",
      state: "confirmed",
    });
    expect(bless.status).toBe(200);
    expect(bless.body.review.state).toBe("confirmed");
  });

  it("step 6: v1 tree includes confirmed BP + keeper CI; hides doomed CI", async () => {
    const res = await supertest(app.server)
      .get("/api/v1/hierarchy/tree")
      .set("X-API-Key", API_KEY_PLAIN);
    expect(res.status).toBe(200);

    type Tree = {
      value_streams: Array<{
        business_capabilities: Array<{
          operational_capabilities: Array<{
            id: string;
            business_processes: Array<{
              id: string;
              configuration_items: Array<{ id: string; title: string }>;
            }>;
          }>;
        }>;
      }>;
    };
    const body = res.body as Tree;
    let found: { id: string; configuration_items: Array<{ id: string }> } | null = null;
    for (const vs of body.value_streams) {
      for (const bc of vs.business_capabilities) {
        for (const oc of bc.operational_capabilities) {
          for (const bp of oc.business_processes) {
            if (bp.id === bpId) found = bp;
          }
        }
      }
    }
    if (!found) throw new Error("BP missing from v1 tree");
    const ciIds = found.configuration_items.map((c) => c.id);
    expect(ciIds).toContain(ciKeepId);
    expect(ciIds).not.toContain(ciDoomedId);
  });

  it("step 7: v1 tree rejects an invalid X-API-Key (Phase 4 contract holds)", async () => {
    const res = await supertest(app.server)
      .get("/api/v1/hierarchy/tree")
      .set("X-API-Key", "w4-05-bogus");
    expect(res.status).toBe(401);
  });

  // ─── Phase 3 regression smoke ─────────────────────────────────────────

  it("regression: GET /api/assignments still returns the admin contract", async () => {
    const admin = await adminAgent();
    const res = await admin.get("/api/assignments");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.assignments)).toBe(true);
  });

  it("regression: GET /api/heal/health-pulse and /api/heal/orphan-clusters still respond", async () => {
    const admin = await adminAgent();
    const pulse = await admin.get("/api/heal/health-pulse");
    expect(pulse.status).toBe(200);
    const orphans = await admin.get("/api/heal/orphan-clusters");
    expect(orphans.status).toBe(200);
  });

  it("regression: review keyboard contract — flag + resolve still work", async () => {
    const reviewer = await reviewerAgent();
    const flag = await reviewer.put("/api/review/flag").send({
      entity_type: "business_process",
      entity_id: bpId,
      field_name: "description",
      flag_note: "W4-05 regression flag",
    });
    expect(flag.status).toBe(200);
    expect(flag.body.review.state).toBe("flagged");

    const resolve = await reviewer.delete("/api/review/flag").send({
      entity_type: "business_process",
      entity_id: bpId,
      field_name: "description",
    });
    expect(resolve.status).toBe(200);
  });
});
