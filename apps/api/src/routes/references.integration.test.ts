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
let createdRefId: string;

beforeAll(async () => {
  const dbUrl = process.env["DATABASE_URL"] ?? "postgresql://heear:heear@localhost:5432/heear_editor";
  testSql = postgres(dbUrl);

  const vs = await testSql`SELECT id FROM value_streams WHERE deleted_at IS NULL ORDER BY display_order LIMIT 1`;
  const vsRow = vs[0];
  if (!vsRow) throw new Error("seed DB must contain at least one value stream");
  testVsId = vsRow.id as string;

  app = Fastify({ logger: false });
  await registerPlugins(app);
  await registerRoutes(app);
  await app.ready();
});

afterAll(async () => {
  // Clean up test references
  if (createdRefId) {
    await testSql`DELETE FROM entity_references WHERE id = ${createdRefId}`;
  }
  await testSql.end();
  await app.close();
});

describe("references integration tests", () => {
  it("GET /api/references/:type/:id — returns empty array for entity with no refs", async () => {
    const res = await supertest(app.server)
      .get(`/api/references/value_stream/${testVsId}`)
      .expect(200);

    expect(Array.isArray(res.body)).toBe(true);
  });

  it("GET /api/references/:type/:id — returns 400 for invalid entity_type", async () => {
    await supertest(app.server)
      .get(`/api/references/invalid_type/${testVsId}`)
      .expect(400);
  });

  it("POST /api/references — creates a reference", async () => {
    const res = await supertest(app.server)
      .post("/api/references")
      .send({
        entity_type: "value_stream",
        entity_id: testVsId,
        title: "Test EDUCAUSE Reference",
        url: "https://example.com/educause",
        source_type: "EDUCAUSE",
        description: "A test reference for integration testing",
      })
      .expect(201);

    expect(res.body.id).toBeDefined();
    expect(res.body.title).toBe("Test EDUCAUSE Reference");
    expect(res.body.source_type).toBe("EDUCAUSE");
    expect(res.body.url).toBe("https://example.com/educause");
    expect(res.body.entity_type).toBe("value_stream");
    expect(res.body.entity_id).toBe(testVsId);
    createdRefId = res.body.id;
  });

  it("POST /api/references — returns 400 for invalid source_type", async () => {
    await supertest(app.server)
      .post("/api/references")
      .send({
        entity_type: "value_stream",
        entity_id: testVsId,
        title: "Bad ref",
        source_type: "INVALID",
      })
      .expect(400);
  });

  it("GET /api/references/:type/:id — returns the created reference", async () => {
    const res = await supertest(app.server)
      .get(`/api/references/value_stream/${testVsId}`)
      .expect(200);

    expect(res.body.length).toBeGreaterThanOrEqual(1);
    const found = res.body.find((r: Record<string, unknown>) => r.id === createdRefId);
    expect(found).toBeDefined();
    expect(found.title).toBe("Test EDUCAUSE Reference");
  });

  it("PUT /api/references/:id — updates a reference", async () => {
    const res = await supertest(app.server)
      .put(`/api/references/${createdRefId}`)
      .send({ title: "Updated Reference Title", source_type: "HERM" })
      .expect(200);

    expect(res.body.title).toBe("Updated Reference Title");
    expect(res.body.source_type).toBe("HERM");
  });

  it("DELETE /api/references/:id — soft deletes a reference", async () => {
    await supertest(app.server)
      .delete(`/api/references/${createdRefId}`)
      .expect(200);

    // Should no longer appear in list
    const res = await supertest(app.server)
      .get(`/api/references/value_stream/${testVsId}`)
      .expect(200);

    const found = res.body.find((r: Record<string, unknown>) => r.id === createdRefId);
    expect(found).toBeUndefined();
  });

  it("DELETE /api/references/:id — returns 404 for already deleted", async () => {
    await supertest(app.server)
      .delete(`/api/references/${createdRefId}`)
      .expect(404);
  });
});
