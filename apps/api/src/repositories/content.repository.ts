import { sql } from "drizzle-orm";
import { db } from "../db.js";

const ENTITY_TABLE_MAP: Record<string, string> = {
  business_process: "business_processes",
  configuration_item: "configuration_items",
  delivery_readiness_checkpoint: "delivery_readiness_checkpoints",
  operational_capability: "operational_capabilities",
};

const UPDATABLE_FIELDS: Record<string, string[]> = {
  business_process: ["description", "notes", "workflow_steps"],
  configuration_item: ["title", "notes", "configuration_object", "display_order"],
  delivery_readiness_checkpoint: ["title", "checkpoint_question", "remediation_hint", "display_order"],
  operational_capability: ["title", "description", "heear_v2_name", "product_team_name", "educause_name"],
};

export async function getEntityById(
  entityType: string,
  id: string,
): Promise<Record<string, unknown> | null> {
  const table = ENTITY_TABLE_MAP[entityType];
  if (!table) return null;

  const rows = await db.execute(
    sql`SELECT * FROM ${sql.raw(table)} WHERE id = ${id} AND deleted_at IS NULL LIMIT 1`,
  );
  if (rows.length === 0) return null;
  return rows[0] as Record<string, unknown>;
}

export async function updateEntity(
  entityType: string,
  id: string,
  fields: Record<string, unknown>,
): Promise<Record<string, unknown> | null> {
  const table = ENTITY_TABLE_MAP[entityType];
  if (!table) return null;

  const allowedFields = UPDATABLE_FIELDS[entityType];
  if (!allowedFields) return null;

  // Filter to only allowed fields that are actually present
  const setParts: ReturnType<typeof sql>[] = [];
  for (const [key, value] of Object.entries(fields)) {
    if (allowedFields.includes(key)) {
      setParts.push(sql`${sql.raw(key)} = ${value ?? null}`);
    }
  }

  if (setParts.length === 0) return null;

  const setClause = sql.join(setParts, sql.raw(", "));

  const rows = await db.execute(
    sql`UPDATE ${sql.raw(table)} SET ${setClause}, updated_at = now() WHERE id = ${id} AND deleted_at IS NULL RETURNING *`,
  );
  if (rows.length === 0) return null;
  return rows[0] as Record<string, unknown>;
}

export async function resetConfirmedReviews(
  entityType: string,
  entityId: string,
  fieldNames: string[],
): Promise<string[]> {
  if (fieldNames.length === 0) return [];

  const resetFields: string[] = [];
  for (const fieldName of fieldNames) {
    const rows = await db.execute(sql`
      UPDATE content_reviews
      SET state = 'unreviewed', updated_at = now()
      WHERE entity_type = ${entityType}
        AND entity_id = ${entityId}
        AND field_name = ${fieldName}
        AND state = 'confirmed'
      RETURNING field_name
    `);
    if (rows.length > 0) {
      resetFields.push(fieldName);
    }
  }

  return resetFields;
}

export { ENTITY_TABLE_MAP, UPDATABLE_FIELDS };
