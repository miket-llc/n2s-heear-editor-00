import type { FastifyInstance } from "fastify";
import { fetchReferences, addReference, editReference, removeReference } from "../services/references.service.js";

const VALID_ENTITY_TYPES = new Set([
  "value_stream",
  "business_capability",
  "operational_capability",
  "business_process",
]);

const VALID_SOURCE_TYPES = new Set([
  "EDUCAUSE", "CAUDIT", "HERM", "ELLUCIAN",
  "REGULATORY", "STANDARD", "OTHER",
]);

export async function referencesRoutes(app: FastifyInstance): Promise<void> {
  // GET /api/references/:entity_type/:entity_id
  app.get<{ Params: { entity_type: string; entity_id: string } }>(
    "/references/:entity_type/:entity_id",
    async (request, reply) => {
      const { entity_type, entity_id } = request.params;
      if (!VALID_ENTITY_TYPES.has(entity_type)) {
        return reply.code(400).send({ error: "Invalid entity_type" });
      }
      return fetchReferences(entity_type, entity_id);
    },
  );

  // POST /api/references
  app.post<{
    Body: {
      entity_type: string;
      entity_id: string;
      title: string;
      url?: string | null;
      source_type: string;
      description?: string | null;
      display_order?: number;
    };
  }>("/references", async (request, reply) => {
    const { entity_type, entity_id, title, url, source_type, description, display_order } = request.body;

    if (!entity_type || !entity_id || !title || !source_type) {
      return reply.code(400).send({ error: "entity_type, entity_id, title, and source_type are required" });
    }
    if (!VALID_ENTITY_TYPES.has(entity_type)) {
      return reply.code(400).send({ error: "Invalid entity_type" });
    }
    if (!VALID_SOURCE_TYPES.has(source_type)) {
      return reply.code(400).send({ error: "Invalid source_type" });
    }

    const userId = request.user?.id ?? "00000000-0000-0000-0000-000000000001";
    const ref = await addReference(
      { entityType: entity_type, entityId: entity_id, title, url, sourceType: source_type, description, displayOrder: display_order },
      userId,
    );
    return reply.code(201).send(ref);
  });

  // PUT /api/references/:id
  app.put<{
    Params: { id: string };
    Body: {
      title?: string;
      url?: string | null;
      source_type?: string;
      description?: string | null;
      display_order?: number;
    };
  }>("/references/:id", async (request, reply) => {
    const { title, url, source_type, description, display_order } = request.body;

    if (source_type && !VALID_SOURCE_TYPES.has(source_type)) {
      return reply.code(400).send({ error: "Invalid source_type" });
    }

    const userId = request.user?.id ?? "00000000-0000-0000-0000-000000000001";
    const ref = await editReference(
      request.params.id,
      { title, url, sourceType: source_type, description, displayOrder: display_order },
      userId,
    );
    if (!ref) {
      return reply.code(404).send({ error: "Not found" });
    }
    return ref;
  });

  // DELETE /api/references/:id
  app.delete<{ Params: { id: string } }>("/references/:id", async (request, reply) => {
    const userId = request.user?.id ?? "00000000-0000-0000-0000-000000000001";
    const deleted = await removeReference(request.params.id, userId);
    if (!deleted) {
      return reply.code(404).send({ error: "Not found" });
    }
    return { ok: true };
  });
}
