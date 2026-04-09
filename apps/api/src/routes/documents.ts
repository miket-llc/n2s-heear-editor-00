import type { FastifyInstance } from "fastify";
import { fetchDocuments, saveDocument } from "../services/documents.service.js";

const VALID_ENTITY_TYPES = new Set([
  "value_stream", "business_capability",
  "operational_capability", "business_process",
]);

const VALID_DOC_TYPES = new Set([
  "description", "notes", "pro_tips", "gotchas",
  "risks", "migration_notes", "implementation_guidance",
  "testing_guidance", "archimate_context",
]);

const VALID_FORMATS = new Set(["markdown", "html", "plaintext"]);

export async function documentsRoutes(app: FastifyInstance): Promise<void> {
  // GET /api/documents/:entityType/:entityId
  app.get<{ Params: { entityType: string; entityId: string } }>(
    "/documents/:entityType/:entityId",
    async (request, reply) => {
      const { entityType, entityId } = request.params;
      if (!VALID_ENTITY_TYPES.has(entityType)) {
        return reply.code(400).send({ error: "Invalid entity_type" });
      }
      return fetchDocuments(entityType, entityId);
    },
  );

  // PUT /api/documents/:entityType/:entityId/:docType
  app.put<{
    Params: { entityType: string; entityId: string; docType: string };
    Body: { content: string; content_format?: string };
  }>(
    "/documents/:entityType/:entityId/:docType",
    async (request, reply) => {
      const { entityType, entityId, docType } = request.params;
      const { content, content_format } = request.body;

      if (!VALID_ENTITY_TYPES.has(entityType)) {
        return reply.code(400).send({ error: "Invalid entity_type" });
      }
      if (!VALID_DOC_TYPES.has(docType)) {
        return reply.code(400).send({ error: "Invalid doc_type" });
      }
      if (content === undefined || content === null) {
        return reply.code(400).send({ error: "content is required" });
      }
      if (content_format && !VALID_FORMATS.has(content_format)) {
        return reply.code(400).send({ error: "Invalid content_format" });
      }

      const userId = request.user?.id ?? "00000000-0000-0000-0000-000000000001";
      return saveDocument({
        entityType,
        entityId,
        docType,
        content,
        contentFormat: content_format ?? "markdown",
        userId,
      });
    },
  );
}
