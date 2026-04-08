import type { FastifyInstance } from "fastify";
import { fetchCoverage, fetchFlags, fetchHealth } from "../services/quality.service.js";

export async function qualityRoutes(app: FastifyInstance): Promise<void> {
  // GET /api/quality/coverage — heatmap data
  app.get("/quality/coverage", async () => {
    return fetchCoverage();
  });

  // GET /api/quality/flags — all flagged reviews with location breadcrumbs
  app.get<{
    Querystring: { vs_id?: string; reviewer_id?: string };
  }>("/quality/flags", async (request) => {
    const { vs_id, reviewer_id } = request.query;
    return fetchFlags({ vsId: vs_id, reviewerId: reviewer_id });
  });

  // GET /api/quality/health — model health metrics
  app.get("/quality/health", async () => {
    return fetchHealth();
  });
}
