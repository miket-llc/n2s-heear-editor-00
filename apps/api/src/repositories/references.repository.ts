import { sql } from "drizzle-orm";
import { db } from "../db.js";

export interface EntityReference {
  id: string;
  entity_type: string;
  entity_id: string;
  title: string;
  url: string | null;
  source_type: string;
  description: string | null;
  display_order: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export async function getReferences(
  entityType: string,
  entityId: string,
): Promise<EntityReference[]> {
  const rows = await db.execute(sql`
    SELECT id, entity_type, entity_id, title, url, source_type,
           description, display_order, created_by, created_at, updated_at
    FROM entity_references
    WHERE entity_type = ${entityType}
      AND entity_id = ${entityId}
      AND deleted_at IS NULL
    ORDER BY display_order, title
  `);
  return rows as unknown as EntityReference[];
}

export async function createReference(params: {
  entityType: string;
  entityId: string;
  title: string;
  url?: string | null;
  sourceType: string;
  description?: string | null;
  displayOrder?: number;
  createdBy?: string | null;
}): Promise<EntityReference> {
  const rows = await db.execute(sql`
    INSERT INTO entity_references (entity_type, entity_id, title, url, source_type,
                                   description, display_order, created_by)
    VALUES (${params.entityType}, ${params.entityId}, ${params.title},
            ${params.url ?? null}, ${params.sourceType},
            ${params.description ?? null}, ${params.displayOrder ?? 0},
            ${params.createdBy ?? null}::uuid)
    RETURNING id, entity_type, entity_id, title, url, source_type,
              description, display_order, created_by, created_at, updated_at
  `);
  return rows[0] as unknown as EntityReference;
}

export async function updateReference(
  id: string,
  fields: {
    title?: string;
    url?: string | null;
    sourceType?: string;
    description?: string | null;
    displayOrder?: number;
  },
): Promise<EntityReference | null> {
  const rows = await db.execute(sql`
    UPDATE entity_references
    SET title = COALESCE(${fields.title ?? null}, title),
        url = CASE WHEN ${fields.url !== undefined} THEN ${fields.url ?? null} ELSE url END,
        source_type = COALESCE(${fields.sourceType ?? null}, source_type),
        description = CASE WHEN ${fields.description !== undefined} THEN ${fields.description ?? null} ELSE description END,
        display_order = COALESCE(${fields.displayOrder ?? null}::int, display_order),
        updated_at = now()
    WHERE id = ${id} AND deleted_at IS NULL
    RETURNING id, entity_type, entity_id, title, url, source_type,
              description, display_order, created_by, created_at, updated_at
  `);
  if (rows.length === 0) return null;
  return rows[0] as unknown as EntityReference;
}

export async function deleteReference(id: string): Promise<boolean> {
  const rows = await db.execute(sql`
    UPDATE entity_references
    SET deleted_at = now()
    WHERE id = ${id} AND deleted_at IS NULL
    RETURNING id
  `);
  return rows.length > 0;
}
