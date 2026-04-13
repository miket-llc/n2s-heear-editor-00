import { sql } from "drizzle-orm";
import type { Sql, TransactionSql } from "postgres";
import { db, client } from "../db.js";

export type TxOrClient = Sql | TransactionSql;

export type EntityTypeKey =
  | "value_stream"
  | "business_capability"
  | "operational_capability"
  | "business_process"
  | "configuration_item"
  | "delivery_readiness_checkpoint"
  | "screen_object"
  | "integration_point";

export const TABLE_BY_TYPE: Record<EntityTypeKey, string> = {
  value_stream: "value_streams",
  business_capability: "business_capabilities",
  operational_capability: "operational_capabilities",
  business_process: "business_processes",
  configuration_item: "configuration_items",
  delivery_readiness_checkpoint: "delivery_readiness_checkpoints",
  screen_object: "screens_objects",
  integration_point: "integration_points",
};

/**
 * The column on the child table that points to the "primary" parent for
 * display_order scoping. For OCs, siblings are scoped by business_capability
 * (parent_oc_id is an orthogonal nesting axis that does not affect ordering).
 */
export const PARENT_COL_BY_TYPE: Record<EntityTypeKey, string | null> = {
  value_stream: null,
  business_capability: "value_stream_id",
  operational_capability: "business_capability_id",
  business_process: "operational_capability_id",
  configuration_item: "business_process_id",
  delivery_readiness_checkpoint: "business_process_id",
  screen_object: "business_process_id",
  integration_point: "business_process_id",
};

export const CHILD_TYPES_BY_PARENT: Record<EntityTypeKey, EntityTypeKey[]> = {
  value_stream: ["business_capability"],
  business_capability: ["operational_capability"],
  operational_capability: ["business_process"],
  business_process: [
    "configuration_item",
    "delivery_readiness_checkpoint",
    "screen_object",
    "integration_point",
  ],
  configuration_item: [],
  delivery_readiness_checkpoint: [],
  screen_object: [],
  integration_point: [],
};

/**
 * Fields the service is allowed to hand down to the repo on create/update.
 * Parent-pointer columns live here too — reparent endpoints route through
 * updateRow with the specific pointer set.
 */
export const CREATABLE_FIELDS: Record<EntityTypeKey, readonly string[]> = {
  value_stream: [
    "title",
    "description",
    "mission_statement",
    "icon",
    "color",
    "display_order",
  ],
  business_capability: [
    "value_stream_id",
    "title",
    "description",
    "methodology_stage",
    "display_order",
  ],
  operational_capability: [
    "business_capability_id",
    "parent_oc_id",
    "title",
    "description",
    "heear_v2_name",
    "product_team_name",
    "educause_name",
    "quality_score",
    "sme_review_status",
    "cpto_crosswalk",
    "display_order",
  ],
  business_process: [
    "operational_capability_id",
    "title",
    "description",
    "notes",
    "workflow_steps",
    "screens_objects_summary",
    "group_label",
    "bpmn_source",
    "banner_form_codes",
    "colleague_form_codes",
    "bpmn_status_id",
    "display_order",
  ],
  configuration_item: [
    "business_process_id",
    "title",
    "config_type_id",
    "configuration_object",
    "notes",
    "display_order",
  ],
  delivery_readiness_checkpoint: [
    "business_process_id",
    "title",
    "checkpoint_question",
    "remediation_hint",
    "product_scope",
    "area",
    "display_order",
  ],
  screen_object: [
    "business_process_id",
    "screen_name",
    "primary_user_actions",
    "key_objects_displayed",
    "display_order",
  ],
  integration_point: [
    "business_process_id",
    "title",
    "source_system",
    "target_system",
    "direction",
    "method",
    "display_order",
  ],
};

export const UPDATABLE_FIELDS: Record<EntityTypeKey, readonly string[]> = {
  value_stream: ["title", "description", "mission_statement", "icon", "color"],
  business_capability: ["title", "description", "methodology_stage"],
  operational_capability: [
    "title",
    "description",
    "heear_v2_name",
    "product_team_name",
    "educause_name",
    "quality_score",
    "sme_review_status",
    "cpto_crosswalk",
  ],
  business_process: [
    "title",
    "description",
    "notes",
    "workflow_steps",
    "screens_objects_summary",
    "group_label",
    "bpmn_source",
    "banner_form_codes",
    "colleague_form_codes",
    "bpmn_status_id",
  ],
  configuration_item: [
    "title",
    "config_type_id",
    "configuration_object",
    "notes",
  ],
  delivery_readiness_checkpoint: [
    "title",
    "checkpoint_question",
    "remediation_hint",
    "product_scope",
    "area",
  ],
  screen_object: [
    "screen_name",
    "primary_user_actions",
    "key_objects_displayed",
  ],
  integration_point: [
    "title",
    "source_system",
    "target_system",
    "direction",
    "method",
  ],
};

type Row = Record<string, unknown>;

type SqlParam = string | number | boolean | null | Date | string[] | number[];

function coerceValue(v: unknown): SqlParam {
  if (v === undefined || v === null) return null;
  if (
    typeof v === "string" ||
    typeof v === "number" ||
    typeof v === "boolean" ||
    v instanceof Date
  )
    return v;
  if (Array.isArray(v)) {
    if (v.every((x) => typeof x === "string")) return v as string[];
    if (v.every((x) => typeof x === "number")) return v as number[];
  }
  // Fall through: stringify objects (e.g. JSONB-like). Routes pre-validate
  // with Zod, so we don't expect to hit this path in practice.
  return JSON.stringify(v);
}

export async function getRowById(
  type: EntityTypeKey,
  id: string,
): Promise<Row | null> {
  const table = TABLE_BY_TYPE[type];
  const rows = await db.execute(
    sql`SELECT * FROM ${sql.raw(table)} WHERE id = ${id} AND deleted_at IS NULL LIMIT 1`,
  );
  return rows[0] ? (rows[0] as Row) : null;
}

/**
 * MAX(display_order)+1 under a given parent. Used on create and on
 * cross-parent moves to place the row at the tail of its new siblings.
 * Pass parentId=null for value_streams (no parent scoping).
 */
export async function nextDisplayOrder(
  type: EntityTypeKey,
  parentId: string | null,
  tx: TxOrClient = client,
): Promise<number> {
  const table = TABLE_BY_TYPE[type];
  const parentCol = PARENT_COL_BY_TYPE[type];
  const rows =
    parentCol && parentId
      ? await tx.unsafe(
          `SELECT COALESCE(MAX(display_order), -1) + 1 AS next FROM ${table} WHERE ${parentCol} = $1 AND deleted_at IS NULL`,
          [parentId],
        )
      : await tx.unsafe(
          `SELECT COALESCE(MAX(display_order), -1) + 1 AS next FROM ${table} WHERE deleted_at IS NULL`,
        );
  const first = rows[0] as { next: number } | undefined;
  return first?.next ?? 0;
}

/**
 * Compact display_order values to [0..N-1] under a parent, preserving
 * current relative order. Called after a move or soft-delete to keep
 * sibling ordering contiguous.
 */
export async function compactSiblings(
  type: EntityTypeKey,
  parentId: string | null,
  tx: TxOrClient = client,
): Promise<void> {
  const table = TABLE_BY_TYPE[type];
  const parentCol = PARENT_COL_BY_TYPE[type];
  if (parentCol && parentId) {
    await tx.unsafe(
      `
      WITH ranked AS (
        SELECT id, ROW_NUMBER() OVER (ORDER BY display_order, created_at) - 1 AS rn
        FROM ${table}
        WHERE ${parentCol} = $1 AND deleted_at IS NULL
      )
      UPDATE ${table} t SET display_order = ranked.rn
      FROM ranked WHERE t.id = ranked.id
      `,
      [parentId],
    );
  } else if (!parentCol) {
    await tx.unsafe(
      `
      WITH ranked AS (
        SELECT id, ROW_NUMBER() OVER (ORDER BY display_order, created_at) - 1 AS rn
        FROM ${table} WHERE deleted_at IS NULL
      )
      UPDATE ${table} t SET display_order = ranked.rn
      FROM ranked WHERE t.id = ranked.id
      `,
    );
  }
}

export async function insertRow(
  type: EntityTypeKey,
  fields: Record<string, unknown>,
  tx: TxOrClient = client,
): Promise<Row> {
  const table = TABLE_BY_TYPE[type];
  const allowed = CREATABLE_FIELDS[type];
  const cols: string[] = [];
  const vals: (string | number | boolean | null | Date | string[] | number[])[] = [];
  for (const key of allowed) {
    if (key in fields) {
      cols.push(key);
      vals.push(coerceValue(fields[key]));
    }
  }
  if (cols.length === 0) {
    throw new Error(`no creatable fields provided for ${type}`);
  }
  const placeholders = cols.map((_, i) => `$${i + 1}`).join(", ");
  const colList = cols.join(", ");
  const rows = await tx.unsafe(
    `INSERT INTO ${table} (${colList}) VALUES (${placeholders}) RETURNING *`,
    vals,
  );
  return rows[0] as Row;
}

export async function updateRow(
  type: EntityTypeKey,
  id: string,
  fields: Record<string, unknown>,
  allowList: readonly string[],
  tx: TxOrClient = client,
): Promise<Row | null> {
  const table = TABLE_BY_TYPE[type];
  const sets: string[] = [];
  const vals: (string | number | boolean | null | Date | string[] | number[])[] = [];
  let idx = 1;
  for (const key of allowList) {
    if (key in fields) {
      sets.push(`${key} = $${idx++}`);
      vals.push(coerceValue(fields[key]));
    }
  }
  if (sets.length === 0) return null;
  vals.push(id);
  const rows = await tx.unsafe(
    `UPDATE ${table} SET ${sets.join(", ")}, updated_at = now() WHERE id = $${idx} AND deleted_at IS NULL RETURNING *`,
    vals,
  );
  return rows[0] ? (rows[0] as Row) : null;
}

export async function softDeleteRow(
  type: EntityTypeKey,
  id: string,
  tx: TxOrClient = client,
): Promise<Row | null> {
  const table = TABLE_BY_TYPE[type];
  const rows = await tx.unsafe(
    `UPDATE ${table} SET deleted_at = now(), updated_at = now() WHERE id = $1 AND deleted_at IS NULL RETURNING *`,
    [id],
  );
  return rows[0] ? (rows[0] as Row) : null;
}

export interface ChildCountRow {
  type: EntityTypeKey;
  count: number;
}

/**
 * Count live children for each possible child type. A BP returns counts
 * for CI/DRC/SO/IP; an OC returns a count of BPs; etc. The 409 cascade
 * precheck uses this — any nonzero count blocks delete unless force=true.
 */
export async function countChildrenByType(
  type: EntityTypeKey,
  id: string,
): Promise<ChildCountRow[]> {
  const children = CHILD_TYPES_BY_PARENT[type];
  const results: ChildCountRow[] = [];
  for (const childType of children) {
    const childTable = TABLE_BY_TYPE[childType];
    const parentCol = PARENT_COL_BY_TYPE[childType];
    if (!parentCol) continue;
    const rows = await db.execute(
      sql`SELECT COUNT(*)::int AS c FROM ${sql.raw(childTable)} WHERE ${sql.raw(parentCol)} = ${id} AND deleted_at IS NULL`,
    );
    const first = rows[0] as { c: number } | undefined;
    const count = first?.c ?? 0;
    if (count > 0) results.push({ type: childType, count });
  }
  // OC can also parent nested OCs; include that count under the same key.
  if (type === "operational_capability") {
    const rows = await db.execute(
      sql`SELECT COUNT(*)::int AS c FROM operational_capabilities WHERE parent_oc_id = ${id} AND deleted_at IS NULL`,
    );
    const first = rows[0] as { c: number } | undefined;
    const nested = first?.c ?? 0;
    if (nested > 0) results.push({ type: "operational_capability", count: nested });
  }
  return results;
}

/**
 * Collect every live descendant under a node for force-cascade delete.
 * Order matters: the caller soft-deletes leaves first, walks up. Returned
 * list excludes the root node itself.
 */
export async function collectDescendants(
  type: EntityTypeKey,
  id: string,
): Promise<Array<{ type: EntityTypeKey; id: string }>> {
  const out: Array<{ type: EntityTypeKey; id: string }> = [];

  const queue: Array<{ type: EntityTypeKey; id: string }> = [{ type, id }];
  while (queue.length > 0) {
    const node = queue.shift();
    if (!node) break;
    const childTypes = CHILD_TYPES_BY_PARENT[node.type];
    for (const childType of childTypes) {
      const childTable = TABLE_BY_TYPE[childType];
      const parentCol = PARENT_COL_BY_TYPE[childType];
      if (!parentCol) continue;
      const rows = await db.execute(
        sql`SELECT id FROM ${sql.raw(childTable)} WHERE ${sql.raw(parentCol)} = ${node.id} AND deleted_at IS NULL`,
      );
      for (const row of rows) {
        const childId = (row as { id: string }).id;
        out.push({ type: childType, id: childId });
        queue.push({ type: childType, id: childId });
      }
    }
    if (node.type === "operational_capability") {
      const rows = await db.execute(
        sql`SELECT id FROM operational_capabilities WHERE parent_oc_id = ${node.id} AND deleted_at IS NULL`,
      );
      for (const row of rows) {
        const childId = (row as { id: string }).id;
        out.push({ type: "operational_capability", id: childId });
        queue.push({ type: "operational_capability", id: childId });
      }
    }
  }
  return out;
}

export async function findOrphanedAssignmentForOc(
  ocId: string,
): Promise<string | null> {
  const rows = await db.execute(
    sql`SELECT id FROM review_assignments WHERE oc_id = ${ocId} LIMIT 1`,
  );
  const first = rows[0] as { id: string } | undefined;
  return first?.id ?? null;
}
