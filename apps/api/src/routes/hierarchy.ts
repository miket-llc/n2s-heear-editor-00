import type { FastifyInstance } from "fastify";
import { fetchTree, fetchOcDetail, fetchNodeDetail } from "../services/hierarchy.service.js";

export async function hierarchyRoutes(app: FastifyInstance): Promise<void> {
  // GET /api/hierarchy/tree — full or lazy-loaded tree
  app.get<{
    Querystring: {
      parent_id?: string;
      parent_type?: string;
      search?: string;
      full?: string;
    };
  }>("/hierarchy/tree", async (request) => {
    const { parent_id, parent_type, search, full } = request.query;
    return fetchTree({
      parentId: parent_id,
      parentType: parent_type,
      search,
      full: full === "true",
    });
  });

  // GET /api/hierarchy/oc/:id — OC detail with children, reviews, breadcrumb
  app.get<{ Params: { id: string } }>("/hierarchy/oc/:id", async (request, reply) => {
    const detail = await fetchOcDetail(request.params.id);
    if (!detail) {
      return reply.code(404).send({ error: "Not found" });
    }
    return detail;
  });

  // GET /api/hierarchy/:type/:id — generic node detail
  app.get<{ Params: { type: string; id: string } }>(
    "/hierarchy/:type/:id",
    async (request, reply) => {
      const node = await fetchNodeDetail(request.params.type, request.params.id);
      if (!node) {
        return reply.code(404).send({ error: "Not found" });
      }
      return node;
    },
  );
}
