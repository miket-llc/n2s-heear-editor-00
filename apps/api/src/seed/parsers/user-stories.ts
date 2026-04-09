import ExcelJS from "exceljs";
import type postgres from "postgres";

// Monkey-patch is applied once in heear-model.ts (imported first by orchestrator)

function cellStr(row: ExcelJS.Row, col: number): string | null {
  const cell = row.getCell(col);
  if (cell.value === null || cell.value === undefined) return null;
  const str = String(cell.value).trim();
  if (str === "" || str === "-") return null;
  return str;
}

interface SeedStats {
  table: string;
  inserted: number;
  skipped: number;
  skipReasons: string[];
}

/**
 * Parse the "Story Mapping" sheet from the HEEAR BP workbook and seed user_stories.
 *
 * Column mapping (1-indexed):
 *   7: Application
 *   9: Persona
 *  10: User Story (title)
 *  11: Module
 *  22: OC ID (external_id slug, not UUID)
 *  23: User Story ID (e.g. "us-0-sis-configuration-8153")
 *  24: v20_Triage_Action
 *   2: Pillar (used as tier)
 */
export async function parseUserStories(
  sql: postgres.Sql,
  filePath: string,
): Promise<SeedStats[]> {
  console.log("\n=== Parsing User Stories ===");

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);

  const ws = workbook.getWorksheet("Story Mapping");
  if (!ws) {
    console.log("  Sheet 'Story Mapping' not found — skipping.");
    return [{ table: "user_stories", inserted: 0, skipped: 0, skipReasons: ["Sheet not found"] }];
  }

  // Build OC external_id → UUID lookup
  const ocRows = await sql`
    SELECT id, external_id FROM operational_capabilities
    WHERE external_id IS NOT NULL AND deleted_at IS NULL
  `;
  const ocLookup = new Map<string, string>();
  for (const r of ocRows) {
    ocLookup.set(r.external_id as string, r.id as string);
  }

  // Build BP lookup by BPG_ID slug — map bpg_id to the first matching BP UUID
  // BPs don't have a direct bpg_id column, but business_processes.group_label
  // corresponds to BPG display name, and the external_id often contains the slug.
  // We'll try matching OC + BP title for more precision later.
  // For now, we skip BP linkage (set to null) — stories are primarily OC-linked.

  const stats: SeedStats = {
    table: "user_stories",
    inserted: 0,
    skipped: 0,
    skipReasons: [],
  };

  // Batch insert for performance
  const BATCH_SIZE = 500;
  let batch: Array<{
    story_id: string;
    title: string;
    module: string | null;
    persona: string | null;
    application: string | null;
    tier: string | null;
    triage_action: string | null;
    oc_id: string | null;
  }> = [];

  async function flushBatch(): Promise<void> {
    if (batch.length === 0) return;

    for (const row of batch) {
      try {
        await sql`
          INSERT INTO user_stories (story_id, title, module, persona, application, tier, triage_action, oc_id, source)
          VALUES (
            ${row.story_id}, ${row.title}, ${row.module}, ${row.persona},
            ${row.application}, ${row.tier}, ${row.triage_action},
            ${row.oc_id}, 'imported'
          )
          ON CONFLICT (story_id) DO UPDATE SET
            title = EXCLUDED.title,
            module = EXCLUDED.module,
            persona = EXCLUDED.persona,
            application = EXCLUDED.application,
            tier = EXCLUDED.tier,
            triage_action = EXCLUDED.triage_action,
            oc_id = EXCLUDED.oc_id,
            updated_at = now()
        `;
        stats.inserted++;
      } catch (err) {
        stats.skipped++;
        if (stats.skipReasons.length < 10) {
          stats.skipReasons.push(`${row.story_id}: ${(err as Error).message.substring(0, 80)}`);
        }
      }
    }
    batch = [];
  }

  const seenStoryIds = new Set<string>();

  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const storyId = cellStr(row, 23);
    const title = cellStr(row, 10);

    if (!storyId || !title) {
      stats.skipped++;
      if (stats.skipReasons.length < 10) {
        stats.skipReasons.push(`Row ${String(r)}: missing story_id or title`);
      }
      continue;
    }

    // Skip duplicates within the file
    if (seenStoryIds.has(storyId)) {
      stats.skipped++;
      continue;
    }
    seenStoryIds.add(storyId);

    const ocExternalId = cellStr(row, 22);
    const ocUuid = ocExternalId ? (ocLookup.get(ocExternalId) ?? null) : null;

    batch.push({
      story_id: storyId,
      title,
      module: cellStr(row, 11),
      persona: cellStr(row, 9),
      application: cellStr(row, 7),
      tier: cellStr(row, 2),
      triage_action: cellStr(row, 24),
      oc_id: ocUuid,
    });

    if (batch.length >= BATCH_SIZE) {
      await flushBatch();
    }
  }

  await flushBatch();

  const unmatchedOcs = new Set<string>();
  for (let r = 2; r <= ws.rowCount; r++) {
    const ocId = cellStr(ws.getRow(r), 22);
    if (ocId && !ocLookup.has(ocId)) unmatchedOcs.add(ocId);
  }
  if (unmatchedOcs.size > 0) {
    console.log(`  ${String(unmatchedOcs.size)} OC slugs in stories not found in DB (stories saved with oc_id = NULL)`);
  }

  console.log(`  Inserted: ${String(stats.inserted)}, Skipped: ${String(stats.skipped)}`);
  return [stats];
}
