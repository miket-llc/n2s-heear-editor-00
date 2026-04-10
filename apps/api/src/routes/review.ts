import type { FastifyInstance } from "fastify";
import {
  setReviewState,
  flagContent,
  resolveFlag,
  getReviewQueue,
  getReviewSummary,
  getReviewsByEntity,
} from "../services/review.service.js";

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
    const review = await setReviewState({
      entityType: entity_type,
      entityId: entity_id,
      fieldName: field_name,
      state,
      reviewerId: user.id,
    });
    return { review };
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

    const review = await flagContent({
      entityType: entity_type,
      entityId: entity_id,
      fieldName: field_name,
      flagNote: flag_note,
      reviewerId: user.id,
    });
    return { review };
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
    const review = await resolveFlag({
      entityType: entity_type,
      entityId: entity_id,
      fieldName: field_name,
      reviewerId: user.id,
    });
    if (!review) {
      return reply.code(404).send({ error: "Review not found" });
    }
    return { review };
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
