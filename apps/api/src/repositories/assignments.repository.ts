import { sql } from "drizzle-orm";
import type { ReviewAssignment, AssignmentStatus } from "@heear/shared";
import { db } from "../db.js";

/**
 * R-03 — review_assignments repository.
 *
 * Pure SQL access. No audit log writes (the service layer owns those, so the
 * acting-user identity stays visible at the call site). No authorization
 * checks (route + service layer). No transactions other than where the
 * spec explicitly requires one (bulk insert).
 */

interface ReviewAssignmentRow {
  id: string;
  oc_id: string;
  reviewer_id: string;
  status: string;
  assigned_at: Date | string;
  started_at: Date | string | null;
  completed_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

function isoOrNull(value: Date | string | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function iso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function rowToAssignment(row: ReviewAssignmentRow): ReviewAssignment {
  return {
    id: row.id,
    oc_id: row.oc_id,
    reviewer_id: row.reviewer_id,
    status: row.status as AssignmentStatus,
    assigned_at: iso(row.assigned_at),
    started_at: isoOrNull(row.started_at),
    completed_at: isoOrNull(row.completed_at),
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
  };
}

const ASSIGNMENT_COLUMNS = sql`
  id, oc_id, reviewer_id, status,
  assigned_at, started_at, completed_at,
  created_at, updated_at
`;

// ── Reads ──────────────────────────────────────────────────────────────────

export async function listAssignmentsByReviewer(
  reviewerId: string,
  statusFilter?: AssignmentStatus,
): Promise<ReviewAssignment[]> {
  const rows = statusFilter
    ? await db.execute(sql`
        SELECT ${ASSIGNMENT_COLUMNS}
        FROM review_assignments
        WHERE reviewer_id = ${reviewerId}
          AND status = ${statusFilter}
        ORDER BY assigned_at DESC
      `)
    : await db.execute(sql`
        SELECT ${ASSIGNMENT_COLUMNS}
        FROM review_assignments
        WHERE reviewer_id = ${reviewerId}
        ORDER BY assigned_at DESC
      `);
  return (rows as unknown as ReviewAssignmentRow[]).map(rowToAssignment);
}

export async function listAllAssignments(filter: {
  reviewerId?: string;
  status?: AssignmentStatus;
  limit?: number;
  offset?: number;
}): Promise<ReviewAssignment[]> {
  const limit = filter.limit ?? 500;
  const offset = filter.offset ?? 0;
  const reviewerId = filter.reviewerId ?? null;
  const status = filter.status ?? null;

  const rows = await db.execute(sql`
    SELECT ${ASSIGNMENT_COLUMNS}
    FROM review_assignments
    WHERE (${reviewerId}::uuid IS NULL OR reviewer_id = ${reviewerId}::uuid)
      AND (${status}::text IS NULL OR status = ${status}::text)
    ORDER BY assigned_at DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
  return (rows as unknown as ReviewAssignmentRow[]).map(rowToAssignment);
}

export async function getAssignmentById(
  id: string,
): Promise<ReviewAssignment | null> {
  const rows = await db.execute(sql`
    SELECT ${ASSIGNMENT_COLUMNS}
    FROM review_assignments
    WHERE id = ${id}
    LIMIT 1
  `);
  if (rows.length === 0) return null;
  return rowToAssignment(rows[0] as unknown as ReviewAssignmentRow);
}

/**
 * R-06 consumer (no caller in R-03). Used by the content-review service to
 * enforce that a reviewer cannot bless or flag fields on an OC they were
 * never assigned. Pure read; no audit writes.
 */
export async function isReviewerAssignedToOC(
  reviewerId: string,
  ocId: string,
): Promise<boolean> {
  const rows = await db.execute(sql`
    SELECT 1
    FROM review_assignments
    WHERE reviewer_id = ${reviewerId} AND oc_id = ${ocId}
    LIMIT 1
  `);
  return rows.length > 0;
}

// ── Writes ─────────────────────────────────────────────────────────────────

/**
 * Idempotent insert. Returns the row plus a `created` flag indicating
 * whether the insert actually happened (false → row already existed under
 * the (oc_id, reviewer_id) unique constraint). The service layer uses
 * `created` to decide whether to write an audit log entry.
 */
export async function insertAssignmentIfNotExists(
  ocId: string,
  reviewerId: string,
): Promise<{ assignment: ReviewAssignment; created: boolean }> {
  // ON CONFLICT DO NOTHING returns 0 rows on conflict; pair with a SELECT
  // for the existing row to satisfy idempotency without a transaction.
  const inserted = await db.execute(sql`
    INSERT INTO review_assignments (oc_id, reviewer_id, status)
    VALUES (${ocId}, ${reviewerId}, 'not_started')
    ON CONFLICT (oc_id, reviewer_id) DO NOTHING
    RETURNING ${ASSIGNMENT_COLUMNS}
  `);

  if (inserted.length > 0) {
    return {
      assignment: rowToAssignment(inserted[0] as unknown as ReviewAssignmentRow),
      created: true,
    };
  }

  const existing = await db.execute(sql`
    SELECT ${ASSIGNMENT_COLUMNS}
    FROM review_assignments
    WHERE oc_id = ${ocId} AND reviewer_id = ${reviewerId}
    LIMIT 1
  `);
  if (existing.length === 0) {
    // Should be unreachable: ON CONFLICT fired but the row vanished.
    throw new Error("Assignment insert conflict but no existing row found");
  }
  return {
    assignment: rowToAssignment(existing[0] as unknown as ReviewAssignmentRow),
    created: false,
  };
}

/**
 * Update status with explicit timestamps. The service layer derives the
 * timestamp transitions from the old/new status pair so the side-effect
 * logic stays out of SQL.
 */
export async function updateAssignmentStatus(params: {
  id: string;
  status: AssignmentStatus;
  startedAt: Date | null;
  completedAt: Date | null;
}): Promise<ReviewAssignment | null> {
  const startedAtStr = params.startedAt ? params.startedAt.toISOString() : null;
  const completedAtStr = params.completedAt
    ? params.completedAt.toISOString()
    : null;

  const rows = await db.execute(sql`
    UPDATE review_assignments
    SET status = ${params.status},
        started_at = ${startedAtStr}::timestamptz,
        completed_at = ${completedAtStr}::timestamptz
    WHERE id = ${params.id}
    RETURNING ${ASSIGNMENT_COLUMNS}
  `);
  if (rows.length === 0) return null;
  return rowToAssignment(rows[0] as unknown as ReviewAssignmentRow);
}

export async function deleteAssignment(id: string): Promise<boolean> {
  const rows = await db.execute(sql`
    DELETE FROM review_assignments
    WHERE id = ${id}
    RETURNING id
  `);
  return rows.length > 0;
}

// ── Bulk-assign scope resolution ──────────────────────────────────────────

export async function resolveOcIdsByValueStream(
  vsId: string,
): Promise<string[]> {
  const rows = await db.execute(sql`
    SELECT oc.id
    FROM operational_capabilities oc
    JOIN business_capabilities bc ON bc.id = oc.business_capability_id
    WHERE bc.value_stream_id = ${vsId}
      AND oc.deleted_at IS NULL
      AND bc.deleted_at IS NULL
    ORDER BY oc.external_id
  `);
  return rows.map((r) => r.id as string);
}

export async function resolveOcIdsByBusinessCapability(
  bcId: string,
): Promise<string[]> {
  const rows = await db.execute(sql`
    SELECT id
    FROM operational_capabilities
    WHERE business_capability_id = ${bcId}
      AND deleted_at IS NULL
    ORDER BY external_id
  `);
  return rows.map((r) => r.id as string);
}

/**
 * Bulk insert in a single statement (atomic by virtue of being one SQL
 * call, no explicit BEGIN/COMMIT needed). Returns both the newly-created
 * rows and the OC ids whose `(oc_id, reviewer_id)` pair already existed
 * — the R-04 admin UI shows "N already assigned" with the conflict list
 * via `skipped_oc_ids`, no follow-up round trip.
 */
export async function bulkInsertAssignments(params: {
  reviewerId: string;
  ocIds: string[];
}): Promise<{ created: ReviewAssignment[]; skipped_oc_ids: string[] }> {
  if (params.ocIds.length === 0) {
    return { created: [], skipped_oc_ids: [] };
  }

  const valuesSql = sql.join(
    params.ocIds.map(
      (ocId) => sql`(${ocId}::uuid, ${params.reviewerId}::uuid, 'not_started')`,
    ),
    sql`, `,
  );

  const inserted = await db.execute(sql`
    INSERT INTO review_assignments (oc_id, reviewer_id, status)
    VALUES ${valuesSql}
    ON CONFLICT (oc_id, reviewer_id) DO NOTHING
    RETURNING ${ASSIGNMENT_COLUMNS}
  `);

  const created = (inserted as unknown as ReviewAssignmentRow[]).map(
    rowToAssignment,
  );
  const createdOcIds = new Set(created.map((a) => a.oc_id));
  const skipped_oc_ids = params.ocIds.filter((id) => !createdOcIds.has(id));

  return { created, skipped_oc_ids };
}
