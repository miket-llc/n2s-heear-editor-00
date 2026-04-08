import { sql } from "drizzle-orm";
import { db } from "../db.js";

export interface ContentVariant {
  id: string;
  entity_type: string;
  entity_id: string;
  region_code: string;
  locale_code: string;
  field_name: string;
  value: string;
  created_at: string;
  updated_at: string;
}

export async function getVariants(
  entityType: string,
  entityId: string,
): Promise<ContentVariant[]> {
  const rows = await db.execute(sql`
    SELECT id, entity_type, entity_id, region_code, locale_code,
           field_name, value, created_at, updated_at
    FROM content_variants
    WHERE entity_type = ${entityType} AND entity_id = ${entityId}
    ORDER BY region_code, locale_code, field_name
  `);
  return rows as unknown as ContentVariant[];
}

export async function upsertVariant(params: {
  entityType: string;
  entityId: string;
  regionCode: string;
  localeCode: string;
  fieldName: string;
  value: string;
}): Promise<ContentVariant> {
  const rows = await db.execute(sql`
    INSERT INTO content_variants (entity_type, entity_id, region_code, locale_code, field_name, value)
    VALUES (${params.entityType}, ${params.entityId}, ${params.regionCode},
            ${params.localeCode}, ${params.fieldName}, ${params.value})
    ON CONFLICT (entity_type, entity_id, region_code, locale_code, field_name)
    DO UPDATE SET value = ${params.value}, updated_at = now()
    RETURNING id, entity_type, entity_id, region_code, locale_code, field_name, value, created_at, updated_at
  `);
  return rows[0] as unknown as ContentVariant;
}

export async function deleteVariant(id: string): Promise<boolean> {
  const rows = await db.execute(sql`
    DELETE FROM content_variants WHERE id = ${id} RETURNING id
  `);
  return rows.length > 0;
}

// --- Region applicability via node_regions ---

export async function getNodeRegions(
  entityType: string,
  entityId: string,
): Promise<string[]> {
  const rows = await db.execute(sql`
    SELECT region_code FROM node_regions
    WHERE entity_type = ${entityType} AND entity_id = ${entityId}
    ORDER BY region_code
  `);
  if (rows.length === 0) {
    // Default: all regions applicable
    return ["US", "CA", "UK", "LAC"];
  }
  return rows.map((r) => r.region_code as string);
}

export async function setNodeRegions(
  entityType: string,
  entityId: string,
  regions: string[],
): Promise<string[]> {
  // Delete existing and re-insert
  await db.execute(sql`
    DELETE FROM node_regions
    WHERE entity_type = ${entityType} AND entity_id = ${entityId}
  `);

  for (const region of regions) {
    await db.execute(sql`
      INSERT INTO node_regions (entity_type, entity_id, region_code)
      VALUES (${entityType}, ${entityId}, ${region})
    `);
  }

  return regions;
}
