import {
  getReferences,
  createReference,
  updateReference,
  deleteReference,
} from "../repositories/references.repository.js";
import { writeAuditLog } from "../repositories/review.repository.js";
import type { EntityReference } from "../repositories/references.repository.js";

export async function fetchReferences(
  entityType: string,
  entityId: string,
): Promise<EntityReference[]> {
  return getReferences(entityType, entityId);
}

export async function addReference(
  params: {
    entityType: string;
    entityId: string;
    title: string;
    url?: string | null;
    sourceType: string;
    description?: string | null;
    displayOrder?: number;
  },
  userId: string,
): Promise<EntityReference> {
  const ref = await createReference({ ...params, createdBy: userId });

  await writeAuditLog({
    userId,
    entityType: params.entityType,
    entityId: params.entityId,
    operation: "INSERT",
    oldValues: null,
    newValues: { reference_id: ref.id, title: ref.title, source_type: ref.source_type },
  });

  return ref;
}

export async function editReference(
  id: string,
  fields: {
    title?: string;
    url?: string | null;
    sourceType?: string;
    description?: string | null;
    displayOrder?: number;
  },
  userId: string,
): Promise<EntityReference | null> {
  const ref = await updateReference(id, fields);
  if (!ref) return null;

  await writeAuditLog({
    userId,
    entityType: ref.entity_type,
    entityId: ref.entity_id,
    operation: "UPDATE",
    oldValues: null,
    newValues: { reference_id: id, ...fields },
  });

  return ref;
}

export async function removeReference(
  id: string,
  userId: string,
): Promise<boolean> {
  const deleted = await deleteReference(id);
  if (deleted) {
    await writeAuditLog({
      userId,
      entityType: "entity_reference",
      entityId: id,
      operation: "DELETE",
      oldValues: { reference_id: id },
      newValues: null,
    });
  }
  return deleted;
}
