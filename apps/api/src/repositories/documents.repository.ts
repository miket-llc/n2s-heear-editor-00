import { sql } from "drizzle-orm";
import { db } from "../db.js";

export interface NodeDocument {
  id: string;
  entity_type: string;
  entity_id: string;
  doc_type: string;
  content: string;
  content_format: string;
  last_edited_by: string | null;
  created_at: string;
  updated_at: string;
}

export async function getDocumentsByEntity(
  entityType: string,
  entityId: string,
): Promise<NodeDocument[]> {
  const rows = await db.execute(sql`
    SELECT * FROM node_documents
    WHERE entity_type = ${entityType} AND entity_id = ${entityId}
    ORDER BY doc_type
  `);
  return rows as unknown as NodeDocument[];
}

export async function upsertDocument(params: {
  entityType: string;
  entityId: string;
  docType: string;
  content: string;
  contentFormat: string;
  lastEditedBy: string;
}): Promise<NodeDocument> {
  const rows = await db.execute(sql`
    INSERT INTO node_documents (entity_type, entity_id, doc_type, content, content_format, last_edited_by)
    VALUES (${params.entityType}, ${params.entityId}, ${params.docType},
            ${params.content}, ${params.contentFormat}, ${params.lastEditedBy}::uuid)
    ON CONFLICT (entity_type, entity_id, doc_type)
    DO UPDATE SET
      content = ${params.content},
      content_format = ${params.contentFormat},
      last_edited_by = ${params.lastEditedBy}::uuid,
      updated_at = now()
    RETURNING *
  `);
  return rows[0] as unknown as NodeDocument;
}
