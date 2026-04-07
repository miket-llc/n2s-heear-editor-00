import {
  upsertReviewState,
  clearFlag,
  getReviewQueue,
  getReviewSummary,
  getReviewsByEntity,
  writeAuditLog,
} from "../repositories/review.repository.js";

export async function setReviewState(params: {
  entityType: string;
  entityId: string;
  fieldName: string;
  state: string;
  reviewerId: string;
  flagNote?: string | null;
}) {
  // Get existing state for audit log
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
}) {
  const existing = await getReviewsByEntity(params.entityType, params.entityId);
  const oldReview = existing.find((r) => r.field_name === params.fieldName);

  const review = await clearFlag(params);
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

export { getReviewQueue, getReviewSummary, getReviewsByEntity };
