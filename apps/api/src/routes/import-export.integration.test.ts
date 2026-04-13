import { describe, it, expect, beforeAll, afterAll } from "vitest";
import Fastify from "fastify";
import type { FastifyInstance } from "fastify";
import supertest from "supertest";
import postgres from "postgres";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { registerPlugins } from "../plugins/index.js";
import { registerRoutes } from "./index.js";

let app: FastifyInstance;
let testSql: ReturnType<typeof postgres>;

const __dirname = path.dirname(fileURLToPath(import.meta.url));

beforeAll(async () => {
  const dbUrl = process.env["DATABASE_URL"] ?? "postgresql://heear:heear@localhost:5432/heear_editor";
  testSql = postgres(dbUrl);

  app = Fastify({ logger: false });
  await registerPlugins(app);
  await registerRoutes(app);
  await app.ready();
});

afterAll(async () => {
  await testSql.end();
  await app.close();
});

const seedFile = path.resolve(__dirname, "../../../../seed-data/heear_enduser_business_processes_v25_7.xlsx");
const seedFileExists = fs.existsSync(seedFile);

describe("import/export integration tests", () => {
  it("POST /api/import/parse — parses the canonical seed file and returns a valid diff", async () => {
    if (!seedFileExists) return;

    const res = await supertest(app.server)
      .post("/api/import/parse")
      .attach("file", seedFile)
      .expect(200);

    expect(res.body.valid).toBe(true);
    expect(res.body.errors).toEqual([]);
    expect(res.body.diff).toBeDefined();
    expect(res.body.diff.import_id).toBeDefined();
    expect(res.body.diff.summary).toBeDefined();
    expect(typeof res.body.diff.summary.unchanged).toBe("number");
    // Since this is the same file that seeded the DB, most entities should be unchanged
    expect(res.body.diff.summary.unchanged).toBeGreaterThan(0);
  });

  it("POST /api/import/commit — returns 404 for expired/unknown import_id", async () => {
    await supertest(app.server)
      .post("/api/import/commit")
      .send({ import_id: "00000000-0000-0000-0000-000000000099" })
      .expect(404);
  });

  it("POST /api/import/commit — commits a parsed import successfully", async () => {
    if (!seedFileExists) return;

    // First parse
    const parseRes = await supertest(app.server)
      .post("/api/import/parse")
      .attach("file", seedFile)
      .expect(200);

    const importId = parseRes.body.diff.import_id as string;

    // Then commit
    const commitRes = await supertest(app.server)
      .post("/api/import/commit")
      .send({ import_id: importId })
      .expect(200);

    expect(commitRes.body.counts).toBeDefined();
    expect(typeof commitRes.body.counts.inserted).toBe("number");
    expect(typeof commitRes.body.counts.updated).toBe("number");
    expect(typeof commitRes.body.counts.skipped).toBe("number");
  });

  it("GET /api/import/history — returns import history", async () => {
    const res = await supertest(app.server)
      .get("/api/import/history")
      .expect(200);

    expect(Array.isArray(res.body)).toBe(true);
  });

  it("POST /api/export — exports the full model as xlsx", async () => {
    const res = await supertest(app.server)
      .post("/api/export")
      .send({ scope: "full", region: "all" })
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);

    expect(res.headers["content-type"]).toContain(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(res.headers["content-disposition"]).toContain("heear_export_");
    expect((res.body as Buffer).length).toBeGreaterThan(1000);
  });

  it("POST /api/export — exports scoped to an OC", async () => {
    const ocs = await testSql`
      SELECT id FROM operational_capabilities WHERE deleted_at IS NULL LIMIT 1
    `;
    const firstOc = ocs[0];
    if (!firstOc) throw new Error("expected at least one OC");
    const ocId = firstOc.id as string;

    const res = await supertest(app.server)
      .post("/api/export")
      .send({
        scope: { type: "operational_capability", id: ocId },
        region: "all",
      })
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);

    expect(res.headers["content-type"]).toContain(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
  });

  it("round-trip: export then re-import shows entities as unchanged", async () => {
    // Get a real OC with BPs
    const ocs = await testSql`
      SELECT oc.id FROM operational_capabilities oc
      WHERE oc.deleted_at IS NULL
        AND EXISTS (
          SELECT 1 FROM business_processes bp
          WHERE bp.operational_capability_id = oc.id AND bp.deleted_at IS NULL
        )
      LIMIT 1
    `;
    const firstOc = ocs[0];
    if (!firstOc) throw new Error("expected at least one OC with BPs");
    const ocId = firstOc.id as string;

    // Export the OC
    const exportRes = await supertest(app.server)
      .post("/api/export")
      .send({
        scope: { type: "operational_capability", id: ocId },
        region: "all",
      })
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);

    const exportBuffer = exportRes.body as Buffer;

    // Write to temp file for supertest attach
    const tmpFile = path.join("/tmp", "heear-round-trip-test.xlsx");
    fs.writeFileSync(tmpFile, exportBuffer);

    // Re-import the exported file
    const parseRes = await supertest(app.server)
      .post("/api/import/parse")
      .attach("file", tmpFile)
      .expect(200);

    expect(parseRes.body.valid).toBe(true);

    // BPs from the export should be present
    const diff = parseRes.body.diff;
    const bpEntries = diff.entities.business_processes as Array<{ status: string }>;
    expect(bpEntries.length).toBeGreaterThan(0);

    // Most should be unchanged since they match the DB
    const unchanged = bpEntries.filter((e) => e.status === "unchanged").length;
    expect(unchanged).toBeGreaterThan(0);

    // Clean up
    fs.unlinkSync(tmpFile);
  });
});
