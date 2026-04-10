import { sql } from "drizzle-orm";
import { db } from "../db.js";

// ─── Health Pulse ────────────────────────────────────────────────────────────

export interface HealthPulse {
  health_pct: number;
  total_entities: number;
  blessed_ocs: number;
  total_ocs: number;
  orphan_count: number;
  gap_count: number;
  conflict_count: number;
  review_confirmed: number;
  review_total: number;
  sparkline: { date: string; health_pct: number }[];
  delta: {
    entities: number;
    blessed: number;
    orphans: number;
    gaps: number;
  };
}

export async function getHealthPulse(): Promise<HealthPulse> {
  const [metricsRows, orphanRows, gapRows, reviewRows, snapshotRows, entityCountRows] =
    await Promise.all([
      // OC-level metrics
      db.execute(sql`
        SELECT
          COUNT(*)::int AS total_ocs,
          COUNT(*) FILTER (WHERE sme_review_status = 'approved')::int AS blessed_ocs,
          COUNT(*) FILTER (WHERE heear_v2_name IS NULL)::int AS ocs_null_lineage
        FROM operational_capabilities WHERE deleted_at IS NULL
      `),
      // Unresolved orphans
      db.execute(sql`
        SELECT COUNT(*)::int AS orphan_count
        FROM import_orphans WHERE resolution IS NULL
      `),
      // Gaps: BPs missing descriptions + OCs missing descriptions + BPs without CIs + BPs without DRCs
      db.execute(sql`
        SELECT
          (SELECT COUNT(*)::int FROM business_processes WHERE description IS NULL AND deleted_at IS NULL) +
          (SELECT COUNT(*)::int FROM operational_capabilities WHERE description IS NULL AND deleted_at IS NULL) +
          (SELECT COUNT(*)::int FROM business_processes bp WHERE deleted_at IS NULL
           AND NOT EXISTS (SELECT 1 FROM configuration_items ci WHERE ci.business_process_id = bp.id AND ci.deleted_at IS NULL)) +
          (SELECT COUNT(*)::int FROM business_processes bp WHERE deleted_at IS NULL
           AND NOT EXISTS (SELECT 1 FROM delivery_readiness_checkpoints drc WHERE drc.business_process_id = bp.id AND drc.deleted_at IS NULL))
          AS gap_count
      `),
      // Review states
      db.execute(sql`
        SELECT
          COUNT(*)::int AS review_total,
          COUNT(*) FILTER (WHERE state = 'confirmed')::int AS review_confirmed
        FROM content_reviews
      `),
      // Last 30 days of snapshots for sparkline
      db.execute(sql`
        SELECT snapshot_date::text AS date, health_pct
        FROM health_snapshots
        WHERE snapshot_date >= CURRENT_DATE - INTERVAL '30 days'
        ORDER BY snapshot_date ASC
      `),
      // Total entity count across all tables
      db.execute(sql`
        SELECT (
          (SELECT COUNT(*)::int FROM value_streams WHERE deleted_at IS NULL) +
          (SELECT COUNT(*)::int FROM business_capabilities WHERE deleted_at IS NULL) +
          (SELECT COUNT(*)::int FROM operational_capabilities WHERE deleted_at IS NULL) +
          (SELECT COUNT(*)::int FROM business_processes WHERE deleted_at IS NULL) +
          (SELECT COUNT(*)::int FROM configuration_items WHERE deleted_at IS NULL) +
          (SELECT COUNT(*)::int FROM delivery_readiness_checkpoints WHERE deleted_at IS NULL) +
          (SELECT COUNT(*)::int FROM screens_objects WHERE deleted_at IS NULL) +
          (SELECT COUNT(*)::int FROM integration_points WHERE deleted_at IS NULL)
        ) AS total_entities
      `),
    ]);

  const metrics = metricsRows[0] ?? { total_ocs: 0, blessed_ocs: 0, ocs_null_lineage: 0 };
  const totalOcs = metrics.total_ocs as number;
  const blessedOcs = metrics.blessed_ocs as number;
  const ocsNullLineage = metrics.ocs_null_lineage as number;
  const orphanCount = (orphanRows[0]?.orphan_count as number) ?? 0;
  const gapCount = (gapRows[0]?.gap_count as number) ?? 0;
  const reviewTotal = (reviewRows[0]?.review_total as number) ?? 0;
  const reviewConfirmed = (reviewRows[0]?.review_confirmed as number) ?? 0;
  const totalEntities = (entityCountRows[0]?.total_entities as number) ?? 0;

  // Compute composite health percentage (equal-weighted dimensions)
  const dimensions = [
    totalOcs > 0 ? ((totalOcs - ocsNullLineage) / totalOcs) * 100 : 0,          // lineage coverage
    reviewTotal > 0 ? (reviewConfirmed / reviewTotal) * 100 : 0,                 // review completion
    totalOcs > 0 ? (blessedOcs / totalOcs) * 100 : 0,                           // blessed ratio
    orphanCount === 0 ? 100 : Math.max(0, 100 - orphanCount * 2),               // orphan resolution
    gapCount === 0 ? 100 : Math.max(0, 100 - gapCount * 0.5),                   // gap coverage
  ];
  const healthPct = Math.round(dimensions.reduce((a, b) => a + b, 0) / dimensions.length);

  const sparkline = snapshotRows.map((r) => ({
    date: r.date as string,
    health_pct: r.health_pct as number,
  }));

  // Compute delta from week-ago snapshot
  const weekAgoSnapshot = snapshotRows.find((r) => {
    const d = new Date(r.date as string);
    const weekAgo = new Date();
    weekAgo.setDate(weekAgo.getDate() - 7);
    return d.toDateString() === weekAgo.toDateString();
  });

  const delta = {
    entities: weekAgoSnapshot
      ? totalEntities - ((weekAgoSnapshot.total_entities as number | undefined) ?? totalEntities)
      : 0,
    blessed: weekAgoSnapshot
      ? blessedOcs - ((weekAgoSnapshot.blessed_ocs as number | undefined) ?? blessedOcs)
      : 0,
    orphans: weekAgoSnapshot
      ? orphanCount - ((weekAgoSnapshot.orphan_count as number | undefined) ?? orphanCount)
      : 0,
    gaps: weekAgoSnapshot
      ? gapCount - ((weekAgoSnapshot.gap_count as number | undefined) ?? gapCount)
      : 0,
  };

  return {
    health_pct: healthPct,
    total_entities: totalEntities,
    blessed_ocs: blessedOcs,
    total_ocs: totalOcs,
    orphan_count: orphanCount,
    gap_count: gapCount,
    conflict_count: 0, // computed separately
    review_confirmed: reviewConfirmed,
    review_total: reviewTotal,
    sparkline,
    delta,
  };
}

/** Save today's health snapshot (idempotent — upserts on snapshot_date). */
export async function saveHealthSnapshot(pulse: HealthPulse): Promise<void> {
  await db.execute(sql`
    INSERT INTO health_snapshots (snapshot_date, health_pct, total_entities, blessed_ocs, orphan_count, gap_count, conflict_count, review_confirmed, review_total)
    VALUES (CURRENT_DATE, ${pulse.health_pct}, ${pulse.total_entities}, ${pulse.blessed_ocs}, ${pulse.orphan_count}, ${pulse.gap_count}, ${pulse.conflict_count}, ${pulse.review_confirmed}, ${pulse.review_total})
    ON CONFLICT (snapshot_date) DO UPDATE SET
      health_pct = EXCLUDED.health_pct,
      total_entities = EXCLUDED.total_entities,
      blessed_ocs = EXCLUDED.blessed_ocs,
      orphan_count = EXCLUDED.orphan_count,
      gap_count = EXCLUDED.gap_count,
      conflict_count = EXCLUDED.conflict_count,
      review_confirmed = EXCLUDED.review_confirmed,
      review_total = EXCLUDED.review_total
  `);
}

// ─── Orphan Clusters ─────────────────────────────────────────────────────────

export interface OrphanCluster {
  source_slug: string;
  entity_type: string;
  entity_count: number;
  sample_entities: { external_id: string | null; data: Record<string, unknown> | null }[];
  candidate_oc_id: string | null;
  candidate_match_score: number;
  candidate_match_label: string | null;
  candidate_oc_external_id: string | null;
}

export async function getOrphanClusters(): Promise<OrphanCluster[]> {
  // First compute/update fuzzy matches for any unmatched orphans
  await computeFuzzyMatches();

  const rows = await db.execute(sql`
    SELECT
      io.source_slug,
      io.entity_type,
      COUNT(*)::int AS entity_count,
      io.candidate_oc_id,
      COALESCE(MAX(io.candidate_match_score), 0) AS candidate_match_score,
      MAX(io.candidate_match_label) AS candidate_match_label,
      oc.external_id AS candidate_oc_external_id,
      jsonb_agg(
        jsonb_build_object('external_id', io.entity_external_id, 'data', io.entity_data)
        ORDER BY io.entity_external_id
      ) FILTER (WHERE io.entity_external_id IS NOT NULL) AS sample_entities_json
    FROM import_orphans io
    LEFT JOIN operational_capabilities oc ON oc.id = io.candidate_oc_id AND oc.deleted_at IS NULL
    WHERE io.resolution IS NULL
    GROUP BY io.source_slug, io.entity_type, io.candidate_oc_id, oc.external_id
    ORDER BY COUNT(*) DESC, io.source_slug
  `);

  return rows.map((r) => {
    const allSamples = (r.sample_entities_json as Array<{ external_id: string | null; data: Record<string, unknown> | null }>) ?? [];
    return {
      source_slug: r.source_slug as string,
      entity_type: r.entity_type as string,
      entity_count: r.entity_count as number,
      sample_entities: allSamples.slice(0, 5), // limit to 5 samples for display
      candidate_oc_id: r.candidate_oc_id as string | null,
      candidate_match_score: r.candidate_match_score as number,
      candidate_match_label: r.candidate_match_label as string | null,
      candidate_oc_external_id: r.candidate_oc_external_id as string | null,
    };
  });
}

/** Use pg_trgm to find best OC match for each unmatched orphan cluster. */
async function computeFuzzyMatches(): Promise<void> {
  // For each distinct source_slug without a candidate, find the best OC match
  await db.execute(sql`
    WITH unmatched_slugs AS (
      SELECT DISTINCT source_slug
      FROM import_orphans
      WHERE resolution IS NULL AND candidate_oc_id IS NULL
    ),
    slug_matches AS (
      SELECT
        us.source_slug,
        oc.id AS oc_id,
        oc.title AS oc_title,
        GREATEST(
          similarity(
            LOWER(REPLACE(REPLACE(us.source_slug, '-', ' '), '_', ' ')),
            LOWER(oc.title)
          ),
          similarity(
            LOWER(REPLACE(REPLACE(us.source_slug, '-', ' '), '_', ' ')),
            LOWER(COALESCE(oc.external_id, ''))
          )
        ) AS score,
        ROW_NUMBER() OVER (PARTITION BY us.source_slug ORDER BY GREATEST(
          similarity(
            LOWER(REPLACE(REPLACE(us.source_slug, '-', ' '), '_', ' ')),
            LOWER(oc.title)
          ),
          similarity(
            LOWER(REPLACE(REPLACE(us.source_slug, '-', ' '), '_', ' ')),
            LOWER(COALESCE(oc.external_id, ''))
          )
        ) DESC) AS rn
      FROM unmatched_slugs us
      CROSS JOIN operational_capabilities oc
      WHERE oc.deleted_at IS NULL
    )
    UPDATE import_orphans io
    SET
      candidate_oc_id = sm.oc_id,
      candidate_match_score = sm.score,
      candidate_match_label = sm.oc_title,
      updated_at = now()
    FROM slug_matches sm
    WHERE sm.source_slug = io.source_slug
      AND sm.rn = 1
      AND io.resolution IS NULL
      AND io.candidate_oc_id IS NULL
  `);
}

export async function resolveOrphanCluster(params: {
  slug: string;
  resolution: "matched" | "new_oc" | "deprecated" | "split" | "manual";
  targetOcId: string | null;
  userId: string;
}): Promise<number> {
  const rows = await db.execute(sql`
    UPDATE import_orphans
    SET
      resolution = ${params.resolution},
      resolved_to_id = ${params.targetOcId}::uuid,
      resolved_by = ${params.userId}::uuid,
      resolved_at = now(),
      updated_at = now()
    WHERE source_slug = ${params.slug} AND resolution IS NULL
    RETURNING id
  `);
  return rows.length;
}

export async function resolveAllConfident(params: {
  minConfidence: number;
  userId: string;
}): Promise<{ resolved_count: number; slugs: string[] }> {
  const rows = await db.execute(sql`
    UPDATE import_orphans
    SET
      resolution = 'matched',
      resolved_to_id = candidate_oc_id,
      resolved_by = ${params.userId}::uuid,
      resolved_at = now(),
      updated_at = now()
    WHERE resolution IS NULL
      AND candidate_oc_id IS NOT NULL
      AND candidate_match_score >= ${params.minConfidence}
    RETURNING source_slug
  `);
  const slugs = [...new Set(rows.map((r) => r.source_slug as string))];
  return { resolved_count: rows.length, slugs };
}

export async function undoResolution(params: {
  slug: string;
}): Promise<number> {
  const rows = await db.execute(sql`
    UPDATE import_orphans
    SET
      resolution = NULL,
      resolved_to_id = NULL,
      resolved_by = NULL,
      resolved_at = NULL,
      updated_at = now()
    WHERE source_slug = ${params.slug} AND resolution IS NOT NULL
    RETURNING id
  `);
  return rows.length;
}

// ─── Gap Heatmap ─────────────────────────────────────────────────────────────

export interface GapCell {
  vs_id: string;
  vs_title: string;
  gap_type: string;
  count: number;
  entity_ids: string[];
}

export interface GapMatrix {
  value_streams: { id: string; title: string }[];
  gap_types: string[];
  cells: GapCell[];
}

export async function getGapMatrix(): Promise<GapMatrix> {
  const [vsRows, noDescOc, noDescBp, noCiBp, noDrcBp, noDiagram, draftOcs] = await Promise.all([
    db.execute(sql`
      SELECT id, title FROM value_streams WHERE deleted_at IS NULL ORDER BY display_order, title
    `),
    // OCs with no description
    db.execute(sql`
      SELECT oc.id AS entity_id, vs.id AS vs_id, vs.title AS vs_title
      FROM operational_capabilities oc
      JOIN business_capabilities bc ON bc.id = oc.business_capability_id
      JOIN value_streams vs ON vs.id = bc.value_stream_id
      WHERE oc.deleted_at IS NULL AND (oc.description IS NULL OR oc.description = '')
    `),
    // BPs with no description
    db.execute(sql`
      SELECT bp.id AS entity_id, vs.id AS vs_id, vs.title AS vs_title
      FROM business_processes bp
      JOIN operational_capabilities oc ON oc.id = bp.operational_capability_id
      JOIN business_capabilities bc ON bc.id = oc.business_capability_id
      JOIN value_streams vs ON vs.id = bc.value_stream_id
      WHERE bp.deleted_at IS NULL AND (bp.description IS NULL OR bp.description = '')
    `),
    // BPs with no CIs
    db.execute(sql`
      SELECT bp.id AS entity_id, vs.id AS vs_id, vs.title AS vs_title
      FROM business_processes bp
      JOIN operational_capabilities oc ON oc.id = bp.operational_capability_id
      JOIN business_capabilities bc ON bc.id = oc.business_capability_id
      JOIN value_streams vs ON vs.id = bc.value_stream_id
      WHERE bp.deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM configuration_items ci WHERE ci.business_process_id = bp.id AND ci.deleted_at IS NULL)
    `),
    // BPs with no DRCs
    db.execute(sql`
      SELECT bp.id AS entity_id, vs.id AS vs_id, vs.title AS vs_title
      FROM business_processes bp
      JOIN operational_capabilities oc ON oc.id = bp.operational_capability_id
      JOIN business_capabilities bc ON bc.id = oc.business_capability_id
      JOIN value_streams vs ON vs.id = bc.value_stream_id
      WHERE bp.deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM delivery_readiness_checkpoints drc WHERE drc.business_process_id = bp.id AND drc.deleted_at IS NULL)
    `),
    // OCs with no diagrams
    db.execute(sql`
      SELECT oc.id AS entity_id, vs.id AS vs_id, vs.title AS vs_title
      FROM operational_capabilities oc
      JOIN business_capabilities bc ON bc.id = oc.business_capability_id
      JOIN value_streams vs ON vs.id = bc.value_stream_id
      WHERE oc.deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM node_diagrams nd WHERE nd.entity_type = 'operational_capability' AND nd.entity_id = oc.id AND nd.deleted_at IS NULL)
    `),
    // OCs still in draft (no review activity)
    db.execute(sql`
      SELECT oc.id AS entity_id, vs.id AS vs_id, vs.title AS vs_title
      FROM operational_capabilities oc
      JOIN business_capabilities bc ON bc.id = oc.business_capability_id
      JOIN value_streams vs ON vs.id = bc.value_stream_id
      WHERE oc.deleted_at IS NULL
        AND oc.sme_review_status IN ('pending', 'rejected')
        AND NOT EXISTS (
          SELECT 1 FROM content_reviews cr
          WHERE cr.entity_id IN (
            SELECT bp.id FROM business_processes bp WHERE bp.operational_capability_id = oc.id AND bp.deleted_at IS NULL
          )
          AND cr.state != 'unreviewed'
        )
    `),
  ]);

  const valueStreams = vsRows.map((r) => ({
    id: r.id as string,
    title: r.title as string,
  }));

  const gapTypes = [
    "no_description_oc",
    "no_description_bp",
    "no_cis",
    "no_drcs",
    "no_diagrams",
    "still_draft",
  ];

  const gapLabels: Record<string, string> = {
    no_description_oc: "No OC Description",
    no_description_bp: "No BP Description",
    no_cis: "No CIs",
    no_drcs: "No DRCs",
    no_diagrams: "No Diagrams",
    still_draft: "Still Draft",
  };

  const gapData: [string, Array<Record<string, unknown>>][] = [
    ["no_description_oc", noDescOc as Array<Record<string, unknown>>],
    ["no_description_bp", noDescBp as Array<Record<string, unknown>>],
    ["no_cis", noCiBp as Array<Record<string, unknown>>],
    ["no_drcs", noDrcBp as Array<Record<string, unknown>>],
    ["no_diagrams", noDiagram as Array<Record<string, unknown>>],
    ["still_draft", draftOcs as Array<Record<string, unknown>>],
  ];

  const cells: GapCell[] = [];
  for (const vs of valueStreams) {
    for (const [gapType, rows] of gapData) {
      const matching = rows.filter((r) => (r.vs_id as string) === vs.id);
      cells.push({
        vs_id: vs.id,
        vs_title: vs.title,
        gap_type: gapType,
        count: matching.length,
        entity_ids: matching.map((r) => r.entity_id as string),
      });
    }
  }

  void gapLabels; // used by frontend, included in gap_types response

  return { value_streams: valueStreams, gap_types: gapTypes, cells };
}

// ─── Import Log ──────────────────────────────────────────────────────────────

export interface ImportLogEntry {
  id: string;
  timestamp: string;
  user_name: string | null;
  source_file: string | null;
  operation: string;
  details: Record<string, unknown> | null;
}

export async function getImportLog(): Promise<ImportLogEntry[]> {
  const rows = await db.execute(sql`
    SELECT
      al.id, al.created_at, al.operation,
      al.new_values,
      u.display_name AS user_name
    FROM audit_log al
    LEFT JOIN users u ON u.id = al.user_id
    WHERE al.entity_type = 'import'
    ORDER BY al.created_at DESC
    LIMIT 50
  `);

  return rows.map((r) => {
    const details = r.new_values as Record<string, unknown> | null;
    return {
      id: r.id as string,
      timestamp: (r.created_at as Date).toISOString(),
      user_name: r.user_name as string | null,
      source_file: (details?.filename as string | undefined) ?? null,
      operation: r.operation as string,
      details,
    };
  });
}

// ─── Seed Orphans ────────────────────────────────────────────────────────────
/** Insert orphan records from parsed data (used during seed). */
export async function insertOrphans(
  orphans: { entity_type: string; external_id: string; reason: string; source_file?: string }[],
): Promise<void> {
  for (const orphan of orphans) {
    // Derive source_slug from external_id: strip type prefix (so-, ip-) and take root slug
    const slug = orphan.external_id
      .replace(/^(so|ip|ci|drc|bp)-/, "")
      .replace(/-\d+$/, "")
      .toLowerCase();

    await db.execute(sql`
      INSERT INTO import_orphans (source_slug, entity_type, entity_external_id, entity_data, source_file)
      VALUES (
        ${slug},
        ${orphan.entity_type},
        ${orphan.external_id},
        ${JSON.stringify({ reason: orphan.reason })}::jsonb,
        ${orphan.source_file ?? "seed"}
      )
      ON CONFLICT DO NOTHING
    `);
  }
}
