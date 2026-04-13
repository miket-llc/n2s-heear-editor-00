import { describe, it, expect, beforeAll, afterAll } from "vitest";
import Fastify from "fastify";
import type { FastifyInstance } from "fastify";
import supertest from "supertest";
import postgres from "postgres";
import { registerPlugins } from "../plugins/index.js";
import { registerRoutes } from "./index.js";

let app: FastifyInstance;
let testSql: ReturnType<typeof postgres>;
let testVsId: string;
let testBcId: string;
let testBpId: string;

beforeAll(async () => {
  const dbUrl = process.env["DATABASE_URL"] ?? "postgresql://heear:heear@localhost:5432/heear_editor";
  testSql = postgres(dbUrl);

  // Get test IDs from seeded data
  const vs = await testSql`SELECT id FROM value_streams WHERE deleted_at IS NULL ORDER BY display_order LIMIT 1`;
  const vsRow = vs[0];
  if (!vsRow) throw new Error("seed DB must contain at least one value stream");
  testVsId = vsRow.id as string;

  const bc = await testSql`SELECT id FROM business_capabilities WHERE value_stream_id = ${testVsId} AND deleted_at IS NULL ORDER BY display_order LIMIT 1`;
  const bcRow = bc[0];
  if (!bcRow) throw new Error("seed DB must contain at least one BC under the first VS");
  testBcId = bcRow.id as string;

  const oc = await testSql`SELECT id FROM operational_capabilities WHERE business_capability_id = ${testBcId} AND deleted_at IS NULL ORDER BY display_order LIMIT 1`;
  const ocRow = oc[0];
  if (!ocRow) throw new Error("seed DB must contain at least one OC under the first BC");
  const bp = await testSql`SELECT id FROM business_processes WHERE operational_capability_id = ${ocRow.id as string} AND deleted_at IS NULL ORDER BY display_order LIMIT 1`;
  const bpRow = bp[0];
  if (!bpRow) throw new Error("seed DB must contain at least one BP under the first OC");
  testBpId = bpRow.id as string;

  app = Fastify({ logger: false });
  await registerPlugins(app);
  await registerRoutes(app);
  await app.ready();
});

afterAll(async () => {
  await testSql.end();
  await app.close();
});

describe("hierarchy document endpoints", () => {
  it("GET /api/hierarchy/vs/:id/document — returns VS with BC list and completeness", async () => {
    const res = await supertest(app.server)
      .get(`/api/hierarchy/vs/${testVsId}/document`)
      .expect(200);

    expect(res.body.id).toBe(testVsId);
    expect(res.body.title).toBeDefined();
    expect(Array.isArray(res.body.business_capabilities)).toBe(true);
    expect(res.body.business_capabilities.length).toBeGreaterThan(0);

    const bc = res.body.business_capabilities[0];
    expect(bc.id).toBeDefined();
    expect(bc.title).toBeDefined();
    expect(typeof bc.oc_count).toBe("number");
    expect(typeof bc.completeness_pct).toBe("number");
    expect(bc.completeness_pct).toBeGreaterThanOrEqual(0);
    expect(bc.completeness_pct).toBeLessThanOrEqual(100);
  });

  it("GET /api/hierarchy/vs/:id/document — returns 404 for invalid id", async () => {
    await supertest(app.server)
      .get("/api/hierarchy/vs/00000000-0000-0000-0000-000000000099/document")
      .expect(404);
  });

  it("GET /api/hierarchy/bc/:id/document — returns BC with OC list and completeness", async () => {
    const res = await supertest(app.server)
      .get(`/api/hierarchy/bc/${testBcId}/document`)
      .expect(200);

    expect(res.body.id).toBe(testBcId);
    expect(res.body.title).toBeDefined();
    expect(res.body.vs_title).toBeDefined();
    expect(res.body.vs_id).toBeDefined();
    expect(Array.isArray(res.body.operational_capabilities)).toBe(true);
    expect(res.body.operational_capabilities.length).toBeGreaterThan(0);

    const oc = res.body.operational_capabilities[0];
    expect(oc.id).toBeDefined();
    expect(oc.title).toBeDefined();
    expect(typeof oc.bp_count).toBe("number");
    expect(typeof oc.completeness_pct).toBe("number");
    expect(typeof oc.flag_count).toBe("number");
  });

  it("GET /api/hierarchy/bp/:id/document — returns BP with CIs, DRCs, and reviews", async () => {
    const res = await supertest(app.server)
      .get(`/api/hierarchy/bp/${testBpId}/document`)
      .expect(200);

    expect(res.body.id).toBe(testBpId);
    expect(res.body.title).toBeDefined();
    expect(res.body.oc_title).toBeDefined();
    expect(res.body.bc_title).toBeDefined();
    expect(res.body.vs_title).toBeDefined();
    expect(Array.isArray(res.body.reviews)).toBe(true);
    expect(Array.isArray(res.body.configuration_items)).toBe(true);
    expect(Array.isArray(res.body.delivery_readiness_checkpoints)).toBe(true);

    // Each CI should have reviews array
    if (res.body.configuration_items.length > 0) {
      expect(Array.isArray(res.body.configuration_items[0].reviews)).toBe(true);
    }

    // Each DRC should have reviews array
    if (res.body.delivery_readiness_checkpoints.length > 0) {
      expect(Array.isArray(res.body.delivery_readiness_checkpoints[0].reviews)).toBe(true);
    }
  });

  it("GET /api/hierarchy/bp/:id/document — returns 404 for invalid id", async () => {
    await supertest(app.server)
      .get("/api/hierarchy/bp/00000000-0000-0000-0000-000000000099/document")
      .expect(404);
  });
});
