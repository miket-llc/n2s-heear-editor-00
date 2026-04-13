import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { queryAuditLog } from "../services/audit-log.service.js";

const QuerySchema = z.object({
  entityType: z.string().min(1).max(50).optional(),
  entityId: z.string().uuid().optional(),
  userId: z.string().uuid().optional(),
  operation: z.enum(["INSERT", "UPDATE", "DELETE"]).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

export async function auditLogRoutes(app: FastifyInstance): Promise<void> {
  app.get("/audit-log", async (request, reply) => {
    if (!request.user) return reply.code(401).send({ error: "Authentication required" });

    const parsed = QuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid query", details: parsed.error.issues });
    }

    const result = await queryAuditLog(parsed.data);
    return result;
  });
}
