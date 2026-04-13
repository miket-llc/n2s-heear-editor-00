import { sql } from "drizzle-orm";
import { db } from "../db.js";

export interface AuditLogRow {
  id: string;
  user_id: string | null;
  user_display_name: string | null;
  user_email: string | null;
  entity_type: string;
  entity_id: string;
  operation: string;
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  created_at: string;
}

export interface QueryParams {
  entityType?: string;
  entityId?: string;
  userId?: string;
  operation?: string;
  from?: string;
  to?: string;
  limit: number;
  offset: number;
}

export async function queryAuditLog(
  params: QueryParams,
): Promise<{ rows: AuditLogRow[]; total: number }> {
  const entityType = params.entityType ?? null;
  const entityId = params.entityId ?? null;
  const userId = params.userId ?? null;
  const operation = params.operation ?? null;
  const from = params.from ?? null;
  const to = params.to ?? null;

  const rows = (await db.execute(sql`
    SELECT
      al.id,
      al.user_id,
      u.display_name AS user_display_name,
      u.email AS user_email,
      al.entity_type,
      al.entity_id,
      al.operation,
      al.old_values,
      al.new_values,
      al.created_at
    FROM audit_log al
    LEFT JOIN users u ON u.id = al.user_id
    WHERE (${entityType}::text IS NULL OR al.entity_type = ${entityType})
      AND (${entityId}::uuid IS NULL OR al.entity_id = ${entityId}::uuid)
      AND (${userId}::uuid IS NULL OR al.user_id = ${userId}::uuid)
      AND (${operation}::text IS NULL OR al.operation = ${operation})
      AND (${from}::timestamptz IS NULL OR al.created_at >= ${from}::timestamptz)
      AND (${to}::timestamptz IS NULL OR al.created_at <= ${to}::timestamptz)
    ORDER BY al.created_at DESC, al.id DESC
    LIMIT ${params.limit} OFFSET ${params.offset}
  `)) as unknown as AuditLogRow[];

  const totalRows = (await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM audit_log al
    WHERE (${entityType}::text IS NULL OR al.entity_type = ${entityType})
      AND (${entityId}::uuid IS NULL OR al.entity_id = ${entityId}::uuid)
      AND (${userId}::uuid IS NULL OR al.user_id = ${userId}::uuid)
      AND (${operation}::text IS NULL OR al.operation = ${operation})
      AND (${from}::timestamptz IS NULL OR al.created_at >= ${from}::timestamptz)
      AND (${to}::timestamptz IS NULL OR al.created_at <= ${to}::timestamptz)
  `)) as unknown as [{ total: number }];

  return { rows, total: totalRows[0]?.total ?? 0 };
}
