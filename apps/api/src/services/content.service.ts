import {
  getEntityById,
  updateEntity,
  resetConfirmedReviews,
  UPDATABLE_FIELDS,
} from "../repositories/content.repository.js";
import { writeAuditLog } from "../repositories/review.repository.js";

export async function updateContent(params: {
  entityType: string;
  entityId: string;
  fields: Record<string, unknown>;
  userId: string;
}): Promise<{ entity: Record<string, unknown>; resetFields: string[] } | null> {
  const { entityType, entityId, fields, userId } = params;

  // Validate entity type
  const allowedFields = UPDATABLE_FIELDS[entityType];
  if (!allowedFields) return null;

  // Get current state for audit log
  const existing = await getEntityById(entityType, entityId);
  if (!existing) return null;

  // Determine which fields are actually changing
  const changedFieldNames: string[] = [];
  const oldValues: Record<string, unknown> = {};
  const newValues: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(fields)) {
    if (allowedFields.includes(key)) {
      oldValues[key] = existing[key];
      newValues[key] = value;
      changedFieldNames.push(key);
    }
  }

  if (changedFieldNames.length === 0) return null;

  // Update the entity
  const updated = await updateEntity(entityType, entityId, fields);
  if (!updated) return null;

  // Write audit log
  await writeAuditLog({
    userId,
    entityType,
    entityId,
    operation: "UPDATE",
    oldValues,
    newValues,
  });

  // Reset confirmed reviews for changed fields
  const resetFields = await resetConfirmedReviews(entityType, entityId, changedFieldNames);

  // Write audit log for each state reset
  for (const fieldName of resetFields) {
    await writeAuditLog({
      userId,
      entityType: "content_review",
      entityId,
      operation: "UPDATE",
      oldValues: { state: "confirmed", field_name: fieldName },
      newValues: { state: "unreviewed", field_name: fieldName, reason: "content_edited" },
    });
  }

  return { entity: updated, resetFields };
}
