import { describe, it, expect, beforeAll, afterAll } from "vitest";
import Fastify from "fastify";
import type { FastifyInstance } from "fastify";
import supertest from "supertest";
import { registerPlugins } from "../plugins/index.js";
import { registerRoutes } from "./index.js";

let app: FastifyInstance;

beforeAll(async () => {
  app = Fastify({ logger: false });
  await registerPlugins(app);
  await registerRoutes(app);
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

describe("quality integration tests", () => {
  it("GET /api/quality/coverage — returns all value streams with completeness", async () => {
    const res = await supertest(app.server)
      .get("/api/quality/coverage")
      .expect(200);

    expect(res.body.value_streams).toBeDefined();
    expect(Array.isArray(res.body.value_streams)).toBe(true);
    expect(res.body.value_streams.length).toBe(6);

    for (const vs of res.body.value_streams) {
      expect(vs.id).toBeDefined();
      expect(vs.title).toBeDefined();
      expect(typeof vs.completeness_pct).toBe("number");
      expect(vs.completeness_pct).toBeGreaterThanOrEqual(0);
      expect(vs.completeness_pct).toBeLessThanOrEqual(100);
      expect(Array.isArray(vs.business_capabilities)).toBe(true);

      for (const bc of vs.business_capabilities) {
        expect(bc.id).toBeDefined();
        expect(typeof bc.completeness_pct).toBe("number");
        expect(typeof bc.confirmed_count).toBe("number");
        expect(typeof bc.total_count).toBe("number");
        expect(typeof bc.flag_count).toBe("number");
      }
    }
  });

  it("GET /api/quality/flags — returns flagged reviews with location breadcrumbs", async () => {
    const res = await supertest(app.server)
      .get("/api/quality/flags")
      .expect(200);

    expect(typeof res.body.total).toBe("number");
    expect(Array.isArray(res.body.flags)).toBe(true);
    expect(res.body.total).toBe(res.body.flags.length);

    for (const flag of res.body.flags) {
      expect(flag.entity_type).toBeDefined();
      expect(flag.entity_id).toBeDefined();
      expect(flag.field_name).toBeDefined();
      expect(flag.reviewer).toBeDefined();
      expect(flag.location).toBeDefined();
      expect(flag.location.oc_id).toBeDefined();
      expect(flag.location.vs_title).toBeDefined();
      expect(flag.location.bc_title).toBeDefined();
    }
  });

  it("GET /api/quality/health — returns correct summary and OC breakdown", async () => {
    const res = await supertest(app.server)
      .get("/api/quality/health")
      .expect(200);

    const { summary, ocs } = res.body;
    expect(summary).toBeDefined();
    expect(typeof summary.ocs_without_bps).toBe("number");
    expect(typeof summary.bps_without_cis).toBe("number");
    expect(typeof summary.bps_without_drcs).toBe("number");
    expect(typeof summary.bps_null_description).toBe("number");
    expect(typeof summary.bps_null_notes).toBe("number");
    expect(typeof summary.ocs_null_lineage).toBe("number");
    expect(typeof summary.total_ocs).toBe("number");
    expect(typeof summary.total_bps).toBe("number");

    // All summary counts non-negative
    expect(summary.ocs_without_bps).toBeGreaterThanOrEqual(0);
    expect(summary.bps_without_cis).toBeGreaterThanOrEqual(0);
    expect(summary.bps_without_drcs).toBeGreaterThanOrEqual(0);
    expect(summary.total_ocs).toBeGreaterThan(0);
    expect(summary.total_bps).toBeGreaterThan(0);

    // OC array length matches total_ocs
    expect(Array.isArray(ocs)).toBe(true);
    expect(ocs.length).toBe(summary.total_ocs);

    for (const oc of ocs) {
      expect(oc.id).toBeDefined();
      expect(oc.title).toBeDefined();
      expect(typeof oc.bp_count).toBe("number");
      expect(typeof oc.avg_ci_per_bp).toBe("number");
      expect(typeof oc.avg_drc_per_bp).toBe("number");
      expect(typeof oc.has_lineage).toBe("boolean");
      expect(typeof oc.completeness_pct).toBe("number");
      expect(typeof oc.flag_count).toBe("number");
    }
  });

  it("all three endpoints respond without error in parallel", async () => {
    const [coverage, flags, health] = await Promise.all([
      supertest(app.server).get("/api/quality/coverage"),
      supertest(app.server).get("/api/quality/flags"),
      supertest(app.server).get("/api/quality/health"),
    ]);

    expect(coverage.status).toBe(200);
    expect(flags.status).toBe(200);
    expect(health.status).toBe(200);
  });
});
