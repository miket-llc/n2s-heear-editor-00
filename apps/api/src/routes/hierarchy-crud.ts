import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import {
  BusinessCapabilityCreateSchema,
  BusinessCapabilityUpdateSchema,
  BusinessProcessCreateSchema,
  BusinessProcessUpdateSchema,
  ConfigurationItemCreateSchema,
  ConfigurationItemUpdateSchema,
  DeliveryReadinessCheckpointCreateSchema,
  DeliveryReadinessCheckpointUpdateSchema,
  IntegrationPointCreateSchema,
  IntegrationPointUpdateSchema,
  OperationalCapabilityCreateSchema,
  OperationalCapabilityUpdateSchema,
  ScreenObjectCreateSchema,
  ScreenObjectUpdateSchema,
  ValueStreamCreateSchema,
  ValueStreamUpdateSchema,
} from "@heear/shared";
import type { EntityTypeKey } from "../repositories/hierarchy-crud.repository.js";
import {
  type ServiceError,
  type ServiceRole,
  createNode,
  deleteNode,
  reparentNode,
  reparentOcNesting,
  updateNode,
} from "../services/hierarchy-crud.service.js";

const TYPE_ALIAS: Record<string, EntityTypeKey> = {
  vs: "value_stream",
  bc: "business_capability",
  oc: "operational_capability",
  bp: "business_process",
  ci: "configuration_item",
  drc: "delivery_readiness_checkpoint",
  so: "screen_object",
  ip: "integration_point",
};

const CREATE_SCHEMAS = {
  value_stream: ValueStreamCreateSchema,
  business_capability: BusinessCapabilityCreateSchema,
  operational_capability: OperationalCapabilityCreateSchema,
  business_process: BusinessProcessCreateSchema,
  configuration_item: ConfigurationItemCreateSchema,
  delivery_readiness_checkpoint: DeliveryReadinessCheckpointCreateSchema,
  screen_object: ScreenObjectCreateSchema,
  integration_point: IntegrationPointCreateSchema,
} as const;

const UPDATE_SCHEMAS = {
  value_stream: ValueStreamUpdateSchema,
  business_capability: BusinessCapabilityUpdateSchema,
  operational_capability: OperationalCapabilityUpdateSchema,
  business_process: BusinessProcessUpdateSchema,
  configuration_item: ConfigurationItemUpdateSchema,
  delivery_readiness_checkpoint: DeliveryReadinessCheckpointUpdateSchema,
  screen_object: ScreenObjectUpdateSchema,
  integration_point: IntegrationPointUpdateSchema,
} as const;

function resolveType(alias: string): EntityTypeKey | null {
  return TYPE_ALIAS[alias] ?? null;
}

function respondError(reply: FastifyReply, err: ServiceError): FastifyReply {
  if (err.code === "forbidden") return reply.code(403).send({ error: err.message });
  if (err.code === "not_found") return reply.code(404).send({ error: err.message });
  if (err.code === "invalid") return reply.code(400).send({ error: err.message });
  if (err.code === "conflict")
    return reply.code(409).send({ error: err.message, ...err.details });
  return reply.code(500).send({ error: "internal error" });
}

const ReparentBpBody = z.object({ operational_capability_id: z.string().uuid() });
const ReparentBcBody = z.object({ value_stream_id: z.string().uuid() });
const ReparentOcToBcBody = z.object({ business_capability_id: z.string().uuid() });
const ReparentOcNestBody = z.object({ parent_oc_id: z.string().uuid().nullable() });
const ReparentLeafBody = z.object({ business_process_id: z.string().uuid() });

const DeleteQuery = z.object({
  force: z
    .union([z.literal("true"), z.literal("false"), z.boolean()])
    .optional()
    .transform((v) => v === true || v === "true"),
});

export async function hierarchyCrudRoutes(app: FastifyInstance): Promise<void> {
  // ---------- create ----------
  app.post<{
    Params: { type: string };
    Body: Record<string, unknown>;
  }>("/hierarchy/:type", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ error: "Authentication required" });

    const type = resolveType(request.params.type);
    if (!type) return reply.code(400).send({ error: `unknown type ${request.params.type}` });

    const schema = CREATE_SCHEMAS[type];
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: "Invalid body", details: parsed.error.issues });
    }

    const result = await createNode({
      type,
      fields: parsed.data as Record<string, unknown>,
      actor: { userId: user.id, role: user.role as ServiceRole },
    });
    if ("code" in result) return respondError(reply, result);
    return reply.code(201).send({ entity: result.row });
  });

  // ---------- update (non-parent fields) ----------
  app.put<{
    Params: { type: string; id: string };
    Body: Record<string, unknown>;
  }>("/hierarchy/:type/:id", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ error: "Authentication required" });

    const type = resolveType(request.params.type);
    if (!type) return reply.code(400).send({ error: `unknown type ${request.params.type}` });

    const schema = UPDATE_SCHEMAS[type];
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: "Invalid body", details: parsed.error.issues });
    }

    const result = await updateNode({
      type,
      id: request.params.id,
      fields: parsed.data as Record<string, unknown>,
      actor: { userId: user.id, role: user.role as ServiceRole },
    });
    if ("code" in result) return respondError(reply, result);
    return { entity: result.row };
  });

  // ---------- delete ----------
  app.delete<{ Params: { type: string; id: string }; Querystring: { force?: string } }>(
    "/hierarchy/:type/:id",
    async (request, reply) => {
      const user = request.user;
      if (!user) return reply.code(401).send({ error: "Authentication required" });

      const type = resolveType(request.params.type);
      if (!type) return reply.code(400).send({ error: `unknown type ${request.params.type}` });

      const parsedQ = DeleteQuery.safeParse(request.query);
      const force = parsedQ.success ? parsedQ.data.force === true : false;

      const result = await deleteNode({
        type,
        id: request.params.id,
        force,
        actor: { userId: user.id, role: user.role as ServiceRole },
      });
      if ("code" in result) return respondError(reply, result);
      return {
        entity: result.row,
        cascaded: result.cascaded,
        orphaned_assignment_id: result.orphaned_assignment_id,
      };
    },
  );

  // ---------- reparent (dedicated, one axis per endpoint) ----------
  app.put<{ Params: { id: string }; Body: z.infer<typeof ReparentBcBody> }>(
    "/hierarchy/bc/:id/parent",
    async (request, reply) => {
      const user = request.user;
      if (!user) return reply.code(401).send({ error: "Authentication required" });
      const parsed = ReparentBcBody.safeParse(request.body);
      if (!parsed.success)
        return reply.code(400).send({ error: "Invalid body", details: parsed.error.issues });

      const result = await reparentNode({
        type: "business_capability",
        id: request.params.id,
        newParentId: parsed.data.value_stream_id,
        actor: { userId: user.id, role: user.role as ServiceRole },
      });
      if ("code" in result) return respondError(reply, result);
      return { entity: result.row };
    },
  );

  app.put<{ Params: { id: string }; Body: z.infer<typeof ReparentOcToBcBody> }>(
    "/hierarchy/oc/:id/bc-parent",
    async (request, reply) => {
      const user = request.user;
      if (!user) return reply.code(401).send({ error: "Authentication required" });
      const parsed = ReparentOcToBcBody.safeParse(request.body);
      if (!parsed.success)
        return reply.code(400).send({ error: "Invalid body", details: parsed.error.issues });

      const result = await reparentNode({
        type: "operational_capability",
        id: request.params.id,
        newParentId: parsed.data.business_capability_id,
        actor: { userId: user.id, role: user.role as ServiceRole },
      });
      if ("code" in result) return respondError(reply, result);
      return { entity: result.row };
    },
  );

  app.put<{ Params: { id: string }; Body: z.infer<typeof ReparentOcNestBody> }>(
    "/hierarchy/oc/:id/oc-parent",
    async (request, reply) => {
      const user = request.user;
      if (!user) return reply.code(401).send({ error: "Authentication required" });
      const parsed = ReparentOcNestBody.safeParse(request.body);
      if (!parsed.success)
        return reply.code(400).send({ error: "Invalid body", details: parsed.error.issues });

      const result = await reparentOcNesting({
        id: request.params.id,
        newParentOcId: parsed.data.parent_oc_id,
        actor: { userId: user.id, role: user.role as ServiceRole },
      });
      if ("code" in result) return respondError(reply, result);
      return { entity: result.row };
    },
  );

  app.put<{ Params: { id: string }; Body: z.infer<typeof ReparentBpBody> }>(
    "/hierarchy/bp/:id/parent",
    async (request, reply) => {
      const user = request.user;
      if (!user) return reply.code(401).send({ error: "Authentication required" });
      const parsed = ReparentBpBody.safeParse(request.body);
      if (!parsed.success)
        return reply.code(400).send({ error: "Invalid body", details: parsed.error.issues });

      const result = await reparentNode({
        type: "business_process",
        id: request.params.id,
        newParentId: parsed.data.operational_capability_id,
        actor: { userId: user.id, role: user.role as ServiceRole },
      });
      if ("code" in result) return respondError(reply, result);
      return { entity: result.row };
    },
  );

  const LEAF_TYPES: Record<string, EntityTypeKey> = {
    ci: "configuration_item",
    drc: "delivery_readiness_checkpoint",
    so: "screen_object",
    ip: "integration_point",
  };

  for (const [alias, type] of Object.entries(LEAF_TYPES)) {
    app.put<{ Params: { id: string }; Body: z.infer<typeof ReparentLeafBody> }>(
      `/hierarchy/${alias}/:id/parent`,
      async (request, reply) => {
        const user = request.user;
        if (!user) return reply.code(401).send({ error: "Authentication required" });
        const parsed = ReparentLeafBody.safeParse(request.body);
        if (!parsed.success)
          return reply.code(400).send({ error: "Invalid body", details: parsed.error.issues });

        const result = await reparentNode({
          type,
          id: request.params.id,
          newParentId: parsed.data.business_process_id,
          actor: { userId: user.id, role: user.role as ServiceRole },
        });
        if ("code" in result) return respondError(reply, result);
        return { entity: result.row };
      },
    );
  }
}
