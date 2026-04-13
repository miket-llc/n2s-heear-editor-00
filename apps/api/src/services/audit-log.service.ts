import * as repo from "../repositories/audit-log.repository.js";

export interface FieldDiff {
  field: string;
  old: unknown;
  new: unknown;
}

export interface AuditEntry {
  id: string;
  user_id: string | null;
  user_display_name: string | null;
  user_email: string | null;
  entity_type: string;
  entity_id: string;
  operation: string;
  changes: FieldDiff[];
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  created_at: string;
}

export interface QueryInput {
  entityType?: string;
  entityId?: string;
  userId?: string;
  operation?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

export async function queryAuditLog(
  input: QueryInput,
): Promise<{ entries: AuditEntry[]; total: number; limit: number; offset: number }> {
  const limit = Math.min(Math.max(input.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
  const offset = Math.max(input.offset ?? 0, 0);

  const { rows, total } = await repo.queryAuditLog({
    entityType: input.entityType,
    entityId: input.entityId,
    userId: input.userId,
    operation: input.operation,
    from: input.from,
    to: input.to,
    limit,
    offset,
  });

  const entries: AuditEntry[] = rows.map((r) => ({
    id: r.id,
    user_id: r.user_id,
    user_display_name: r.user_display_name,
    user_email: r.user_email,
    entity_type: r.entity_type,
    entity_id: r.entity_id,
    operation: r.operation,
    changes: deriveDiff(r.old_values, r.new_values),
    old_values: r.old_values,
    new_values: r.new_values,
    created_at: r.created_at,
  }));

  return { entries, total, limit, offset };
}

function deriveDiff(
  oldValues: Record<string, unknown> | null,
  newValues: Record<string, unknown> | null,
): FieldDiff[] {
  const keys = new Set<string>();
  if (oldValues) for (const k of Object.keys(oldValues)) keys.add(k);
  if (newValues) for (const k of Object.keys(newValues)) keys.add(k);

  const diffs: FieldDiff[] = [];
  for (const field of keys) {
    const oldVal = oldValues ? oldValues[field] : undefined;
    const newVal = newValues ? newValues[field] : undefined;
    if (!deepEqual(oldVal, newVal)) {
      diffs.push({ field, old: oldVal ?? null, new: newVal ?? null });
    }
  }
  diffs.sort((a, b) => a.field.localeCompare(b.field));
  return diffs;
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || a === undefined || b === undefined) return a === b;
  if (typeof a !== typeof b) return false;
  if (typeof a !== "object") return false;
  return JSON.stringify(a) === JSON.stringify(b);
}
