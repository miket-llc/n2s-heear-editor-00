import type { FastifyInstance } from "fastify";
import {
  getVariants,
  upsertVariant,
  deleteVariant,
  getNodeRegions,
  setNodeRegions,
} from "../repositories/variants.repository.js";
import { writeAuditLog } from "../repositories/review.repository.js";

export async function variantsRoutes(app: FastifyInstance): Promise<void> {
  // GET /api/variants/:entity_type/:entity_id
  app.get<{ Params: { entity_type: string; entity_id: string } }>(
    "/variants/:entity_type/:entity_id",
    async (request) => {
      return getVariants(request.params.entity_type, request.params.entity_id);
    },
  );

  // PUT /api/variants — upsert a content variant
  app.put<{
    Body: {
      entity_type: string;
      entity_id: string;
      region_code: string;
      locale_code: string;
      field_name: string;
      value: string;
    };
  }>("/variants", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ error: "Authentication required" });

    const { entity_type, entity_id, region_code, locale_code, field_name, value } = request.body;
    if (!entity_type || !entity_id || !region_code || !locale_code || !field_name || value === undefined) {
      return reply.code(400).send({ error: "All fields required: entity_type, entity_id, region_code, locale_code, field_name, value" });
    }

    const variant = await upsertVariant({
      entityType: entity_type,
      entityId: entity_id,
      regionCode: region_code,
      localeCode: locale_code,
      fieldName: field_name,
      value,
    });

    await writeAuditLog({
      userId: user.id,
      entityType: entity_type,
      entityId: entity_id,
      operation: "UPDATE",
      oldValues: null,
      newValues: { variant_id: variant.id, region_code, locale_code, field_name },
    });

    return variant;
  });

  // DELETE /api/variants/:id
  app.delete<{ Params: { id: string } }>("/variants/:id", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ error: "Authentication required" });

    const deleted = await deleteVariant(request.params.id);
    if (!deleted) {
      return reply.code(404).send({ error: "Not found" });
    }

    return { ok: true };
  });

  // GET /api/regions/:entity_type/:entity_id — region applicability
  app.get<{ Params: { entity_type: string; entity_id: string } }>(
    "/regions/:entity_type/:entity_id",
    async (request) => {
      const regions = await getNodeRegions(request.params.entity_type, request.params.entity_id);
      return { applicable_regions: regions };
    },
  );

  // PUT /api/regions/:entity_type/:entity_id — update region applicability
  app.put<{
    Params: { entity_type: string; entity_id: string };
    Body: { applicable_regions: string[] };
  }>("/regions/:entity_type/:entity_id", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ error: "Authentication required" });

    const { applicable_regions } = request.body;
    if (!Array.isArray(applicable_regions)) {
      return reply.code(400).send({ error: "applicable_regions must be an array" });
    }

    const validRegions = new Set(["US", "CA", "UK", "LAC"]);
    const filtered = applicable_regions.filter((r) => validRegions.has(r));

    const regions = await setNodeRegions(
      request.params.entity_type,
      request.params.entity_id,
      filtered,
    );

    await writeAuditLog({
      userId: user.id,
      entityType: request.params.entity_type,
      entityId: request.params.entity_id,
      operation: "UPDATE",
      oldValues: null,
      newValues: { applicable_regions: regions },
    });

    return { applicable_regions: regions };
  });
}
