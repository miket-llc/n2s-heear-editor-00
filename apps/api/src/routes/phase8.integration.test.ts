import { describe, it, expect, beforeAll, afterAll } from "vitest";
import Fastify from "fastify";
import type { FastifyInstance } from "fastify";
import supertest from "supertest";
import postgres from "postgres";
import { registerPlugins } from "../plugins/index.js";
import { registerRoutes } from "./index.js";

let app: FastifyInstance;
let testSql: ReturnType<typeof postgres>;
let testOcId: string;
let testOcExtId: string;
let origLineage: { heear_v2_name: string | null; product_team_name: string | null; educause_name: string | null };
let createdVariantId: string;

beforeAll(async () => {
  const dbUrl = process.env["DATABASE_URL"] ?? "postgresql://heear:heear@localhost:5432/heear_editor";
  testSql = postgres(dbUrl);

  const oc = await testSql`
    SELECT id, external_id, heear_v2_name, product_team_name, educause_name
    FROM operational_capabilities WHERE deleted_at IS NULL
    ORDER BY display_order LIMIT 1
  `;
  const ocRow = oc[0];
  if (!ocRow) throw new Error("seed DB must contain at least one OC");
  testOcId = ocRow.id as string;
  testOcExtId = ocRow.external_id as string;
  origLineage = {
    heear_v2_name: ocRow.heear_v2_name as string | null,
    product_team_name: ocRow.product_team_name as string | null,
    educause_name: ocRow.educause_name as string | null,
  };

  app = Fastify({ logger: false });
  await registerPlugins(app);
  await registerRoutes(app);
  await app.ready();
});

afterAll(async () => {
  // Restore lineage
  await testSql`
    UPDATE operational_capabilities
    SET heear_v2_name = ${origLineage.heear_v2_name},
        product_team_name = ${origLineage.product_team_name},
        educause_name = ${origLineage.educause_name},
        updated_at = now()
    WHERE id = ${testOcId}
  `;
  // Clean up test variants
  await testSql`DELETE FROM content_variants WHERE entity_id = ${testOcId}`;
  // Clean up test node_regions
  await testSql`DELETE FROM node_regions WHERE entity_id = ${testOcId}`;
  await testSql.end();
  await app.close();
});

describe("Phase 8: Lineage + Variants + Regions", () => {
  // --- Lineage fields on OC update ---
  it("PUT /api/content/operational-capabilities/:id — accepts lineage fields", async () => {
    const res = await supertest(app.server)
      .put(`/api/content/operational-capabilities/${testOcId}`)
      .send({
        heear_v2_name: "Test HEEAR 2.0 Name",
        product_team_name: "Test Product Team",
        educause_name: "Test EDUCAUSE Name",
      })
      .expect(200);

    expect(res.body.entity.heear_v2_name).toBe("Test HEEAR 2.0 Name");
    expect(res.body.entity.product_team_name).toBe("Test Product Team");
    expect(res.body.entity.educause_name).toBe("Test EDUCAUSE Name");
  });

  it("PUT /api/content/operational-capabilities/:id — null clears lineage", async () => {
    const res = await supertest(app.server)
      .put(`/api/content/operational-capabilities/${testOcId}`)
      .send({ heear_v2_name: null })
      .expect(200);

    expect(res.body.entity.heear_v2_name).toBeNull();
  });

  // --- Crosswalk CSV import ---
  it("POST /api/import/crosswalk — parses CSV and returns preview", async () => {
    const csv = `external_id,heear_v2_name,product_team_name,educause_name
${testOcExtId},CW HEEAR Name,CW Product Team,CW EDUCAUSE
nonexistent-oc,Foo,Bar,Baz`;

    const res = await supertest(app.server)
      .post("/api/import/crosswalk")
      .attach("file", Buffer.from(csv), "crosswalk.csv");

    if (res.status !== 200) {
      console.error("Crosswalk parse error:", res.body);
    }
    expect(res.status).toBe(200);
    expect(res.body.matched).toBe(1);
    expect(res.body.unmatched).toContain("nonexistent-oc");
    expect(res.body.preview.length).toBe(1);
    expect(res.body.preview[0].heear_v2_name).toBe("CW HEEAR Name");
    expect(res.body.import_id).toBeDefined();

    // Commit the crosswalk
    const commitRes = await supertest(app.server)
      .post("/api/import/crosswalk/commit")
      .send({ import_id: res.body.import_id })
      .expect(200);

    expect(commitRes.body.updated).toBe(1);

    // Verify the OC was updated
    const oc = await testSql`SELECT heear_v2_name, product_team_name FROM operational_capabilities WHERE id = ${testOcId}`;
    const ocRow = oc[0];
    if (!ocRow) throw new Error("expected OC row after crosswalk commit");
    expect(ocRow.heear_v2_name).toBe("CW HEEAR Name");
    expect(ocRow.product_team_name).toBe("CW Product Team");
  });

  it("POST /api/import/crosswalk/commit — returns 404 for expired import", async () => {
    await supertest(app.server)
      .post("/api/import/crosswalk/commit")
      .send({ import_id: "00000000-0000-0000-0000-000000000099" })
      .expect(404);
  });

  // --- Variants CRUD ---
  it("PUT /api/variants — upserts a variant", async () => {
    const res = await supertest(app.server)
      .put("/api/variants")
      .send({
        entity_type: "operational_capability",
        entity_id: testOcId,
        region_code: "CA",
        locale_code: "fr-CA",
        field_name: "title",
        value: "Titre en fran\u00e7ais",
      })
      .expect(200);

    expect(res.body.id).toBeDefined();
    expect(res.body.value).toBe("Titre en fran\u00e7ais");
    expect(res.body.region_code).toBe("CA");
    expect(res.body.locale_code).toBe("fr-CA");
    createdVariantId = res.body.id;
  });

  it("PUT /api/variants — updates existing variant on upsert", async () => {
    const res = await supertest(app.server)
      .put("/api/variants")
      .send({
        entity_type: "operational_capability",
        entity_id: testOcId,
        region_code: "CA",
        locale_code: "fr-CA",
        field_name: "title",
        value: "Titre mis \u00e0 jour",
      })
      .expect(200);

    expect(res.body.value).toBe("Titre mis \u00e0 jour");
    expect(res.body.id).toBe(createdVariantId);
  });

  it("GET /api/variants/:type/:id — lists variants", async () => {
    const res = await supertest(app.server)
      .get(`/api/variants/operational_capability/${testOcId}`)
      .expect(200);

    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThanOrEqual(1);
  });

  it("DELETE /api/variants/:id — deletes a variant", async () => {
    await supertest(app.server)
      .delete(`/api/variants/${createdVariantId}`)
      .expect(200);

    // Verify it's gone
    const res = await supertest(app.server)
      .get(`/api/variants/operational_capability/${testOcId}`)
      .expect(200);

    const found = res.body.find((v: Record<string, unknown>) => v.id === createdVariantId);
    expect(found).toBeUndefined();
  });

  // --- Region applicability ---
  it("GET /api/regions/:type/:id — returns default regions", async () => {
    const res = await supertest(app.server)
      .get(`/api/regions/operational_capability/${testOcId}`)
      .expect(200);

    expect(res.body.applicable_regions).toBeDefined();
    expect(Array.isArray(res.body.applicable_regions)).toBe(true);
    // Default: all 4 regions
    expect(res.body.applicable_regions).toContain("US");
  });

  it("PUT /api/regions/:type/:id — updates region applicability", async () => {
    const res = await supertest(app.server)
      .put(`/api/regions/operational_capability/${testOcId}`)
      .send({ applicable_regions: ["US", "CA"] })
      .expect(200);

    expect(res.body.applicable_regions.sort()).toEqual(["CA", "US"]);

    // Verify GET returns updated
    const getRes = await supertest(app.server)
      .get(`/api/regions/operational_capability/${testOcId}`)
      .expect(200);

    expect(getRes.body.applicable_regions.sort()).toEqual(["CA", "US"]);
  });

  it("PUT /api/regions/:type/:id — filters invalid regions", async () => {
    const res = await supertest(app.server)
      .put(`/api/regions/operational_capability/${testOcId}`)
      .send({ applicable_regions: ["US", "INVALID", "UK"] })
      .expect(200);

    expect(res.body.applicable_regions.sort()).toEqual(["UK", "US"]);
  });
});
