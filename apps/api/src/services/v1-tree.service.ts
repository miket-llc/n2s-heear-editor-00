import { sql } from "drizzle-orm";
import { db } from "../db.js";

/**
 * Confirmed-only tree for the downstream /api/v1/hierarchy/tree
 * endpoint. The shape intentionally diverges from the internal
 * navigator tree: downstream consumers get content fields
 * (description, workflow_steps, configuration_object, etc.) but no
 * review-system metadata.
 *
 * Filter contract: BP/CI/DRC nodes are excluded when any of their
 * content_reviews rows are NOT in 'confirmed' state. A row-less
 * entity (never blessed, never flagged) is *included* — this matches
 * W4-04's literal brief ("excludes entities that have any unreviewed
 * or flagged rows") and keeps rows with null reviewable fields from
 * being permanently locked out.
 */

export interface V1ConfigurationItem {
  id: string;
  external_id: string | null;
  title: string;
  configuration_object: string | null;
  notes: string | null;
}

export interface V1Drc {
  id: string;
  external_id: string | null;
  title: string;
  checkpoint_question: string | null;
  remediation_hint: string | null;
}

export interface V1BusinessProcess {
  id: string;
  external_id: string | null;
  title: string;
  description: string | null;
  workflow_steps: string | null;
  group_label: string | null;
  configuration_items: V1ConfigurationItem[];
  delivery_readiness_checkpoints: V1Drc[];
}

export interface V1OperationalCapability {
  id: string;
  external_id: string | null;
  title: string;
  description: string | null;
  business_processes: V1BusinessProcess[];
}

export interface V1BusinessCapability {
  id: string;
  external_id: string | null;
  title: string;
  description: string | null;
  operational_capabilities: V1OperationalCapability[];
}

export interface V1ValueStream {
  id: string;
  external_id: string | null;
  title: string;
  description: string | null;
  business_capabilities: V1BusinessCapability[];
}

export interface V1Tree {
  generated_at: string;
  value_streams: V1ValueStream[];
}

const NON_CONFIRMED_ENTITIES_SQL = sql`
  SELECT entity_type, entity_id
  FROM content_reviews
  WHERE state IN ('unreviewed', 'flagged')
  GROUP BY entity_type, entity_id
`;

export async function getConfirmedTree(): Promise<V1Tree> {
  const [
    vsRows,
    bcRows,
    ocRows,
    bpRows,
    ciRows,
    drcRows,
    excludedRows,
  ] = await Promise.all([
    db.execute(sql`
      SELECT id, external_id, title, description, display_order
      FROM value_streams WHERE deleted_at IS NULL
      ORDER BY display_order, title
    `),
    db.execute(sql`
      SELECT id, external_id, title, description, display_order, value_stream_id
      FROM business_capabilities WHERE deleted_at IS NULL
      ORDER BY display_order, title
    `),
    db.execute(sql`
      SELECT id, external_id, title, description, display_order, business_capability_id
      FROM operational_capabilities WHERE deleted_at IS NULL
      ORDER BY display_order, title
    `),
    db.execute(sql`
      SELECT id, external_id, title, description, workflow_steps, group_label,
             display_order, operational_capability_id
      FROM business_processes WHERE deleted_at IS NULL
      ORDER BY display_order, title
    `),
    db.execute(sql`
      SELECT id, external_id, title, configuration_object, notes,
             display_order, business_process_id
      FROM configuration_items WHERE deleted_at IS NULL
      ORDER BY display_order, title
    `),
    db.execute(sql`
      SELECT id, external_id, title, checkpoint_question, remediation_hint,
             display_order, business_process_id
      FROM delivery_readiness_checkpoints WHERE deleted_at IS NULL
      ORDER BY display_order, title
    `),
    db.execute(NON_CONFIRMED_ENTITIES_SQL),
  ]);

  const excluded = new Set<string>();
  for (const r of excludedRows) {
    excluded.add(`${r.entity_type as string}:${r.entity_id as string}`);
  }
  const isConfirmed = (type: string, id: string) =>
    !excluded.has(`${type}:${id}`);

  const cisByBp = new Map<string, V1ConfigurationItem[]>();
  for (const r of ciRows) {
    const id = r.id as string;
    if (!isConfirmed("configuration_item", id)) continue;
    const bpId = r.business_process_id as string;
    const arr = cisByBp.get(bpId) ?? [];
    arr.push({
      id,
      external_id: r.external_id as string | null,
      title: r.title as string,
      configuration_object: r.configuration_object as string | null,
      notes: r.notes as string | null,
    });
    cisByBp.set(bpId, arr);
  }

  const drcsByBp = new Map<string, V1Drc[]>();
  for (const r of drcRows) {
    const id = r.id as string;
    if (!isConfirmed("delivery_readiness_checkpoint", id)) continue;
    const bpId = r.business_process_id as string;
    const arr = drcsByBp.get(bpId) ?? [];
    arr.push({
      id,
      external_id: r.external_id as string | null,
      title: r.title as string,
      checkpoint_question: r.checkpoint_question as string | null,
      remediation_hint: r.remediation_hint as string | null,
    });
    drcsByBp.set(bpId, arr);
  }

  const bpsByOc = new Map<string, V1BusinessProcess[]>();
  for (const r of bpRows) {
    const id = r.id as string;
    if (!isConfirmed("business_process", id)) continue;
    const ocId = r.operational_capability_id as string;
    const arr = bpsByOc.get(ocId) ?? [];
    arr.push({
      id,
      external_id: r.external_id as string | null,
      title: r.title as string,
      description: r.description as string | null,
      workflow_steps: r.workflow_steps as string | null,
      group_label: r.group_label as string | null,
      configuration_items: cisByBp.get(id) ?? [],
      delivery_readiness_checkpoints: drcsByBp.get(id) ?? [],
    });
    bpsByOc.set(ocId, arr);
  }

  const ocsByBc = new Map<string, V1OperationalCapability[]>();
  for (const r of ocRows) {
    const id = r.id as string;
    const bcId = r.business_capability_id as string;
    const arr = ocsByBc.get(bcId) ?? [];
    arr.push({
      id,
      external_id: r.external_id as string | null,
      title: r.title as string,
      description: r.description as string | null,
      business_processes: bpsByOc.get(id) ?? [],
    });
    ocsByBc.set(bcId, arr);
  }

  const bcsByVs = new Map<string, V1BusinessCapability[]>();
  for (const r of bcRows) {
    const id = r.id as string;
    const vsId = r.value_stream_id as string;
    const arr = bcsByVs.get(vsId) ?? [];
    arr.push({
      id,
      external_id: r.external_id as string | null,
      title: r.title as string,
      description: r.description as string | null,
      operational_capabilities: ocsByBc.get(id) ?? [],
    });
    bcsByVs.set(vsId, arr);
  }

  const value_streams: V1ValueStream[] = vsRows.map((r) => ({
    id: r.id as string,
    external_id: r.external_id as string | null,
    title: r.title as string,
    description: r.description as string | null,
    business_capabilities: bcsByVs.get(r.id as string) ?? [],
  }));

  return {
    generated_at: new Date().toISOString(),
    value_streams,
  };
}
