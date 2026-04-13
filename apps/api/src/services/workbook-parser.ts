/**
 * Pure workbook parser — extracts structured data from HEEAR xlsx files.
 * No database operations. Used by both import pipeline and seed.
 */
import ExcelJS from "exceljs";

// ExcelJS monkey-patch for null table entries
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
            val.tables = val.tables.filter((t: unknown) => t !== null && t !== undefined);
          }
          origSet.call(this, val);
        },
      });
    }
  } catch { /* proceed without patch */ }
}
patchExcelJS();

function cellStr(row: ExcelJS.Row, col: number): string | null {
  const cell = row.getCell(col);
  if (cell.value === null || cell.value === undefined) return null;
  const str = String(cell.value).trim();
  if (str === "" || str === "-") return null;
  return str;
}

// --- Parsed entity types ---

export interface ParsedVS { external_id: string; title: string }
export interface ParsedBC { external_id: string; title: string; vs_external_id: string }
export interface ParsedOC { external_id: string; title: string; bc_external_id: string }
export interface ParsedBP {
  external_id: string;
  oc_external_id: string;
  title: string;
  description: string | null;
  notes: string | null;
  workflow_steps: string | null;
  screens_objects_summary: string | null;
  group_label: string | null;
  bpmn_status: string | null;
  primary_roles: string | null;
}
export interface ParsedCI {
  external_id: string;
  bp_external_id: string;
  title: string;
  configuration_object: string | null;
  config_type: string | null;
  notes: string | null;
  display_order: number;
}
export interface ParsedDRC {
  external_id: string;
  bp_external_id: string | null;
  title: string;
  checkpoint_question: string | null;
  remediation_hint: string | null;
  product_scope: string | null;
  area: string | null;
}
export interface ParsedSO {
  external_id: string;
  bp_external_ids: string[];
  screen_name: string;
  primary_user_actions: string[];
  key_objects_displayed: string[];
}

export interface ParsedWorkbook {
  value_streams: ParsedVS[];
  business_capabilities: ParsedBC[];
  operational_capabilities: ParsedOC[];
  business_processes: ParsedBP[];
  configuration_items: ParsedCI[];
  delivery_readiness_checkpoints: ParsedDRC[];
  screens_objects: ParsedSO[];
}

export const VALID_CONFIG_TYPES = new Set([
  "setting", "rule", "code table", "security", "template", "integration",
]);

/**
 * Parse a HEEAR workbook buffer and return structured data.
 * No database operations — pure parsing only.
 */
export async function parseWorkbook(buffer: Buffer | ArrayBuffer): Promise<ParsedWorkbook> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as ArrayBuffer);
  return parseWorkbookSheets(workbook);
}

export async function parseWorkbookFromFile(filePath: string): Promise<ParsedWorkbook> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);
  return parseWorkbookSheets(workbook);
}

function parseWorkbookSheets(workbook: ExcelJS.Workbook): ParsedWorkbook {
  const result: ParsedWorkbook = {
    value_streams: [],
    business_capabilities: [],
    operational_capabilities: [],
    business_processes: [],
    configuration_items: [],
    delivery_readiness_checkpoints: [],
    screens_objects: [],
  };

  // BPG name lookup
  const bpgNameMap = new Map<string, string>();
  const bpgSheet = workbook.getWorksheet("BP Group Summary");
  if (bpgSheet) {
    bpgSheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const bpgId = cellStr(row, 1);
      const bpgName = cellStr(row, 4);
      if (bpgId && bpgName) bpgNameMap.set(bpgId, bpgName);
    });
  }

  // --- Business Processes sheet (hierarchy source) ---
  const bpSheet = workbook.getWorksheet("Business Processes");
  if (!bpSheet) throw new Error("Sheet 'Business Processes' not found");

  const vsSet = new Map<string, ParsedVS>();
  const bcSet = new Map<string, ParsedBC>();
  const ocSet = new Map<string, ParsedOC>();

  bpSheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const bpId = cellStr(row, 1);
    const vsId = cellStr(row, 2);
    const bcId = cellStr(row, 3);
    const ocId = cellStr(row, 4);
    if (!bpId || !vsId || !bcId || !ocId) return;

    const vsTitle = cellStr(row, 6) ?? vsId;
    const bcTitle = cellStr(row, 7) ?? bcId;
    const ocTitle = cellStr(row, 8) ?? ocId;

    if (!vsSet.has(vsId)) vsSet.set(vsId, { external_id: vsId, title: vsTitle });
    if (!bcSet.has(bcId)) bcSet.set(bcId, { external_id: bcId, title: bcTitle, vs_external_id: vsId });
    if (!ocSet.has(ocId)) ocSet.set(ocId, { external_id: ocId, title: ocTitle, bc_external_id: bcId });

    const bpgId = cellStr(row, 5);
    const groupLabel = bpgId ? (bpgNameMap.get(bpgId) ?? bpgId) : null;

    result.business_processes.push({
      external_id: bpId,
      oc_external_id: ocId,
      title: cellStr(row, 9) ?? bpId,
      description: cellStr(row, 10),
      notes: cellStr(row, 20),
      workflow_steps: cellStr(row, 12),
      screens_objects_summary: cellStr(row, 11),
      group_label: groupLabel,
      bpmn_status: cellStr(row, 17),
      primary_roles: cellStr(row, 21),
    });
  });

  result.value_streams = Array.from(vsSet.values());
  result.business_capabilities = Array.from(bcSet.values());
  result.operational_capabilities = Array.from(ocSet.values());

  // --- Configuration Items ---
  const ciSheet = workbook.getWorksheet("Configuration Items");
  if (ciSheet) {
    let ciOrder = 0;
    ciSheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const configId = cellStr(row, 1);
      const bpId = cellStr(row, 2);
      if (!configId || !bpId) return;

      const configType = cellStr(row, 8);
      const seq = cellStr(row, 10);
      const configObject = cellStr(row, 7);

      result.configuration_items.push({
        external_id: configId,
        bp_external_id: bpId,
        title: configObject ?? configId,
        configuration_object: configObject,
        config_type: configType?.toLowerCase() ?? null,
        notes: cellStr(row, 13),
        display_order: seq ? parseInt(seq, 10) : ciOrder,
      });
      ciOrder++;
    });
  }

  // --- Delivery Readiness Checkpoints ---
  const drcSheet = workbook.getWorksheet("Delivery Readiness Checkpoints");
  if (drcSheet) {
    drcSheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const checkpointId = cellStr(row, 1);
      if (!checkpointId) return;

      result.delivery_readiness_checkpoints.push({
        external_id: checkpointId,
        bp_external_id: cellStr(row, 4),
        title: checkpointId,
        checkpoint_question: cellStr(row, 5),
        remediation_hint: cellStr(row, 8),
        product_scope: cellStr(row, 2),
        area: cellStr(row, 3),
      });
    });
  }

  // --- Screens & Objects ---
  const soSheet = workbook.getWorksheet("Screens & Objects");
  if (soSheet) {
    soSheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const screenId = cellStr(row, 1);
      if (!screenId) return;

      const relatedBpIds = cellStr(row, 8);
      const bpIds = relatedBpIds
        ? relatedBpIds.split(",").map((s) => s.trim()).filter(Boolean)
        : [];

      const actions = cellStr(row, 6);
      const objects = cellStr(row, 5);
      result.screens_objects.push({
        external_id: screenId,
        bp_external_ids: bpIds,
        screen_name: cellStr(row, 3) ?? screenId,
        primary_user_actions: actions
          ? actions.split(",").map((s) => s.trim()).filter(Boolean)
          : [],
        key_objects_displayed: objects
          ? objects.split(",").map((s) => s.trim()).filter(Boolean)
          : [],
      });
    });
  }

  return result;
}

/**
 * Validate parsed workbook for integrity errors.
 * Returns all errors (does not stop at first).
 */
export function validateWorkbook(parsed: ParsedWorkbook): string[] {
  const errors: string[] = [];

  // Check for duplicate external_ids within each entity type
  const checkDuplicates = (items: { external_id: string }[], type: string) => {
    const seen = new Set<string>();
    for (const item of items) {
      if (seen.has(item.external_id)) {
        errors.push(`Duplicate external_id '${item.external_id}' in ${type}`);
      }
      seen.add(item.external_id);
    }
  };

  checkDuplicates(parsed.value_streams, "value_streams");
  checkDuplicates(parsed.business_capabilities, "business_capabilities");
  checkDuplicates(parsed.operational_capabilities, "operational_capabilities");
  checkDuplicates(parsed.business_processes, "business_processes");
  checkDuplicates(parsed.configuration_items, "configuration_items");
  checkDuplicates(parsed.delivery_readiness_checkpoints, "delivery_readiness_checkpoints");
  checkDuplicates(parsed.screens_objects, "screens_objects");

  // Build lookup sets for reference validation
  const vsIds = new Set(parsed.value_streams.map((v) => v.external_id));
  const bcIds = new Set(parsed.business_capabilities.map((b) => b.external_id));
  const ocIds = new Set(parsed.operational_capabilities.map((o) => o.external_id));
  const bpIds = new Set(parsed.business_processes.map((b) => b.external_id));

  // BC → VS references
  for (const bc of parsed.business_capabilities) {
    if (!vsIds.has(bc.vs_external_id)) {
      errors.push(`BC '${bc.external_id}' references unknown VS '${bc.vs_external_id}'`);
    }
  }

  // OC → BC references
  for (const oc of parsed.operational_capabilities) {
    if (!bcIds.has(oc.bc_external_id)) {
      errors.push(`OC '${oc.external_id}' references unknown BC '${oc.bc_external_id}'`);
    }
  }

  // BP → OC references
  for (const bp of parsed.business_processes) {
    if (!ocIds.has(bp.oc_external_id)) {
      errors.push(`BP '${bp.external_id}' references unknown OC '${bp.oc_external_id}'`);
    }
  }

  // CI → BP references
  for (const ci of parsed.configuration_items) {
    if (!bpIds.has(ci.bp_external_id)) {
      errors.push(`CI '${ci.external_id}' references unknown BP '${ci.bp_external_id}'`);
    }
  }

  // DRC → BP references (null BP is allowed)
  for (const drc of parsed.delivery_readiness_checkpoints) {
    if (drc.bp_external_id && !bpIds.has(drc.bp_external_id)) {
      errors.push(`DRC '${drc.external_id}' references unknown BP '${drc.bp_external_id}'`);
    }
  }

  // S&O → BP references (warn only — orphans are expected in canonical files)
  // These are not blocking errors; orphaned S&Os are skipped during import.

  // Config type validation
  for (const ci of parsed.configuration_items) {
    if (ci.config_type && !VALID_CONFIG_TYPES.has(ci.config_type)) {
      errors.push(`CI '${ci.external_id}' has invalid config_type '${ci.config_type}'`);
    }
  }

  // Required field validation
  for (const bp of parsed.business_processes) {
    if (!bp.title) errors.push(`BP '${bp.external_id}' is missing required field 'title'`);
  }

  return errors;
}
