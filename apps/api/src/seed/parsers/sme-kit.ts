import ExcelJS from "exceljs";
import type postgres from "postgres";

// Monkey-patch is applied once in heear-model.ts (imported first by orchestrator)

interface SeedStats {
  table: string;
  inserted: number;
  skipped: number;
  skipReasons: string[];
}

const stats: SeedStats[] = [];
function addStats(table: string): SeedStats {
  const s: SeedStats = { table, inserted: 0, skipped: 0, skipReasons: [] };
  stats.push(s);
  return s;
}

const NON_OC_TABS = new Set([
  "readme",
  "tracker",
  "coverage",
  "oc_template",
  "oc-tab-instructions",
  "sample-formatting-reference",
]);

function cellStr(row: ExcelJS.Row, col: number): string | null {
  const cell = row.getCell(col);
  if (cell.value === null || cell.value === undefined) return null;
  // Handle hyperlink objects
  const raw = cell.value;
  const val = typeof raw === "object" && raw !== null && "text" in (raw as object)
    ? (raw as unknown as { text: string }).text
    : raw;
  const str = String(val).trim();
  if (str === "" || str === "-") return null;
  return str;
}

function mergedStr(row: ExcelJS.Row, startCol: number, endCol: number): string | null {
  // For merged cells, the value lives in the first cell of the merge range
  const first = cellStr(row, startCol);
  if (first) return first;
  // Sometimes unmerged, try collecting across columns
  const parts: string[] = [];
  for (let c = startCol; c <= endCol; c++) {
    const v = cellStr(row, c);
    if (v) parts.push(v);
  }
  return parts.length > 0 ? parts.join(" ") : null;
}

interface SectionRange {
  section: string;
  startRow: number;
  endRow: number;
}

function findSections(ws: ExcelJS.Worksheet): SectionRange[] {
  const sections: SectionRange[] = [];
  const totalRows = ws.rowCount;

  ws.eachRow((row, rowNumber) => {
    const a = cellStr(row, 1);
    if (!a) return;
    // Section headers match: "A.  " (letter, dot, two+ spaces)
    const match = /^([A-L])\.\s{2}/.exec(a);
    if (match?.[1]) {
      sections.push({
        section: match[1],
        startRow: rowNumber,
        endRow: totalRows, // will be refined
      });
    }
  });

  // Fix endRow to be one before next section start
  for (let i = 0; i < sections.length - 1; i++) {
    const curr = sections[i];
    const next = sections[i + 1];
    if (curr && next) {
      curr.endRow = next.startRow - 1;
    }
  }

  return sections;
}

function isEmptyRow(ws: ExcelJS.Worksheet, rowNumber: number): boolean {
  const row = ws.getRow(rowNumber);
  for (let c = 1; c <= 12; c++) {
    if (cellStr(row, c)) return false;
  }
  return true;
}

export async function parseSmeKit(
  sql: postgres.Sql,
  filePath: string,
): Promise<SeedStats[]> {
  console.log("\n=== Parsing SME Review Kit ===");
  console.log(`File: ${filePath}\n`);

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);

  // Build OC lookups: exact external_id, normalized slug, and fuzzy title
  const ocRows = await sql`
    SELECT id, external_id, title FROM operational_capabilities
    WHERE external_id IS NOT NULL AND deleted_at IS NULL
  `;
  const ocByExternalId = new Map<string, string>();
  const ocBySlug = new Map<string, string>(); // normalized slug -> uuid
  const ocByTitle = new Map<string, { id: string; externalId: string }>(); // lowercase title -> {id, externalId}

  for (const r of ocRows) {
    const extId = r.external_id as string;
    const uuid = r.id as string;
    const title = r.title as string;
    ocByExternalId.set(extId, uuid);

    // Strip common VS prefixes (tl-, hr-, adv-, fin-, ec-, ena-) for normalized slug matching
    const slug = extId.replace(/^[a-z]+-/, "");
    ocBySlug.set(slug, uuid);

    // Title-based fuzzy: lowercase, strip punctuation, normalize whitespace
    const normalizedTitle = title.toLowerCase().replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ").trim();
    ocByTitle.set(normalizedTitle, { id: uuid, externalId: extId });
  }

  function resolveOc(
    kitExternalId: string,
    tabName: string,
  ): { uuid: string; resolvedId: string; method: string } | null {
    // Strategy 1: exact external_id match
    const exact = ocByExternalId.get(kitExternalId);
    if (exact) return { uuid: exact, resolvedId: kitExternalId, method: "exact" };

    // Strategy 2: strip VS prefix from kit ID and match against stripped DB slugs
    const kitSlug = kitExternalId.replace(/^[a-z]+-/, "");
    const slugMatch = ocBySlug.get(kitSlug);
    if (slugMatch) {
      // Find the original external_id for logging
      for (const [extId, uuid] of ocByExternalId) {
        if (uuid === slugMatch) {
          return { uuid: slugMatch, resolvedId: extId, method: `slug-normalized (kit='${kitExternalId}' → db='${extId}')` };
        }
      }
      return { uuid: slugMatch, resolvedId: kitExternalId, method: "slug-normalized" };
    }

    // Strategy 3: fuzzy match tab name against OC titles
    // Normalize tab name: replace hyphens with spaces
    const tabNormalized = tabName.toLowerCase().replace(/-/g, " ").replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ").trim();

    // Try substring containment both ways
    for (const [normalizedTitle, entry] of ocByTitle) {
      if (normalizedTitle.includes(tabNormalized) || tabNormalized.includes(normalizedTitle)) {
        return { uuid: entry.id, resolvedId: entry.externalId, method: `fuzzy-title (tab='${tabName}' ≈ title)` };
      }
    }

    // Strategy 4: word-overlap scoring — pick the OC with the most shared words
    const tabWords = new Set(tabNormalized.split(" ").filter((w) => w.length > 2));
    let bestMatch: { id: string; externalId: string } | null = null;
    let bestScore = 0;
    for (const [normalizedTitle, entry] of ocByTitle) {
      const titleWords = normalizedTitle.split(" ").filter((w) => w.length > 2);
      let overlap = 0;
      for (const tw of titleWords) {
        if (tabWords.has(tw)) overlap++;
      }
      const score = tabWords.size > 0 ? overlap / tabWords.size : 0;
      if (overlap >= 2 && score > bestScore) {
        bestScore = score;
        bestMatch = entry;
      }
    }
    if (bestMatch && bestScore >= 0.5) {
      return { uuid: bestMatch.id, resolvedId: bestMatch.externalId, method: `word-overlap (tab='${tabName}', score=${bestScore.toFixed(2)})` };
    }

    return null;
  }

  const reviewStats = addStats("sme_reviews");
  const bpSmeStats = addStats("sme_business_processes");
  const ccStats = addStats("sme_config_corrections");
  const riskStats = addStats("sme_risks");
  const delivStats = addStats("sme_deliverables");
  const migrationStats = addStats("sme_migration_steps");
  const gotchaStats = addStats("sme_gotchas");
  const noteStats = addStats("sme_notes");

  let tabsMatched = 0;
  let tabsMissed = 0;
  let tabsFuzzy = 0;

  for (const ws of workbook.worksheets) {
    const tabName = ws.name.toLowerCase().trim();
    if (NON_OC_TABS.has(tabName)) continue;

    // Extract OC_ID from cell B2
    const row2 = ws.getRow(2);
    const ocExternalId = cellStr(row2, 2);
    if (!ocExternalId) {
      console.log(`  SKIP tab '${ws.name}': no OC_ID in B2`);
      tabsMissed++;
      continue;
    }

    const resolved = resolveOc(ocExternalId, ws.name);
    if (!resolved) {
      console.log(
        `  SKIP tab '${ws.name}': OC_ID '${ocExternalId}' not found in DB (all strategies failed)`,
      );
      tabsMissed++;
      continue;
    }

    const ocUuid = resolved.uuid;
    if (resolved.method !== "exact") {
      console.log(
        `  MATCH tab '${ws.name}': ${resolved.method}`,
      );
      tabsFuzzy++;
    }

    tabsMatched++;

    // Upsert sme_review header
    const reviewRows = await sql`
      INSERT INTO sme_reviews (oc_id, oc_external_id, tab_name)
      VALUES (${ocUuid}, ${ocExternalId}, ${ws.name})
      ON CONFLICT ON CONSTRAINT uq_sme_review_oc
      DO UPDATE SET tab_name = EXCLUDED.tab_name
      RETURNING id
    `;
    const reviewId = reviewRows[0]?.id as string;
    if (!reviewId) continue;
    reviewStats.inserted++;

    // Find sections
    const sections = findSections(ws);
    const sectionMap = new Map<string, SectionRange>();
    for (const s of sections) sectionMap.set(s.section, s);

    // Track which sections were found
    const sectionStatuses: Record<string, string> = {};
    for (const s of sections) sectionStatuses[s.section] = "parsed";

    // ---------------------------------------------------------------
    // Section B: Business Processes
    // ---------------------------------------------------------------
    const secB = sectionMap.get("B");
    if (secB) {
      // Clear old data for idempotency
      await sql`DELETE FROM sme_business_processes WHERE sme_review_id = ${reviewId}`;
      let order = 0;
      let currentBp: {
        title: string;
        description: string | null;
        workflowSteps: string | null;
        personas: string | null;
        adminOwner: string | null;
        failurePoints: string | null;
        notes: string | null;
        smeNarrative: string | null;
        smeBpmnLink: string | null;
      } | null = null;

      for (let r = secB.startRow + 1; r <= secB.endRow; r++) {
        const row = ws.getRow(r);
        const colA = cellStr(row, 1);
        if (!colA) continue;

        // BP title row: starts with triangle marker
        if (colA.includes("▸") && !colA.includes("✏️")) {
          // Save previous BP
          if (currentBp) {
            await sql`
              INSERT INTO sme_business_processes (
                sme_review_id, bp_title, description, workflow_steps,
                personas, admin_owner, failure_points, notes,
                sme_narrative, sme_bpmn_link, display_order
              ) VALUES (
                ${reviewId}, ${currentBp.title}, ${currentBp.description},
                ${currentBp.workflowSteps}, ${currentBp.personas},
                ${currentBp.adminOwner}, ${currentBp.failurePoints},
                ${currentBp.notes}, ${currentBp.smeNarrative},
                ${currentBp.smeBpmnLink}, ${order}
              )
            `;
            bpSmeStats.inserted++;
            order++;
          }
          currentBp = {
            title: colA.replace(/[▸]/g, "").trim(),
            description: null,
            workflowSteps: null,
            personas: null,
            adminOwner: null,
            failurePoints: null,
            notes: null,
            smeNarrative: null,
            smeBpmnLink: null,
          };
          continue;
        }

        if (!currentBp) continue;

        const label = colA.toLowerCase();
        const content = mergedStr(row, 3, 12);

        if (label.startsWith("description")) currentBp.description = content;
        else if (label.startsWith("workflow")) currentBp.workflowSteps = content;
        else if (label.startsWith("persona")) {
          currentBp.personas = mergedStr(row, 3, 6);
          currentBp.adminOwner = mergedStr(row, 9, 12);
        }
        else if (label.startsWith("failure")) currentBp.failurePoints = content;
        else if (label.startsWith("notes") || label.startsWith("note")) currentBp.notes = content;
        else if (colA.includes("✏️")) {
          // SME narrative block — next few rows
          // Skip the "Your version" header itself
        }
        else if (label.includes("narrative") || label.includes("your")) {
          currentBp.smeNarrative = mergedStr(row, 3, 12);
        }
        else if (label.includes("bpmn") || label.includes("diagram")) {
          currentBp.smeBpmnLink = mergedStr(row, 3, 12);
        }
      }
      // Save last BP
      if (currentBp) {
        await sql`
          INSERT INTO sme_business_processes (
            sme_review_id, bp_title, description, workflow_steps,
            personas, admin_owner, failure_points, notes,
            sme_narrative, sme_bpmn_link, display_order
          ) VALUES (
            ${reviewId}, ${currentBp.title}, ${currentBp.description},
            ${currentBp.workflowSteps}, ${currentBp.personas},
            ${currentBp.adminOwner}, ${currentBp.failurePoints},
            ${currentBp.notes}, ${currentBp.smeNarrative},
            ${currentBp.smeBpmnLink}, ${order}
          )
        `;
        bpSmeStats.inserted++;
      }
    }

    // ---------------------------------------------------------------
    // Section C: Configuration Steps
    // ---------------------------------------------------------------
    const secC = sectionMap.get("C");
    if (secC) {
      await sql`DELETE FROM sme_config_corrections WHERE sme_review_id = ${reviewId}`;
      let order = 0;
      let currentTrack = "unknown";
      let pastHeaders = false;

      for (let r = secC.startRow + 1; r <= secC.endRow; r++) {
        const row = ws.getRow(r);
        const colA = cellStr(row, 1);
        if (!colA && !pastHeaders) continue;

        // Detect track headers
        const fullRow = mergedStr(row, 1, 12) ?? "";
        if (fullRow.toUpperCase().includes("BANNER")) {
          currentTrack = "banner";
          pastHeaders = true;
          continue;
        }
        if (fullRow.toUpperCase().includes("COLLEAGUE")) {
          currentTrack = "colleague";
          continue;
        }
        if (fullRow.toUpperCase().includes("SHARED PRODUCT")) {
          currentTrack = "shared";
          continue;
        }

        // Skip column header rows and instruction rows
        if (colA?.toLowerCase() === "seq") continue;
        if (!pastHeaders) continue;
        if (fullRow.toLowerCase().includes("no configuration items")) continue;

        // Data row: Seq in A, BP in B:C, Config Object in D:E, Type in F:G
        const seq = colA ? parseInt(colA, 10) : null;
        const bp = mergedStr(row, 2, 3);
        const configObj = mergedStr(row, 4, 5);
        const configType = mergedStr(row, 6, 7);
        const persona = mergedStr(row, 8, 9);
        const tier = cellStr(row, 10);
        const notes = mergedStr(row, 11, 12);

        // Skip truly empty data rows
        if (!bp && !configObj && !configType && !notes) continue;

        // Determine if this is an SME addition (yellow input rows)
        const isSmeAddition = !seq && !bp;

        await sql`
          INSERT INTO sme_config_corrections (
            sme_review_id, seq, business_process, config_object,
            config_type, owner_persona, tier_condition, notes,
            track, is_sme_addition, display_order
          ) VALUES (
            ${reviewId}, ${isNaN(seq ?? NaN) ? null : seq}, ${bp}, ${configObj},
            ${configType}, ${persona}, ${tier}, ${notes},
            ${currentTrack}, ${isSmeAddition}, ${order}
          )
        `;
        ccStats.inserted++;
        order++;
      }
    }

    // ---------------------------------------------------------------
    // Section D: Risks
    // ---------------------------------------------------------------
    const secD = sectionMap.get("D");
    if (secD) {
      await sql`DELETE FROM sme_risks WHERE sme_review_id = ${reviewId}`;
      let order = 0;
      let pastHeaders = false;

      for (let r = secD.startRow + 1; r <= secD.endRow; r++) {
        const row = ws.getRow(r);
        const colA = cellStr(row, 1);
        if (!colA && !pastHeaders) continue;

        const fullRow = mergedStr(row, 1, 12) ?? "";
        // Skip instruction rows
        if (fullRow.toLowerCase().includes("review the ai-generated")) {
          pastHeaders = true;
          continue;
        }
        if (colA?.toLowerCase().includes("risk / issue") || colA?.toLowerCase() === "risk") {
          pastHeaders = true;
          continue;
        }
        if (!pastHeaders) continue;

        const risk = mergedStr(row, 1, 4);
        const severity = mergedStr(row, 5, 6);
        const failureInd = mergedStr(row, 7, 9);
        const remediation = mergedStr(row, 10, 12);

        if (!risk && !severity && !failureInd) continue;

        await sql`
          INSERT INTO sme_risks (
            sme_review_id, risk_issue, severity, failure_indicator,
            remediation, is_sme_addition, display_order
          ) VALUES (
            ${reviewId}, ${risk ?? "(empty)"}, ${severity}, ${failureInd},
            ${remediation}, ${false}, ${order}
          )
        `;
        riskStats.inserted++;
        order++;
      }
    }

    // ---------------------------------------------------------------
    // Section E: Tools / Screens & Objects
    // ---------------------------------------------------------------
    const secE = sectionMap.get("E");
    if (secE) {
      await sql`DELETE FROM sme_deliverables WHERE sme_review_id = ${reviewId} AND section = 'E'`;
      let order = 0;
      let pastHeaders = false;

      for (let r = secE.startRow + 1; r <= secE.endRow; r++) {
        const row = ws.getRow(r);
        const colA = cellStr(row, 1);

        const fullRow = mergedStr(row, 1, 12) ?? "";
        if (colA?.toLowerCase().includes("tool / screen")) {
          pastHeaders = true;
          continue;
        }
        if (fullRow.toLowerCase().includes("review the screens")) {
          pastHeaders = true;
          continue;
        }
        if (!pastHeaders) continue;

        const name = mergedStr(row, 1, 3);
        const product = mergedStr(row, 4, 5);
        const audience = mergedStr(row, 6, 7);
        const purpose = mergedStr(row, 8, 10);
        const dtype = mergedStr(row, 11, 12);

        if (!name && !product && !purpose) continue;

        await sql`
          INSERT INTO sme_deliverables (
            sme_review_id, section, name, product, audience,
            purpose, deliverable_type, display_order
          ) VALUES (
            ${reviewId}, 'E', ${name ?? "(empty)"}, ${product}, ${audience},
            ${purpose}, ${dtype}, ${order}
          )
        `;
        delivStats.inserted++;
        order++;
      }
    }

    // ---------------------------------------------------------------
    // Section F: Migration Steps
    // ---------------------------------------------------------------
    const secF = sectionMap.get("F");
    if (secF) {
      await sql`DELETE FROM sme_migration_steps WHERE sme_review_id = ${reviewId}`;
      let order = 0;
      let pastHeaders = false;

      for (let r = secF.startRow + 1; r <= secF.endRow; r++) {
        const row = ws.getRow(r);
        const colA = cellStr(row, 1);

        if (colA?.toLowerCase() === "step") {
          pastHeaders = true;
          continue;
        }
        if (!pastHeaders) continue;

        // Stop if we hit "Integration Points" sub-section
        const fullRow = mergedStr(row, 1, 12) ?? "";
        if (fullRow.toLowerCase().includes("integration point")) break;

        const stepNum = colA ? parseInt(colA, 10) : null;
        const configObj = mergedStr(row, 2, 3);
        const notes = mergedStr(row, 4, 6);
        const source = mergedStr(row, 7, 8);
        const target = mergedStr(row, 9, 10);
        const template = mergedStr(row, 11, 12);

        if (!configObj && !notes && !source) continue;

        await sql`
          INSERT INTO sme_migration_steps (
            sme_review_id, step_number, config_object, notes,
            source_tables, target_tables, template_timing, display_order
          ) VALUES (
            ${reviewId}, ${isNaN(stepNum ?? NaN) ? null : stepNum}, ${configObj},
            ${notes}, ${source}, ${target}, ${template}, ${order}
          )
        `;
        migrationStats.inserted++;
        order++;
      }
    }

    // ---------------------------------------------------------------
    // Section G: Deliverables
    // ---------------------------------------------------------------
    const secG = sectionMap.get("G");
    if (secG) {
      await sql`DELETE FROM sme_deliverables WHERE sme_review_id = ${reviewId} AND section = 'G'`;
      let order = 0;
      let pastHeaders = false;

      for (let r = secG.startRow + 1; r <= secG.endRow; r++) {
        const row = ws.getRow(r);
        const colA = cellStr(row, 1);

        if (colA?.toLowerCase().includes("deliverable name")) {
          pastHeaders = true;
          continue;
        }
        if (!pastHeaders) continue;

        const name = mergedStr(row, 1, 3);
        const dtype = mergedStr(row, 4, 5);
        const audience = mergedStr(row, 6, 8);
        const notes = mergedStr(row, 9, 12);

        if (!name && !dtype) continue;

        await sql`
          INSERT INTO sme_deliverables (
            sme_review_id, section, name, audience,
            deliverable_type, notes, display_order
          ) VALUES (
            ${reviewId}, 'G', ${name ?? "(empty)"}, ${audience},
            ${dtype}, ${notes}, ${order}
          )
        `;
        delivStats.inserted++;
        order++;
      }
    }

    // ---------------------------------------------------------------
    // Section H: Gotchas
    // ---------------------------------------------------------------
    const secH = sectionMap.get("H");
    if (secH) {
      await sql`DELETE FROM sme_gotchas WHERE sme_review_id = ${reviewId}`;
      let order = 0;

      for (let r = secH.startRow + 1; r <= secH.endRow; r++) {
        const row = ws.getRow(r);
        if (isEmptyRow(ws, r)) continue;

        const label = mergedStr(row, 1, 3);
        const content = mergedStr(row, 4, 12);

        // Skip instruction rows and the "your gotchas" prompt
        if (!label && !content) continue;
        if (label?.includes("✏️")) continue;
        if (label?.toLowerCase().includes("review the gotchas")) continue;

        if (label ?? content) {
          await sql`
            INSERT INTO sme_gotchas (
              sme_review_id, label, content, display_order
            ) VALUES (
              ${reviewId}, ${label ?? "(untitled)"}, ${content}, ${order}
            )
          `;
          gotchaStats.inserted++;
          order++;
        }
      }
    }

    // ---------------------------------------------------------------
    // Section I: DRC cross-reference notes -> sme_notes
    // ---------------------------------------------------------------
    const secI = sectionMap.get("I");
    if (secI) {
      await sql`DELETE FROM sme_notes WHERE sme_review_id = ${reviewId} AND section = 'I'`;
      let order = 0;
      let pastHeaders = false;

      for (let r = secI.startRow + 1; r <= secI.endRow; r++) {
        const row = ws.getRow(r);
        const colA = cellStr(row, 1);

        if (colA?.toLowerCase().includes("checkpoint")) {
          pastHeaders = true;
          continue;
        }
        if (!pastHeaders) continue;

        const checkpointId = mergedStr(row, 1, 2);
        const product = mergedStr(row, 3, 4);
        const question = mergedStr(row, 5, 6);
        const smeFlag = cellStr(row, 12);

        if (!checkpointId && !question) continue;

        const content = [
          checkpointId ? `Checkpoint: ${checkpointId}` : null,
          product ? `Product: ${product}` : null,
          question,
        ]
          .filter(Boolean)
          .join(" | ");

        await sql`
          INSERT INTO sme_notes (
            sme_review_id, section, source, content,
            sme_validation, display_order
          ) VALUES (
            ${reviewId}, 'I', ${checkpointId}, ${content},
            ${smeFlag}, ${order}
          )
        `;
        noteStats.inserted++;
        order++;
      }
    }

    // ---------------------------------------------------------------
    // Section L: Pro Tips -> sme_notes
    // ---------------------------------------------------------------
    const secL = sectionMap.get("L");
    if (secL) {
      await sql`DELETE FROM sme_notes WHERE sme_review_id = ${reviewId} AND section = 'L'`;
      let order = 0;
      let pastHeaders = false;

      for (let r = secL.startRow + 1; r <= secL.endRow; r++) {
        const row = ws.getRow(r);
        const colA = cellStr(row, 1);

        if (colA?.toLowerCase().includes("pro tip")) {
          pastHeaders = true;
          continue;
        }
        if (!pastHeaders) continue;
        if (colA?.toLowerCase().includes("distilled from")) continue;

        const tip = mergedStr(row, 1, 5);
        const source = mergedStr(row, 6, 8);
        const appliesTo = mergedStr(row, 9, 10);
        const validation = mergedStr(row, 11, 12);

        if (!tip) continue;

        await sql`
          INSERT INTO sme_notes (
            sme_review_id, section, source, content,
            applies_to, sme_validation, display_order
          ) VALUES (
            ${reviewId}, 'L', ${source}, ${tip},
            ${appliesTo}, ${validation}, ${order}
          )
        `;
        noteStats.inserted++;
        order++;
      }
    }

    // Update section statuses on the review record
    await sql`
      UPDATE sme_reviews SET
        section_a_status = ${sectionMap.has("A") ? "parsed" : "missing"},
        section_b_status = ${sectionMap.has("B") ? "parsed" : "missing"},
        section_c_status = ${sectionMap.has("C") ? "parsed" : "missing"},
        section_d_status = ${sectionMap.has("D") ? "parsed" : "missing"},
        section_e_status = ${sectionMap.has("E") ? "parsed" : "missing"},
        section_f_status = ${sectionMap.has("F") ? "parsed" : "missing"},
        section_g_status = ${sectionMap.has("G") ? "parsed" : "missing"},
        section_h_status = ${sectionMap.has("H") ? "parsed" : "missing"},
        section_i_status = ${sectionMap.has("I") ? "parsed" : "missing"},
        section_j_status = ${sectionMap.has("J") ? "parsed" : "missing"},
        section_k_status = ${sectionMap.has("K") ? "parsed" : "missing"},
        section_l_status = ${sectionMap.has("L") ? "parsed" : "missing"}
      WHERE id = ${reviewId}
    `;
  }

  console.log(
    `\nSME Kit: ${String(tabsMatched)} OC tabs matched (${String(tabsFuzzy)} via fuzzy), ${String(tabsMissed)} missed`,
  );

  return stats;
}
