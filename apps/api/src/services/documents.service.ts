import {
  getDocumentsByEntity,
  upsertDocument,
} from "../repositories/documents.repository.js";
import { writeAuditLog } from "../repositories/review.repository.js";

export async function fetchDocuments(entityType: string, entityId: string) {
  return getDocumentsByEntity(entityType, entityId);
}

export async function saveDocument(params: {
  entityType: string;
  entityId: string;
  docType: string;
  content: string;
  contentFormat: string;
  userId: string;
}) {
  const existing = await getDocumentsByEntity(params.entityType, params.entityId);
  const old = existing.find((d) => d.doc_type === params.docType);

  const doc = await upsertDocument({
    entityType: params.entityType,
    entityId: params.entityId,
    docType: params.docType,
    content: params.content,
    contentFormat: params.contentFormat,
    lastEditedBy: params.userId,
  });

  await writeAuditLog({
    userId: params.userId,
    entityType: params.entityType,
    entityId: params.entityId,
    operation: old ? "UPDATE" : "INSERT",
    oldValues: old ? { doc_type: old.doc_type, content: old.content } : null,
    newValues: { doc_type: doc.doc_type, content: doc.content },
  });

  return doc;
}
