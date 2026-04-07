import type { FastifyInstance } from "fastify";

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.get("/auth/me", async (request, reply) => {
    if (!request.user) {
      return reply.code(401).send({ error: "Authentication required" });
    }
    return request.user;
  });
}
