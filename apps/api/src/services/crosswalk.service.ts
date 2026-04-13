import { randomUUID } from "crypto";
import { sql } from "drizzle-orm";
import { db } from "../db.js";
import { writeAuditLog } from "../repositories/review.repository.js";

interface CrosswalkRow {
  external_id: string;
  heear_v2_name: string | null;
  product_team_name: string | null;
  educause_name: string | null;
}

interface CrosswalkPreview {
  external_id: string;
  title: string;
  oc_id: string;
  heear_v2_name: string | null;
  product_team_name: string | null;
  educause_name: string | null;
}

interface CrosswalkParseResult {
  import_id: string;
  matched: number;
  unmatched: string[];
  preview: CrosswalkPreview[];
}

const CACHE_TTL_MS = 30 * 60 * 1000;
const crosswalkCache = new Map<string, { rows: CrosswalkPreview[]; expires: number }>();

export async function parseCrosswalk(csvText: string): Promise<CrosswalkParseResult> {
  const lines = csvText.trim().split(/\r?\n/);
  const headerLine = lines[0];
  if (!headerLine || lines.length < 2) {
    throw new Error("CSV must have a header row and at least one data row");
  }

  // Parse header
  const header = headerLine.split(",").map((h) => h.trim().toLowerCase());
  const extIdx = header.indexOf("external_id");
  const h2Idx = header.indexOf("heear_v2_name");
  const ptIdx = header.indexOf("product_team_name");
  const edIdx = header.indexOf("educause_name");

  if (extIdx < 0) throw new Error("CSV must have an external_id column");

  // Parse rows
  const parsed: CrosswalkRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const rawLine = lines[i];
    if (!rawLine) continue;
    const line = rawLine.trim();
    if (!line) continue;
    const cols = parseCSVLine(line);
    const extId = cols[extIdx]?.trim() ?? "";
    if (!extId) continue;
    parsed.push({
      external_id: extId,
      heear_v2_name: h2Idx >= 0 ? (cols[h2Idx]?.trim() || null) : null,
      product_team_name: ptIdx >= 0 ? (cols[ptIdx]?.trim() || null) : null,
      educause_name: edIdx >= 0 ? (cols[edIdx]?.trim() || null) : null,
    });
  }

  // Match against DB
  const extIds = parsed.map((r) => r.external_id);
  // Build a VALUES list for the IN clause since drizzle doesn't auto-cast arrays for ANY
  const placeholders = extIds.map((id) => sql`${id}`);
  const inClause = sql.join(placeholders, sql.raw(", "));
  const ocRows = await db.execute(sql`
    SELECT id, external_id, title FROM operational_capabilities
    WHERE external_id IN (${inClause}) AND deleted_at IS NULL
  `);

  const ocMap = new Map<string, { id: string; title: string }>();
  for (const r of ocRows) {
    ocMap.set(r.external_id as string, { id: r.id as string, title: r.title as string });
  }

  const matched: CrosswalkPreview[] = [];
  const unmatched: string[] = [];

  for (const row of parsed) {
    const oc = ocMap.get(row.external_id);
    if (oc) {
      matched.push({
        external_id: row.external_id,
        title: oc.title,
        oc_id: oc.id,
        heear_v2_name: row.heear_v2_name,
        product_team_name: row.product_team_name,
        educause_name: row.educause_name,
      });
    } else {
      unmatched.push(row.external_id);
    }
  }

  const importId = randomUUID();
  crosswalkCache.set(importId, { rows: matched, expires: Date.now() + CACHE_TTL_MS });

  return { import_id: importId, matched: matched.length, unmatched, preview: matched };
}

export async function commitCrosswalk(importId: string, userId: string): Promise<{ updated: number } | null> {
  const cached = crosswalkCache.get(importId);
  if (!cached || Date.now() > cached.expires) {
    crosswalkCache.delete(importId);
    return null;
  }

  let updated = 0;
  for (const row of cached.rows) {
    await db.execute(sql`
      UPDATE operational_capabilities
      SET heear_v2_name = COALESCE(${row.heear_v2_name}, heear_v2_name),
          product_team_name = COALESCE(${row.product_team_name}, product_team_name),
          educause_name = COALESCE(${row.educause_name}, educause_name),
          updated_at = now()
      WHERE id = ${row.oc_id} AND deleted_at IS NULL
    `);

    await writeAuditLog({
      userId,
      entityType: "operational_capability",
      entityId: row.oc_id,
      operation: "UPDATE",
      oldValues: null,
      newValues: {
        heear_v2_name: row.heear_v2_name,
        product_team_name: row.product_team_name,
        educause_name: row.educause_name,
      },
    });

    updated++;
  }

  crosswalkCache.delete(importId);
  return { updated };
}

function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === undefined) break;
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        result.push(current);
        current = "";
      } else {
        current += ch;
      }
    }
  }
  result.push(current);
  return result;
}
