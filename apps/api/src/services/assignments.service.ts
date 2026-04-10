import type {
  AssignmentStatus,
  ReviewAssignment,
  User,
} from "@heear/shared";
import {
  bulkInsertAssignments,
  deleteAssignment,
  getAssignmentById,
  insertAssignmentIfNotExists,
  listAllAssignments,
  listAssignmentsByReviewer,
  resolveOcIdsByBusinessCapability,
  resolveOcIdsByValueStream,
  updateAssignmentStatus as updateAssignmentStatusRow,
} from "../repositories/assignments.repository.js";
import { writeAuditLog } from "../repositories/review.repository.js";

/**
 * R-03 — Assignment service. Owns:
 *   - status-transition timestamp side effects (started_at / completed_at)
 *   - audit log writes (one row per actually-mutated row, including the
 *     per-row rows for bulk inserts)
 *   - ownership authorization for PUT /:id (admin OR assigned reviewer)
 *
 * Authorization for admin-only routes lives at the route layer via
 * `requireRole("admin")` — kept here as a comment so the next reader knows
 * the gate is intentional and not missing.
 */

// ── Typed errors the route layer translates to HTTP responses ─────────────

export class AssignmentNotFoundError extends Error {
  constructor() {
    super("Assignment not found");
    this.name = "AssignmentNotFoundError";
  }
}

/**
 * Distinct from the read-only-while-impersonating guard (which lives in
 * the auth plugin) and the role check (which lives in requireRole). The
 * route layer maps this to a 403 with `{ error: "Forbidden: not your
 * assignment" }`. Three distinct 403 strings is intentional — when a test
 * fails on the wrong guard, the body string says which one fired.
 */
export class AssignmentOwnershipError extends Error {
  constructor() {
    super("Forbidden: not your assignment");
    this.name = "AssignmentOwnershipError";
  }
}

export class BulkScopeNotFoundError extends Error {
  constructor(scope: string) {
    super(`Bulk scope ${scope} resolved to zero OCs`);
    this.name = "BulkScopeNotFoundError";
  }
}

// ── Reads ──────────────────────────────────────────────────────────────────

export async function getMyAssignments(
  userId: string,
): Promise<ReviewAssignment[]> {
  return listAssignmentsByReviewer(userId);
}

export async function listAssignments(filter: {
  reviewerId?: string;
  status?: AssignmentStatus;
  limit?: number;
  offset?: number;
}): Promise<ReviewAssignment[]> {
  return listAllAssignments(filter);
}

// ── Mutations ─────────────────────────────────────────────────────────────

/**
 * Idempotent. Returns 200 with the existing row when the
 * `(oc_id, reviewer_id)` pair already exists, never 409. The route layer
 * uses the `created` flag for the response status code (always 200) and
 * to skip the audit row when nothing changed.
 */
export async function createAssignment(params: {
  ocId: string;
  reviewerId: string;
  actingUserId: string;
}): Promise<{ assignment: ReviewAssignment; created: boolean }> {
  const result = await insertAssignmentIfNotExists(
    params.ocId,
    params.reviewerId,
  );

  if (result.created) {
    await writeAuditLog({
      userId: params.actingUserId,
      entityType: "review_assignment",
      entityId: result.assignment.id,
      operation: "INSERT",
      oldValues: null,
      newValues: result.assignment as unknown as Record<string, unknown>,
    });
  }

  return result;
}

export async function bulkCreateAssignments(params: {
  reviewerId: string;
  scope: { vsId?: string; bcId?: string };
  actingUserId: string;
}): Promise<{
  created: ReviewAssignment[];
  skipped: number;
  skipped_oc_ids: string[];
}> {
  const ocIds = params.scope.vsId
    ? await resolveOcIdsByValueStream(params.scope.vsId)
    : params.scope.bcId
      ? await resolveOcIdsByBusinessCapability(params.scope.bcId)
      : [];

  if (ocIds.length === 0) {
    const scopeStr = params.scope.vsId
      ? `vs_id=${params.scope.vsId}`
      : `bc_id=${params.scope.bcId ?? "?"}`;
    throw new BulkScopeNotFoundError(scopeStr);
  }

  const result = await bulkInsertAssignments({
    reviewerId: params.reviewerId,
    ocIds,
  });

  // One audit row per actually-inserted assignment. Bulk creates do NOT
  // collapse into a single audit row — the audit trail is supposed to
  // mirror reality, not the UI affordance that triggered it.
  for (const assignment of result.created) {
    await writeAuditLog({
      userId: params.actingUserId,
      entityType: "review_assignment",
      entityId: assignment.id,
      operation: "INSERT",
      oldValues: null,
      newValues: assignment as unknown as Record<string, unknown>,
    });
  }

  return {
    created: result.created,
    skipped: result.skipped_oc_ids.length,
    skipped_oc_ids: result.skipped_oc_ids,
  };
}

/**
 * Status transition with side effects.
 *
 *   not_started → in_progress       set started_at
 *   not_started → complete          set started_at AND completed_at
 *   in_progress → complete          set completed_at
 *   complete    → in_progress       clear completed_at, keep started_at
 *   complete    → not_started       clear both
 *   in_progress → not_started       clear started_at
 *
 * The "first transition out of not_started → set started_at" rule means
 * we only set started_at when the OLD status was not_started, never when
 * already in_progress (preserves the original start timestamp).
 */
export async function updateAssignmentStatus(params: {
  id: string;
  newStatus: AssignmentStatus;
  actingUser: User;
}): Promise<ReviewAssignment> {
  const old = await getAssignmentById(params.id);
  if (!old) throw new AssignmentNotFoundError();

  const isAdmin = params.actingUser.role === "admin";
  const isOwner = params.actingUser.id === old.reviewer_id;
  if (!isAdmin && !isOwner) throw new AssignmentOwnershipError();

  const { startedAt, completedAt } = computeTimestamps(
    old.status,
    params.newStatus,
    old.started_at,
    old.completed_at,
  );

  const updated = await updateAssignmentStatusRow({
    id: params.id,
    status: params.newStatus,
    startedAt,
    completedAt,
  });

  if (!updated) throw new AssignmentNotFoundError();

  await writeAuditLog({
    userId: params.actingUser.id,
    entityType: "review_assignment",
    entityId: updated.id,
    operation: "UPDATE",
    oldValues: old as unknown as Record<string, unknown>,
    newValues: updated as unknown as Record<string, unknown>,
  });

  return updated;
}

export async function deleteAssignmentById(params: {
  id: string;
  actingUserId: string;
}): Promise<void> {
  const old = await getAssignmentById(params.id);
  if (!old) throw new AssignmentNotFoundError();

  const removed = await deleteAssignment(params.id);
  if (!removed) throw new AssignmentNotFoundError();

  await writeAuditLog({
    userId: params.actingUserId,
    entityType: "review_assignment",
    entityId: old.id,
    operation: "DELETE",
    oldValues: old as unknown as Record<string, unknown>,
    newValues: null,
  });
}

// ── Status transition helper ──────────────────────────────────────────────

function computeTimestamps(
  oldStatus: AssignmentStatus,
  newStatus: AssignmentStatus,
  oldStartedAt: string | null,
  oldCompletedAt: string | null,
): { startedAt: Date | null; completedAt: Date | null } {
  // Defaults: keep whatever the old row had.
  let startedAt: Date | null = oldStartedAt ? new Date(oldStartedAt) : null;
  let completedAt: Date | null = oldCompletedAt
    ? new Date(oldCompletedAt)
    : null;

  const now = new Date();

  // First transition out of not_started → stamp started_at.
  if (oldStatus === "not_started" && newStatus !== "not_started") {
    startedAt = now;
  }

  // Reverse: going back to not_started clears started_at (and completed_at,
  // since you can't be complete without having started).
  if (newStatus === "not_started") {
    startedAt = null;
    completedAt = null;
  }

  // Forward to complete → stamp completed_at.
  if (newStatus === "complete" && oldStatus !== "complete") {
    completedAt = now;
  }

  // Reverse: leaving complete clears completed_at.
  if (oldStatus === "complete" && newStatus !== "complete") {
    completedAt = null;
  }

  return { startedAt, completedAt };
}
