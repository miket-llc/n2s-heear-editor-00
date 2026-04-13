import type { UserRole } from "@heear/shared";
import { isReviewerAssignedToOC } from "../repositories/assignments.repository.js";
import {
  upsertReviewState,
  clearFlag,
  getReviewQueue,
  getReviewSummary,
  getReviewsByEntity,
  getOwningOcId,
  getReviewHistory as getReviewHistoryRepo,
  writeAuditLog,
  type ReviewHistoryRow,
} from "../repositories/review.repository.js";

/**
 * R-06 guard. Ensures a reviewer can only mutate content on OCs they are
 * assigned to. Admins bypass. Entities outside the reviewable set (no owning
 * OC) are rejected up front — the reviewable entity set is business_process,
 * configuration_item, delivery_readiness_checkpoint.
 */
async function requireReviewerAssignment(params: {
  entityType: string;
  entityId: string;
  reviewerId: string;
  role: UserRole;
}): Promise<void> {
  if (params.role === "admin") return;
  const ocId = await getOwningOcId(params.entityType, params.entityId);
  if (!ocId) {
    const err = new Error(`Entity ${params.entityType}/${params.entityId} is not reviewable`);
    (err as Error & { statusCode?: number }).statusCode = 404;
    throw err;
  }
  const assigned = await isReviewerAssignedToOC(params.reviewerId, ocId);
  if (!assigned) {
    const err = new Error("Not assigned to this OC");
    (err as Error & { statusCode?: number }).statusCode = 403;
    throw err;
  }
}

export async function setReviewState(params: {
  entityType: string;
  entityId: string;
  fieldName: string;
  state: string;
  reviewerId: string;
  role: UserRole;
  flagNote?: string | null;
}) {
  await requireReviewerAssignment({
    entityType: params.entityType,
    entityId: params.entityId,
    reviewerId: params.reviewerId,
    role: params.role,
  });

  const existing = await getReviewsByEntity(params.entityType, params.entityId);
  const oldReview = existing.find((r) => r.field_name === params.fieldName);

  const review = await upsertReviewState({
    entityType: params.entityType,
    entityId: params.entityId,
    fieldName: params.fieldName,
    state: params.state,
    reviewerId: params.reviewerId,
    flagNote: params.flagNote,
  });

  await writeAuditLog({
    userId: params.reviewerId,
    entityType: "content_review",
    entityId: review.id,
    operation: oldReview ? "UPDATE" : "INSERT",
    oldValues: oldReview ? { state: oldReview.state, flag_note: oldReview.flag_note } : null,
    newValues: { state: params.state, flag_note: params.flagNote ?? null },
  });

  return review;
}

export async function flagContent(params: {
  entityType: string;
  entityId: string;
  fieldName: string;
  flagNote: string;
  reviewerId: string;
  role: UserRole;
}) {
  return setReviewState({
    ...params,
    state: "flagged",
  });
}

export async function resolveFlag(params: {
  entityType: string;
  entityId: string;
  fieldName: string;
  reviewerId: string;
  role: UserRole;
}) {
  await requireReviewerAssignment({
    entityType: params.entityType,
    entityId: params.entityId,
    reviewerId: params.reviewerId,
    role: params.role,
  });

  const existing = await getReviewsByEntity(params.entityType, params.entityId);
  const oldReview = existing.find((r) => r.field_name === params.fieldName);

  const review = await clearFlag({
    entityType: params.entityType,
    entityId: params.entityId,
    fieldName: params.fieldName,
    reviewerId: params.reviewerId,
  });
  if (!review) return null;

  await writeAuditLog({
    userId: params.reviewerId,
    entityType: "content_review",
    entityId: review.id,
    operation: "UPDATE",
    oldValues: oldReview ? { state: oldReview.state, flag_note: oldReview.flag_note } : null,
    newValues: { state: "unreviewed", flag_note: null },
  });

  return review;
}

export async function getReviewHistory(params: {
  entityType: string;
  entityId: string;
  fieldName?: string;
  limit?: number;
  offset?: number;
}): Promise<ReviewHistoryRow[]> {
  return getReviewHistoryRepo({
    entityType: params.entityType,
    entityId: params.entityId,
    fieldName: params.fieldName,
    limit: params.limit ?? 50,
    offset: params.offset ?? 0,
  });
}

export { getReviewQueue, getReviewSummary, getReviewsByEntity };
