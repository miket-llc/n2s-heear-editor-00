import type { FastifyInstance } from "fastify";
import { fetchDiagrams, addDiagram, editDiagram, removeDiagram } from "../services/diagrams.service.js";

const VALID_ENTITY_TYPES = new Set([
  "value_stream", "business_capability",
  "operational_capability", "business_process",
]);

const VALID_DIAGRAM_TYPES = new Set([
  "capability_map", "function_cooperation",
  "process_cooperation", "bpmn_process", "custom",
]);

export async function diagramsRoutes(app: FastifyInstance): Promise<void> {
  // GET /api/diagrams/:entityType/:entityId
  app.get<{ Params: { entityType: string; entityId: string } }>(
    "/diagrams/:entityType/:entityId",
    async (request, reply) => {
      const { entityType, entityId } = request.params;
      if (!VALID_ENTITY_TYPES.has(entityType)) {
        return reply.code(400).send({ error: "Invalid entity_type" });
      }
      return fetchDiagrams(entityType, entityId);
    },
  );

  // POST /api/diagrams/:entityType/:entityId
  app.post<{
    Params: { entityType: string; entityId: string };
    Body: {
      diagram_type: string;
      title?: string;
      svg_content?: string | null;
      bpmn_xml?: string | null;
      source_tool?: string | null;
      archimate_viewpoint?: string | null;
      sort_order?: number;
    };
  }>(
    "/diagrams/:entityType/:entityId",
    async (request, reply) => {
      const { entityType, entityId } = request.params;
      const { diagram_type, title, svg_content, bpmn_xml, source_tool, archimate_viewpoint, sort_order } = request.body;

      if (!VALID_ENTITY_TYPES.has(entityType)) {
        return reply.code(400).send({ error: "Invalid entity_type" });
      }
      if (!diagram_type || !VALID_DIAGRAM_TYPES.has(diagram_type)) {
        return reply.code(400).send({ error: "Invalid or missing diagram_type" });
      }

      const userId = request.user?.id ?? "00000000-0000-0000-0000-000000000001";
      const diagram = await addDiagram(
        {
          entityType,
          entityId,
          diagramType: diagram_type,
          title: title ?? "Primary Diagram",
          svgContent: svg_content,
          bpmnXml: bpmn_xml,
          sourceTool: source_tool,
          archimateViewpoint: archimate_viewpoint,
          sortOrder: sort_order,
        },
        userId,
      );
      return reply.code(201).send(diagram);
    },
  );

  // PUT /api/diagrams/:id
  app.put<{
    Params: { id: string };
    Body: {
      title?: string;
      svg_content?: string | null;
      bpmn_xml?: string | null;
      source_tool?: string | null;
      archimate_viewpoint?: string | null;
      sort_order?: number;
    };
  }>("/diagrams/:id", async (request, reply) => {
    const { title, svg_content, bpmn_xml, source_tool, archimate_viewpoint, sort_order } = request.body;
    const userId = request.user?.id ?? "00000000-0000-0000-0000-000000000001";
    const diagram = await editDiagram(
      request.params.id,
      {
        title,
        svgContent: svg_content,
        bpmnXml: bpmn_xml,
        sourceTool: source_tool,
        archimateViewpoint: archimate_viewpoint,
        sortOrder: sort_order,
      },
      userId,
    );
    if (!diagram) {
      return reply.code(404).send({ error: "Not found" });
    }
    return diagram;
  });

  // DELETE /api/diagrams/:id
  app.delete<{ Params: { id: string } }>("/diagrams/:id", async (request, reply) => {
    const userId = request.user?.id ?? "00000000-0000-0000-0000-000000000001";
    const deleted = await removeDiagram(request.params.id, userId);
    if (!deleted) {
      return reply.code(404).send({ error: "Not found" });
    }
    return { ok: true };
  });
}
