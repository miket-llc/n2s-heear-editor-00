import { sql } from "drizzle-orm";
import { db } from "../db.js";

export interface NodeDiagram {
  id: string;
  entity_type: string;
  entity_id: string;
  diagram_type: string;
  title: string;
  svg_content: string | null;
  bpmn_xml: string | null;
  source_tool: string | null;
  archimate_viewpoint: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export async function getDiagramsByEntity(
  entityType: string,
  entityId: string,
): Promise<NodeDiagram[]> {
  const rows = await db.execute(sql`
    SELECT * FROM node_diagrams
    WHERE entity_type = ${entityType} AND entity_id = ${entityId}
    ORDER BY sort_order, title
  `);
  return rows as unknown as NodeDiagram[];
}

export async function getDiagramById(id: string): Promise<NodeDiagram | null> {
  const rows = await db.execute(sql`
    SELECT * FROM node_diagrams WHERE id = ${id} LIMIT 1
  `);
  if (rows.length === 0) return null;
  return rows[0] as unknown as NodeDiagram;
}

export async function createDiagram(params: {
  entityType: string;
  entityId: string;
  diagramType: string;
  title: string;
  svgContent?: string | null;
  bpmnXml?: string | null;
  sourceTool?: string | null;
  archimateViewpoint?: string | null;
  sortOrder?: number;
}): Promise<NodeDiagram> {
  const rows = await db.execute(sql`
    INSERT INTO node_diagrams (entity_type, entity_id, diagram_type, title,
      svg_content, bpmn_xml, source_tool, archimate_viewpoint, sort_order)
    VALUES (${params.entityType}, ${params.entityId}, ${params.diagramType}, ${params.title},
      ${params.svgContent ?? null}, ${params.bpmnXml ?? null},
      ${params.sourceTool ?? null}, ${params.archimateViewpoint ?? null},
      ${params.sortOrder ?? 0})
    RETURNING *
  `);
  return rows[0] as unknown as NodeDiagram;
}

export async function updateDiagram(
  id: string,
  fields: {
    title?: string;
    svgContent?: string | null;
    bpmnXml?: string | null;
    sourceTool?: string | null;
    archimateViewpoint?: string | null;
    sortOrder?: number;
  },
): Promise<NodeDiagram | null> {
  const existing = await getDiagramById(id);
  if (!existing) return null;

  const rows = await db.execute(sql`
    UPDATE node_diagrams SET
      title = ${fields.title ?? existing.title},
      svg_content = ${fields.svgContent !== undefined ? fields.svgContent : existing.svg_content},
      bpmn_xml = ${fields.bpmnXml !== undefined ? fields.bpmnXml : existing.bpmn_xml},
      source_tool = ${fields.sourceTool !== undefined ? fields.sourceTool : existing.source_tool},
      archimate_viewpoint = ${fields.archimateViewpoint !== undefined ? fields.archimateViewpoint : existing.archimate_viewpoint},
      sort_order = ${fields.sortOrder ?? existing.sort_order},
      updated_at = now()
    WHERE id = ${id}
    RETURNING *
  `);
  if (rows.length === 0) return null;
  return rows[0] as unknown as NodeDiagram;
}

export async function deleteDiagram(id: string): Promise<boolean> {
  const rows = await db.execute(sql`
    DELETE FROM node_diagrams WHERE id = ${id} RETURNING id
  `);
  return rows.length > 0;
}
