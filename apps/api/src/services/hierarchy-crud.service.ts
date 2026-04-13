import { client } from "../db.js";
import type { TransactionSql } from "postgres";
import { writeAuditLog } from "../repositories/review.repository.js";
import {
  type EntityTypeKey,
  CREATABLE_FIELDS,
  PARENT_COL_BY_TYPE,
  UPDATABLE_FIELDS,
  collectDescendants,
  compactSiblings,
  countChildrenByType,
  findOrphanedAssignmentForOc,
  getRowById,
  insertRow,
  nextDisplayOrder,
  softDeleteRow,
  updateRow,
} from "../repositories/hierarchy-crud.repository.js";

/**
 * Role policy (Wave 4 decision): VS/BC/OC structural ops are admin-only;
 * BPs and all leaves may be touched by reviewer/editor/admin. Viewer is
 * always read-only. Service owns the gate so routes don't drift.
 */
const ADMIN_ONLY_TYPES: ReadonlySet<EntityTypeKey> = new Set([
  "value_stream",
  "business_capability",
  "operational_capability",
]);

export type ServiceRole = "admin" | "editor" | "reviewer" | "viewer";

export function canMutate(type: EntityTypeKey, role: ServiceRole): boolean {
  if (role === "viewer") return false;
  if (role === "admin") return true;
  return !ADMIN_ONLY_TYPES.has(type);
}

export interface MutationActor {
  userId: string;
  role: ServiceRole;
}

export type ServiceError =
  | { code: "forbidden"; message: string }
  | { code: "not_found"; message: string }
  | { code: "invalid"; message: string }
  | { code: "conflict"; message: string; details: Record<string, unknown> };

export type Row = Record<string, unknown>;

function parentIdFromFields(
  type: EntityTypeKey,
  fields: Record<string, unknown>,
): string | null {
  const col = PARENT_COL_BY_TYPE[type];
  if (!col) return null;
  const value = fields[col];
  return typeof value === "string" ? value : null;
}

/* ---------------- create ---------------- */

export async function createNode(params: {
  type: EntityTypeKey;
  fields: Record<string, unknown>;
  actor: MutationActor;
}): Promise<{ row: Row } | ServiceError> {
  const { type, fields, actor } = params;
  if (!canMutate(type, actor.role)) {
    return { code: "forbidden", message: `role ${actor.role} cannot create ${type}` };
  }

  const parentCol = PARENT_COL_BY_TYPE[type];
  if (parentCol && !fields[parentCol]) {
    return { code: "invalid", message: `missing required parent field ${parentCol}` };
  }

  return await client.begin(async (tx: TransactionSql) => {
    const parentId = parentIdFromFields(type, fields);
    const toInsert: Record<string, unknown> = { ...fields };
    if (toInsert["display_order"] === undefined) {
      toInsert["display_order"] = await nextDisplayOrder(type, parentId, tx);
    }

    const row = await insertRow(type, toInsert, tx);

    await writeAuditLog({
      userId: actor.userId,
      entityType: type,
      entityId: row["id"] as string,
      operation: "INSERT",
      oldValues: null,
      newValues: row,
    });

    return { row };
  });
}

/* ---------------- update (non-parent fields) ---------------- */

export async function updateNode(params: {
  type: EntityTypeKey;
  id: string;
  fields: Record<string, unknown>;
  actor: MutationActor;
}): Promise<{ row: Row } | ServiceError> {
  const { type, id, fields, actor } = params;
  if (!canMutate(type, actor.role)) {
    return { code: "forbidden", message: `role ${actor.role} cannot update ${type}` };
  }

  const existing = await getRowById(type, id);
  if (!existing) return { code: "not_found", message: `${type} ${id} not found` };

  const allow = UPDATABLE_FIELDS[type];
  const oldValues: Record<string, unknown> = {};
  const newValues: Record<string, unknown> = {};
  for (const key of allow) {
    if (key in fields) {
      oldValues[key] = existing[key];
      newValues[key] = fields[key] ?? null;
    }
  }
  if (Object.keys(newValues).length === 0) {
    return { code: "invalid", message: "no updatable fields provided" };
  }

  const row = await updateRow(type, id, fields, allow);
  if (!row) return { code: "not_found", message: `${type} ${id} not found after update` };

  await writeAuditLog({
    userId: actor.userId,
    entityType: type,
    entityId: id,
    operation: "UPDATE",
    oldValues,
    newValues,
  });

  return { row };
}

/* ---------------- reparent ---------------- */

/**
 * Move a node across the primary display-order axis (e.g. BP → new OC,
 * OC → new BC). Old-parent and new-parent siblings are both compacted so
 * display_order stays dense. The new row lands at the tail of its new
 * siblings. Per Wave 4 decision, OC's orthogonal parent_oc_id (nesting)
 * flows through a separate reparentOcNesting path.
 */
export async function reparentNode(params: {
  type: EntityTypeKey;
  id: string;
  newParentId: string;
  actor: MutationActor;
}): Promise<{ row: Row } | ServiceError> {
  const { type, id, newParentId, actor } = params;
  if (!canMutate(type, actor.role)) {
    return { code: "forbidden", message: `role ${actor.role} cannot move ${type}` };
  }
  const parentCol = PARENT_COL_BY_TYPE[type];
  if (!parentCol) {
    return { code: "invalid", message: `${type} has no reparent axis` };
  }

  const existing = await getRowById(type, id);
  if (!existing) return { code: "not_found", message: `${type} ${id} not found` };

  const oldParentId = existing[parentCol] as string | null;
  if (oldParentId === newParentId) {
    return { row: existing };
  }

  return await client.begin(async (tx: TransactionSql) => {
    const nextOrder = await nextDisplayOrder(type, newParentId, tx);
    const rows = await tx.unsafe(
      `UPDATE ${tableName(type)} SET ${parentCol} = $1, display_order = $2, updated_at = now() WHERE id = $3 AND deleted_at IS NULL RETURNING *`,
      [newParentId, nextOrder, id],
    );
    const row = rows[0] as Row | undefined;
    if (!row) return { code: "not_found" as const, message: "row vanished during reparent" };

    if (oldParentId) await compactSiblings(type, oldParentId, tx);

    await writeAuditLog({
      userId: actor.userId,
      entityType: type,
      entityId: id,
      operation: "UPDATE",
      oldValues: { [parentCol]: oldParentId },
      newValues: { [parentCol]: newParentId },
    });

    return { row };
  });
}

/**
 * OC-only: adjust the orthogonal parent_oc_id nesting pointer. This does
 * NOT change the OC's business_capability_id axis; callers wanting to
 * move an OC to a different BC must route through reparentNode.
 */
export async function reparentOcNesting(params: {
  id: string;
  newParentOcId: string | null;
  actor: MutationActor;
}): Promise<{ row: Row } | ServiceError> {
  const { id, newParentOcId, actor } = params;
  if (!canMutate("operational_capability", actor.role)) {
    return { code: "forbidden", message: `role ${actor.role} cannot nest OCs` };
  }

  const existing = await getRowById("operational_capability", id);
  if (!existing) return { code: "not_found", message: `OC ${id} not found` };

  if (newParentOcId === id) {
    return { code: "invalid", message: "cannot nest OC under itself" };
  }

  if (newParentOcId) {
    const parent = await getRowById("operational_capability", newParentOcId);
    if (!parent) return { code: "not_found", message: `parent OC ${newParentOcId} not found` };
  }

  const oldParent = existing["parent_oc_id"] as string | null;
  if (oldParent === newParentOcId) return { row: existing };

  const rows = await client.unsafe(
    `UPDATE operational_capabilities SET parent_oc_id = $1, updated_at = now() WHERE id = $2 AND deleted_at IS NULL RETURNING *`,
    [newParentOcId, id],
  );
  const row = rows[0] as Row | undefined;
  if (!row) return { code: "not_found", message: "OC vanished during nesting update" };

  await writeAuditLog({
    userId: actor.userId,
    entityType: "operational_capability",
    entityId: id,
    operation: "UPDATE",
    oldValues: { parent_oc_id: oldParent },
    newValues: { parent_oc_id: newParentOcId },
  });

  return { row };
}

/* ---------------- delete ---------------- */

export interface DeleteResult {
  row: Row;
  cascaded: number;
  orphaned_assignment_id: string | null;
}

export async function deleteNode(params: {
  type: EntityTypeKey;
  id: string;
  force: boolean;
  actor: MutationActor;
}): Promise<DeleteResult | ServiceError> {
  const { type, id, force, actor } = params;
  if (!canMutate(type, actor.role)) {
    return { code: "forbidden", message: `role ${actor.role} cannot delete ${type}` };
  }

  const existing = await getRowById(type, id);
  if (!existing) return { code: "not_found", message: `${type} ${id} not found` };

  const childCounts = await countChildrenByType(type, id);
  if (childCounts.length > 0 && !force) {
    return {
      code: "conflict",
      message: "node has children; pass force=true to cascade",
      details: {
        child_counts: childCounts.reduce<Record<string, number>>((acc, r) => {
          acc[r.type] = (acc[r.type] ?? 0) + r.count;
          return acc;
        }, {}),
      },
    };
  }

  return await client.begin(async (tx: TransactionSql) => {
    let cascaded = 0;

    if (force && childCounts.length > 0) {
      const descendants = await collectDescendants(type, id);
      // Soft-delete leaves first (deepest). collectDescendants emits in BFS
      // order so reversing walks leaves → root.
      for (let i = descendants.length - 1; i >= 0; i -= 1) {
        const d = descendants[i];
        if (!d) continue;
        const old = await getByIdTx(d.type, d.id, tx);
        if (!old) continue;
        await tx.unsafe(
          `UPDATE ${tableName(d.type)} SET deleted_at = now(), updated_at = now() WHERE id = $1 AND deleted_at IS NULL`,
          [d.id],
        );
        await writeAuditLog({
          userId: actor.userId,
          entityType: d.type,
          entityId: d.id,
          operation: "DELETE",
          oldValues: old,
          newValues: null,
        });
        cascaded += 1;
      }
    }

    const row = await softDeleteRow(type, id, tx);
    if (!row) return { code: "not_found" as const, message: "row vanished during delete" };

    const parentCol = PARENT_COL_BY_TYPE[type];
    if (parentCol) {
      const parentId = (existing[parentCol] as string | null) ?? null;
      if (parentId) await compactSiblings(type, parentId, tx);
    }

    await writeAuditLog({
      userId: actor.userId,
      entityType: type,
      entityId: id,
      operation: "DELETE",
      oldValues: existing,
      newValues: null,
    });

    let orphaned: string | null = null;
    if (type === "operational_capability") {
      orphaned = await findOrphanedAssignmentForOc(id);
    }

    return { row, cascaded, orphaned_assignment_id: orphaned };
  });
}

/* ---------------- helpers ---------------- */

function tableName(type: EntityTypeKey): string {
  // Avoid circular export; duplicate the mapping inline for SQL-literal
  // interpolation inside transactions.
  switch (type) {
    case "value_stream":
      return "value_streams";
    case "business_capability":
      return "business_capabilities";
    case "operational_capability":
      return "operational_capabilities";
    case "business_process":
      return "business_processes";
    case "configuration_item":
      return "configuration_items";
    case "delivery_readiness_checkpoint":
      return "delivery_readiness_checkpoints";
    case "screen_object":
      return "screens_objects";
    case "integration_point":
      return "integration_points";
  }
}

async function getByIdTx(
  type: EntityTypeKey,
  id: string,
  tx: TransactionSql,
): Promise<Row | null> {
  const rows = await tx.unsafe(
    `SELECT * FROM ${tableName(type)} WHERE id = $1 AND deleted_at IS NULL LIMIT 1`,
    [id],
  );
  return rows[0] ? (rows[0] as Row) : null;
}

export { CREATABLE_FIELDS, UPDATABLE_FIELDS };
