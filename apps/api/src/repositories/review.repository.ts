import { sql } from "drizzle-orm";
import { db } from "../db.js";

export interface ContentReviewRow {
  id: string;
  entity_type: string;
  entity_id: string;
  field_name: string;
  state: string;
  reviewer_id: string | null;
  flag_note: string | null;
  resolved_at: string | null;
  resolved_by: string | null;
  created_at: string;
  updated_at: string;
}

export async function getReviewsByEntity(
  entityType: string,
  entityId: string,
): Promise<ContentReviewRow[]> {
  const rows = await db.execute(sql`
    SELECT * FROM content_reviews
    WHERE entity_type = ${entityType} AND entity_id = ${entityId}
    ORDER BY field_name
  `);
  return rows as unknown as ContentReviewRow[];
}

export async function upsertReviewState(params: {
  entityType: string;
  entityId: string;
  fieldName: string;
  state: string;
  reviewerId: string;
  flagNote?: string | null;
}): Promise<ContentReviewRow> {
  const rows = await db.execute(sql`
    INSERT INTO content_reviews (entity_type, entity_id, field_name, state, reviewer_id, flag_note)
    VALUES (${params.entityType}, ${params.entityId}, ${params.fieldName},
            ${params.state}, ${params.reviewerId}, ${params.flagNote ?? null})
    ON CONFLICT (entity_type, entity_id, field_name)
    DO UPDATE SET
      state = ${params.state},
      reviewer_id = ${params.reviewerId},
      flag_note = ${params.flagNote ?? null},
      resolved_at = CASE
        WHEN content_reviews.state = 'flagged' AND ${params.state} != 'flagged'
        THEN now()
        ELSE content_reviews.resolved_at
      END,
      resolved_by = CASE
        WHEN content_reviews.state = 'flagged' AND ${params.state} != 'flagged'
        THEN ${params.reviewerId}::uuid
        ELSE content_reviews.resolved_by
      END,
      updated_at = now()
    RETURNING *
  `);
  return rows[0] as unknown as ContentReviewRow;
}

export async function clearFlag(params: {
  entityType: string;
  entityId: string;
  fieldName: string;
  reviewerId: string;
}): Promise<ContentReviewRow | null> {
  const rows = await db.execute(sql`
    UPDATE content_reviews
    SET state = 'unreviewed',
        flag_note = NULL,
        resolved_at = now(),
        resolved_by = ${params.reviewerId}::uuid,
        updated_at = now()
    WHERE entity_type = ${params.entityType}
      AND entity_id = ${params.entityId}
      AND field_name = ${params.fieldName}
    RETURNING *
  `);
  if (rows.length === 0) return null;
  return rows[0] as unknown as ContentReviewRow;
}

export interface OCSummary {
  id: string;
  external_id: string | null;
  title: string;
  breadcrumb: { vs: string; bc: string };
  progress_pct: number;
  flag_count: number;
  last_touched: string | null;
}

export async function getReviewQueue(userId: string): Promise<{
  flagged: OCSummary[];
  in_progress: OCSummary[];
  not_started: OCSummary[];
  complete: OCSummary[];
}> {
  // Get assigned OCs with breadcrumbs
  const rows = await db.execute(sql`
    SELECT
      oc.id, oc.external_id, oc.title,
      vs.title AS vs_title, bc.title AS bc_title,
      COALESCE(stats.confirmed, 0) AS confirmed,
      COALESCE(stats.flagged, 0) AS flagged,
      COALESCE(stats.total, 0) AS total,
      stats.last_touched
    FROM review_assignments ra
    JOIN operational_capabilities oc ON oc.id = ra.oc_id
    JOIN business_capabilities bc ON bc.id = oc.business_capability_id
    JOIN value_streams vs ON vs.id = bc.value_stream_id
    LEFT JOIN LATERAL (
      SELECT
        COUNT(*) FILTER (WHERE cr.state = 'confirmed')::int AS confirmed,
        COUNT(*) FILTER (WHERE cr.state = 'flagged')::int AS flagged,
        COUNT(*)::int AS total,
        MAX(cr.updated_at) FILTER (WHERE cr.state != 'unreviewed') AS last_touched
      FROM content_reviews cr
      WHERE cr.entity_id IN (
        SELECT bp.id FROM business_processes bp
        WHERE bp.operational_capability_id = oc.id AND bp.deleted_at IS NULL
        UNION ALL
        SELECT ci.id FROM configuration_items ci
        JOIN business_processes bp ON bp.id = ci.business_process_id
        WHERE bp.operational_capability_id = oc.id AND ci.deleted_at IS NULL AND bp.deleted_at IS NULL
        UNION ALL
        SELECT drc.id FROM delivery_readiness_checkpoints drc
        JOIN business_processes bp ON bp.id = drc.business_process_id
        WHERE bp.operational_capability_id = oc.id AND drc.deleted_at IS NULL AND bp.deleted_at IS NULL
      )
    ) stats ON true
    WHERE ra.reviewer_id = ${userId}
      AND oc.deleted_at IS NULL
    ORDER BY oc.title
  `);

  const result: {
    flagged: OCSummary[];
    in_progress: OCSummary[];
    not_started: OCSummary[];
    complete: OCSummary[];
  } = { flagged: [], in_progress: [], not_started: [], complete: [] };

  for (const r of rows) {
    const total = r.total as number;
    const confirmed = r.confirmed as number;
    const flagged = r.flagged as number;

    const summary: OCSummary = {
      id: r.id as string,
      external_id: r.external_id as string | null,
      title: r.title as string,
      breadcrumb: {
        vs: r.vs_title as string,
        bc: r.bc_title as string,
      },
      progress_pct: total > 0 ? Math.round((confirmed / total) * 100) : 0,
      flag_count: flagged,
      last_touched: (r.last_touched as string) ?? null,
    };

    if (flagged > 0) {
      result.flagged.push(summary);
    } else if (confirmed > 0 && confirmed < total) {
      result.in_progress.push(summary);
    } else if (confirmed === total && total > 0) {
      result.complete.push(summary);
    } else {
      result.not_started.push(summary);
    }
  }

  return result;
}

export async function getReviewSummary(ocId: string): Promise<{
  confirmed: number;
  flagged: number;
  unreviewed: number;
  total: number;
}> {
  const rows = await db.execute(sql`
    SELECT
      COUNT(*) FILTER (WHERE cr.state = 'confirmed')::int AS confirmed,
      COUNT(*) FILTER (WHERE cr.state = 'flagged')::int AS flagged,
      COUNT(*) FILTER (WHERE cr.state = 'unreviewed')::int AS unreviewed,
      COUNT(*)::int AS total
    FROM content_reviews cr
    WHERE cr.entity_id IN (
      SELECT bp.id FROM business_processes bp
      WHERE bp.operational_capability_id = ${ocId} AND bp.deleted_at IS NULL
      UNION ALL
      SELECT ci.id FROM configuration_items ci
      JOIN business_processes bp ON bp.id = ci.business_process_id
      WHERE bp.operational_capability_id = ${ocId} AND ci.deleted_at IS NULL AND bp.deleted_at IS NULL
      UNION ALL
      SELECT drc.id FROM delivery_readiness_checkpoints drc
      JOIN business_processes bp ON bp.id = drc.business_process_id
      WHERE bp.operational_capability_id = ${ocId} AND drc.deleted_at IS NULL AND bp.deleted_at IS NULL
    )
  `);
  const r = rows[0] ?? {};
  return {
    confirmed: (r.confirmed as number) ?? 0,
    flagged: (r.flagged as number) ?? 0,
    unreviewed: (r.unreviewed as number) ?? 0,
    total: (r.total as number) ?? 0,
  };
}

export async function getOwningOcId(
  entityType: string,
  entityId: string,
): Promise<string | null> {
  if (entityType === "operational_capability") return entityId;

  let query;
  if (entityType === "business_process") {
    query = sql`
      SELECT operational_capability_id AS oc_id
      FROM business_processes
      WHERE id = ${entityId} AND deleted_at IS NULL
    `;
  } else if (entityType === "configuration_item") {
    query = sql`
      SELECT bp.operational_capability_id AS oc_id
      FROM configuration_items ci
      JOIN business_processes bp ON bp.id = ci.business_process_id
      WHERE ci.id = ${entityId} AND ci.deleted_at IS NULL AND bp.deleted_at IS NULL
    `;
  } else if (entityType === "delivery_readiness_checkpoint") {
    query = sql`
      SELECT bp.operational_capability_id AS oc_id
      FROM delivery_readiness_checkpoints drc
      JOIN business_processes bp ON bp.id = drc.business_process_id
      WHERE drc.id = ${entityId} AND drc.deleted_at IS NULL AND bp.deleted_at IS NULL
    `;
  } else {
    return null;
  }

  const rows = await db.execute(query);
  if (rows.length === 0) return null;
  return (rows[0] as { oc_id: string }).oc_id;
}

export interface ReviewHistoryRow {
  id: string;
  user_id: string | null;
  display_name: string | null;
  operation: string;
  field_name: string;
  old_state: string | null;
  new_state: string | null;
  flag_note: string | null;
  created_at: string;
}

export async function getReviewHistory(params: {
  entityType: string;
  entityId: string;
  fieldName?: string;
  limit: number;
  offset: number;
}): Promise<ReviewHistoryRow[]> {
  const fieldFilter = params.fieldName
    ? sql`AND cr.field_name = ${params.fieldName}`
    : sql``;
  const rows = await db.execute(sql`
    SELECT
      al.id,
      al.user_id,
      u.display_name,
      al.operation,
      cr.field_name,
      al.old_values->>'state' AS old_state,
      al.new_values->>'state' AS new_state,
      al.new_values->>'flag_note' AS flag_note,
      al.created_at
    FROM audit_log al
    JOIN content_reviews cr ON cr.id = al.entity_id
    LEFT JOIN users u ON u.id = al.user_id
    WHERE al.entity_type = 'content_review'
      AND cr.entity_type = ${params.entityType}
      AND cr.entity_id = ${params.entityId}
      ${fieldFilter}
    ORDER BY al.created_at DESC
    LIMIT ${params.limit} OFFSET ${params.offset}
  `);
  return rows as unknown as ReviewHistoryRow[];
}

export async function writeAuditLog(params: {
  userId: string;
  entityType: string;
  entityId: string;
  operation: string;
  oldValues: Record<string, unknown> | null;
  newValues: Record<string, unknown> | null;
}): Promise<void> {
  await db.execute(sql`
    INSERT INTO audit_log (user_id, entity_type, entity_id, operation, old_values, new_values)
    VALUES (
      ${params.userId}::uuid,
      ${params.entityType},
      ${params.entityId},
      ${params.operation},
      ${JSON.stringify(params.oldValues)}::jsonb,
      ${JSON.stringify(params.newValues)}::jsonb
    )
  `);
}
