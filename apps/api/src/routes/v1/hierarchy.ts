import type { FastifyInstance, FastifyRequest } from "fastify";
import { requireApiKey } from "../../plugins/api-key-auth.js";
import { getConfirmedTree } from "../../services/v1-tree.service.js";

export async function v1HierarchyRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    "/hierarchy/tree",
    {
      preHandler: requireApiKey,
      config: {
        rateLimit: {
          // Per-key RPM from api_keys.rate_limit_rpm; fall back to 120 when
          // a request somehow reaches this config without a key (401 before).
          max: (request: FastifyRequest) => request.apiKey?.rate_limit_rpm ?? 120,
          timeWindow: "1 minute",
          keyGenerator: (request: FastifyRequest) =>
            request.apiKey?.id ?? request.ip,
        },
      },
    },
    async (_request, reply) => {
      const tree = await getConfirmedTree();
      reply.header("Cache-Control", "private, max-age=60");
      return tree;
    },
  );
}
