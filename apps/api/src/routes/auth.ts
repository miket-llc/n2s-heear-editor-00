import type { FastifyInstance, FastifyRequest } from "fastify";
import { LoginRequestSchema } from "@heear/shared";
import { findUserByEmail } from "../repositories/users.repository.js";

// Narrow the secure-session shape we need without taking a hard type dep.
type SessionRequest = FastifyRequest & {
  session: {
    set: (key: string, value: unknown) => void;
    delete: () => void;
  };
};

export async function authRoutes(app: FastifyInstance): Promise<void> {
  // GET /api/auth/me — current authenticated user
  app.get("/auth/me", async (request, reply) => {
    if (!request.user) {
      return reply.code(401).send({ error: "Authentication required" });
    }
    return request.user;
  });

  // POST /api/auth/login — dev-mode login by email lookup. No passwords.
  // SAML SSO is the production target; this endpoint is the only path during
  // Phase 3 and is the foundation for assignments + per-user review state.
  app.post("/auth/login", async (request, reply) => {
    const parsed = LoginRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: "Invalid login payload", details: parsed.error.flatten() });
    }

    const user = await findUserByEmail(parsed.data.email);
    if (!user) {
      return reply.code(401).send({ error: "Unknown user" });
    }

    (request as SessionRequest).session.set("user", user);
    return { user };
  });

  // POST /api/auth/logout — clear the session cookie.
  app.post("/auth/logout", async (request) => {
    (request as SessionRequest).session.delete();
    return { ok: true as const };
  });
}
