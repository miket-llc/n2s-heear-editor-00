import { sql } from "drizzle-orm";
import { db } from "../db.js";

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

export async function getFullTree(): Promise<TreeNode[]> {
  // Load all levels in parallel for the hierarchy navigator
  const [vsRows, bcRows, ocRows] = await Promise.all([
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
  ]);

  // Build tree in memory
  const ocByBc = new Map<string, TreeNode[]>();
  for (const r of ocRows) {
    const bcId = r.business_capability_id as string;
    const node: TreeNode = {
      id: r.id as string,
      external_id: r.external_id as string | null,
      type: "operational_capability",
      title: r.title as string,
      display_order: r.display_order as number,
      parent_id: bcId,
      child_count: r.child_count as number,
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

  const rows = await db.execute(
    sql.raw(`SELECT * FROM ${table} WHERE id = '${id}' AND deleted_at IS NULL LIMIT 1`),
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
