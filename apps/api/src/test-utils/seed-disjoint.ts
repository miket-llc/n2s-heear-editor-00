import type { Sql } from "postgres";

/**
 * R-07 acceptance helper. Finds two OCs (each with at least one BP, CI, and
 * DRC in the seed) from the same VS, assigns one to reviewer A and the other
 * to reviewer B, and returns handles for assertions. Caller is responsible
 * for cleaning review_assignments on these OCs in a beforeEach/afterAll so
 * re-runs are deterministic.
 */
export interface DisjointFixtures {
  ocA: string;
  ocB: string;
  bpA: string;
  bpB: string;
  ciA: string;
  drcA: string;
}

export async function seedDisjointAssignments(
  sql: Sql,
  reviewerAId: string,
  reviewerBId: string,
): Promise<DisjointFixtures> {
  const ocs = await sql<{ id: string }[]>`
    SELECT oc.id
    FROM operational_capabilities oc
    WHERE oc.deleted_at IS NULL
      AND EXISTS (
        SELECT 1 FROM business_processes bp
        WHERE bp.operational_capability_id = oc.id AND bp.deleted_at IS NULL
      )
      AND EXISTS (
        SELECT 1 FROM business_processes bp
        JOIN configuration_items ci ON ci.business_process_id = bp.id
        WHERE bp.operational_capability_id = oc.id
          AND bp.deleted_at IS NULL AND ci.deleted_at IS NULL
      )
      AND EXISTS (
        SELECT 1 FROM business_processes bp
        JOIN delivery_readiness_checkpoints drc ON drc.business_process_id = bp.id
        WHERE bp.operational_capability_id = oc.id
          AND bp.deleted_at IS NULL AND drc.deleted_at IS NULL
      )
    ORDER BY oc.external_id
    LIMIT 2
  `;
  if (ocs.length < 2) {
    throw new Error("Need two OCs with BP+CI+DRC — run `make seed`");
  }
  const a = ocs[0];
  const b = ocs[1];
  if (!a || !b) throw new Error("OC pool unexpectedly empty");
  const ocA = a.id;
  const ocB = b.id;

  const [bpA] = await sql<{ id: string }[]>`
    SELECT id FROM business_processes
    WHERE operational_capability_id = ${ocA} AND deleted_at IS NULL
    LIMIT 1
  `;
  const [bpB] = await sql<{ id: string }[]>`
    SELECT id FROM business_processes
    WHERE operational_capability_id = ${ocB} AND deleted_at IS NULL
    LIMIT 1
  `;
  const [ciA] = await sql<{ id: string }[]>`
    SELECT ci.id FROM configuration_items ci
    JOIN business_processes bp ON bp.id = ci.business_process_id
    WHERE bp.operational_capability_id = ${ocA}
      AND bp.deleted_at IS NULL AND ci.deleted_at IS NULL
    LIMIT 1
  `;
  const [drcA] = await sql<{ id: string }[]>`
    SELECT drc.id FROM delivery_readiness_checkpoints drc
    JOIN business_processes bp ON bp.id = drc.business_process_id
    WHERE bp.operational_capability_id = ${ocA}
      AND bp.deleted_at IS NULL AND drc.deleted_at IS NULL
    LIMIT 1
  `;
  if (!bpA || !bpB || !ciA || !drcA) {
    throw new Error("Fixture entities missing — seed may be incomplete");
  }

  // Clear any prior assignments so only this pair exists for these OCs.
  await sql`
    DELETE FROM review_assignments WHERE oc_id IN (${ocA}, ${ocB})
  `;
  await sql`
    INSERT INTO review_assignments (oc_id, reviewer_id, status)
    VALUES (${ocA}, ${reviewerAId}, 'not_started')
  `;
  await sql`
    INSERT INTO review_assignments (oc_id, reviewer_id, status)
    VALUES (${ocB}, ${reviewerBId}, 'not_started')
  `;

  return {
    ocA,
    ocB,
    bpA: bpA.id,
    bpB: bpB.id,
    ciA: ciA.id,
    drcA: drcA.id,
  };
}

export async function clearDisjointAssignments(
  sql: Sql,
  ocIds: string[],
): Promise<void> {
  await sql`DELETE FROM review_assignments WHERE oc_id = ANY(${ocIds})`;
  await sql`
    UPDATE content_reviews
    SET state = 'unreviewed', flag_note = NULL, reviewer_id = NULL,
        resolved_at = NULL, resolved_by = NULL
    WHERE entity_id IN (
      SELECT bp.id FROM business_processes bp
      WHERE bp.operational_capability_id = ANY(${ocIds})
      UNION ALL
      SELECT ci.id FROM configuration_items ci
      JOIN business_processes bp ON bp.id = ci.business_process_id
      WHERE bp.operational_capability_id = ANY(${ocIds})
      UNION ALL
      SELECT drc.id FROM delivery_readiness_checkpoints drc
      JOIN business_processes bp ON bp.id = drc.business_process_id
      WHERE bp.operational_capability_id = ANY(${ocIds})
    )
  `;
}
