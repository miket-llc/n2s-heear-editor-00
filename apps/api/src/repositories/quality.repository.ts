import { sql } from "drizzle-orm";
import { db } from "../db.js";

// --- Coverage ---

export interface BcCoverage {
  id: string;
  external_id: string | null;
  title: string;
  completeness_pct: number;
  confirmed_count: number;
  total_count: number;
  flag_count: number;
}

export interface VsCoverage {
  id: string;
  external_id: string | null;
  title: string;
  completeness_pct: number;
  business_capabilities: BcCoverage[];
}

export async function getCoverageMap(): Promise<VsCoverage[]> {
  const rows = await db.execute(sql`
    WITH entity_ids AS (
      SELECT
        vs.id AS vs_id, vs.external_id AS vs_external_id, vs.title AS vs_title,
        vs.display_order AS vs_order,
        bc.id AS bc_id, bc.external_id AS bc_external_id, bc.title AS bc_title,
        bc.display_order AS bc_order,
        e.entity_id
      FROM value_streams vs
      JOIN business_capabilities bc ON bc.value_stream_id = vs.id AND bc.deleted_at IS NULL
      LEFT JOIN operational_capabilities oc
        ON oc.business_capability_id = bc.id AND oc.deleted_at IS NULL
      LEFT JOIN LATERAL (
        SELECT bp.id AS entity_id FROM business_processes bp
        WHERE bp.operational_capability_id = oc.id AND bp.deleted_at IS NULL
        UNION ALL
        SELECT ci.id FROM configuration_items ci
        JOIN business_processes bp2 ON bp2.id = ci.business_process_id
        WHERE bp2.operational_capability_id = oc.id AND ci.deleted_at IS NULL AND bp2.deleted_at IS NULL
        UNION ALL
        SELECT drc.id FROM delivery_readiness_checkpoints drc
        JOIN business_processes bp3 ON bp3.id = drc.business_process_id
        WHERE bp3.operational_capability_id = oc.id AND drc.deleted_at IS NULL AND bp3.deleted_at IS NULL
      ) e ON true
      WHERE vs.deleted_at IS NULL
    )
    SELECT
      ei.vs_id, ei.vs_external_id, ei.vs_title, ei.vs_order,
      ei.bc_id, ei.bc_external_id, ei.bc_title, ei.bc_order,
      COUNT(DISTINCT cr.id) FILTER (WHERE cr.state = 'confirmed')::int AS confirmed_count,
      COUNT(DISTINCT cr.id)::int AS total_count,
      COUNT(DISTINCT cr.id) FILTER (WHERE cr.state = 'flagged')::int AS flag_count
    FROM entity_ids ei
    LEFT JOIN content_reviews cr ON cr.entity_id = ei.entity_id
    GROUP BY ei.vs_id, ei.vs_external_id, ei.vs_title, ei.vs_order,
             ei.bc_id, ei.bc_external_id, ei.bc_title, ei.bc_order
    ORDER BY ei.vs_order, ei.vs_title, ei.bc_order, ei.bc_title
  `);

  const vsMap = new Map<string, VsCoverage>();

  for (const r of rows) {
    const vsId = r.vs_id as string;
    const confirmed = r.confirmed_count as number;
    const total = r.total_count as number;
    const flagged = r.flag_count as number;

    if (!vsMap.has(vsId)) {
      vsMap.set(vsId, {
        id: vsId,
        external_id: r.vs_external_id as string | null,
        title: r.vs_title as string,
        completeness_pct: 0,
        business_capabilities: [],
      });
    }

    const vs = vsMap.get(vsId)!;
    vs.business_capabilities.push({
      id: r.bc_id as string,
      external_id: r.bc_external_id as string | null,
      title: r.bc_title as string,
      completeness_pct: total > 0 ? Math.round((confirmed / total) * 100) : 0,
      confirmed_count: confirmed,
      total_count: total,
      flag_count: flagged,
    });
  }

  // Compute VS-level completeness
  for (const vs of vsMap.values()) {
    const totalConfirmed = vs.business_capabilities.reduce((s, bc) => s + bc.confirmed_count, 0);
    const totalCount = vs.business_capabilities.reduce((s, bc) => s + bc.total_count, 0);
    vs.completeness_pct = totalCount > 0 ? Math.round((totalConfirmed / totalCount) * 100) : 0;
  }

  return Array.from(vsMap.values());
}

// --- Flags ---

export interface FlagEntry {
  entity_type: string;
  entity_id: string;
  field_name: string;
  flag_note: string | null;
  reviewed_at: string;
  reviewer: { id: string; name: string };
  location: {
    oc_id: string;
    oc_title: string;
    oc_external_id: string | null;
    bc_title: string;
    vs_title: string;
    bp_title: string | null;
  };
}

export async function getFlaggedReviews(filters: {
  vsId?: string;
  reviewerId?: string;
}): Promise<{ total: number; flags: FlagEntry[] }> {
  const rows = await db.execute(sql`
    SELECT
      cr.entity_type, cr.entity_id, cr.field_name, cr.flag_note,
      cr.updated_at AS reviewed_at,
      u.id AS reviewer_id, u.display_name AS reviewer_name,
      oc.id AS oc_id, oc.title AS oc_title, oc.external_id AS oc_external_id,
      bc.title AS bc_title,
      vs.title AS vs_title, vs.id AS vs_id,
      bp.title AS bp_title
    FROM content_reviews cr
    LEFT JOIN users u ON u.id = cr.reviewer_id
    -- Join to find the OC for any entity
    LEFT JOIN business_processes bp ON (
      (cr.entity_type = 'business_process' AND bp.id = cr.entity_id)
      OR (cr.entity_type IN ('configuration_item', 'delivery_readiness_checkpoint', 'screen_object', 'integration_point')
          AND bp.id = (
            CASE cr.entity_type
              WHEN 'configuration_item' THEN (SELECT ci.business_process_id FROM configuration_items ci WHERE ci.id = cr.entity_id)
              WHEN 'delivery_readiness_checkpoint' THEN (SELECT drc.business_process_id FROM delivery_readiness_checkpoints drc WHERE drc.id = cr.entity_id)
              WHEN 'screen_object' THEN (SELECT so.business_process_id FROM screens_objects so WHERE so.id = cr.entity_id)
              WHEN 'integration_point' THEN (SELECT ip.business_process_id FROM integration_points ip WHERE ip.id = cr.entity_id)
            END
          ))
    )
    LEFT JOIN operational_capabilities oc ON oc.id = COALESCE(
      bp.operational_capability_id,
      CASE WHEN cr.entity_type = 'operational_capability' THEN cr.entity_id END
    )
    LEFT JOIN business_capabilities bc ON bc.id = oc.business_capability_id
    LEFT JOIN value_streams vs ON vs.id = bc.value_stream_id
    WHERE cr.state = 'flagged'
      AND (${filters.vsId ?? null}::uuid IS NULL OR vs.id = ${filters.vsId ?? null}::uuid)
      AND (${filters.reviewerId ?? null}::uuid IS NULL OR cr.reviewer_id = ${filters.reviewerId ?? null}::uuid)
    ORDER BY vs.display_order, bc.display_order, oc.display_order,
             bp.display_order NULLS FIRST, cr.field_name
  `);

  const flags: FlagEntry[] = rows.map((r) => ({
    entity_type: r.entity_type as string,
    entity_id: r.entity_id as string,
    field_name: r.field_name as string,
    flag_note: r.flag_note as string | null,
    reviewed_at: r.reviewed_at as string,
    reviewer: {
      id: (r.reviewer_id as string) ?? "",
      name: (r.reviewer_name as string) ?? "Unknown",
    },
    location: {
      oc_id: (r.oc_id as string) ?? "",
      oc_title: (r.oc_title as string) ?? "",
      oc_external_id: r.oc_external_id as string | null,
      bc_title: (r.bc_title as string) ?? "",
      vs_title: (r.vs_title as string) ?? "",
      bp_title: r.bp_title as string | null,
    },
  }));

  return { total: flags.length, flags };
}

// --- Health ---

export interface HealthSummary {
  ocs_without_bps: number;
  bps_without_cis: number;
  bps_without_drcs: number;
  bps_null_description: number;
  bps_null_notes: number;
  ocs_null_lineage: number;
  total_ocs: number;
  total_bps: number;
}

export interface OcHealth {
  id: string;
  external_id: string | null;
  title: string;
  bp_count: number;
  avg_ci_per_bp: number;
  avg_drc_per_bp: number;
  has_lineage: boolean;
  completeness_pct: number;
  flag_count: number;
}

export async function getHealthData(): Promise<{
  summary: HealthSummary;
  ocs: OcHealth[];
}> {
  const [summaryRows, ocRows] = await Promise.all([
    db.execute(sql`
      SELECT
        (SELECT COUNT(*)::int FROM operational_capabilities oc
         WHERE oc.deleted_at IS NULL
           AND NOT EXISTS (
             SELECT 1 FROM business_processes bp
             WHERE bp.operational_capability_id = oc.id AND bp.deleted_at IS NULL
           )
        ) AS ocs_without_bps,
        (SELECT COUNT(*)::int FROM business_processes bp
         WHERE bp.deleted_at IS NULL
           AND NOT EXISTS (
             SELECT 1 FROM configuration_items ci
             WHERE ci.business_process_id = bp.id AND ci.deleted_at IS NULL
           )
        ) AS bps_without_cis,
        (SELECT COUNT(*)::int FROM business_processes bp
         WHERE bp.deleted_at IS NULL
           AND NOT EXISTS (
             SELECT 1 FROM delivery_readiness_checkpoints drc
             WHERE drc.business_process_id = bp.id AND drc.deleted_at IS NULL
           )
        ) AS bps_without_drcs,
        (SELECT COUNT(*)::int FROM business_processes
         WHERE deleted_at IS NULL AND description IS NULL
        ) AS bps_null_description,
        (SELECT COUNT(*)::int FROM business_processes
         WHERE deleted_at IS NULL AND notes IS NULL
        ) AS bps_null_notes,
        (SELECT COUNT(*)::int FROM operational_capabilities
         WHERE deleted_at IS NULL AND heear_v2_name IS NULL
        ) AS ocs_null_lineage,
        (SELECT COUNT(*)::int FROM operational_capabilities
         WHERE deleted_at IS NULL
        ) AS total_ocs,
        (SELECT COUNT(*)::int FROM business_processes
         WHERE deleted_at IS NULL
        ) AS total_bps
    `),
    db.execute(sql`
      SELECT
        oc.id, oc.external_id, oc.title,
        COALESCE(bp_stats.bp_count, 0)::int AS bp_count,
        COALESCE(bp_stats.avg_ci, 0)::float AS avg_ci_per_bp,
        COALESCE(bp_stats.avg_drc, 0)::float AS avg_drc_per_bp,
        (oc.heear_v2_name IS NOT NULL) AS has_lineage,
        COALESCE(review_stats.confirmed, 0)::int AS confirmed_count,
        COALESCE(review_stats.total, 0)::int AS total_reviews,
        COALESCE(review_stats.flagged, 0)::int AS flag_count
      FROM operational_capabilities oc
      LEFT JOIN LATERAL (
        SELECT
          COUNT(*)::int AS bp_count,
          AVG(ci_cnt.cnt)::float AS avg_ci,
          AVG(drc_cnt.cnt)::float AS avg_drc
        FROM business_processes bp
        LEFT JOIN LATERAL (
          SELECT COUNT(*)::int AS cnt FROM configuration_items ci
          WHERE ci.business_process_id = bp.id AND ci.deleted_at IS NULL
        ) ci_cnt ON true
        LEFT JOIN LATERAL (
          SELECT COUNT(*)::int AS cnt FROM delivery_readiness_checkpoints drc
          WHERE drc.business_process_id = bp.id AND drc.deleted_at IS NULL
        ) drc_cnt ON true
        WHERE bp.operational_capability_id = oc.id AND bp.deleted_at IS NULL
      ) bp_stats ON true
      LEFT JOIN LATERAL (
        SELECT
          COUNT(*) FILTER (WHERE cr.state = 'confirmed')::int AS confirmed,
          COUNT(*) FILTER (WHERE cr.state = 'flagged')::int AS flagged,
          COUNT(*)::int AS total
        FROM content_reviews cr
        WHERE cr.entity_id IN (
          SELECT bp.id FROM business_processes bp
          WHERE bp.operational_capability_id = oc.id AND bp.deleted_at IS NULL
          UNION ALL
          SELECT ci.id FROM configuration_items ci
          JOIN business_processes bp ON bp.id = ci.business_process_id
          WHERE bp.operational_capability_id = oc.id AND ci.deleted_at IS NULL AND bp.deleted_at IS NULL
          UNION ALL
          SELECT drc.id FROM delivery_readiness_checkpoints drc
          JOIN business_processes bp ON bp.id = drc.business_process_id
          WHERE bp.operational_capability_id = oc.id AND drc.deleted_at IS NULL AND bp.deleted_at IS NULL
        )
      ) review_stats ON true
      WHERE oc.deleted_at IS NULL
      ORDER BY oc.display_order, oc.title
    `),
  ]);

  const s = summaryRows[0] ?? {};
  const summary: HealthSummary = {
    ocs_without_bps: (s.ocs_without_bps as number) ?? 0,
    bps_without_cis: (s.bps_without_cis as number) ?? 0,
    bps_without_drcs: (s.bps_without_drcs as number) ?? 0,
    bps_null_description: (s.bps_null_description as number) ?? 0,
    bps_null_notes: (s.bps_null_notes as number) ?? 0,
    ocs_null_lineage: (s.ocs_null_lineage as number) ?? 0,
    total_ocs: (s.total_ocs as number) ?? 0,
    total_bps: (s.total_bps as number) ?? 0,
  };

  const ocs: OcHealth[] = ocRows.map((r) => {
    const confirmed = r.confirmed_count as number;
    const total = r.total_reviews as number;
    return {
      id: r.id as string,
      external_id: r.external_id as string | null,
      title: r.title as string,
      bp_count: r.bp_count as number,
      avg_ci_per_bp: Math.round((r.avg_ci_per_bp as number) * 10) / 10,
      avg_drc_per_bp: Math.round((r.avg_drc_per_bp as number) * 10) / 10,
      has_lineage: r.has_lineage as boolean,
      completeness_pct: total > 0 ? Math.round((confirmed / total) * 100) : 0,
      flag_count: r.flag_count as number,
    };
  });

  return { summary, ocs };
}
