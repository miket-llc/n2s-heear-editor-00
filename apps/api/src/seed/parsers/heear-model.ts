import ExcelJS from "exceljs";
import type postgres from "postgres";

// ExcelJS crashes on xlsx files with null table entries in some worksheets.
// Monkey-patch the Worksheet model setter to filter them out.
function patchExcelJS(): void {
  try {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("tmp");
    const proto = Object.getPrototypeOf(ws) as Record<string, unknown>;
    const desc = Object.getOwnPropertyDescriptor(proto, "model");
    if (desc?.set) {
      const origSet = desc.set;
      Object.defineProperty(proto, "model", {
        ...desc,
        set(val: Record<string, unknown>) {
          if (val && Array.isArray(val.tables)) {
            val.tables = val.tables.filter(
              (t: unknown) => t !== null && t !== undefined,
            );
          }
          origSet.call(this, val);
        },
      });
    }
  } catch {
    // Patch failed — proceed without it
  }
}
patchExcelJS();

function firstRow(rows: postgres.RowList<postgres.Row[]>): postgres.Row {
  const r = rows[0];
  if (!r) throw new Error("Expected at least one row from query");
  return r;
}

function cellStr(
  row: ExcelJS.Row,
  col: number,
): string | null {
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

export interface OrphanEntry {
  entity_type: string;
  external_id: string;
  reason: string;
}

const stats: SeedStats[] = [];
const orphans: OrphanEntry[] = [];

function addStats(table: string): SeedStats {
  const s: SeedStats = { table, inserted: 0, skipped: 0, skipReasons: [] };
  stats.push(s);
  return s;
}

function skip(s: SeedStats, reason: string): void {
  s.skipped++;
  s.skipReasons.push(reason);
  console.log(`  SKIP [${s.table}]: ${reason}`);
}

const VALID_CONFIG_TYPES = new Set([
  "setting",
  "rule",
  "code table",
  "security",
  "template",
  "integration",
]);

const VALID_ROLE_IDS = new Set([
  "role-fc",
  "role-te",
  "role-sa",
  "role-dc",
  "role-ie",
  "role-ctm",
  "role-ctm-l",
  "role-pm",
  "role-ocm",
  "role-tr",
  "role-da",
  "role-qa",
  "role-exe",
  "role-ta",
  "role-csm",
  "role-ce",
  "role-ae",
  "role-ea",
]);

// Map workbook role IDs to DB role codes
const ROLE_ID_TO_CODE: Record<string, string> = {
  "role-fc": "FC",
  "role-te": "TE",
  "role-sa": "SA",
  "role-dc": "DC",
  "role-ie": "IE",
  "role-ctm": "CTM",
  "role-ctm-l": "CTM-L",
  "role-pm": "PM",
  "role-ocm": "OCM",
  "role-tr": "TR",
  "role-da": "DA",
  "role-qa": "QA",
  "role-exe": "EXE",
  "role-ta": "TA",
  "role-csm": "CSM",
  "role-ce": "CE",
  "role-ae": "AE",
  "role-ea": "EA",
};

// The workbook has roles not in our DB seed (role-ae, role-ce, role-csm, role-ea, role-ta, role-team).
// We map known ones; unknown ones get logged and skipped.

export interface HeearModelResult {
  stats: SeedStats[];
  orphans: OrphanEntry[];
}

export async function parseHeearModel(
  sql: postgres.Sql,
  filePath: string,
): Promise<HeearModelResult> {
  console.log("\n=== Parsing HEEAR Model ===");
  console.log(`File: ${filePath}\n`);

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);

  // ---------------------------------------------------------------
  // 1. Parse Business Processes sheet (main hierarchy source)
  // ---------------------------------------------------------------
  const bpSheet = workbook.getWorksheet("Business Processes");
  if (!bpSheet) throw new Error("Sheet 'Business Processes' not found");

  // Collect unique hierarchy entities
  const vsMap = new Map<string, { id: string; title: string }>();
  const bcMap = new Map<
    string,
    { id: string; title: string; vsId: string }
  >();
  const ocMap = new Map<
    string,
    { id: string; title: string; bcId: string }
  >();
  interface BpRow {
    id: string;
    vsId: string;
    bcId: string;
    ocId: string;
    bpgId: string | null;
    vsTitle: string;
    bcTitle: string;
    ocTitle: string;
    bpTitle: string;
    description: string | null;
    screensObjects: string | null;
    workflowSteps: string | null;
    primaryProducts: string | null;
    bpmnStatus: string | null;
    failurePoints: string | null;
    auditSignificance: string | null;
    notes: string | null;
    primaryRoles: string | null;
  }
  const bpRows: BpRow[] = [];

  bpSheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return; // header
    const bpId = cellStr(row, 1);
    const vsId = cellStr(row, 2);
    const bcId = cellStr(row, 3);
    const ocId = cellStr(row, 4);
    if (!bpId || !vsId || !bcId || !ocId) return;

    const vsTitle = cellStr(row, 6) ?? vsId;
    const bcTitle = cellStr(row, 7) ?? bcId;
    const ocTitle = cellStr(row, 8) ?? ocId;

    if (!vsMap.has(vsId)) vsMap.set(vsId, { id: vsId, title: vsTitle });
    if (!bcMap.has(bcId))
      bcMap.set(bcId, { id: bcId, title: bcTitle, vsId });
    if (!ocMap.has(ocId))
      ocMap.set(ocId, { id: ocId, title: ocTitle, bcId });

    bpRows.push({
      id: bpId,
      vsId,
      bcId,
      ocId,
      bpgId: cellStr(row, 5),
      vsTitle,
      bcTitle,
      ocTitle,
      bpTitle: cellStr(row, 9) ?? bpId,
      description: cellStr(row, 10),
      screensObjects: cellStr(row, 11),
      workflowSteps: cellStr(row, 12),
      primaryProducts: cellStr(row, 13),
      bpmnStatus: cellStr(row, 17),
      failurePoints: cellStr(row, 18),
      auditSignificance: cellStr(row, 19),
      notes: cellStr(row, 20),
      primaryRoles: cellStr(row, 21),
    });
  });

  console.log(
    `Parsed BP sheet: ${String(bpRows.length)} BPs, ${String(vsMap.size)} VS, ${String(bcMap.size)} BC, ${String(ocMap.size)} OC`,
  );

  // Also scan the "BP Group Summary" sheet to build BPG name lookup
  const bpgNameMap = new Map<string, string>();
  const bpgSheet = workbook.getWorksheet("BP Group Summary");
  if (bpgSheet) {
    bpgSheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const bpgId = cellStr(row, 1);
      const bpgName = cellStr(row, 4);
      if (bpgId && bpgName) bpgNameMap.set(bpgId, bpgName);
    });
    console.log(
      `Parsed BPG Summary: ${String(bpgNameMap.size)} BPG names for group_label mapping`,
    );
  }

  // ---------------------------------------------------------------
  // 2. Upsert Value Streams
  // ---------------------------------------------------------------
  const vsStats = addStats("value_streams");
  const vsDbMap = new Map<string, string>(); // external_id -> uuid

  for (const [extId, vs] of vsMap) {
    const row = firstRow(await sql`
      INSERT INTO value_streams (external_id, title, display_order)
      VALUES (${extId}, ${vs.title}, ${vsStats.inserted})
      ON CONFLICT (external_id)
      DO UPDATE SET title = EXCLUDED.title
      RETURNING id
    `);
    vsDbMap.set(extId, row.id as string);
    vsStats.inserted++;
  }
  console.log(`  value_streams: ${String(vsStats.inserted)} upserted`);

  // ---------------------------------------------------------------
  // 3. Upsert Business Capabilities
  // ---------------------------------------------------------------
  const bcStats = addStats("business_capabilities");
  const bcDbMap = new Map<string, string>();

  for (const [extId, bc] of bcMap) {
    const vsUuid = vsDbMap.get(bc.vsId);
    if (!vsUuid) {
      skip(bcStats, `BC '${extId}' references unknown VS '${bc.vsId}'`);
      continue;
    }
    const row = firstRow(await sql`
      INSERT INTO business_capabilities (external_id, value_stream_id, title, display_order)
      VALUES (${extId}, ${vsUuid}, ${bc.title}, ${bcStats.inserted})
      ON CONFLICT (external_id)
      DO UPDATE SET title = EXCLUDED.title, value_stream_id = EXCLUDED.value_stream_id
      RETURNING id
    `);
    bcDbMap.set(extId, row.id as string);
    bcStats.inserted++;
  }
  console.log(`  business_capabilities: ${String(bcStats.inserted)} upserted`);

  // ---------------------------------------------------------------
  // 4. Upsert Operational Capabilities
  // ---------------------------------------------------------------
  const ocStats = addStats("operational_capabilities");
  const ocDbMap = new Map<string, string>();

  for (const [extId, oc] of ocMap) {
    const bcUuid = bcDbMap.get(oc.bcId);
    if (!bcUuid) {
      skip(ocStats, `OC '${extId}' references unknown BC '${oc.bcId}'`);
      continue;
    }
    const row = firstRow(await sql`
      INSERT INTO operational_capabilities (external_id, business_capability_id, title, display_order)
      VALUES (${extId}, ${bcUuid}, ${oc.title}, ${ocStats.inserted})
      ON CONFLICT (external_id)
      DO UPDATE SET title = EXCLUDED.title, business_capability_id = EXCLUDED.business_capability_id
      RETURNING id
    `);
    ocDbMap.set(extId, row.id as string);
    ocStats.inserted++;
  }
  console.log(
    `  operational_capabilities: ${String(ocStats.inserted)} upserted`,
  );

  // ---------------------------------------------------------------
  // 5. Upsert Business Processes
  // ---------------------------------------------------------------
  const bpStats = addStats("business_processes");
  const bpDbMap = new Map<string, string>();

  // Look up bpmn_status UUIDs
  const bpmnStatusRows = await sql`SELECT id, code FROM bpmn_statuses`;
  const bpmnStatusMap = new Map<string, string>();
  for (const r of bpmnStatusRows) {
    bpmnStatusMap.set(
      (r.code as string).toLowerCase(),
      r.id as string,
    );
  }

  for (const bp of bpRows) {
    const ocUuid = ocDbMap.get(bp.ocId);
    if (!ocUuid) {
      skip(bpStats, `BP '${bp.id}' references unknown OC '${bp.ocId}'`);
      continue;
    }

    // Map BPG name to group_label
    const groupLabel = bp.bpgId ? (bpgNameMap.get(bp.bpgId) ?? bp.bpgId) : null;

    // Map BPMN status text to UUID
    let bpmnStatusId: string | null = null;
    if (bp.bpmnStatus) {
      const normalized = bp.bpmnStatus.toLowerCase().replace(/\s+/g, "_");
      bpmnStatusId = bpmnStatusMap.get(normalized) ?? null;
    }

    const row = firstRow(await sql`
      INSERT INTO business_processes (
        external_id, operational_capability_id, title,
        description, notes, workflow_steps,
        screens_objects_summary, group_label, bpmn_source,
        bpmn_status_id, display_order
      ) VALUES (
        ${bp.id}, ${ocUuid}, ${bp.bpTitle},
        ${bp.description}, ${bp.notes}, ${bp.workflowSteps},
        ${bp.screensObjects}, ${groupLabel}, ${null},
        ${bpmnStatusId}, ${bpStats.inserted}
      )
      ON CONFLICT (external_id)
      DO UPDATE SET
        title = EXCLUDED.title,
        operational_capability_id = EXCLUDED.operational_capability_id,
        description = EXCLUDED.description,
        notes = EXCLUDED.notes,
        workflow_steps = EXCLUDED.workflow_steps,
        screens_objects_summary = EXCLUDED.screens_objects_summary,
        group_label = EXCLUDED.group_label,
        bpmn_status_id = EXCLUDED.bpmn_status_id
      RETURNING id
    `);
    bpDbMap.set(bp.id, row.id as string);
    bpStats.inserted++;
  }
  console.log(`  business_processes: ${String(bpStats.inserted)} upserted`);

  // ---------------------------------------------------------------
  // 6. Upsert BP Roles
  // ---------------------------------------------------------------
  const roleStats = addStats("bp_roles");
  const roleRows = await sql`SELECT id, code FROM roles`;
  const roleCodeMap = new Map<string, string>();
  for (const r of roleRows) {
    roleCodeMap.set(r.code as string, r.id as string);
  }

  for (const bp of bpRows) {
    if (!bp.primaryRoles) continue;
    const bpUuid = bpDbMap.get(bp.id);
    if (!bpUuid) continue;

    const roleIds = bp.primaryRoles
      .split(",")
      .map((r) => r.trim().toLowerCase());

    for (const roleExtId of roleIds) {
      if (!roleExtId) continue;
      if (!VALID_ROLE_IDS.has(roleExtId)) {
        skip(
          roleStats,
          `BP '${bp.id}' has invalid role '${roleExtId}'`,
        );
        continue;
      }
      const dbCode = ROLE_ID_TO_CODE[roleExtId];
      if (!dbCode) continue;
      const roleUuid = roleCodeMap.get(dbCode);
      if (!roleUuid) {
        skip(roleStats, `Role code '${dbCode}' not found in DB`);
        continue;
      }

      await sql`
        INSERT INTO bp_roles (bp_id, role_id, role_type)
        VALUES (${bpUuid}, ${roleUuid}, 'primary')
        ON CONFLICT ON CONSTRAINT uq_bp_role DO NOTHING
      `;
      roleStats.inserted++;
    }
  }
  console.log(`  bp_roles: ${String(roleStats.inserted)} upserted`);

  // ---------------------------------------------------------------
  // 7. Upsert Configuration Items
  // ---------------------------------------------------------------
  const ciSheet = workbook.getWorksheet("Configuration Items");
  const ciStats = addStats("configuration_items");

  // Look up config_type UUIDs
  const ctRows = await sql`SELECT id, code FROM config_types`;
  const ctMap = new Map<string, string>();
  for (const r of ctRows) {
    ctMap.set((r.code as string).toLowerCase(), r.id as string);
  }

  // Look up product UUIDs
  const prodRows = await sql`SELECT id, code, label FROM products`;
  const prodByLabel = new Map<string, string>();
  for (const r of prodRows) {
    prodByLabel.set((r.label as string).toLowerCase(), r.id as string);
  }

  if (ciSheet) {
    ciSheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const configId = cellStr(row, 1);
      const bpId = cellStr(row, 2);
      if (!configId || !bpId) return;

      const bpUuid = bpDbMap.get(bpId);
      if (!bpUuid) {
        skip(ciStats, `CI '${configId}' references unknown BP '${bpId}'`);
        return;
      }

      const configType = cellStr(row, 8);
      if (configType && !VALID_CONFIG_TYPES.has(configType.toLowerCase())) {
        skip(
          ciStats,
          `CI '${configId}' has invalid config_type '${configType}'`,
        );
        return;
      }

      // Queue for async processing
      (ciStats as SeedStats & { _queue?: CiQueueItem[] })._queue =
        (ciStats as SeedStats & { _queue?: CiQueueItem[] })._queue ?? [];
      (ciStats as SeedStats & { _queue?: CiQueueItem[] })._queue!.push({
        configId,
        bpUuid,
        product: cellStr(row, 6),
        configObject: cellStr(row, 7),
        configType: configType?.toLowerCase() ?? null,
        notes: cellStr(row, 13),
        seq: cellStr(row, 10),
      });
    });
  }

  interface CiQueueItem {
    configId: string;
    bpUuid: string;
    product: string | null;
    configObject: string | null;
    configType: string | null;
    notes: string | null;
    seq: string | null;
  }
  const ciQueue =
    ((ciStats as SeedStats & { _queue?: CiQueueItem[] })._queue as CiQueueItem[] | undefined) ??
    [];

  for (const ci of ciQueue) {
    const ctId = ci.configType ? (ctMap.get(ci.configType) ?? null) : null;
    const prodId = ci.product ? (prodByLabel.get(ci.product.toLowerCase()) ?? null) : null;

    await sql`
      INSERT INTO configuration_items (
        external_id, business_process_id, title,
        config_type_id, product_id, configuration_object, notes, display_order
      ) VALUES (
        ${ci.configId}, ${ci.bpUuid}, ${ci.configObject ?? ci.configId},
        ${ctId}, ${prodId}, ${ci.configObject}, ${ci.notes},
        ${ci.seq ? parseInt(ci.seq, 10) : ciStats.inserted}
      )
      ON CONFLICT (external_id)
      DO UPDATE SET
        business_process_id = EXCLUDED.business_process_id,
        title = EXCLUDED.title,
        config_type_id = EXCLUDED.config_type_id,
        product_id = EXCLUDED.product_id,
        configuration_object = EXCLUDED.configuration_object,
        notes = EXCLUDED.notes
      RETURNING id
    `;
    ciStats.inserted++;
  }
  console.log(
    `  configuration_items: ${String(ciStats.inserted)} upserted`,
  );

  // ---------------------------------------------------------------
  // 8. Upsert Delivery Readiness Checkpoints
  // ---------------------------------------------------------------
  const drcSheet = workbook.getWorksheet("Delivery Readiness Checkpoints");
  const drcStats = addStats("delivery_readiness_checkpoints");

  interface DrcQueueItem {
    checkpointId: string;
    bpUuid: string;
    product: string | null;
    area: string | null;
    question: string | null;
    remediation: string | null;
  }
  const drcQueue: DrcQueueItem[] = [];

  if (drcSheet) {
    drcSheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const checkpointId = cellStr(row, 1);
      const product = cellStr(row, 2);
      const area = cellStr(row, 3);
      const bpId = cellStr(row, 4);
      if (!checkpointId) return;

      // DRC may have no BP_ID — still valid
      const bpUuid = bpId ? (bpDbMap.get(bpId) ?? null) : null;
      if (bpId && !bpUuid) {
        skip(
          drcStats,
          `DRC '${checkpointId}' references unknown BP '${bpId}'`,
        );
        return;
      }

      drcQueue.push({
        checkpointId,
        bpUuid: bpUuid ?? "",
        product,
        area,
        question: cellStr(row, 5),
        remediation: cellStr(row, 8),
      });
    });
  }

  for (const drc of drcQueue) {
    if (!drc.bpUuid) {
      skip(drcStats, `DRC '${drc.checkpointId}' has no BP reference`);
      continue;
    }
    await sql`
      INSERT INTO delivery_readiness_checkpoints (
        external_id, business_process_id, title,
        checkpoint_question, remediation_hint,
        product_scope, area, display_order
      ) VALUES (
        ${drc.checkpointId}, ${drc.bpUuid}, ${drc.checkpointId},
        ${drc.question}, ${drc.remediation},
        ${drc.product}, ${drc.area}, ${drcStats.inserted}
      )
      ON CONFLICT (external_id)
      DO UPDATE SET
        business_process_id = EXCLUDED.business_process_id,
        checkpoint_question = EXCLUDED.checkpoint_question,
        remediation_hint = EXCLUDED.remediation_hint,
        product_scope = EXCLUDED.product_scope,
        area = EXCLUDED.area
      RETURNING id
    `;
    drcStats.inserted++;
  }
  console.log(
    `  delivery_readiness_checkpoints: ${String(drcStats.inserted)} upserted`,
  );

  // ---------------------------------------------------------------
  // 9. Upsert Screens & Objects
  // ---------------------------------------------------------------
  const soSheet = workbook.getWorksheet("Screens & Objects");
  const soStats = addStats("screens_objects");

  interface SoQueueItem {
    screenId: string;
    product: string | null;
    screenName: string | null;
    purpose: string | null;
    keyObjects: string | null;
    userActions: string | null;
    relatedBpIds: string | null;
    notes: string | null;
  }
  const soQueue: SoQueueItem[] = [];

  if (soSheet) {
    soSheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const screenId = cellStr(row, 1);
      if (!screenId) return;
      soQueue.push({
        screenId,
        product: cellStr(row, 2),
        screenName: cellStr(row, 3),
        purpose: cellStr(row, 4),
        keyObjects: cellStr(row, 5),
        userActions: cellStr(row, 6),
        relatedBpIds: cellStr(row, 8),
        notes: cellStr(row, 9),
      });
    });
  }

  for (const so of soQueue) {
    // Find first valid BP reference for the FK
    let primaryBpUuid: string | null = null;
    const actionsList = so.userActions
      ? so.userActions.split(",").map((s) => s.trim()).filter(Boolean)
      : [];
    const objectsList = so.keyObjects
      ? so.keyObjects.split(",").map((s) => s.trim()).filter(Boolean)
      : [];

    if (so.relatedBpIds) {
      const bpIdList = so.relatedBpIds
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      for (const bpId of bpIdList) {
        const uuid = bpDbMap.get(bpId);
        if (uuid) {
          primaryBpUuid = uuid;
          break;
        }
      }
    }

    if (!primaryBpUuid) {
      const reason = `No resolvable BP reference (Related BP_IDs: ${so.relatedBpIds ?? "none"})`;
      skip(soStats, `S&O '${so.screenId}' ${reason}`);
      orphans.push({ entity_type: "screen_object", external_id: so.screenId, reason });
      continue;
    }

    const soProdId = so.product ? (prodByLabel.get(so.product.toLowerCase()) ?? null) : null;

    await sql`
      INSERT INTO screens_objects (
        external_id, business_process_id, screen_name, product_id,
        primary_user_actions, key_objects_displayed, display_order
      ) VALUES (
        ${so.screenId}, ${primaryBpUuid}, ${so.screenName ?? so.screenId}, ${soProdId},
        ${sql.array(actionsList)}, ${sql.array(objectsList)}, ${soStats.inserted}
      )
      ON CONFLICT (external_id)
      DO UPDATE SET
        business_process_id = EXCLUDED.business_process_id,
        screen_name = EXCLUDED.screen_name,
        product_id = EXCLUDED.product_id,
        primary_user_actions = EXCLUDED.primary_user_actions,
        key_objects_displayed = EXCLUDED.key_objects_displayed
      RETURNING id
    `;
    soStats.inserted++;
  }
  console.log(`  screens_objects: ${String(soStats.inserted)} upserted`);

  // ---------------------------------------------------------------
  // 10. Upsert Integration Points
  // ---------------------------------------------------------------
  const ipSheet = workbook.getWorksheet("Integration Points");
  const ipStats = addStats("integration_points");

  interface IpQueueItem {
    integrationId: string;
    sourceProduct: string | null;
    targetProduct: string | null;
    direction: string | null;
    method: string | null;
    relatedBpIds: string | null;
    notes: string | null;
  }
  const ipQueue: IpQueueItem[] = [];

  if (ipSheet) {
    ipSheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const integrationId = cellStr(row, 1);
      if (!integrationId) return;
      ipQueue.push({
        integrationId,
        sourceProduct: cellStr(row, 2),
        targetProduct: cellStr(row, 3),
        direction: cellStr(row, 5),
        method: cellStr(row, 9),
        relatedBpIds: cellStr(row, 8),
        notes: cellStr(row, 11),
      });
    });
  }

  for (const ip of ipQueue) {
    // Find first valid BP reference
    let primaryBpUuid: string | null = null;
    if (ip.relatedBpIds) {
      const bpIdList = ip.relatedBpIds
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      for (const bpId of bpIdList) {
        const uuid = bpDbMap.get(bpId);
        if (uuid) {
          primaryBpUuid = uuid;
          break;
        }
      }
    }

    if (!primaryBpUuid) {
      const reason = `No resolvable BP reference (Related BP_IDs: ${ip.relatedBpIds ?? "none"})`;
      skip(ipStats, `IP '${ip.integrationId}' ${reason}`);
      orphans.push({ entity_type: "integration_point", external_id: ip.integrationId, reason });
      continue;
    }

    // Normalize direction
    let direction: string | null = null;
    if (ip.direction) {
      const d = ip.direction.toLowerCase();
      if (d.includes("bidirectional") || d.includes("bi-directional")) {
        direction = "bidirectional";
      } else if (d.includes("inbound") || d.includes("->") && d.indexOf("->") > d.length / 2) {
        direction = "inbound";
      } else {
        direction = "outbound";
      }
    }

    await sql`
      INSERT INTO integration_points (
        external_id, business_process_id, title,
        source_system, target_system, direction, method, display_order
      ) VALUES (
        ${ip.integrationId}, ${primaryBpUuid}, ${ip.integrationId},
        ${ip.sourceProduct}, ${ip.targetProduct}, ${direction},
        ${ip.method}, ${ipStats.inserted}
      )
      ON CONFLICT (external_id)
      DO UPDATE SET
        business_process_id = EXCLUDED.business_process_id,
        source_system = EXCLUDED.source_system,
        target_system = EXCLUDED.target_system,
        direction = EXCLUDED.direction,
        method = EXCLUDED.method
      RETURNING id
    `;
    ipStats.inserted++;
  }
  console.log(
    `  integration_points: ${String(ipStats.inserted)} upserted`,
  );

  return { stats, orphans };
}

export function getOcDbMap(): undefined {
  // The OC DB map is internal to this module. The seed orchestrator
  // queries the DB directly for OC lookups needed by the SME parser.
  return undefined;
}
