import type { FastifyInstance } from "fastify";
import { fetchTree, fetchOcDetail, fetchNodeDetail, fetchCisByOc, fetchDrcsByOc, fetchVsDocument, fetchBcDocument, fetchBpDocument } from "../services/hierarchy.service.js";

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

  // GET /api/hierarchy/oc/:id/configuration-items — CIs under an OC
  app.get<{ Params: { id: string } }>(
    "/hierarchy/oc/:id/configuration-items",
    async (request) => {
      return fetchCisByOc(request.params.id);
    },
  );

  // GET /api/hierarchy/oc/:id/delivery-readiness-checkpoints — DRCs under an OC
  app.get<{ Params: { id: string } }>(
    "/hierarchy/oc/:id/delivery-readiness-checkpoints",
    async (request) => {
      return fetchDrcsByOc(request.params.id);
    },
  );

  // GET /api/hierarchy/vs/:id/document — VS document with BC list
  app.get<{ Params: { id: string } }>("/hierarchy/vs/:id/document", async (request, reply) => {
    const doc = await fetchVsDocument(request.params.id);
    if (!doc) return reply.code(404).send({ error: "Not found" });
    return doc;
  });

  // GET /api/hierarchy/bc/:id/document — BC document with OC list
  app.get<{ Params: { id: string } }>("/hierarchy/bc/:id/document", async (request, reply) => {
    const doc = await fetchBcDocument(request.params.id);
    if (!doc) return reply.code(404).send({ error: "Not found" });
    return doc;
  });

  // GET /api/hierarchy/bp/:id/document — BP document with CIs, DRCs, reviews
  app.get<{ Params: { id: string } }>("/hierarchy/bp/:id/document", async (request, reply) => {
    const doc = await fetchBpDocument(request.params.id);
    if (!doc) return reply.code(404).send({ error: "Not found" });
    return doc;
  });
}
