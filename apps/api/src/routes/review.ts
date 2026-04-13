import type { FastifyInstance } from "fastify";
import {
  setReviewState,
  flagContent,
  resolveFlag,
  getReviewQueue,
  getReviewSummary,
  getReviewsByEntity,
  getReviewHistory,
} from "../services/review.service.js";

function errorStatus(err: unknown): number | undefined {
  if (err && typeof err === "object" && "statusCode" in err) {
    const s = (err as { statusCode?: unknown }).statusCode;
    if (typeof s === "number") return s;
  }
  return undefined;
}

export async function reviewRoutes(app: FastifyInstance): Promise<void> {
  // GET /api/reviews?entity_type=&entity_id= — review states for an entity's fields
  app.get<{
    Querystring: { entity_type: string; entity_id: string };
  }>("/reviews", async (request) => {
    const { entity_type, entity_id } = request.query;
    return getReviewsByEntity(entity_type, entity_id);
  });

  // GET /api/reviews/summary?oc_id= — aggregate review state for an OC
  app.get<{
    Querystring: { oc_id: string };
  }>("/reviews/summary", async (request) => {
    return getReviewSummary(request.query.oc_id);
  });

  // GET /api/reviews/:entity_type/:entity_id/history — R-06 identity trail.
  // Paginated audit log of review state changes, joined to users.display_name.
  app.get<{
    Params: { entity_type: string; entity_id: string };
    Querystring: { field_name?: string; limit?: string; offset?: string };
  }>("/reviews/:entity_type/:entity_id/history", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ error: "Authentication required" });

    const { entity_type, entity_id } = request.params;
    const limit = Math.min(Number(request.query.limit ?? 50) || 50, 200);
    const offset = Math.max(Number(request.query.offset ?? 0) || 0, 0);

    const entries = await getReviewHistory({
      entityType: entity_type,
      entityId: entity_id,
      fieldName: request.query.field_name,
      limit,
      offset,
    });
    return { entries, limit, offset };
  });

  // PUT /api/review/state — set review state on a content block
  app.put<{
    Body: {
      entity_type: string;
      entity_id: string;
      field_name: string;
      state: "unreviewed" | "confirmed" | "flagged";
    };
  }>("/review/state", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ error: "Authentication required" });

    const { entity_type, entity_id, field_name, state } = request.body;
    try {
      const review = await setReviewState({
        entityType: entity_type,
        entityId: entity_id,
        fieldName: field_name,
        state,
        reviewerId: user.id,
        role: user.role,
      });
      return { review };
    } catch (err) {
      const status = errorStatus(err);
      if (status === 403 || status === 404) {
        return reply.code(status).send({ error: (err as Error).message });
      }
      throw err;
    }
  });

  // PUT /api/review/flag — flag a content block with a required note
  app.put<{
    Body: {
      entity_type: string;
      entity_id: string;
      field_name: string;
      flag_note: string;
    };
  }>("/review/flag", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ error: "Authentication required" });

    const { entity_type, entity_id, field_name, flag_note } = request.body;
    if (!flag_note || flag_note.trim().length === 0) {
      return reply.code(400).send({ error: "flag_note is required" });
    }

    try {
      const review = await flagContent({
        entityType: entity_type,
        entityId: entity_id,
        fieldName: field_name,
        flagNote: flag_note,
        reviewerId: user.id,
        role: user.role,
      });
      return { review };
    } catch (err) {
      const status = errorStatus(err);
      if (status === 403 || status === 404) {
        return reply.code(status).send({ error: (err as Error).message });
      }
      throw err;
    }
  });

  // DELETE /api/review/flag — resolve a flag (set back to unreviewed)
  app.delete<{
    Body: {
      entity_type: string;
      entity_id: string;
      field_name: string;
    };
  }>("/review/flag", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ error: "Authentication required" });

    const { entity_type, entity_id, field_name } = request.body;
    try {
      const review = await resolveFlag({
        entityType: entity_type,
        entityId: entity_id,
        fieldName: field_name,
        reviewerId: user.id,
        role: user.role,
      });
      if (!review) {
        return reply.code(404).send({ error: "Review not found" });
      }
      return { review };
    } catch (err) {
      const status = errorStatus(err);
      if (status === 403 || status === 404) {
        return reply.code(status).send({ error: (err as Error).message });
      }
      throw err;
    }
  });

  // GET /api/review/queue — reviewer queue grouped by urgency.
  // Reads request.user.id (R-03 rewire). The legacy ?user_id= query
  // parameter is gone — there is no caller in the web app that needs
  // anyone-but-me, and an admin who wants another reviewer's queue uses
  // impersonation (acting user becomes the reviewer).
  app.get("/review/queue", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ error: "Authentication required" });
    return getReviewQueue(user.id);
  });
}
