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
  const dbUrl =
    process.env["DATABASE_URL"] ??
    "postgresql://heear:heear@localhost:5432/heear_editor";
  testSql = postgres(dbUrl);

  const bps = await testSql`
    SELECT id FROM business_processes WHERE deleted_at IS NULL
    ORDER BY id LIMIT 1
  `;
  if (!bps[0]) throw new Error("No BPs — run make seed");
  testBpId = bps[0].id as string;

  app = Fastify({ logger: false });
  await registerPlugins(app);
  await registerRoutes(app);
  await app.ready();
});

afterAll(async () => {
  await testSql.end();
  await app.close();
});

describe("ai-generate integration tests", () => {
  it("GET /api/ai-generate/status — returns enabled status", async () => {
    const res = await supertest(app.server)
      .get("/api/ai-generate/status")
      .expect(200);

    expect(res.body).toHaveProperty("enabled");
    expect(typeof res.body.enabled).toBe("boolean");
  });

  it("POST /api/ai-generate/bp/:bpId — returns 503 when API key is not set", async () => {
    // This test runs when ANTHROPIC_API_KEY is not set (the common CI case)
    if (process.env["ANTHROPIC_API_KEY"]) {
      // Skip — actual generation tested separately
      return;
    }

    const res = await supertest(app.server)
      .post(`/api/ai-generate/bp/${testBpId}`)
      .send({ ci_count: 2, drc_count: 1 })
      .expect(503);

    expect(res.body.error).toContain("not configured");
  });

  it("POST /api/ai-generate/bp/invalid-uuid — returns 400", async () => {
    const res = await supertest(app.server)
      .post("/api/ai-generate/bp/not-a-uuid")
      .send({ ci_count: 2, drc_count: 1 })
      .expect(400);

    expect(res.body.error).toContain("Invalid");
  });

  it("POST /api/ai-generate/bp/:bpId — returns 400 for invalid body", async () => {
    // ci_count out of range
    if (!process.env["ANTHROPIC_API_KEY"]) return;

    const res = await supertest(app.server)
      .post(`/api/ai-generate/bp/${testBpId}`)
      .send({ ci_count: 100 })
      .expect(400);

    expect(res.body.error).toContain("Invalid");
  });

  it("POST /api/ai-generate/bp/:nonExistent — returns 404", async () => {
    if (!process.env["ANTHROPIC_API_KEY"]) return;

    await supertest(app.server)
      .post("/api/ai-generate/bp/00000000-0000-0000-0000-000000000099")
      .send({ ci_count: 2, drc_count: 1 })
      .expect(404);
  });
});
