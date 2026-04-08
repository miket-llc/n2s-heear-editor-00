import { sql } from "drizzle-orm";
import { db } from "../db.js";

// ---- Types ----

export interface BpContext {
  bp: {
    id: string;
    title: string;
    description: string | null;
    notes: string | null;
    workflow_steps: string | null;
  };
  lineage: {
    oc_id: string;
    oc_title: string;
    oc_description: string | null;
    heear_v2_name: string | null;
    product_team_name: string | null;
    educause_name: string | null;
    bc_title: string;
    vs_title: string;
  };
  existing_cis: Array<{ title: string; configuration_object: string | null }>;
  existing_drcs: Array<{ title: string; checkpoint_question: string | null }>;
  max_ci_display_order: number;
  max_drc_display_order: number;
}

export interface CiInsertParams {
  businessProcessId: string;
  title: string;
  configurationObject: string | null;
  notes: string | null;
  displayOrder: number;
}

export interface DrcInsertParams {
  businessProcessId: string;
  title: string;
  checkpointQuestion: string | null;
  remediationHint: string | null;
  productScope: string | null;
  area: string | null;
  displayOrder: number;
}

export interface InsertedCi {
  id: string;
  title: string;
  configuration_object: string | null;
  notes: string | null;
  display_order: number;
}

export interface InsertedDrc {
  id: string;
  title: string;
  checkpoint_question: string | null;
  remediation_hint: string | null;
  display_order: number;
}

// ---- Queries ----

export async function getBpContext(bpId: string): Promise<BpContext | null> {
  // Fetch BP with full lineage
  const [bpRows, ciRows, drcRows, orderRows] = await Promise.all([
    db.execute(sql`
      SELECT bp.id, bp.title, bp.description, bp.notes, bp.workflow_steps,
             oc.id AS oc_id, oc.title AS oc_title, oc.description AS oc_description,
             oc.heear_v2_name, oc.product_team_name, oc.educause_name,
             bc.title AS bc_title, vs.title AS vs_title
      FROM business_processes bp
      JOIN operational_capabilities oc ON oc.id = bp.operational_capability_id
      JOIN business_capabilities bc ON bc.id = oc.business_capability_id
      JOIN value_streams vs ON vs.id = bc.value_stream_id
      WHERE bp.id = ${bpId} AND bp.deleted_at IS NULL
      LIMIT 1
    `),
    db.execute(sql`
      SELECT title, configuration_object
      FROM configuration_items
      WHERE business_process_id = ${bpId} AND deleted_at IS NULL
      ORDER BY display_order
    `),
    db.execute(sql`
      SELECT title, checkpoint_question
      FROM delivery_readiness_checkpoints
      WHERE business_process_id = ${bpId} AND deleted_at IS NULL
      ORDER BY display_order
    `),
    db.execute(sql`
      SELECT
        COALESCE((SELECT MAX(display_order) FROM configuration_items
                  WHERE business_process_id = ${bpId} AND deleted_at IS NULL), -1) AS max_ci_order,
        COALESCE((SELECT MAX(display_order) FROM delivery_readiness_checkpoints
                  WHERE business_process_id = ${bpId} AND deleted_at IS NULL), -1) AS max_drc_order
    `),
  ]);

  const bp = bpRows[0] as Record<string, unknown> | undefined;
  if (!bp) return null;

  const orders = orderRows[0] as Record<string, unknown> | undefined;

  return {
    bp: {
      id: bp.id as string,
      title: bp.title as string,
      description: (bp.description as string) ?? null,
      notes: (bp.notes as string) ?? null,
      workflow_steps: (bp.workflow_steps as string) ?? null,
    },
    lineage: {
      oc_id: bp.oc_id as string,
      oc_title: bp.oc_title as string,
      oc_description: (bp.oc_description as string) ?? null,
      heear_v2_name: (bp.heear_v2_name as string) ?? null,
      product_team_name: (bp.product_team_name as string) ?? null,
      educause_name: (bp.educause_name as string) ?? null,
      bc_title: bp.bc_title as string,
      vs_title: bp.vs_title as string,
    },
    existing_cis: ciRows.map((r) => {
      const row = r as Record<string, unknown>;
      return {
        title: row.title as string,
        configuration_object: (row.configuration_object as string) ?? null,
      };
    }),
    existing_drcs: drcRows.map((r) => {
      const row = r as Record<string, unknown>;
      return {
        title: row.title as string,
        checkpoint_question: (row.checkpoint_question as string) ?? null,
      };
    }),
    max_ci_display_order: Number(orders?.max_ci_order ?? -1),
    max_drc_display_order: Number(orders?.max_drc_order ?? -1),
  };
}

export async function insertGeneratedCis(
  cis: CiInsertParams[],
): Promise<InsertedCi[]> {
  const results: InsertedCi[] = [];

  for (const ci of cis) {
    const rows = await db.execute(sql`
      INSERT INTO configuration_items
        (business_process_id, title, configuration_object, notes, display_order)
      VALUES
        (${ci.businessProcessId}, ${ci.title}, ${ci.configurationObject}, ${ci.notes}, ${ci.displayOrder})
      RETURNING id, title, configuration_object, notes, display_order
    `);

    const row = rows[0] as Record<string, unknown>;
    const ciId = row.id as string;

    // Create unreviewed content_reviews for non-null text fields
    if (ci.configurationObject) {
      await db.execute(sql`
        INSERT INTO content_reviews (entity_type, entity_id, field_name, state)
        VALUES ('configuration_item', ${ciId}, 'configuration_object', 'unreviewed')
        ON CONFLICT DO NOTHING
      `);
    }
    if (ci.notes) {
      await db.execute(sql`
        INSERT INTO content_reviews (entity_type, entity_id, field_name, state)
        VALUES ('configuration_item', ${ciId}, 'notes', 'unreviewed')
        ON CONFLICT DO NOTHING
      `);
    }

    results.push({
      id: ciId,
      title: row.title as string,
      configuration_object: (row.configuration_object as string) ?? null,
      notes: (row.notes as string) ?? null,
      display_order: Number(row.display_order),
    });
  }

  return results;
}

export async function insertGeneratedDrcs(
  drcs: DrcInsertParams[],
): Promise<InsertedDrc[]> {
  const results: InsertedDrc[] = [];

  for (const drc of drcs) {
    const rows = await db.execute(sql`
      INSERT INTO delivery_readiness_checkpoints
        (business_process_id, title, checkpoint_question, remediation_hint, product_scope, area, display_order)
      VALUES
        (${drc.businessProcessId}, ${drc.title}, ${drc.checkpointQuestion},
         ${drc.remediationHint}, ${drc.productScope}, ${drc.area}, ${drc.displayOrder})
      RETURNING id, title, checkpoint_question, remediation_hint, display_order
    `);

    const row = rows[0] as Record<string, unknown>;
    const drcId = row.id as string;

    if (drc.checkpointQuestion) {
      await db.execute(sql`
        INSERT INTO content_reviews (entity_type, entity_id, field_name, state)
        VALUES ('delivery_readiness_checkpoint', ${drcId}, 'checkpoint_question', 'unreviewed')
        ON CONFLICT DO NOTHING
      `);
    }
    if (drc.remediationHint) {
      await db.execute(sql`
        INSERT INTO content_reviews (entity_type, entity_id, field_name, state)
        VALUES ('delivery_readiness_checkpoint', ${drcId}, 'remediation_hint', 'unreviewed')
        ON CONFLICT DO NOTHING
      `);
    }

    results.push({
      id: drcId,
      title: row.title as string,
      checkpoint_question: (row.checkpoint_question as string) ?? null,
      remediation_hint: (row.remediation_hint as string) ?? null,
      display_order: Number(row.display_order),
    });
  }

  return results;
}
