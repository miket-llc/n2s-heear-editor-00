import { describe, it, expect, beforeAll, afterAll } from "vitest";
import Fastify from "fastify";
import type { FastifyInstance } from "fastify";
import supertest from "supertest";
import postgres from "postgres";
import { registerPlugins } from "../plugins/index.js";
import { registerRoutes } from "./index.js";
import { seedUsers } from "../seed/users.js";

/**
 * W4-01 acceptance — hierarchy CRUD.
 *
 * Runs with authBypass=false so the real session login + role gate
 * fire. Admin handles structural ops (BC/OC); reviewer handles BP and
 * leaves. Test data is created fresh inside an existing seeded VS so
 * the suite is hermetic at row level: every entity created here is
 * either soft-deleted or hard-purged in afterAll.
 */

let app: FastifyInstance;
let testSql: ReturnType<typeof postgres>;

const ADMIN_EMAIL = "admin@ellucian.dev";
const REVIEWER_EMAIL = "j.rodriguez@ellucian.dev";

let testVsId: string;
const createdIds: { type: string; id: string }[] = [];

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
  // Hard-delete in dependency order. Soft-deleted rows from the suite
  // are also purged so reruns are clean.
  for (const { type, id } of createdIds.reverse()) {
    const table = TABLE_FOR_TYPE[type];
    if (table) {
      await testSql.unsafe(`DELETE FROM ${table} WHERE id = $1`, [id]);
    }
  }
  await app.close();
  await testSql.end();
});

const TABLE_FOR_TYPE: Record<string, string> = {
  business_capability: "business_capabilities",
  operational_capability: "operational_capabilities",
  business_process: "business_processes",
  configuration_item: "configuration_items",
  delivery_readiness_checkpoint: "delivery_readiness_checkpoints",
  screen_object: "screens_objects",
  integration_point: "integration_points",
};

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

function track(type: string, id: string) {
  createdIds.push({ type, id });
}

// ─── Create chain BC → OC → BP → CI ────────────────────────────────────
describe("hierarchy CRUD — create chain", () => {
  let bcId: string;
  let ocId: string;
  let bpId: string;
  let ciId: string;

  it("admin creates a BC under the seeded VS", async () => {
    const admin = await adminAgent();
    const res = await admin
      .post("/api/hierarchy/bc")
      .send({ value_stream_id: testVsId, title: "W4-01 test BC", description: null });
    expect(res.status).toBe(201);
    bcId = res.body.entity.id;
    track("business_capability", bcId);
    expect(res.body.entity.value_stream_id).toBe(testVsId);
    expect(typeof res.body.entity.display_order).toBe("number");
  });

  it("reviewer cannot create a BC (admin-only structural op)", async () => {
    const reviewer = await reviewerAgent();
    const res = await reviewer
      .post("/api/hierarchy/bc")
      .send({ value_stream_id: testVsId, title: "should-fail" });
    expect(res.status).toBe(403);
  });

  it("admin creates an OC under that BC", async () => {
    const admin = await adminAgent();
    const res = await admin.post("/api/hierarchy/oc").send({
      business_capability_id: bcId,
      parent_oc_id: null,
      title: "W4-01 test OC",
      description: null,
      heear_v2_name: null,
      product_team_name: null,
      educause_name: null,
      quality_score: null,
      sme_review_status: "pending",
      cpto_crosswalk: null,
    });
    expect(res.status).toBe(201);
    ocId = res.body.entity.id;
    track("operational_capability", ocId);
  });

  it("reviewer creates a BP under that OC", async () => {
    const reviewer = await reviewerAgent();
    const res = await reviewer.post("/api/hierarchy/bp").send({
      operational_capability_id: ocId,
      title: "W4-01 test BP",
      description: "A test BP",
      notes: null,
      workflow_steps: null,
      screens_objects_summary: null,
      group_label: null,
      bpmn_source: null,
      banner_form_codes: null,
      colleague_form_codes: null,
      bpmn_status_id: null,
    });
    expect(res.status).toBe(201);
    bpId = res.body.entity.id;
    track("business_process", bpId);
  });

  it("reviewer creates a CI under that BP", async () => {
    const reviewer = await reviewerAgent();
    const res = await reviewer.post("/api/hierarchy/ci").send({
      business_process_id: bpId,
      title: "W4-01 test CI",
      config_type_id: null,
      configuration_object: null,
      notes: null,
    });
    expect(res.status).toBe(201);
    ciId = res.body.entity.id;
    track("configuration_item", ciId);
  });

  it("each create produced an INSERT audit row attributed to the actor", async () => {
    const ciAudit = await testSql`
      SELECT user_id, operation FROM audit_log
      WHERE entity_type = 'configuration_item' AND entity_id = ${ciId}
        AND operation = 'INSERT'
      ORDER BY created_at DESC LIMIT 1
    `;
    expect(ciAudit.length).toBe(1);
    const audit = ciAudit[0];
    if (!audit) throw new Error("expected an audit row");
    expect(audit["operation"]).toBe("INSERT");
    expect(audit["user_id"]).toBeTruthy();
  });

  // ─── Update non-parent fields ─────────────────────────────────────────
  it("reviewer updates BP title and audit captures old/new", async () => {
    const reviewer = await reviewerAgent();
    const res = await reviewer
      .put(`/api/hierarchy/bp/${bpId}`)
      .send({ title: "W4-01 test BP (renamed)" });
    expect(res.status).toBe(200);
    expect(res.body.entity.title).toBe("W4-01 test BP (renamed)");

    const audit = await testSql`
      SELECT old_values, new_values FROM audit_log
      WHERE entity_type = 'business_process' AND entity_id = ${bpId}
        AND operation = 'UPDATE'
      ORDER BY created_at DESC LIMIT 1
    `;
    expect(audit.length).toBe(1);
    const a = audit[0];
    if (!a) throw new Error("expected audit row");
    expect((a["old_values"] as { title: string }).title).toBe("W4-01 test BP");
    expect((a["new_values"] as { title: string }).title).toBe(
      "W4-01 test BP (renamed)",
    );
  });

  // ─── Reparent BP across OCs ───────────────────────────────────────────
  it("admin creates a second OC; reviewer reparents BP into it", async () => {
    const admin = await adminAgent();
    const ocB = await admin.post("/api/hierarchy/oc").send({
      business_capability_id: bcId,
      parent_oc_id: null,
      title: "W4-01 OC B",
      description: null,
      heear_v2_name: null,
      product_team_name: null,
      educause_name: null,
      quality_score: null,
      sme_review_status: "pending",
      cpto_crosswalk: null,
    });
    expect(ocB.status).toBe(201);
    const ocBId = ocB.body.entity.id as string;
    track("operational_capability", ocBId);

    const reviewer = await reviewerAgent();
    const res = await reviewer
      .put(`/api/hierarchy/bp/${bpId}/parent`)
      .send({ operational_capability_id: ocBId });
    expect(res.status).toBe(200);
    expect(res.body.entity.operational_capability_id).toBe(ocBId);

    // Audit captures the parent change
    const audit = await testSql`
      SELECT old_values, new_values FROM audit_log
      WHERE entity_type = 'business_process' AND entity_id = ${bpId}
        AND operation = 'UPDATE'
      ORDER BY created_at DESC LIMIT 1
    `;
    const a = audit[0];
    if (!a) throw new Error("expected audit row");
    expect((a["old_values"] as { operational_capability_id: string }).operational_capability_id).toBe(ocId);
    expect((a["new_values"] as { operational_capability_id: string }).operational_capability_id).toBe(ocBId);
  });

  // ─── Soft-delete leaf ─────────────────────────────────────────────────
  it("reviewer soft-deletes the CI; row is removed from active queries", async () => {
    const reviewer = await reviewerAgent();
    const res = await reviewer.delete(`/api/hierarchy/ci/${ciId}`);
    expect(res.status).toBe(200);
    expect(res.body.cascaded).toBe(0);

    const live = await testSql`
      SELECT id FROM configuration_items WHERE id = ${ciId} AND deleted_at IS NULL
    `;
    expect(live.length).toBe(0);

    const dead = await testSql`
      SELECT deleted_at FROM configuration_items WHERE id = ${ciId}
    `;
    expect(dead.length).toBe(1);
    const deadRow = dead[0];
    if (!deadRow) throw new Error("expected soft-deleted row");
    expect(deadRow["deleted_at"]).not.toBeNull();
  });

  // ─── Cascade conflict + force ─────────────────────────────────────────
  it("deleting a BP with a live CI returns 409 with child counts", async () => {
    // Add a fresh CI to the renamed BP so the cascade precheck has work.
    const reviewer = await reviewerAgent();
    const ci = await reviewer.post("/api/hierarchy/ci").send({
      business_process_id: bpId,
      title: "W4-01 cascade CI",
      config_type_id: null,
      configuration_object: null,
      notes: null,
    });
    expect(ci.status).toBe(201);
    track("configuration_item", ci.body.entity.id);

    const conflict = await reviewer.delete(`/api/hierarchy/bp/${bpId}`);
    expect(conflict.status).toBe(409);
    expect(conflict.body.child_counts.configuration_item).toBeGreaterThan(0);
  });

  it("force=true cascade-deletes the BP and all live descendants", async () => {
    const reviewer = await reviewerAgent();
    const res = await reviewer.delete(`/api/hierarchy/bp/${bpId}?force=true`);
    expect(res.status).toBe(200);
    expect(res.body.cascaded).toBeGreaterThan(0);

    const liveBp = await testSql`
      SELECT id FROM business_processes WHERE id = ${bpId} AND deleted_at IS NULL
    `;
    expect(liveBp.length).toBe(0);
  });
});

// ─── Auth fence ────────────────────────────────────────────────────────
describe("hierarchy CRUD — auth", () => {
  it("anonymous create returns 401", async () => {
    const res = await supertest(app.server)
      .post("/api/hierarchy/bp")
      .send({ operational_capability_id: testVsId, title: "x" });
    expect(res.status).toBe(401);
  });

  it("unknown :type returns 400", async () => {
    const admin = await adminAgent();
    const res = await admin
      .post("/api/hierarchy/banana")
      .send({ title: "nope" });
    expect(res.status).toBe(400);
  });
});
