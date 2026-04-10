import type { Sql } from "postgres";

/**
 * R-03 — Seed review_assignments for the three reviewer accounts.
 *
 * Idempotent on the (oc_id, reviewer_id) unique constraint. OC selection
 * is query-driven (NOT pinned to specific external_ids) so the seed
 * survives workbook churn that doesn't touch the first N OCs per VS.
 *
 * Distribution:
 *   Janet  (reviewer-1) — 12 OCs across 3+ VSs, 2 in_progress, 1 complete,
 *                         9 not_started.
 *   Marcus (reviewer-2) — 8 OCs  across 2+ VSs, all not_started.
 *   Sara   (reviewer-3) — 5 OCs  across 2+ VSs, all not_started.
 *
 * The selection algorithm:
 *   1. Pull all (oc.id, oc.external_id, vs_id) ordered by (vs_id,
 *      external_id) — deterministic on a stable dataset.
 *   2. Round-robin by VS (one OC per VS, then loop) so each reviewer's
 *      slice spans multiple VSs.
 *   3. Slice 12 / 8 / 5 from disjoint regions of the round-robin list.
 *
 * Run AFTER seedUsers() and AFTER the OC parser. Called from
 * apps/api/src/seed/index.ts.
 */

const JANET_ID = "00000000-0000-0000-0000-000000000001";
const MARCUS_ID = "00000000-0000-0000-0000-000000000002";
const SARA_ID = "00000000-0000-0000-0000-000000000003";

interface OcRow {
  id: string;
  vs_id: string;
}

/**
 * Round-robin OCs by VS so the result spans VSs in stripes:
 *   VS1[0], VS2[0], VS3[0], VS1[1], VS2[1], ...
 *
 * Stable on a stable dataset because the input list is already sorted
 * `(vs_id, external_id)`.
 */
function roundRobinByVs(rows: OcRow[]): OcRow[] {
  const byVs = new Map<string, OcRow[]>();
  for (const row of rows) {
    const list = byVs.get(row.vs_id) ?? [];
    list.push(row);
    byVs.set(row.vs_id, list);
  }
  // Iterate VSs in deterministic order (by vs_id text).
  const vsIds = [...byVs.keys()].sort();

  const result: OcRow[] = [];
  let pulled = true;
  let idx = 0;
  while (pulled) {
    pulled = false;
    for (const vsId of vsIds) {
      const list = byVs.get(vsId);
      if (list && idx < list.length) {
        const item = list[idx];
        if (item) {
          result.push(item);
          pulled = true;
        }
      }
    }
    idx++;
  }
  return result;
}

export async function seedAssignments(sql: Sql): Promise<void> {
  // Pull all OCs with their VS, deterministic ordering. The join via
  // business_capabilities ensures we get the actual VS even though OCs
  // also nest into other OCs (parent_oc_id) — every OC still rolls up to
  // a BC and therefore a VS.
  const rows = (await sql`
    SELECT oc.id, oc.external_id, bc.value_stream_id AS vs_id
    FROM operational_capabilities oc
    JOIN business_capabilities bc ON bc.id = oc.business_capability_id
    WHERE oc.deleted_at IS NULL
      AND bc.deleted_at IS NULL
    ORDER BY bc.value_stream_id, oc.external_id
  `) as unknown as { id: string; external_id: string; vs_id: string }[];

  if (rows.length < 25) {
    console.log(
      `\nSeed assignments: only ${String(rows.length)} OCs found, need 25 — skipping.`,
    );
    return;
  }

  const ordered = roundRobinByVs(
    rows.map((r) => ({ id: r.id, vs_id: r.vs_id })),
  );

  // Slice disjoint regions for each reviewer. Janet gets the first 12,
  // Marcus the next 8, Sara the next 5 — keeps the (oc_id, reviewer_id)
  // pairs unique across reviewers (no double-assignment to surprise the
  // R-04 admin UI).
  const janetOcs = ordered.slice(0, 12);
  const marcusOcs = ordered.slice(12, 20);
  const saraOcs = ordered.slice(20, 25);

  // Sanity check: confirm Janet's slice spans 3+ VSs (the spec
  // requirement). If the dataset has fewer than 3 VSs this is a no-op
  // since we'd already have bailed at row count, but the check makes
  // intent visible.
  const janetVsCount = new Set(janetOcs.map((o) => o.vs_id)).size;
  if (janetVsCount < 3) {
    console.log(
      `  WARNING: Janet's seed slice spans only ${String(janetVsCount)} VS(s); spec wants 3+.`,
    );
  }

  await insertAssignments(sql, JANET_ID, janetOcs);
  await insertAssignments(sql, MARCUS_ID, marcusOcs);
  await insertAssignments(sql, SARA_ID, saraOcs);

  // Apply status transitions to Janet's slice. Idempotent: only update
  // rows that were just inserted with status='not_started'. Use the OC
  // ids we picked, not all of Janet's assignments (so re-running the
  // seed against an already-modified DB doesn't trample reviewer state).
  const inProgressOcIds = janetOcs.slice(0, 2).map((o) => o.id);
  const completeOcIds = janetOcs.slice(2, 3).map((o) => o.id);

  if (inProgressOcIds.length > 0) {
    await sql`
      UPDATE review_assignments
      SET status = 'in_progress',
          started_at = COALESCE(started_at, now())
      WHERE reviewer_id = ${JANET_ID}
        AND oc_id = ANY(${inProgressOcIds})
        AND status = 'not_started'
    `;
  }

  if (completeOcIds.length > 0) {
    await sql`
      UPDATE review_assignments
      SET status = 'complete',
          started_at = COALESCE(started_at, now()),
          completed_at = COALESCE(completed_at, now())
      WHERE reviewer_id = ${JANET_ID}
        AND oc_id = ANY(${completeOcIds})
        AND status = 'not_started'
    `;
  }

  console.log(
    `Assignments seeded: Janet=12 (2 in_progress, 1 complete), Marcus=8, Sara=5`,
  );
}

async function insertAssignments(
  sql: Sql,
  reviewerId: string,
  ocs: { id: string }[],
): Promise<void> {
  for (const oc of ocs) {
    await sql`
      INSERT INTO review_assignments (oc_id, reviewer_id, status)
      VALUES (${oc.id}, ${reviewerId}, 'not_started')
      ON CONFLICT (oc_id, reviewer_id) DO NOTHING
    `;
  }
}
