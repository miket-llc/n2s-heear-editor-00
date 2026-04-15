import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { updateContent } from "../services/content.service.js";

const BpUpdateBody = z.object({
  description: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  workflow_steps: z.string().nullable().optional(),
});

const CiUpdateBody = z.object({
  title: z.string().min(1).optional(),
  notes: z.string().nullable().optional(),
  configuration_object: z.string().nullable().optional(),
  display_order: z.number().int().min(0).optional(),
});

const DrcUpdateBody = z.object({
  title: z.string().min(1).optional(),
  checkpoint_question: z.string().nullable().optional(),
  remediation_hint: z.string().nullable().optional(),
  display_order: z.number().int().min(0).optional(),
});

const OcUpdateBody = z.object({
  title: z.string().min(1).optional(),
  description: z.string().nullable().optional(),
  heear_v2_name: z.string().nullable().optional(),
  product_team_name: z.string().nullable().optional(),
  educause_name: z.string().nullable().optional(),
});

export async function contentRoutes(app: FastifyInstance): Promise<void> {
  // PUT /api/content/business-processes/:id
  app.put<{ Params: { id: string }; Body: z.infer<typeof BpUpdateBody> }>(
    "/content/business-processes/:id",
    async (request, reply) => {
      const user = request.user;
      if (!user) return reply.code(401).send({ error: "Authentication required" });

      const parsed = BpUpdateBody.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "Invalid body", details: parsed.error.issues });
      }

      const result = await updateContent({
        entityType: "business_process",
        entityId: request.params.id,
        fields: parsed.data,
        userId: user.id,
      });

      if (!result) {
        return reply.code(404).send({ error: "Not found or no valid fields provided" });
      }

      return { entity: result.entity, reset_fields: result.resetFields };
    },
  );

  // PUT /api/content/configuration-items/:id
  app.put<{ Params: { id: string }; Body: z.infer<typeof CiUpdateBody> }>(
    "/content/configuration-items/:id",
    async (request, reply) => {
      const user = request.user;
      if (!user) return reply.code(401).send({ error: "Authentication required" });

      const parsed = CiUpdateBody.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "Invalid body", details: parsed.error.issues });
      }

      const result = await updateContent({
        entityType: "configuration_item",
        entityId: request.params.id,
        fields: parsed.data,
        userId: user.id,
      });

      if (!result) {
        return reply.code(404).send({ error: "Not found or no valid fields provided" });
      }

      return { entity: result.entity, reset_fields: result.resetFields };
    },
  );

  // PUT /api/content/delivery-readiness-checkpoints/:id
  app.put<{ Params: { id: string }; Body: z.infer<typeof DrcUpdateBody> }>(
    "/content/delivery-readiness-checkpoints/:id",
    async (request, reply) => {
      const user = request.user;
      if (!user) return reply.code(401).send({ error: "Authentication required" });

      const parsed = DrcUpdateBody.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "Invalid body", details: parsed.error.issues });
      }

      const result = await updateContent({
        entityType: "delivery_readiness_checkpoint",
        entityId: request.params.id,
        fields: parsed.data,
        userId: user.id,
      });

      if (!result) {
        return reply.code(404).send({ error: "Not found or no valid fields provided" });
      }

      return { entity: result.entity, reset_fields: result.resetFields };
    },
  );

  // PUT /api/content/operational-capabilities/:id
  app.put<{ Params: { id: string }; Body: z.infer<typeof OcUpdateBody> }>(
    "/content/operational-capabilities/:id",
    async (request, reply) => {
      const user = request.user;
      if (!user) return reply.code(401).send({ error: "Authentication required" });

      const parsed = OcUpdateBody.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "Invalid body", details: parsed.error.issues });
      }

      const result = await updateContent({
        entityType: "operational_capability",
        entityId: request.params.id,
        fields: parsed.data,
        userId: user.id,
      });

      if (!result) {
        return reply.code(404).send({ error: "Not found or no valid fields provided" });
      }

      return { entity: result.entity, reset_fields: result.resetFields };
    },
  );
}
