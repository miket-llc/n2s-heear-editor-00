import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { User, UserRole } from "@heear/shared";
import { config } from "../config.js";

/**
 * Routes that must work without an authenticated session. Health check is
 * for liveness probes; the two auth endpoints bootstrap the session itself.
 *
 * Auditable single source of truth — if you add a public endpoint, add it
 * here. Route-level config (`{ config: { public: true } }`) is not worth
 * the plumbing for a list this small.
 */
const PUBLIC_ROUTES: ReadonlySet<string> = new Set([
  "/api/health",
  "/api/auth/login",
  "/api/auth/logout",
]);

// Hardcoded user injected when AUTH_BYPASS=true. Kept here so the R-10 grep
// gate can fence it to this file. CI and the existing integration test suite
// rely on this path; the dev default is now real session login (R-01).
const DEV_ADMIN_USER: User = {
  id: "00000000-0000-0000-0000-000000000001",
  email: "j.rodriguez@ellucian.dev",
  display_name: "Dr. Janet Rodriguez",
  role: "reviewer",
  created_at: "2024-01-01T00:00:00.000Z",
  updated_at: "2024-01-01T00:00:00.000Z",
};

export interface RegisterAuthOptions {
  /** Override config.AUTH_BYPASS — used by integration tests to exercise the
   *  real login flow even when the surrounding suite runs with bypass on. */
  bypass?: boolean;
}

export async function registerAuth(
  app: FastifyInstance,
  opts: RegisterAuthOptions = {},
): Promise<void> {
  const bypass = opts.bypass ?? config.AUTH_BYPASS;

  app.decorateRequest("user", null);

  app.addHook(
    "onRequest",
    async (request: FastifyRequest, reply: FastifyReply) => {
      if (bypass) {
        request.user = DEV_ADMIN_USER;
        return;
      }

      // Public routes that must work without a session.
      const url = request.routeOptions.url ?? request.url;
      if (PUBLIC_ROUTES.has(url)) {
        // Still hydrate user if a session cookie is present, but never reject.
        request.user = readSessionUser(request);
        return;
      }

      const user = readSessionUser(request);
      if (!user) {
        await reply.code(401).send({ error: "Authentication required" });
        return;
      }
      request.user = user;
    },
  );
}

/** Read the user payload off the secure session cookie, if present. */
function readSessionUser(request: FastifyRequest): User | null {
  // request.session is provided by @fastify/secure-session once registered.
  const session = (request as FastifyRequest & {
    session?: { get: (key: string) => unknown };
  }).session;
  if (!session) return null;
  const stored = session.get("user");
  if (!stored || typeof stored !== "object") return null;
  return stored as User;
}

/**
 * Fastify preHandler that rejects requests whose authenticated user does not
 * hold one of the required roles. Apply per-route on mutating endpoints.
 *
 *   app.post("/admin/thing", { preHandler: requireRole("admin") }, ...)
 */
export function requireRole(...roles: UserRole[]) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const user = request.user;
    if (!user) {
      await reply.code(401).send({ error: "Authentication required" });
      return;
    }
    if (!roles.includes(user.role)) {
      await reply
        .code(403)
        .send({ error: `Forbidden: requires role ${roles.join(" or ")}` });
      return;
    }
  };
}
