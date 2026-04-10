import type { FastifyInstance } from "fastify";
import {
  AssignmentStatusSchema,
  BulkCreateAssignmentRequestSchema,
  CreateAssignmentRequestSchema,
  UpdateAssignmentRequestSchema,
} from "@heear/shared";
import { z } from "zod";
import { requireRole } from "../plugins/auth.js";
import {
  AssignmentNotFoundError,
  AssignmentOwnershipError,
  BulkScopeNotFoundError,
  bulkCreateAssignments,
  createAssignment,
  deleteAssignmentById,
  getMyAssignments,
  listAssignments,
  updateAssignmentStatus,
} from "../services/assignments.service.js";

/**
 * R-03 — Assignment routes.
 *
 * Authorization summary:
 *   GET    /assignments/me              any authenticated user
 *   GET    /assignments                  admin only (requireRole)
 *   POST   /assignments                  admin only (requireRole)
 *   POST   /assignments/bulk             admin only (requireRole)
 *   PUT    /assignments/:id              admin OR assigned reviewer
 *                                          (service-layer ownership check)
 *   DELETE /assignments/:id              admin only (requireRole)
 *
 * The read-only-while-impersonating mutation guard lives in the auth
 * plugin onRequest hook and runs before any of the route preHandlers.
 * Mutations attempted while impersonating return 403 with the body shape
 * `{ error: "Read-only while impersonating", ... }`. Test 7 pins that.
 */

const ListQuerySchema = z.object({
  reviewer_id: z.string().uuid().optional(),
  status: AssignmentStatusSchema.optional(),
  limit: z.coerce.number().int().positive().max(1000).optional(),
  offset: z.coerce.number().int().nonnegative().optional(),
});

const IdParamsSchema = z.object({
  id: z.string().uuid(),
});

export async function assignmentsRoutes(app: FastifyInstance): Promise<void> {
  // ─── GET /api/assignments/me ─────────────────────────────────────────
  // Reads request.user.id, never a query param. When an admin is
  // impersonating a reviewer, request.user IS the reviewer, so the
  // acting reviewer's queue comes back automatically.
  app.get("/assignments/me", async (request, reply) => {
    const user = request.user;
    if (!user) {
      return reply.code(401).send({ error: "Authentication required" });
    }
    const assignments = await getMyAssignments(user.id);
    return { assignments };
  });

  // ─── GET /api/assignments?reviewer_id=&status= ───────────────────────
  // Admin cross-reviewer view. requireRole rejects non-admin (and rejects
  // an impersonating admin too — the acting role is reviewer in that
  // case, which is intentional and aligns with the read-only guard).
  app.get(
    "/assignments",
    { preHandler: requireRole("admin") },
    async (request, reply) => {
      const parsed = ListQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ error: "Invalid query", details: parsed.error.flatten() });
      }
      const assignments = await listAssignments({
        reviewerId: parsed.data.reviewer_id,
        status: parsed.data.status,
        limit: parsed.data.limit,
        offset: parsed.data.offset,
      });
      return { assignments };
    },
  );

  // ─── POST /api/assignments ───────────────────────────────────────────
  // Idempotent on (oc_id, reviewer_id). Returns 200 with the existing row
  // when a duplicate is attempted, NOT 409 — bulk-assign re-runs must be
  // safe.
  app.post(
    "/assignments",
    { preHandler: requireRole("admin") },
    async (request, reply) => {
      const user = request.user;
      if (!user) {
        return reply.code(401).send({ error: "Authentication required" });
      }
      const parsed = CreateAssignmentRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ error: "Invalid payload", details: parsed.error.flatten() });
      }

      const result = await createAssignment({
        ocId: parsed.data.oc_id,
        reviewerId: parsed.data.reviewer_id,
        actingUserId: user.id,
      });
      return { assignment: result.assignment };
    },
  );

  // ─── POST /api/assignments/bulk ──────────────────────────────────────
  app.post(
    "/assignments/bulk",
    { preHandler: requireRole("admin") },
    async (request, reply) => {
      const user = request.user;
      if (!user) {
        return reply.code(401).send({ error: "Authentication required" });
      }
      const parsed = BulkCreateAssignmentRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ error: "Invalid payload", details: parsed.error.flatten() });
      }

      try {
        const result = await bulkCreateAssignments({
          reviewerId: parsed.data.reviewer_id,
          scope: {
            vsId: parsed.data.scope.vs_id,
            bcId: parsed.data.scope.bc_id,
          },
          actingUserId: user.id,
        });
        return result;
      } catch (err) {
        if (err instanceof BulkScopeNotFoundError) {
          return reply.code(404).send({ error: err.message });
        }
        throw err;
      }
    },
  );

  // ─── PUT /api/assignments/:id ────────────────────────────────────────
  // Authorization is service-layer (admin OR assigned reviewer) so the
  // distinct ownership-error body shape is preserved. requireRole would
  // reject every reviewer regardless of ownership.
  app.put("/assignments/:id", async (request, reply) => {
    const user = request.user;
    if (!user) {
      return reply.code(401).send({ error: "Authentication required" });
    }
    const params = IdParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: "Invalid id" });
    }
    const body = UpdateAssignmentRequestSchema.safeParse(request.body);
    if (!body.success) {
      return reply
        .code(400)
        .send({ error: "Invalid payload", details: body.error.flatten() });
    }

    try {
      const assignment = await updateAssignmentStatus({
        id: params.data.id,
        newStatus: body.data.status,
        actingUser: user,
      });
      return { assignment };
    } catch (err) {
      if (err instanceof AssignmentNotFoundError) {
        return reply.code(404).send({ error: "Assignment not found" });
      }
      if (err instanceof AssignmentOwnershipError) {
        return reply
          .code(403)
          .send({ error: "Forbidden: not your assignment" });
      }
      throw err;
    }
  });

  // ─── DELETE /api/assignments/:id ─────────────────────────────────────
  app.delete(
    "/assignments/:id",
    { preHandler: requireRole("admin") },
    async (request, reply) => {
      const user = request.user;
      if (!user) {
        return reply.code(401).send({ error: "Authentication required" });
      }
      const params = IdParamsSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ error: "Invalid id" });
      }

      try {
        await deleteAssignmentById({
          id: params.data.id,
          actingUserId: user.id,
        });
        return { ok: true as const };
      } catch (err) {
        if (err instanceof AssignmentNotFoundError) {
          return reply.code(404).send({ error: "Assignment not found" });
        }
        throw err;
      }
    },
  );
}
