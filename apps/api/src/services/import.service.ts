import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "../db.js";
import { writeAuditLog } from "../repositories/review.repository.js";
import {
  parseWorkbook,
  validateWorkbook,
  type ParsedWorkbook,
} from "./workbook-parser.js";

/**
 * Extract the `id` from the first row of an INSERT ... RETURNING id result.
 * Every call site in this file performs a single-row insert, so the only
 * way the first row is missing is a DB-level failure — treat it as one.
 */
function firstInsertedId(rows: readonly Record<string, unknown>[]): string {
  const row = rows[0];
  if (!row || typeof row.id !== "string") {
    throw new Error("INSERT ... RETURNING id produced no row");
  }
  return row.id;
}

// --- Diff types ---

export interface FieldDiff {
  field: string;
  before: string | null;
  after: string | null;
}

export interface DiffEntry {
  status: "new" | "changed" | "unchanged" | "removed";
  external_id: string;
  title: string;
  entity_type: string;
  field_diffs?: FieldDiff[];
  db_id?: string;
}

export interface ImportDiff {
  import_id: string;
  filename: string;
  parsed_at: string;
  summary: { new: number; changed: number; unchanged: number; removed: number };
  entities: {
    value_streams: DiffEntry[];
    business_capabilities: DiffEntry[];
    operational_capabilities: DiffEntry[];
    business_processes: DiffEntry[];
    configuration_items: DiffEntry[];
    delivery_readiness_checkpoints: DiffEntry[];
    screens_objects: DiffEntry[];
  };
}

// --- In-memory diff cache (30-minute TTL) ---

interface CachedImport {
  diff: ImportDiff;
  parsed: ParsedWorkbook;
  expiresAt: number;
}

const diffCache = new Map<string, CachedImport>();
const CACHE_TTL_MS = 30 * 60 * 1000;

function cleanExpiredCache(): void {
  const now = Date.now();
  for (const [key, entry] of diffCache) {
    if (entry.expiresAt < now) diffCache.delete(key);
  }
}

// --- Parse endpoint ---

export async function parseImport(
  buffer: Buffer,
  filename: string,
): Promise<{ valid: boolean; errors: string[]; diff: ImportDiff | null }> {
  cleanExpiredCache();

  // Parse the workbook
  const parsed = await parseWorkbook(buffer);

  // Validate integrity
  const errors = validateWorkbook(parsed);
  if (errors.length > 0) {
    return { valid: false, errors, diff: null };
  }

  // Also validate against existing DB data for references not in file
  const dbErrors = await validateAgainstDb(parsed);
  if (dbErrors.length > 0) {
    return { valid: false, errors: dbErrors, diff: null };
  }

  // Generate diff against current DB state
  const diff = await generateDiff(parsed, filename);

  // Cache the parsed data
  diffCache.set(diff.import_id, {
    diff,
    parsed,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });

  return { valid: true, errors: [], diff };
}

async function validateAgainstDb(parsed: ParsedWorkbook): Promise<string[]> {
  const errors: string[] = [];

  // Check that DRCs with BP references can resolve to existing BPs if not in file
  const fileBpIds = new Set(parsed.business_processes.map((b) => b.external_id));

  for (const drc of parsed.delivery_readiness_checkpoints) {
    if (drc.bp_external_id && !fileBpIds.has(drc.bp_external_id)) {
      const rows = await db.execute(sql`
        SELECT id FROM business_processes
        WHERE external_id = ${drc.bp_external_id} AND deleted_at IS NULL LIMIT 1
      `);
      if (rows.length === 0) {
        errors.push(`DRC '${drc.external_id}' references BP '${drc.bp_external_id}' not found in file or DB`);
      }
    }
  }

  return errors;
}

type ParsedEntity = { external_id: string; title?: string; [key: string]: unknown };

// --- Diff generation ---

async function generateDiff(parsed: ParsedWorkbook, filename: string): Promise<ImportDiff> {
  const importId = randomUUID();
  const diff: ImportDiff = {
    import_id: importId,
    filename,
    parsed_at: new Date().toISOString(),
    summary: { new: 0, changed: 0, unchanged: 0, removed: 0 },
    entities: {
      value_streams: [],
      business_capabilities: [],
      operational_capabilities: [],
      business_processes: [],
      configuration_items: [],
      delivery_readiness_checkpoints: [],
      screens_objects: [],
    },
  };

  // Diff each entity type
  diff.entities.value_streams = await diffEntityType(
    parsed.value_streams as unknown as ParsedEntity[],
    "value_streams",
    ["title"],
  );

  diff.entities.business_capabilities = await diffEntityType(
    parsed.business_capabilities as unknown as ParsedEntity[],
    "business_capabilities",
    ["title"],
  );

  diff.entities.operational_capabilities = await diffEntityType(
    parsed.operational_capabilities as unknown as ParsedEntity[],
    "operational_capabilities",
    ["title"],
  );

  diff.entities.business_processes = await diffEntityType(
    parsed.business_processes as unknown as ParsedEntity[],
    "business_processes",
    ["title", "description", "notes", "workflow_steps", "screens_objects_summary", "group_label"],
  );

  diff.entities.configuration_items = await diffEntityType(
    parsed.configuration_items as unknown as ParsedEntity[],
    "configuration_items",
    ["title", "configuration_object", "notes"],
  );

  diff.entities.delivery_readiness_checkpoints = await diffEntityType(
    parsed.delivery_readiness_checkpoints as unknown as ParsedEntity[],
    "delivery_readiness_checkpoints",
    ["title", "checkpoint_question", "remediation_hint", "product_scope", "area"],
  );

  diff.entities.screens_objects = await diffEntityType(
    parsed.screens_objects.map((so) => ({
      ...so,
      title: so.screen_name,
    })) as unknown as ParsedEntity[],
    "screens_objects",
    ["screen_name"],
  );

  // Compute summary
  for (const entries of Object.values(diff.entities)) {
    for (const entry of entries) {
      diff.summary[entry.status]++;
    }
  }

  return diff;
}

async function diffEntityType(
  parsedEntities: ParsedEntity[],
  tableName: string,
  compareFields: string[],
): Promise<DiffEntry[]> {
  const entries: DiffEntry[] = [];
  const parsedIds = new Set(parsedEntities.map((e) => e.external_id));

  // Get all existing entities from DB
  const dbRows = await db.execute(
    sql`SELECT * FROM ${sql.raw(tableName)} WHERE deleted_at IS NULL`,
  );
  const dbByExtId = new Map<string, Record<string, unknown>>();
  for (const row of dbRows) {
    const extId = row.external_id as string;
    if (extId) dbByExtId.set(extId, row as Record<string, unknown>);
  }

  // Check parsed entities against DB
  for (const parsed of parsedEntities) {
    const existing = dbByExtId.get(parsed.external_id);
    const entityType = tableName.replace(/s$/, "").replace(/ie$/, "y").replace(/sse$/, "ss");

    if (!existing) {
      entries.push({
        status: "new",
        external_id: parsed.external_id,
        title: (parsed.title as string) ?? parsed.external_id,
        entity_type: entityType,
      });
    } else {
      // Compare fields
      const fieldDiffs: FieldDiff[] = [];
      for (const field of compareFields) {
        const dbVal = normalize(existing[field]);
        const parsedVal = normalize(parsed[field]);
        if (dbVal !== parsedVal) {
          fieldDiffs.push({
            field,
            before: dbVal,
            after: parsedVal,
          });
        }
      }

      if (fieldDiffs.length > 0) {
        entries.push({
          status: "changed",
          external_id: parsed.external_id,
          title: (parsed.title as string) ?? parsed.external_id,
          entity_type: entityType,
          field_diffs: fieldDiffs,
          db_id: existing.id as string,
        });
      } else {
        entries.push({
          status: "unchanged",
          external_id: parsed.external_id,
          title: (parsed.title as string) ?? parsed.external_id,
          entity_type: entityType,
        });
      }
    }
  }

  // Check for removed entities (in DB but not in file)
  for (const [extId, row] of dbByExtId) {
    if (!parsedIds.has(extId)) {
      const entityType = tableName.replace(/s$/, "").replace(/ie$/, "y").replace(/sse$/, "ss");
      entries.push({
        status: "removed",
        external_id: extId,
        title: (row.title as string) ?? (row.screen_name as string) ?? extId,
        entity_type: entityType,
        db_id: row.id as string,
      });
    }
  }

  return entries;
}

function normalize(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  return String(val).trim() || null;
}

// --- Commit endpoint ---

export async function commitImport(
  importId: string,
  userId: string,
  deleteIds?: string[],
): Promise<{ counts: { inserted: number; updated: number; skipped: number; flagged_removed: number } } | null> {
  cleanExpiredCache();

  const cached = diffCache.get(importId);
  if (!cached) return null;

  const { diff, parsed } = cached;
  const deleteSet = new Set(deleteIds ?? []);

  const counts = { inserted: 0, updated: 0, skipped: 0, flagged_removed: 0 };

  // Build external_id → UUID maps for FK resolution (populated as we go)
  const vsMap = new Map<string, string>();
  const bcMap = new Map<string, string>();
  const ocMap = new Map<string, string>();
  const bpMap = new Map<string, string>();

  // Load existing maps from DB
  const existingVs = await db.execute(sql`SELECT id, external_id FROM value_streams WHERE deleted_at IS NULL`);
  for (const r of existingVs) vsMap.set(r.external_id as string, r.id as string);

  const existingBc = await db.execute(sql`SELECT id, external_id FROM business_capabilities WHERE deleted_at IS NULL`);
  for (const r of existingBc) bcMap.set(r.external_id as string, r.id as string);

  const existingOc = await db.execute(sql`SELECT id, external_id FROM operational_capabilities WHERE deleted_at IS NULL`);
  for (const r of existingOc) ocMap.set(r.external_id as string, r.id as string);

  const existingBp = await db.execute(sql`SELECT id, external_id FROM business_processes WHERE deleted_at IS NULL`);
  for (const r of existingBp) bpMap.set(r.external_id as string, r.id as string);

  // Load controlled vocabulary maps
  const bpmnRows = await db.execute(sql`SELECT id, code FROM bpmn_statuses`);
  const bpmnMap = new Map<string, string>();
  for (const r of bpmnRows) bpmnMap.set((r.code as string).toLowerCase(), r.id as string);

  const ctRows = await db.execute(sql`SELECT id, code FROM config_types`);
  const ctMap = new Map<string, string>();
  for (const r of ctRows) ctMap.set((r.code as string).toLowerCase(), r.id as string);

  // Process in hierarchy order: VS → BC → OC → BP → leaf entities
  // --- Value Streams ---
  for (const vs of parsed.value_streams) {
    const entry = diff.entities.value_streams.find((e) => e.external_id === vs.external_id);
    if (!entry || entry.status === "unchanged") { counts.skipped++; continue; }
    if (entry.status === "new") {
      const rows = await db.execute(sql`
        INSERT INTO value_streams (external_id, title, display_order)
        VALUES (${vs.external_id}, ${vs.title}, 0)
        RETURNING id
      `);
      vsMap.set(vs.external_id, firstInsertedId(rows));
      counts.inserted++;
    } else if (entry.status === "changed") {
      await db.execute(sql`
        UPDATE value_streams SET title = ${vs.title}, updated_at = now()
        WHERE external_id = ${vs.external_id}
      `);
      counts.updated++;
    }
  }

  // --- Business Capabilities ---
  for (const bc of parsed.business_capabilities) {
    const entry = diff.entities.business_capabilities.find((e) => e.external_id === bc.external_id);
    if (!entry || entry.status === "unchanged") { counts.skipped++; continue; }
    const vsUuid = vsMap.get(bc.vs_external_id);
    if (!vsUuid) continue;
    if (entry.status === "new") {
      const rows = await db.execute(sql`
        INSERT INTO business_capabilities (external_id, value_stream_id, title, display_order)
        VALUES (${bc.external_id}, ${vsUuid}, ${bc.title}, 0)
        RETURNING id
      `);
      bcMap.set(bc.external_id, firstInsertedId(rows));
      counts.inserted++;
    } else if (entry.status === "changed") {
      await db.execute(sql`
        UPDATE business_capabilities SET title = ${bc.title}, value_stream_id = ${vsUuid}, updated_at = now()
        WHERE external_id = ${bc.external_id}
      `);
      counts.updated++;
    }
  }

  // --- Operational Capabilities ---
  for (const oc of parsed.operational_capabilities) {
    const entry = diff.entities.operational_capabilities.find((e) => e.external_id === oc.external_id);
    if (!entry || entry.status === "unchanged") { counts.skipped++; continue; }
    const bcUuid = bcMap.get(oc.bc_external_id);
    if (!bcUuid) continue;
    if (entry.status === "new") {
      const rows = await db.execute(sql`
        INSERT INTO operational_capabilities (external_id, business_capability_id, title, display_order)
        VALUES (${oc.external_id}, ${bcUuid}, ${oc.title}, 0)
        RETURNING id
      `);
      ocMap.set(oc.external_id, firstInsertedId(rows));
      counts.inserted++;
    } else if (entry.status === "changed") {
      await db.execute(sql`
        UPDATE operational_capabilities SET title = ${oc.title}, business_capability_id = ${bcUuid}, updated_at = now()
        WHERE external_id = ${oc.external_id}
      `);
      counts.updated++;
    }
  }

  // --- Business Processes ---
  for (const bp of parsed.business_processes) {
    const entry = diff.entities.business_processes.find((e) => e.external_id === bp.external_id);
    if (!entry || entry.status === "unchanged") { counts.skipped++; continue; }
    const ocUuid = ocMap.get(bp.oc_external_id);
    if (!ocUuid) continue;

    let bpmnStatusId: string | null = null;
    if (bp.bpmn_status) {
      bpmnStatusId = bpmnMap.get(bp.bpmn_status.toLowerCase().replace(/\s+/g, "_")) ?? null;
    }

    if (entry.status === "new") {
      const rows = await db.execute(sql`
        INSERT INTO business_processes (
          external_id, operational_capability_id, title, description, notes,
          workflow_steps, screens_objects_summary, group_label, bpmn_status_id, display_order
        ) VALUES (
          ${bp.external_id}, ${ocUuid}, ${bp.title}, ${bp.description}, ${bp.notes},
          ${bp.workflow_steps}, ${bp.screens_objects_summary}, ${bp.group_label},
          ${bpmnStatusId}, 0
        ) RETURNING id
      `);
      const bpId = firstInsertedId(rows);
      bpMap.set(bp.external_id, bpId);
      counts.inserted++;

      // Create unreviewed content_reviews for new BP
      for (const fieldName of ["description", "notes", "workflow_steps"]) {
        if ((bp as unknown as Record<string, unknown>)[fieldName]) {
          await db.execute(sql`
            INSERT INTO content_reviews (entity_type, entity_id, field_name, state)
            VALUES ('business_process', ${bpId}, ${fieldName}, 'unreviewed')
            ON CONFLICT DO NOTHING
          `);
        }
      }
    } else if (entry.status === "changed") {
      await db.execute(sql`
        UPDATE business_processes SET
          title = ${bp.title}, operational_capability_id = ${ocUuid},
          description = ${bp.description}, notes = ${bp.notes},
          workflow_steps = ${bp.workflow_steps},
          screens_objects_summary = ${bp.screens_objects_summary},
          group_label = ${bp.group_label}, bpmn_status_id = ${bpmnStatusId},
          updated_at = now()
        WHERE external_id = ${bp.external_id}
      `);
      counts.updated++;

      // Reset confirmed reviews for changed fields only
      if (entry.field_diffs) {
        const bpId = bpMap.get(bp.external_id);
        if (bpId) {
          for (const fd of entry.field_diffs) {
            await db.execute(sql`
              UPDATE content_reviews
              SET state = 'unreviewed', updated_at = now()
              WHERE entity_type = 'business_process' AND entity_id = ${bpId}
                AND field_name = ${fd.field} AND state = 'confirmed'
            `);
          }
        }
      }
    }
  }

  // --- Configuration Items ---
  for (const ci of parsed.configuration_items) {
    const entry = diff.entities.configuration_items.find((e) => e.external_id === ci.external_id);
    if (!entry || entry.status === "unchanged") { counts.skipped++; continue; }
    const bpUuid = bpMap.get(ci.bp_external_id);
    if (!bpUuid) continue;

    const ctId = ci.config_type ? (ctMap.get(ci.config_type.replace(/\s+/g, "_")) ?? null) : null;

    if (entry.status === "new") {
      const rows = await db.execute(sql`
        INSERT INTO configuration_items (
          external_id, business_process_id, title, config_type_id,
          configuration_object, notes, display_order
        ) VALUES (
          ${ci.external_id}, ${bpUuid}, ${ci.title}, ${ctId},
          ${ci.configuration_object}, ${ci.notes}, ${ci.display_order}
        ) RETURNING id
      `);
      const ciId = firstInsertedId(rows);
      counts.inserted++;

      for (const fieldName of ["notes", "configuration_object"]) {
        if ((ci as unknown as Record<string, unknown>)[fieldName]) {
          await db.execute(sql`
            INSERT INTO content_reviews (entity_type, entity_id, field_name, state)
            VALUES ('configuration_item', ${ciId}, ${fieldName}, 'unreviewed')
            ON CONFLICT DO NOTHING
          `);
        }
      }
    } else if (entry.status === "changed") {
      await db.execute(sql`
        UPDATE configuration_items SET
          business_process_id = ${bpUuid}, title = ${ci.title}, config_type_id = ${ctId},
          configuration_object = ${ci.configuration_object}, notes = ${ci.notes}, updated_at = now()
        WHERE external_id = ${ci.external_id}
      `);
      counts.updated++;

      if (entry.field_diffs && entry.db_id) {
        for (const fd of entry.field_diffs) {
          await db.execute(sql`
            UPDATE content_reviews SET state = 'unreviewed', updated_at = now()
            WHERE entity_type = 'configuration_item' AND entity_id = ${entry.db_id}
              AND field_name = ${fd.field} AND state = 'confirmed'
          `);
        }
      }
    }
  }

  // --- Delivery Readiness Checkpoints ---
  for (const drc of parsed.delivery_readiness_checkpoints) {
    const entry = diff.entities.delivery_readiness_checkpoints.find((e) => e.external_id === drc.external_id);
    if (!entry || entry.status === "unchanged") { counts.skipped++; continue; }
    const bpUuid = drc.bp_external_id ? (bpMap.get(drc.bp_external_id) ?? null) : null;
    if (!bpUuid) continue;

    if (entry.status === "new") {
      const rows = await db.execute(sql`
        INSERT INTO delivery_readiness_checkpoints (
          external_id, business_process_id, title,
          checkpoint_question, remediation_hint, product_scope, area, display_order
        ) VALUES (
          ${drc.external_id}, ${bpUuid}, ${drc.title},
          ${drc.checkpoint_question}, ${drc.remediation_hint},
          ${drc.product_scope}, ${drc.area}, 0
        ) RETURNING id
      `);
      const drcId = firstInsertedId(rows);
      counts.inserted++;

      for (const fieldName of ["checkpoint_question", "remediation_hint"]) {
        if ((drc as unknown as Record<string, unknown>)[fieldName]) {
          await db.execute(sql`
            INSERT INTO content_reviews (entity_type, entity_id, field_name, state)
            VALUES ('delivery_readiness_checkpoint', ${drcId}, ${fieldName}, 'unreviewed')
            ON CONFLICT DO NOTHING
          `);
        }
      }
    } else if (entry.status === "changed") {
      await db.execute(sql`
        UPDATE delivery_readiness_checkpoints SET
          business_process_id = ${bpUuid}, checkpoint_question = ${drc.checkpoint_question},
          remediation_hint = ${drc.remediation_hint}, product_scope = ${drc.product_scope},
          area = ${drc.area}, updated_at = now()
        WHERE external_id = ${drc.external_id}
      `);
      counts.updated++;

      if (entry.field_diffs && entry.db_id) {
        for (const fd of entry.field_diffs) {
          await db.execute(sql`
            UPDATE content_reviews SET state = 'unreviewed', updated_at = now()
            WHERE entity_type = 'delivery_readiness_checkpoint' AND entity_id = ${entry.db_id}
              AND field_name = ${fd.field} AND state = 'confirmed'
          `);
        }
      }
    }
  }

  // --- Screens & Objects ---
  for (const so of parsed.screens_objects) {
    const entry = diff.entities.screens_objects.find((e) => e.external_id === so.external_id);
    if (!entry || entry.status === "unchanged") { counts.skipped++; continue; }

    // Find first valid BP reference
    let primaryBpUuid: string | null = null;
    for (const bpId of so.bp_external_ids) {
      const uuid = bpMap.get(bpId);
      if (uuid) { primaryBpUuid = uuid; break; }
    }
    if (!primaryBpUuid) continue;

    if (entry.status === "new") {
      await db.execute(sql`
        INSERT INTO screens_objects (
          external_id, business_process_id, screen_name,
          primary_user_actions, key_objects_displayed, display_order
        ) VALUES (
          ${so.external_id}, ${primaryBpUuid}, ${so.screen_name},
          ${sql.raw(`ARRAY[${so.primary_user_actions.map((a) => `'${a.replace(/'/g, "''")}'`).join(",")}]::text[]`)},
          ${sql.raw(`ARRAY[${so.key_objects_displayed.map((a) => `'${a.replace(/'/g, "''")}'`).join(",")}]::text[]`)},
          0
        )
      `);
      counts.inserted++;
    } else if (entry.status === "changed") {
      await db.execute(sql`
        UPDATE screens_objects SET
          business_process_id = ${primaryBpUuid}, screen_name = ${so.screen_name},
          updated_at = now()
        WHERE external_id = ${so.external_id}
      `);
      counts.updated++;
    }
  }

  // --- Handle soft-deletes for explicitly toggled removed entities ---
  for (const entityEntries of Object.values(diff.entities)) {
    for (const entry of entityEntries) {
      if (entry.status === "removed" && entry.db_id && deleteSet.has(entry.db_id)) {
        const table = entityTypeToTable(entry.entity_type);
        if (table) {
          await db.execute(
            sql`UPDATE ${sql.raw(table)} SET deleted_at = now() WHERE id = ${entry.db_id}`,
          );
          counts.flagged_removed++;
        }
      }
    }
  }

  // Write audit log
  await writeAuditLog({
    userId,
    entityType: "import",
    entityId: importId,
    operation: "INSERT",
    oldValues: null,
    newValues: {
      filename: diff.filename,
      counts,
      summary: diff.summary,
    },
  });

  // Remove from cache after successful commit
  diffCache.delete(importId);

  return { counts };
}

function entityTypeToTable(entityType: string): string | null {
  const map: Record<string, string> = {
    value_stream: "value_streams",
    business_capability: "business_capabilities",
    operational_capability: "operational_capabilities",
    business_process: "business_processes",
    configuration_item: "configuration_items",
    delivery_readiness_checkpoint: "delivery_readiness_checkpoints",
    screens_object: "screens_objects",
  };
  return map[entityType] ?? null;
}

// --- History ---

export async function getImportHistory(): Promise<Array<Record<string, unknown>>> {
  const rows = await db.execute(sql`
    SELECT
      entity_id AS id,
      new_values->>'filename' AS filename,
      created_at AS imported_at,
      user_id AS imported_by,
      new_values->'counts' AS counts,
      new_values->'summary' AS summary
    FROM audit_log
    WHERE entity_type = 'import' AND operation = 'INSERT'
    ORDER BY created_at DESC
    LIMIT 50
  `);
  return rows as unknown as Array<Record<string, unknown>>;
}

// Expose for testing
export function getCachedImport(importId: string): CachedImport | undefined {
  cleanExpiredCache();
  return diffCache.get(importId);
}
