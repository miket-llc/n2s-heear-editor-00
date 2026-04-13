import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Impersonator, User, UserRole } from "@heear/shared";
import { config } from "../config.js";

/**
 * Routes that must work without an authenticated session. Health check is
 * for liveness probes; the two auth endpoints bootstrap the session itself.
 *
 * Auditable single source of truth — if you add a public endpoint, add it
 * here. Route-level config (`{ config: { public: true } }`) is not worth
 * the plumbing for a list this small.
 *
 * Note: GET /api/auth/users is also public (DEV_LOGIN_ENABLED-gated) so the
 * login picker can render before there is a session. The route handler
 * itself enforces the env-flag gate; the allowlist just lets the request
 * through the auth hook.
 */
const PUBLIC_ROUTES: ReadonlySet<string> = new Set([
  "/api/health",
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/users",
]);

/**
 * Mutating routes the read-only-while-impersonating guard lets through.
 * Two are escape hatches:
 *   - /api/auth/logout       — drops the entire session (always works)
 *   - /api/auth/impersonate/exit — drops the impersonation marker
 *
 * One is delegated-rejection: the route handler responds with 409 if the
 * caller is already impersonating, which is more informative than the
 * generic 403 the guard would emit.
 *   - /api/auth/impersonate  — handler enforces nested rejection itself
 *
 * Every other mutation is denied while `impersonated_by` is set.
 */
const IMPERSONATION_PASSTHROUGH_ROUTES: ReadonlySet<string> = new Set([
  "/api/auth/logout",
  "/api/auth/impersonate",
  "/api/auth/impersonate/exit",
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
  app.decorateRequest("impersonatedBy", null);

  app.addHook(
    "onRequest",
    async (request: FastifyRequest, reply: FastifyReply) => {
      if (bypass) {
        request.user = DEV_ADMIN_USER;
        request.impersonatedBy = null;
        return;
      }

      const url = request.routeOptions.url ?? request.url;

      // Public routes that must work without a session.
      if (PUBLIC_ROUTES.has(url)) {
        // Still hydrate user if a session cookie is present, but never reject.
        request.user = readSessionUser(request);
        request.impersonatedBy = readImpersonatedBy(request);
        return;
      }

      // W4-04: the /api/v1/ namespace authenticates with an API key, not a
      // session. Let those requests through; per-route preHandlers (e.g.
      // requireApiKey) enforce the key check before the handler runs.
      if (url.startsWith("/api/v1/")) {
        return;
      }

      const user = readSessionUser(request);
      if (!user) {
        await reply.code(401).send({ error: "Authentication required" });
        return;
      }
      request.user = user;
      request.impersonatedBy = readImpersonatedBy(request);

      // Read-only mode while impersonating: any mutation other than the
      // passthrough routes (escape hatches + delegated-rejection routes)
      // is rejected. This is the security gate that lets us ship admin
      // impersonation without giving admins write authority over other
      // users' content.
      if (
        request.impersonatedBy &&
        !isReadOnlyMethod(request.method) &&
        !IMPERSONATION_PASSTHROUGH_ROUTES.has(url)
      ) {
        await reply.code(403).send({
          error: "Read-only while impersonating",
          impersonating_as: request.user.display_name,
          impersonated_by: request.impersonatedBy.display_name,
        });
        return;
      }
    },
  );
}

function isReadOnlyMethod(method: string): boolean {
  return method === "GET" || method === "HEAD" || method === "OPTIONS";
}

/** Narrow secure-session shape so handlers can call set/get without a hard dep. */
type SessionLike = {
  get: (key: string) => unknown;
  set: (key: string, value: unknown) => void;
  delete: () => void;
};

function getSession(request: FastifyRequest): SessionLike | null {
  const session = (request as FastifyRequest & { session?: SessionLike })
    .session;
  return session ?? null;
}

/** Read the acting-user payload off the secure session cookie, if present. */
function readSessionUser(request: FastifyRequest): User | null {
  const session = getSession(request);
  if (!session) return null;
  const stored = session.get("user");
  if (!stored || typeof stored !== "object") return null;
  return stored as User;
}

/** Read the impersonator (the admin behind the curtain), if present. */
function readImpersonatedBy(request: FastifyRequest): Impersonator | null {
  const session = getSession(request);
  if (!session) return null;
  const stored = session.get("impersonated_by");
  if (!stored || typeof stored !== "object") return null;
  return stored as Impersonator;
}

/**
 * Fastify preHandler that rejects requests whose authenticated user does not
 * hold one of the required roles. Apply per-route on mutating endpoints.
 *
 *   app.post("/admin/thing", { preHandler: requireRole("admin") }, ...)
 *
 * Important: this checks `request.user.role`, which is the *acting* user.
 * When an admin is impersonating a reviewer, requireRole("admin") will
 * reject — that is intentional and aligns with the read-only-while-
 * impersonating guard above.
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
