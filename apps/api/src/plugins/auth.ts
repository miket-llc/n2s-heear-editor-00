import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { User } from "@heear/shared";
import { config } from "../config.js";

const DEV_ADMIN_USER: User = {
  id: "00000000-0000-0000-0000-000000000001",
  email: "j.rodriguez@ellucian.dev",
  display_name: "Dr. Janet Rodriguez",
  role: "reviewer",
  created_at: "2024-01-01T00:00:00.000Z",
  updated_at: "2024-01-01T00:00:00.000Z",
};

export async function registerAuth(app: FastifyInstance): Promise<void> {
  app.decorateRequest("user", null);

  app.addHook(
    "onRequest",
    async (request: FastifyRequest, reply: FastifyReply) => {
      if (config.AUTH_BYPASS) {
        request.user = DEV_ADMIN_USER;
        return;
      }
      // Future: validate SAML token
      await reply.code(401).send({ error: "Authentication required" });
    },
  );
}
