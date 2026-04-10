import type { FastifyInstance, FastifyRequest } from "fastify";
import {
  ImpersonateRequestSchema,
  LoginRequestSchema,
  type Impersonator,
  type MeResponse,
} from "@heear/shared";
import { config } from "../config.js";
import {
  findUserByEmail,
  findUserById,
  listUsers,
  listUsersByRole,
} from "../repositories/users.repository.js";
import {
  endImpersonation,
  startImpersonation,
} from "../services/auth.service.js";
import { requireRole } from "../plugins/auth.js";

// Narrow the secure-session shape we need without taking a hard type dep.
type SessionRequest = FastifyRequest & {
  session: {
    set: (key: string, value: unknown) => void;
    get: (key: string) => unknown;
    delete: () => void;
  };
};

export async function authRoutes(app: FastifyInstance): Promise<void> {
  // ─── GET /api/auth/me ────────────────────────────────────────────────
  // Returns the *acting* user plus impersonator (if any). The frontend
  // uses `impersonated_by` to render the persistent red banner.
  app.get("/auth/me", async (request, reply) => {
    if (!request.user) {
      return reply.code(401).send({ error: "Authentication required" });
    }
    const me: MeResponse = {
      ...request.user,
      impersonated_by: request.impersonatedBy,
    };
    return me;
  });

  // ─── POST /api/auth/login ────────────────────────────────────────────
  // Dev-mode login by email lookup. No passwords. SAML SSO is the prod
  // target. Login always clears `impersonated_by` so a fresh login can
  // never inherit a stale impersonation marker.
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

    const session = (request as SessionRequest).session;
    session.set("user", user);
    session.set("impersonated_by", null);
    return { user };
  });

  // ─── POST /api/auth/logout ───────────────────────────────────────────
  // Clears the entire session — works while impersonating (drops both
  // the acting user and the impersonator in one shot).
  app.post("/auth/logout", async (request) => {
    (request as SessionRequest).session.delete();
    return { ok: true as const };
  });

  // ─── GET /api/auth/users ─────────────────────────────────────────────
  // Login picker. Public so the /login page can render before there is a
  // session. Gated by DEV_LOGIN_ENABLED — production environments return
  // 404 so user enumeration is impossible.
  app.get("/auth/users", async (_request, reply) => {
    if (!config.DEV_LOGIN_ENABLED) {
      return reply.code(404).send({ error: "Not found" });
    }
    const users = await listUsers();
    return { users };
  });

  // ─── GET /api/auth/impersonate-targets ───────────────────────────────
  // Admin-only list of accounts an admin may impersonate (reviewer
  // whitelist). When the caller is currently impersonating, requireRole
  // rejects (acting user is the reviewer, not the admin) — the admin
  // must exit impersonation first to start a new one.
  app.get(
    "/auth/impersonate-targets",
    { preHandler: requireRole("admin") },
    async () => {
      const users = await listUsersByRole("reviewer");
      return { users };
    },
  );

  // ─── POST /api/auth/impersonate ──────────────────────────────────────
  // Admin assumes a reviewer's identity. Three rejection paths matter:
  //   - 409 Conflict if already impersonating (no nesting)
  //   - 403 Forbidden if caller is not an admin
  //   - 403 Forbidden if target is not a reviewer (whitelist, not blacklist)
  // We do NOT use the requireRole preHandler here because the nested
  // rejection has to be checked first to return the right HTTP code.
  app.post("/auth/impersonate", async (request, reply) => {
    const caller = request.user;
    if (!caller) {
      return reply.code(401).send({ error: "Authentication required" });
    }

    // Nested rejection: must exit current impersonation before starting a
    // new one. Checked before the role check so the error is informative.
    if (request.impersonatedBy) {
      return reply.code(409).send({
        error: "Already impersonating; exit current session first",
        impersonating_as: caller.display_name,
      });
    }

    if (caller.role !== "admin") {
      return reply
        .code(403)
        .send({ error: "Forbidden: requires role admin" });
    }

    const parsed = ImpersonateRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: "Invalid impersonate payload", details: parsed.error.flatten() });
    }

    const result = await startImpersonation({
      admin: caller,
      targetUserId: parsed.data.user_id,
    });

    if (result.kind === "not_found") {
      return reply.code(404).send({ error: "Target user not found" });
    }
    if (result.kind === "not_a_reviewer") {
      return reply.code(403).send({
        error: "Only reviewers may be impersonated",
        target_role: result.targetRole,
      });
    }

    const session = (request as SessionRequest).session;
    session.set("user", result.acting);
    session.set("impersonated_by", result.impersonator);

    const me: MeResponse = {
      ...result.acting,
      impersonated_by: result.impersonator,
    };
    return me;
  });

  // ─── POST /api/auth/impersonate/exit ─────────────────────────────────
  // Drop the acting reviewer, restore the original admin identity. This
  // is one of two routes the read-only-while-impersonating mutation
  // guard explicitly allows through.
  app.post("/auth/impersonate/exit", async (request, reply) => {
    const acting = request.user;
    const impersonator = request.impersonatedBy;
    if (!acting || !impersonator) {
      return reply.code(400).send({ error: "Not currently impersonating" });
    }

    await endImpersonation({ admin: impersonator, acting });

    // Restore admin identity. We need a full User shape for the session,
    // not just an Impersonator — promote the impersonator back by reading
    // it as the new acting user. Since impersonator only carries the
    // public summary fields, the admin's full record gets re-hydrated on
    // the next /auth/me from the session payload below.
    const adminUser = await reHydrateAdmin(impersonator);
    const session = (request as SessionRequest).session;
    session.set("user", adminUser);
    session.set("impersonated_by", null);

    return { ok: true as const };
  });
}

/**
 * Look the admin up by id so the session restored after exit-impersonation
 * has the full User shape (created_at/updated_at, fresh email, etc.) rather
 * than the Impersonator summary we kept in the session for the banner.
 */
async function reHydrateAdmin(impersonator: Impersonator) {
  const fresh = await findUserById(impersonator.id);
  if (fresh) return fresh;
  // Fallback: if the admin row vanished mid-session (deactivation), best we
  // can do is reconstruct enough fields from the impersonator to log the
  // user out cleanly on the next request. This path should be unreachable
  // in practice — flagged here so a future audit catches it.
  return {
    id: impersonator.id,
    email: "unknown@deleted",
    display_name: impersonator.display_name,
    role: impersonator.role,
    created_at: new Date(0).toISOString(),
    updated_at: new Date(0).toISOString(),
  };
}
