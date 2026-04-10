import dotenv from "dotenv";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

// Load .env from monorepo root (npm workspace cwd is apps/api/)
const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });
import { parseHeearModel } from "./parsers/heear-model.js";
import { parseSmeKit } from "./parsers/sme-kit.js";
import { parseUserStories } from "./parsers/user-stories.js";

const databaseUrl = process.env["DATABASE_URL"];
if (!databaseUrl) {
  console.error("DATABASE_URL is required");
  process.exit(1);
}

const sql = postgres(databaseUrl);

const seedDataDir = path.resolve(__dirname, "../../../../seed-data");

const HEEAR_MODEL_FILE = path.join(
  seedDataDir,
  "heear_enduser_business_processes_v25_7.xlsx",
);
const SME_KIT_FILE = path.join(
  seedDataDir,
  "heear_sme_review_kit_v16_0.xlsx",
);
const RECONCILIATION_FILE = path.join(
  seedDataDir,
  "heear_oc_id_reconciliation_map.xlsx",
);

async function getTableCounts(
  tables: string[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  for (const table of tables) {
    const rows = await sql.unsafe(`SELECT COUNT(*) AS count FROM ${table}`);
    counts.set(table, Number(rows[0]?.count ?? 0));
  }
  return counts;
}

async function validateReconciliationMap(): Promise<void> {
  if (!fs.existsSync(RECONCILIATION_FILE)) {
    console.log(
      "\n=== Reconciliation Map ===\nFile not found — skipping OC slug validation.\n",
    );
    return;
  }

  console.log("\n=== OC Slug Validation (Reconciliation Map) ===");
  const ExcelJS = await import("exceljs");
  const workbook = new ExcelJS.default.Workbook();
  await workbook.xlsx.readFile(RECONCILIATION_FILE);

  const ws = workbook.worksheets[0];
  if (!ws) {
    console.log("  No worksheets found in reconciliation map.");
    return;
  }

  // Find column headers: expect "Our OC_ID" and "Canonical OC_ID" (or similar)
  const headerRow = ws.getRow(1);
  let ourCol = -1;
  let canonCol = -1;

  headerRow.eachCell((cell, colNumber) => {
    const val = String(cell.value ?? "").toLowerCase();
    if (val.includes("our") && val.includes("oc")) ourCol = colNumber;
    if (val.includes("canonical") && val.includes("oc")) canonCol = colNumber;
  });

  if (ourCol === -1 || canonCol === -1) {
    console.log(
      "  Could not identify 'Our OC_ID' and 'Canonical OC_ID' columns. Skipping.",
    );
    return;
  }

  // Check seeded OC external_ids against the map
  const ocRows = await sql`
    SELECT external_id FROM operational_capabilities
    WHERE external_id IS NOT NULL AND deleted_at IS NULL
  `;
  const seededOcIds = new Set(
    ocRows.map((r) => r.external_id as string),
  );

  let warnings = 0;
  ws.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const ourId = String(row.getCell(ourCol).value ?? "").trim();
    const canonId = String(row.getCell(canonCol).value ?? "").trim();
    if (!ourId || !canonId || ourId === canonId) return;

    if (seededOcIds.has(ourId)) {
      console.log(
        `  WARNING: Seeded OC '${ourId}' should be '${canonId}' per reconciliation map`,
      );
      warnings++;
    }
  });

  if (warnings === 0) {
    console.log("  No OC slug mismatches found.");
  } else {
    console.log(`  ${String(warnings)} OC slug warning(s) logged.`);
  }
}

async function seed(): Promise<void> {
  console.log("╔════════════════════════════════════════════╗");
  console.log("║       HEEAR Editor — Database Seed         ║");
  console.log("╚════════════════════════════════════════════╝\n");

  // Seed dev reviewer user — Dr. Janet Rodriguez (idempotent)
  await sql`
    INSERT INTO users (id, email, display_name, role)
    VALUES (
      '00000000-0000-0000-0000-000000000001',
      'j.rodriguez@ellucian.dev',
      'Dr. Janet Rodriguez',
      'reviewer'
    )
    ON CONFLICT (id) DO UPDATE SET
      email = EXCLUDED.email,
      display_name = EXCLUDED.display_name,
      role = EXCLUDED.role
  `;
  console.log("Dev reviewer user (Dr. Janet Rodriguez): OK\n");

  const trackedTables = [
    "value_streams",
    "business_capabilities",
    "operational_capabilities",
    "business_processes",
    "configuration_items",
    "delivery_readiness_checkpoints",
    "screens_objects",
    "integration_points",
    "bp_roles",
    "sme_reviews",
    "sme_business_processes",
    "sme_config_corrections",
    "sme_risks",
    "sme_deliverables",
    "sme_migration_steps",
    "sme_gotchas",
    "sme_notes",
    "user_stories",
  ];

  // Get before counts
  const beforeCounts = await getTableCounts(trackedTables);

  // 1. Parse HEEAR model (hierarchy + leaf entities)
  if (!fs.existsSync(HEEAR_MODEL_FILE)) {
    console.error(`HEEAR model file not found: ${HEEAR_MODEL_FILE}`);
    process.exit(1);
  }
  const modelResult = await parseHeearModel(sql, HEEAR_MODEL_FILE);

  // Write orphans log + persist to DB
  const orphansLogPath = path.join(seedDataDir, "orphans.log");
  if (modelResult.orphans.length > 0) {
    const lines = [
      `# Orphaned entities — ${new Date().toISOString()}`,
      `# These entities have no resolvable BP reference in the HEEAR model.`,
      `# Count: ${String(modelResult.orphans.length)}`,
      ``,
      ...modelResult.orphans.map(
        (o) => `${o.entity_type}\t${o.external_id}\t${o.reason}`,
      ),
      ``,
    ];
    fs.writeFileSync(orphansLogPath, lines.join("\n"));
    console.log(
      `\nOrphans log written: ${orphansLogPath} (${String(modelResult.orphans.length)} entries)`,
    );
    // Persist orphans to import_orphans table for Heal mode
    try {
      const { insertOrphans } = await import("../repositories/heal.repository.js");
      await insertOrphans(
        modelResult.orphans.map((o) => ({
          entity_type: o.entity_type,
          external_id: o.external_id,
          reason: o.reason,
          source_file: HEEAR_MODEL_FILE,
        })),
      );
      console.log(`  → ${String(modelResult.orphans.length)} orphans persisted to import_orphans table`);
    } catch {
      console.log("  → import_orphans table not available yet (run migration 010)");
    }
  } else {
    if (fs.existsSync(orphansLogPath)) fs.unlinkSync(orphansLogPath);
    console.log("\nNo orphaned entities.");
  }

  // 2. Parse SME Review Kit
  let smeStats: { table: string; inserted: number; skipped: number; skipReasons: string[] }[] = [];
  if (fs.existsSync(SME_KIT_FILE)) {
    smeStats = await parseSmeKit(sql, SME_KIT_FILE);
  } else {
    console.log(`\nSME kit file not found: ${SME_KIT_FILE} — skipping.`);
  }

  // 3. Parse user stories from the same HEEAR model workbook
  let storyStats: { table: string; inserted: number; skipped: number; skipReasons: string[] }[] = [];
  storyStats = await parseUserStories(sql, HEEAR_MODEL_FILE);

  // 4. Validate OC slugs against reconciliation map
  await validateReconciliationMap();

  // Get after counts
  const afterCounts = await getTableCounts(trackedTables);

  // ---------------------------------------------------------------
  // Summary
  // ---------------------------------------------------------------
  console.log("\n╔════════════════════════════════════════════╗");
  console.log("║              Seed Summary                  ║");
  console.log("╚════════════════════════════════════════════╝\n");

  console.log("Table Row Counts (before → after):");
  for (const table of trackedTables) {
    const before = beforeCounts.get(table) ?? 0;
    const after = afterCounts.get(table) ?? 0;
    const delta = after - before;
    const deltaStr = delta > 0 ? ` (+${String(delta)})` : delta === 0 ? "" : ` (${String(delta)})`;
    console.log(
      `  ${table.padEnd(38)} ${String(before).padStart(6)} → ${String(after).padStart(6)}${deltaStr}`,
    );
  }

  const allStats = [...modelResult.stats, ...smeStats, ...storyStats];
  const totalSkipped = allStats.reduce((sum, s) => sum + s.skipped, 0);
  if (totalSkipped > 0) {
    console.log(`\nSkipped Rows (${String(totalSkipped)} total):`);
    for (const s of allStats) {
      if (s.skipped > 0) {
        console.log(`  ${s.table}: ${String(s.skipped)} skipped`);
        // Show first 5 reasons
        for (const reason of s.skipReasons.slice(0, 5)) {
          console.log(`    - ${reason}`);
        }
        if (s.skipReasons.length > 5) {
          console.log(
            `    ... and ${String(s.skipReasons.length - 5)} more`,
          );
        }
      }
    }
  }

  console.log("\nSeed complete.");
  await sql.end();
}

seed().catch((err: unknown) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
