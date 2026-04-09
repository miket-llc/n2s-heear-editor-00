import {
  getDiagramsByEntity,
  getDiagramById,
  createDiagram,
  updateDiagram,
  deleteDiagram,
} from "../repositories/diagrams.repository.js";
import { writeAuditLog } from "../repositories/review.repository.js";

// Diagram type validation per entity level
const ALLOWED_DIAGRAM_TYPES: Record<string, string[]> = {
  value_stream: ["capability_map", "custom"],
  business_capability: ["function_cooperation", "custom"],
  operational_capability: ["process_cooperation", "custom"],
  business_process: ["bpmn_process", "custom"],
};

export async function fetchDiagrams(entityType: string, entityId: string) {
  return getDiagramsByEntity(entityType, entityId);
}

export async function addDiagram(
  params: {
    entityType: string;
    entityId: string;
    diagramType: string;
    title: string;
    svgContent?: string | null;
    bpmnXml?: string | null;
    sourceTool?: string | null;
    archimateViewpoint?: string | null;
    sortOrder?: number;
  },
  userId: string,
) {
  const allowed = ALLOWED_DIAGRAM_TYPES[params.entityType];
  if (allowed && !allowed.includes(params.diagramType)) {
    const err = new Error(
      `Diagram type '${params.diagramType}' is not allowed for ${params.entityType}. Allowed: ${allowed.join(", ")}`,
    );
    (err as Error & { statusCode: number }).statusCode = 400;
    throw err;
  }

  const diagram = await createDiagram(params);

  await writeAuditLog({
    userId,
    entityType: params.entityType,
    entityId: params.entityId,
    operation: "INSERT",
    oldValues: null,
    newValues: { diagram_id: diagram.id, diagram_type: diagram.diagram_type, title: diagram.title },
  });

  return diagram;
}

export async function editDiagram(
  id: string,
  fields: {
    title?: string;
    svgContent?: string | null;
    bpmnXml?: string | null;
    sourceTool?: string | null;
    archimateViewpoint?: string | null;
    sortOrder?: number;
  },
  userId: string,
) {
  const existing = await getDiagramById(id);
  if (!existing) return null;

  const diagram = await updateDiagram(id, fields);

  if (diagram) {
    await writeAuditLog({
      userId,
      entityType: existing.entity_type,
      entityId: existing.entity_id,
      operation: "UPDATE",
      oldValues: { title: existing.title },
      newValues: { title: diagram.title },
    });
  }

  return diagram;
}

export async function removeDiagram(id: string, userId: string) {
  const existing = await getDiagramById(id);
  if (!existing) return false;

  const deleted = await deleteDiagram(id);

  if (deleted) {
    await writeAuditLog({
      userId,
      entityType: existing.entity_type,
      entityId: existing.entity_id,
      operation: "DELETE",
      oldValues: { diagram_id: existing.id, title: existing.title },
      newValues: null,
    });
  }

  return deleted;
}
