import type { FastifyInstance } from "fastify";
import { fetchStoriesByOc, fetchStoriesByBp } from "../services/stories.service.js";

export async function storiesRoutes(app: FastifyInstance): Promise<void> {
  // GET /api/hierarchy/oc/:ocId/stories
  app.get<{
    Params: { ocId: string };
    Querystring: {
      limit?: string;
      offset?: string;
      module?: string;
      triage_action?: string;
    };
  }>("/hierarchy/oc/:ocId/stories", async (request) => {
    const { ocId } = request.params;
    const { module, triage_action } = request.query;
    const limit = Math.min(parseInt(request.query.limit ?? "50", 10) || 50, 200);
    const offset = parseInt(request.query.offset ?? "0", 10) || 0;
    return fetchStoriesByOc(ocId, { limit, offset, module, triage_action });
  });

  // GET /api/hierarchy/bp/:bpId/stories
  app.get<{
    Params: { bpId: string };
    Querystring: { limit?: string; offset?: string };
  }>("/hierarchy/bp/:bpId/stories", async (request) => {
    const { bpId } = request.params;
    const limit = Math.min(parseInt(request.query.limit ?? "50", 10) || 50, 200);
    const offset = parseInt(request.query.offset ?? "0", 10) || 0;
    return fetchStoriesByBp(bpId, { limit, offset });
  });
}
