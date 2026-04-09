import ExcelJS from "exceljs";
import { sql } from "drizzle-orm";
import { db } from "../db.js";

interface ExportScope {
  type: "full" | "value_stream" | "business_capability" | "operational_capability";
  id?: string;
}

export async function generateExport(
  scope: ExportScope,
  region: string,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();

  // Get BPs in scope
  const bps = await getBpsInScope(scope, region);
  const bpIds = bps.map((bp) => bp.id as string);

  // --- Sheet 1: Business Processes ---
  const bpSheet = workbook.addWorksheet("Business Processes");
  bpSheet.columns = [
    { header: "BP_ID", key: "external_id", width: 30 },
    { header: "VS_ID", key: "vs_external_id", width: 20 },
    { header: "BC_ID", key: "bc_external_id", width: 20 },
    { header: "OC_ID", key: "oc_external_id", width: 30 },
    { header: "BPG_ID", key: "group_label", width: 20 },
    { header: "VS_Title", key: "vs_title", width: 25 },
    { header: "BC_Title", key: "bc_title", width: 25 },
    { header: "OC_Title", key: "oc_title", width: 30 },
    { header: "BP_Title", key: "title", width: 40 },
    { header: "Description", key: "description", width: 60 },
    { header: "Screens_Objects_Summary", key: "screens_objects_summary", width: 40 },
    { header: "Workflow_Steps", key: "workflow_steps", width: 60 },
    { header: "Primary_Products", key: "primary_products", width: 20 },
    { header: "Col14", key: "col14", width: 10 },
    { header: "Col15", key: "col15", width: 10 },
    { header: "Col16", key: "col16", width: 10 },
    { header: "BPMN_Status", key: "bpmn_status", width: 15 },
    { header: "Failure_Points", key: "failure_points", width: 30 },
    { header: "Audit_Significance", key: "audit_significance", width: 20 },
    { header: "Notes", key: "notes", width: 50 },
    { header: "Primary_Roles", key: "primary_roles", width: 30 },
  ];

  for (const bp of bps) {
    bpSheet.addRow({
      external_id: bp.external_id,
      vs_external_id: bp.vs_external_id,
      bc_external_id: bp.bc_external_id,
      oc_external_id: bp.oc_external_id,
      group_label: bp.group_label,
      vs_title: bp.vs_title,
      bc_title: bp.bc_title,
      oc_title: bp.oc_title,
      title: bp.title,
      description: bp.description,
      screens_objects_summary: bp.screens_objects_summary,
      workflow_steps: bp.workflow_steps,
      primary_products: null,
      col14: null,
      col15: null,
      col16: null,
      bpmn_status: bp.bpmn_status_code,
      failure_points: null,
      audit_significance: null,
      notes: bp.notes,
      primary_roles: bp.primary_roles,
    });
  }

  // --- Sheet 2: Configuration Items ---
  if (bpIds.length > 0) {
    const ciSheet = workbook.addWorksheet("Configuration Items");
    ciSheet.columns = [
      { header: "CONFIG_ID", key: "external_id", width: 30 },
      { header: "BP_ID", key: "bp_external_id", width: 30 },
      { header: "Col3", key: "col3", width: 10 },
      { header: "Col4", key: "col4", width: 10 },
      { header: "Col5", key: "col5", width: 10 },
      { header: "Product", key: "product", width: 20 },
      { header: "Configuration_Object", key: "configuration_object", width: 40 },
      { header: "Config_Type", key: "config_type", width: 15 },
      { header: "Col9", key: "col9", width: 10 },
      { header: "Sequence", key: "display_order", width: 10 },
      { header: "Col11", key: "col11", width: 10 },
      { header: "Col12", key: "col12", width: 10 },
      { header: "Notes", key: "notes", width: 50 },
    ];

    const cis = await getCisForBps(bpIds);
    for (const ci of cis) {
      ciSheet.addRow({
        external_id: ci.external_id,
        bp_external_id: ci.bp_external_id,
        col3: null, col4: null, col5: null,
        product: (ci.product_labels as string[] | null)?.join(" / ") ?? null,
        configuration_object: ci.configuration_object,
        config_type: ci.config_type_code,
        col9: null,
        display_order: ci.display_order,
        col11: null, col12: null,
        notes: ci.notes,
      });
    }

    // --- Sheet 3: Delivery Readiness Checkpoints ---
    const drcSheet = workbook.addWorksheet("Delivery Readiness Checkpoints");
    drcSheet.columns = [
      { header: "CHECKPOINT_ID", key: "external_id", width: 30 },
      { header: "Product", key: "product_scope", width: 20 },
      { header: "Area", key: "area", width: 20 },
      { header: "BP_ID", key: "bp_external_id", width: 30 },
      { header: "Question", key: "checkpoint_question", width: 60 },
      { header: "Col6", key: "col6", width: 10 },
      { header: "Col7", key: "col7", width: 10 },
      { header: "Remediation_Hint", key: "remediation_hint", width: 60 },
    ];

    const drcs = await getDrcsForBps(bpIds);
    for (const drc of drcs) {
      drcSheet.addRow({
        external_id: drc.external_id,
        product_scope: drc.product_scope,
        area: drc.area,
        bp_external_id: drc.bp_external_id,
        checkpoint_question: drc.checkpoint_question,
        col6: null, col7: null,
        remediation_hint: drc.remediation_hint,
      });
    }

    // --- Sheet 4: Screens & Objects ---
    const soSheet = workbook.addWorksheet("Screens & Objects");
    soSheet.columns = [
      { header: "SCREEN_ID", key: "external_id", width: 30 },
      { header: "Product", key: "product", width: 20 },
      { header: "Screen_Name", key: "screen_name", width: 30 },
      { header: "Purpose", key: "purpose", width: 40 },
      { header: "Key_Objects", key: "key_objects", width: 40 },
      { header: "User_Actions", key: "user_actions", width: 40 },
      { header: "Col7", key: "col7", width: 10 },
      { header: "Related_BP_IDs", key: "related_bp_ids", width: 30 },
    ];

    const sos = await getSosForBps(bpIds);
    for (const so of sos) {
      soSheet.addRow({
        external_id: so.external_id,
        product: null,
        screen_name: so.screen_name,
        purpose: null,
        key_objects: (so.key_objects_displayed as string[])?.join(", ") ?? "",
        user_actions: (so.primary_user_actions as string[])?.join(", ") ?? "",
        col7: null,
        related_bp_ids: so.bp_external_id,
      });
    }

    // --- Sheet 5: Integration Points ---
    const ipSheet = workbook.addWorksheet("Integration Points");
    ipSheet.columns = [
      { header: "INTEGRATION_ID", key: "external_id", width: 30 },
      { header: "Source_System", key: "source_system", width: 25 },
      { header: "Target_System", key: "target_system", width: 25 },
      { header: "Col4", key: "col4", width: 10 },
      { header: "Direction", key: "direction", width: 15 },
      { header: "Col6", key: "col6", width: 10 },
      { header: "Col7", key: "col7", width: 10 },
      { header: "Related_BP_IDs", key: "related_bp_ids", width: 30 },
      { header: "Method", key: "method", width: 20 },
      { header: "Col10", key: "col10", width: 10 },
      { header: "Notes", key: "notes", width: 40 },
    ];

    const ips = await getIpsForBps(bpIds);
    for (const ip of ips) {
      ipSheet.addRow({
        external_id: ip.external_id,
        source_system: ip.source_system,
        target_system: ip.target_system,
        col4: null,
        direction: ip.direction,
        col6: null, col7: null,
        related_bp_ids: ip.bp_external_id,
        method: ip.method,
        col10: null,
        notes: null,
      });
    }
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

// --- Query helpers (all parameterized — no string interpolation) ---

async function getBpsInScope(scope: ExportScope, region: string) {
  // Build scope filter
  if (scope.type === "operational_capability" && scope.id) {
    return getBpsFiltered(sql`bp.operational_capability_id = ${scope.id}`, region);
  } else if (scope.type === "business_capability" && scope.id) {
    return getBpsFiltered(sql`oc.business_capability_id = ${scope.id}`, region);
  } else if (scope.type === "value_stream" && scope.id) {
    return getBpsFiltered(sql`bc.value_stream_id = ${scope.id}`, region);
  }
  return getBpsFiltered(sql`TRUE`, region);
}

async function getBpsFiltered(scopeFilter: ReturnType<typeof sql>, region: string) {
  const regionFilter = region !== "all"
    ? sql`AND EXISTS (
        SELECT 1 FROM node_regions nr
        WHERE nr.entity_type = 'business_process' AND nr.entity_id = bp.id AND nr.region_code = ${region}
      )`
    : sql``;

  return db.execute(sql`
    SELECT bp.*, oc.external_id AS oc_external_id, oc.title AS oc_title,
           bc.external_id AS bc_external_id, bc.title AS bc_title,
           vs.external_id AS vs_external_id, vs.title AS vs_title,
           bs.code AS bpmn_status_code,
           (SELECT string_agg(r.code, ', ')
            FROM bp_roles bpr JOIN roles r ON r.id = bpr.role_id
            WHERE bpr.bp_id = bp.id) AS primary_roles
    FROM business_processes bp
    JOIN operational_capabilities oc ON oc.id = bp.operational_capability_id
    JOIN business_capabilities bc ON bc.id = oc.business_capability_id
    JOIN value_streams vs ON vs.id = bc.value_stream_id
    LEFT JOIN bpmn_statuses bs ON bs.id = bp.bpmn_status_id
    WHERE bp.deleted_at IS NULL AND ${scopeFilter} ${regionFilter}
    ORDER BY vs.display_order, bc.display_order, oc.display_order, bp.display_order
  `);
}

async function getCisForBps(bpIds: string[]) {
  if (bpIds.length === 0) return [];
  return db.execute(sql`
    SELECT ci.*, bp.external_id AS bp_external_id,
           ct.code AS config_type_code,
           ARRAY_AGG(DISTINCT
             CASE
               WHEN pm.id IS NOT NULL THEN CONCAT(pl.label, ' ', pm.label)
               WHEN pp.id IS NOT NULL THEN pp.label
             END
           ) FILTER (WHERE pm.id IS NOT NULL OR pp.id IS NOT NULL) AS product_labels
    FROM configuration_items ci
    JOIN business_processes bp ON bp.id = ci.business_process_id
    LEFT JOIN config_types ct ON ct.id = ci.config_type_id
    LEFT JOIN entity_platforms ep ON ep.entity_type = 'configuration_item' AND ep.entity_id = ci.id
    LEFT JOIN platform_modules pm ON ep.platform_module_id = pm.id
    LEFT JOIN platforms pl ON pm.platform_id = pl.id
    LEFT JOIN products pp ON ep.platform_product_id = pp.id
    WHERE ci.business_process_id IN (${sql.join(bpIds.map((id) => sql`${id}`), sql.raw(", "))}) AND ci.deleted_at IS NULL
    GROUP BY ci.id, bp.external_id, ct.code
    ORDER BY ci.display_order
  `);
}

async function getDrcsForBps(bpIds: string[]) {
  if (bpIds.length === 0) return [];
  return db.execute(sql`
    SELECT drc.*, bp.external_id AS bp_external_id
    FROM delivery_readiness_checkpoints drc
    JOIN business_processes bp ON bp.id = drc.business_process_id
    WHERE drc.business_process_id IN (${sql.join(bpIds.map((id) => sql`${id}`), sql.raw(", "))}) AND drc.deleted_at IS NULL
    ORDER BY drc.display_order
  `);
}

async function getSosForBps(bpIds: string[]) {
  if (bpIds.length === 0) return [];
  return db.execute(sql`
    SELECT so.*, bp.external_id AS bp_external_id
    FROM screens_objects so
    JOIN business_processes bp ON bp.id = so.business_process_id
    WHERE so.business_process_id IN (${sql.join(bpIds.map((id) => sql`${id}`), sql.raw(", "))}) AND so.deleted_at IS NULL
    ORDER BY so.display_order
  `);
}

async function getIpsForBps(bpIds: string[]) {
  if (bpIds.length === 0) return [];
  return db.execute(sql`
    SELECT ip.*, bp.external_id AS bp_external_id
    FROM integration_points ip
    JOIN business_processes bp ON bp.id = ip.business_process_id
    WHERE ip.business_process_id IN (${sql.join(bpIds.map((id) => sql`${id}`), sql.raw(", "))}) AND ip.deleted_at IS NULL
    ORDER BY ip.display_order
  `);
}
