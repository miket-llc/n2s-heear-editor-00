import { sql } from "drizzle-orm";
import { db } from "../db.js";

export type ReadinessState = "draft" | "in_review" | "reviewed" | "blessed";

export interface TreeNode {
  id: string;
  external_id: string | null;
  type: string;
  title: string;
  display_order: number;
  parent_id: string | null;
  child_count: number;
  group_label?: string | null;
  children?: TreeNode[];
  ci_count?: number;
  drc_count?: number;
  story_count?: number;
  readiness_state?: ReadinessState;
}

export async function getHierarchyTree(opts: {
  parentId?: string;
  parentType?: string;
  search?: string;
}): Promise<TreeNode[]> {
  if (opts.search) {
    return searchTree(opts.search);
  }

  if (opts.parentId && opts.parentType) {
    return getChildren(opts.parentId, opts.parentType);
  }

  // Default: return top-level value streams
  const rows = await db.execute(sql`
    SELECT
      vs.id, vs.external_id, vs.title, vs.display_order,
      (SELECT COUNT(*)::int FROM business_capabilities bc
       WHERE bc.value_stream_id = vs.id AND bc.deleted_at IS NULL) AS child_count
    FROM value_streams vs
    WHERE vs.deleted_at IS NULL
    ORDER BY vs.display_order, vs.title
  `);

  return rows.map((r) => ({
    id: r.id as string,
    external_id: r.external_id as string | null,
    type: "value_stream" as const,
    title: r.title as string,
    display_order: r.display_order as number,
    parent_id: null,
    child_count: r.child_count as number,
  }));
}

async function getChildren(
  parentId: string,
  parentType: string,
): Promise<TreeNode[]> {
  switch (parentType) {
    case "vs":
    case "value_stream": {
      const rows = await db.execute(sql`
        SELECT
          bc.id, bc.external_id, bc.title, bc.display_order, bc.value_stream_id,
          (SELECT COUNT(*)::int FROM operational_capabilities oc
           WHERE oc.business_capability_id = bc.id AND oc.deleted_at IS NULL) AS child_count
        FROM business_capabilities bc
        WHERE bc.value_stream_id = ${parentId} AND bc.deleted_at IS NULL
        ORDER BY bc.display_order, bc.title
      `);
      return rows.map((r) => ({
        id: r.id as string,
        external_id: r.external_id as string | null,
        type: "business_capability",
        title: r.title as string,
        display_order: r.display_order as number,
        parent_id: r.value_stream_id as string,
        child_count: r.child_count as number,
      }));
    }
    case "bc":
    case "business_capability": {
      const rows = await db.execute(sql`
        SELECT
          oc.id, oc.external_id, oc.title, oc.display_order, oc.business_capability_id,
          (SELECT COUNT(*)::int FROM business_processes bp
           WHERE bp.operational_capability_id = oc.id AND bp.deleted_at IS NULL) AS child_count
        FROM operational_capabilities oc
        WHERE oc.business_capability_id = ${parentId}
          AND oc.parent_oc_id IS NULL
          AND oc.deleted_at IS NULL
        ORDER BY oc.display_order, oc.title
      `);
      return rows.map((r) => ({
        id: r.id as string,
        external_id: r.external_id as string | null,
        type: "operational_capability",
        title: r.title as string,
        display_order: r.display_order as number,
        parent_id: r.business_capability_id as string,
        child_count: r.child_count as number,
      }));
    }
    case "oc":
    case "operational_capability": {
      const rows = await db.execute(sql`
        SELECT
          bp.id, bp.external_id, bp.title, bp.display_order,
          bp.operational_capability_id, bp.group_label
        FROM business_processes bp
        WHERE bp.operational_capability_id = ${parentId} AND bp.deleted_at IS NULL
        ORDER BY bp.display_order, bp.title
      `);
      return rows.map((r) => ({
        id: r.id as string,
        external_id: r.external_id as string | null,
        type: "business_process",
        title: r.title as string,
        display_order: r.display_order as number,
        parent_id: r.operational_capability_id as string,
        child_count: 0,
        group_label: r.group_label as string | null,
      }));
    }
    default:
      return [];
  }
}

async function searchTree(search: string): Promise<TreeNode[]> {
  const pattern = `%${search}%`;
  const rows = await db.execute(sql`
    SELECT id, external_id, title, display_order,
           'value_stream' AS type, NULL AS parent_id, NULL AS group_label
    FROM value_streams WHERE title ILIKE ${pattern} AND deleted_at IS NULL
    UNION ALL
    SELECT id, external_id, title, display_order,
           'business_capability', value_stream_id, NULL
    FROM business_capabilities WHERE title ILIKE ${pattern} AND deleted_at IS NULL
    UNION ALL
    SELECT id, external_id, title, display_order,
           'operational_capability', business_capability_id, NULL
    FROM operational_capabilities WHERE title ILIKE ${pattern} AND deleted_at IS NULL
    UNION ALL
    SELECT id, external_id, title, display_order,
           'business_process', operational_capability_id, group_label
    FROM business_processes WHERE title ILIKE ${pattern} AND deleted_at IS NULL
    ORDER BY type, display_order, title
    LIMIT 100
  `);

  return rows.map((r) => ({
    id: r.id as string,
    external_id: r.external_id as string | null,
    type: r.type as string,
    title: r.title as string,
    display_order: r.display_order as number,
    parent_id: r.parent_id as string | null,
    child_count: 0,
    group_label: r.group_label as string | null,
  }));
}

async function getOcReadinessMap(): Promise<Map<string, ReadinessState>> {
  const rows = await db.execute(sql`
    SELECT
      oc.id,
      oc.sme_review_status,
      COALESCE(rs.confirmed, 0)::int AS confirmed,
      COALESCE(rs.flagged, 0)::int AS flagged,
      COALESCE(rs.total, 0)::int AS total,
      EXISTS(SELECT 1 FROM review_assignments ra WHERE ra.oc_id = oc.id) AS has_assignment
    FROM operational_capabilities oc
    LEFT JOIN LATERAL (
      SELECT
        COUNT(*) FILTER (WHERE cr.state = 'confirmed') AS confirmed,
        COUNT(*) FILTER (WHERE cr.state = 'flagged') AS flagged,
        COUNT(*) AS total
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
    ) rs ON true
    WHERE oc.deleted_at IS NULL
  `);

  const map = new Map<string, ReadinessState>();
  for (const r of rows) {
    const status = r.sme_review_status as string | null;
    const confirmed = r.confirmed as number;
    const flagged = r.flagged as number;
    const total = r.total as number;
    const hasAssignment = r.has_assignment as boolean;

    let state: ReadinessState;
    if (status === "approved") {
      state = "blessed";
    } else if (total > 0 && confirmed === total && flagged === 0) {
      state = "reviewed";
    } else if (hasAssignment || confirmed > 0 || flagged > 0) {
      state = "in_review";
    } else {
      state = "draft";
    }
    map.set(r.id as string, state);
  }
  return map;
}

export async function getFullTree(): Promise<TreeNode[]> {
  // Load all levels in parallel for the hierarchy navigator (including BPs)
  const [vsRows, bcRows, ocRows, bpRows, readinessMap] = await Promise.all([
    db.execute(sql`
      SELECT id, external_id, title, display_order
      FROM value_streams WHERE deleted_at IS NULL
      ORDER BY display_order, title
    `),
    db.execute(sql`
      SELECT id, external_id, title, display_order, value_stream_id
      FROM business_capabilities WHERE deleted_at IS NULL
      ORDER BY display_order, title
    `),
    db.execute(sql`
      SELECT oc.id, oc.external_id, oc.title, oc.display_order,
             oc.business_capability_id,
             (SELECT COUNT(*)::int FROM business_processes bp
              WHERE bp.operational_capability_id = oc.id AND bp.deleted_at IS NULL) AS child_count
      FROM operational_capabilities oc
      WHERE oc.deleted_at IS NULL
      ORDER BY oc.display_order, oc.title
    `),
    db.execute(sql`
      SELECT bp.id, bp.external_id, bp.title, bp.display_order,
             bp.operational_capability_id, bp.group_label,
             (SELECT COUNT(*)::int FROM configuration_items ci WHERE ci.business_process_id = bp.id AND ci.deleted_at IS NULL) AS ci_count,
             (SELECT COUNT(*)::int FROM delivery_readiness_checkpoints drc WHERE drc.business_process_id = bp.id AND drc.deleted_at IS NULL) AS drc_count,
             (SELECT COUNT(*)::int FROM user_stories us WHERE us.bp_id = bp.id) AS story_count
      FROM business_processes bp
      WHERE bp.deleted_at IS NULL
      ORDER BY bp.display_order, bp.title
    `),
    getOcReadinessMap(),
  ]);

  // Build BP → OC map
  const bpByOc = new Map<string, TreeNode[]>();
  for (const r of bpRows) {
    const ocId = r.operational_capability_id as string;
    const node: TreeNode = {
      id: r.id as string,
      external_id: r.external_id as string | null,
      type: "business_process",
      title: r.title as string,
      display_order: r.display_order as number,
      parent_id: ocId,
      child_count: 0,
      group_label: r.group_label as string | null,
      ci_count: r.ci_count as number,
      drc_count: r.drc_count as number,
      story_count: r.story_count as number,
    };
    const arr = bpByOc.get(ocId);
    if (arr) arr.push(node);
    else bpByOc.set(ocId, [node]);
  }

  // Build OC → BC map (with BP children)
  const ocByBc = new Map<string, TreeNode[]>();
  for (const r of ocRows) {
    const bcId = r.business_capability_id as string;
    const ocId = r.id as string;
    const bpChildren = bpByOc.get(ocId) ?? [];
    const node: TreeNode = {
      id: ocId,
      external_id: r.external_id as string | null,
      type: "operational_capability",
      title: r.title as string,
      display_order: r.display_order as number,
      parent_id: bcId,
      child_count: bpChildren.length,
      children: bpChildren,
      readiness_state: readinessMap.get(ocId) ?? "draft",
    };
    const arr = ocByBc.get(bcId);
    if (arr) arr.push(node);
    else ocByBc.set(bcId, [node]);
  }

  const bcByVs = new Map<string, TreeNode[]>();
  for (const r of bcRows) {
    const vsId = r.value_stream_id as string;
    const node: TreeNode = {
      id: r.id as string,
      external_id: r.external_id as string | null,
      type: "business_capability",
      title: r.title as string,
      display_order: r.display_order as number,
      parent_id: vsId,
      child_count: ocByBc.get(r.id as string)?.length ?? 0,
      children: ocByBc.get(r.id as string) ?? [],
    };
    const arr = bcByVs.get(vsId);
    if (arr) arr.push(node);
    else bcByVs.set(vsId, [node]);
  }

  return vsRows.map((r) => ({
    id: r.id as string,
    external_id: r.external_id as string | null,
    type: "value_stream",
    title: r.title as string,
    display_order: r.display_order as number,
    parent_id: null,
    child_count: bcByVs.get(r.id as string)?.length ?? 0,
    children: bcByVs.get(r.id as string) ?? [],
  }));
}

export async function getNodeById(
  type: string,
  id: string,
): Promise<Record<string, unknown> | null> {
  const table = typeToTable(type);
  if (!table) return null;

  // Use parameterized queries per table to avoid SQL injection.
  // sql.raw is safe here because `table` comes from our own allowlist (typeToTable),
  // but the id parameter is properly parameterized.
  const rows = await db.execute(
    sql`SELECT * FROM ${sql.raw(table)} WHERE id = ${id} AND deleted_at IS NULL LIMIT 1`,
  );
  if (rows.length === 0) return null;
  return rows[0] as Record<string, unknown>;
}

export async function getOcDetail(id: string): Promise<Record<string, unknown> | null> {
  const rows = await db.execute(sql`
    SELECT oc.*,
           bc.title AS bc_title, bc.id AS bc_id,
           vs.title AS vs_title, vs.id AS vs_id
    FROM operational_capabilities oc
    JOIN business_capabilities bc ON bc.id = oc.business_capability_id
    JOIN value_streams vs ON vs.id = bc.value_stream_id
    WHERE oc.id = ${id} AND oc.deleted_at IS NULL
    LIMIT 1
  `);
  if (rows.length === 0) return null;
  return rows[0] as Record<string, unknown>;
}

export async function getOcChildCounts(ocId: string): Promise<{
  business_processes: number;
  configuration_items: number;
  delivery_readiness_checkpoints: number;
  screens_objects: number;
  integration_points: number;
}> {
  const rows = await db.execute(sql`
    SELECT
      (SELECT COUNT(*)::int FROM business_processes WHERE operational_capability_id = ${ocId} AND deleted_at IS NULL) AS business_processes,
      (SELECT COUNT(*)::int FROM configuration_items ci
       JOIN business_processes bp ON bp.id = ci.business_process_id
       WHERE bp.operational_capability_id = ${ocId} AND ci.deleted_at IS NULL AND bp.deleted_at IS NULL) AS configuration_items,
      (SELECT COUNT(*)::int FROM delivery_readiness_checkpoints drc
       JOIN business_processes bp ON bp.id = drc.business_process_id
       WHERE bp.operational_capability_id = ${ocId} AND drc.deleted_at IS NULL AND bp.deleted_at IS NULL) AS delivery_readiness_checkpoints,
      (SELECT COUNT(*)::int FROM screens_objects so
       JOIN business_processes bp ON bp.id = so.business_process_id
       WHERE bp.operational_capability_id = ${ocId} AND so.deleted_at IS NULL AND bp.deleted_at IS NULL) AS screens_objects,
      (SELECT COUNT(*)::int FROM integration_points ip
       JOIN business_processes bp ON bp.id = ip.business_process_id
       WHERE bp.operational_capability_id = ${ocId} AND ip.deleted_at IS NULL AND bp.deleted_at IS NULL) AS integration_points
  `);
  const r = rows[0] ?? {};
  return {
    business_processes: (r.business_processes as number) ?? 0,
    configuration_items: (r.configuration_items as number) ?? 0,
    delivery_readiness_checkpoints: (r.delivery_readiness_checkpoints as number) ?? 0,
    screens_objects: (r.screens_objects as number) ?? 0,
    integration_points: (r.integration_points as number) ?? 0,
  };
}

export async function getBpsByOc(ocId: string) {
  return db.execute(sql`
    SELECT bp.*,
      (SELECT COUNT(*)::int FROM configuration_items ci WHERE ci.business_process_id = bp.id AND ci.deleted_at IS NULL) AS ci_count,
      (SELECT COUNT(*)::int FROM delivery_readiness_checkpoints drc WHERE drc.business_process_id = bp.id AND drc.deleted_at IS NULL) AS drc_count,
      (SELECT COUNT(*)::int FROM screens_objects so WHERE so.business_process_id = bp.id AND so.deleted_at IS NULL) AS so_count,
      (SELECT COUNT(*)::int FROM integration_points ip WHERE ip.business_process_id = bp.id AND ip.deleted_at IS NULL) AS ip_count
    FROM business_processes bp
    WHERE bp.operational_capability_id = ${ocId} AND bp.deleted_at IS NULL
    ORDER BY bp.display_order, bp.title
  `);
}

export async function getCisByOc(ocId: string) {
  return db.execute(sql`
    SELECT ci.*, bp.title AS bp_title,
           ARRAY_AGG(DISTINCT
             CASE
               WHEN pm.id IS NOT NULL THEN CONCAT(pl.label, ' ', pm.label)
               WHEN pp.id IS NOT NULL THEN pp.label
             END
           ) FILTER (WHERE pm.id IS NOT NULL OR pp.id IS NOT NULL) AS product_labels
    FROM configuration_items ci
    JOIN business_processes bp ON bp.id = ci.business_process_id
    LEFT JOIN entity_platforms ep ON ep.entity_type = 'configuration_item' AND ep.entity_id = ci.id
    LEFT JOIN platform_modules pm ON ep.platform_module_id = pm.id
    LEFT JOIN platforms pl ON pm.platform_id = pl.id
    LEFT JOIN products pp ON ep.platform_product_id = pp.id
    WHERE bp.operational_capability_id = ${ocId}
      AND ci.deleted_at IS NULL
      AND bp.deleted_at IS NULL
    GROUP BY ci.id, bp.title, bp.display_order
    ORDER BY bp.display_order, bp.title, ci.display_order, ci.title
  `);
}

export async function getDrcsByOc(ocId: string) {
  return db.execute(sql`
    SELECT drc.*, bp.title AS bp_title
    FROM delivery_readiness_checkpoints drc
    JOIN business_processes bp ON bp.id = drc.business_process_id
    WHERE bp.operational_capability_id = ${ocId}
      AND drc.deleted_at IS NULL
      AND bp.deleted_at IS NULL
    ORDER BY bp.display_order, bp.title, drc.display_order, drc.title
  `);
}

export async function getVsDocument(vsId: string) {
  const [vsRows, bcRows] = await Promise.all([
    db.execute(sql`
      SELECT id, external_id, title, description, display_order
      FROM value_streams WHERE id = ${vsId} AND deleted_at IS NULL LIMIT 1
    `),
    db.execute(sql`
      SELECT
        bc.id, bc.external_id, bc.title, bc.display_order,
        (SELECT COUNT(*)::int FROM operational_capabilities oc
         WHERE oc.business_capability_id = bc.id AND oc.deleted_at IS NULL) AS oc_count,
        COALESCE(review_stats.confirmed, 0)::int AS confirmed_count,
        COALESCE(review_stats.total, 0)::int AS total_reviews
      FROM business_capabilities bc
      LEFT JOIN LATERAL (
        SELECT
          COUNT(*) FILTER (WHERE cr.state = 'confirmed')::int AS confirmed,
          COUNT(*)::int AS total
        FROM content_reviews cr
        WHERE cr.entity_id IN (
          SELECT bp.id FROM business_processes bp
          JOIN operational_capabilities oc ON oc.id = bp.operational_capability_id
          WHERE oc.business_capability_id = bc.id AND bp.deleted_at IS NULL AND oc.deleted_at IS NULL
          UNION ALL
          SELECT ci.id FROM configuration_items ci
          JOIN business_processes bp ON bp.id = ci.business_process_id
          JOIN operational_capabilities oc ON oc.id = bp.operational_capability_id
          WHERE oc.business_capability_id = bc.id AND ci.deleted_at IS NULL AND bp.deleted_at IS NULL AND oc.deleted_at IS NULL
          UNION ALL
          SELECT drc.id FROM delivery_readiness_checkpoints drc
          JOIN business_processes bp ON bp.id = drc.business_process_id
          JOIN operational_capabilities oc ON oc.id = bp.operational_capability_id
          WHERE oc.business_capability_id = bc.id AND drc.deleted_at IS NULL AND bp.deleted_at IS NULL AND oc.deleted_at IS NULL
        )
      ) review_stats ON true
      WHERE bc.value_stream_id = ${vsId} AND bc.deleted_at IS NULL
      ORDER BY bc.display_order, bc.title
    `),
  ]);

  const vs = vsRows[0];
  if (!vs) return null;

  return {
    id: vs.id as string,
    external_id: vs.external_id as string | null,
    title: vs.title as string,
    description: (vs.description as string | null) ?? null,
    business_capabilities: bcRows.map((r) => {
      const confirmed = r.confirmed_count as number;
      const total = r.total_reviews as number;
      return {
        id: r.id as string,
        external_id: r.external_id as string | null,
        title: r.title as string,
        oc_count: r.oc_count as number,
        completeness_pct: total > 0 ? Math.round((confirmed / total) * 100) : 0,
      };
    }),
  };
}

export async function getBcDocument(bcId: string) {
  const [bcRows, ocRows] = await Promise.all([
    db.execute(sql`
      SELECT bc.id, bc.external_id, bc.title, bc.description, bc.display_order,
             vs.title AS vs_title, vs.id AS vs_id
      FROM business_capabilities bc
      JOIN value_streams vs ON vs.id = bc.value_stream_id
      WHERE bc.id = ${bcId} AND bc.deleted_at IS NULL LIMIT 1
    `),
    db.execute(sql`
      SELECT
        oc.id, oc.external_id, oc.title, oc.display_order,
        (SELECT COUNT(*)::int FROM business_processes bp
         WHERE bp.operational_capability_id = oc.id AND bp.deleted_at IS NULL) AS bp_count,
        COALESCE(review_stats.confirmed, 0)::int AS confirmed_count,
        COALESCE(review_stats.total, 0)::int AS total_reviews,
        COALESCE(review_stats.flagged, 0)::int AS flag_count
      FROM operational_capabilities oc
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
      WHERE oc.business_capability_id = ${bcId} AND oc.deleted_at IS NULL
      ORDER BY oc.display_order, oc.title
    `),
  ]);

  const bc = bcRows[0];
  if (!bc) return null;

  return {
    id: bc.id as string,
    external_id: bc.external_id as string | null,
    title: bc.title as string,
    description: (bc.description as string | null) ?? null,
    vs_title: bc.vs_title as string,
    vs_id: bc.vs_id as string,
    operational_capabilities: ocRows.map((r) => {
      const confirmed = r.confirmed_count as number;
      const total = r.total_reviews as number;
      return {
        id: r.id as string,
        external_id: r.external_id as string | null,
        title: r.title as string,
        bp_count: r.bp_count as number,
        completeness_pct: total > 0 ? Math.round((confirmed / total) * 100) : 0,
        flag_count: r.flag_count as number,
      };
    }),
  };
}

export async function getBpDocument(bpId: string) {
  const [bpRows, ciRows, drcRows, soRows, ipRows] = await Promise.all([
    db.execute(sql`
      SELECT bp.*,
             oc.title AS oc_title, oc.id AS oc_id, oc.external_id AS oc_external_id,
             bc.title AS bc_title, bc.id AS bc_id,
             vs.title AS vs_title, vs.id AS vs_id
      FROM business_processes bp
      JOIN operational_capabilities oc ON oc.id = bp.operational_capability_id
      JOIN business_capabilities bc ON bc.id = oc.business_capability_id
      JOIN value_streams vs ON vs.id = bc.value_stream_id
      WHERE bp.id = ${bpId} AND bp.deleted_at IS NULL
      LIMIT 1
    `),
    db.execute(sql`
      SELECT ci.* FROM configuration_items ci
      WHERE ci.business_process_id = ${bpId} AND ci.deleted_at IS NULL
      ORDER BY ci.display_order, ci.title
    `),
    db.execute(sql`
      SELECT drc.* FROM delivery_readiness_checkpoints drc
      WHERE drc.business_process_id = ${bpId} AND drc.deleted_at IS NULL
      ORDER BY drc.display_order, drc.title
    `),
    db.execute(sql`
      SELECT so.* FROM screens_objects so
      WHERE so.business_process_id = ${bpId} AND so.deleted_at IS NULL
      ORDER BY so.display_order, so.screen_name
    `),
    db.execute(sql`
      SELECT ip.* FROM integration_points ip
      WHERE ip.business_process_id = ${bpId} AND ip.deleted_at IS NULL
      ORDER BY ip.display_order, ip.title
    `),
  ]);

  const bp = bpRows[0];
  if (!bp) return null;

  return {
    ...bp,
    configuration_items: ciRows,
    delivery_readiness_checkpoints: drcRows,
    screens_objects: soRows,
    integration_points: ipRows,
  };
}

function typeToTable(type: string): string | null {
  const map: Record<string, string> = {
    vs: "value_streams",
    value_stream: "value_streams",
    bc: "business_capabilities",
    business_capability: "business_capabilities",
    oc: "operational_capabilities",
    operational_capability: "operational_capabilities",
    bp: "business_processes",
    business_process: "business_processes",
  };
  return map[type] ?? null;
}
