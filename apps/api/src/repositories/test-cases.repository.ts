import { sql } from "drizzle-orm";
import { db } from "../db.js";

export interface BpTestCase {
  id: string;
  bp_id: string;
  test_case_id: string;
  title: string;
  preconditions: string | null;
  steps: Array<{ step: number; action: string; expected: string }>;
  expected_result: string | null;
  ci_refs: string[];
  drc_refs: string[];
  priority: string;
  test_type: string;
  source: string;
  review_state: string;
  generated_by: string | null;
  reviewed_by: string | null;
  created_at: string;
  updated_at: string;
}

export async function getTestCasesByBp(bpId: string): Promise<BpTestCase[]> {
  const rows = await db.execute(sql`
    SELECT * FROM bp_test_cases
    WHERE bp_id = ${bpId}
    ORDER BY test_case_id
  `);
  return rows as unknown as BpTestCase[];
}

export async function getTestCaseById(id: string): Promise<BpTestCase | null> {
  const rows = await db.execute(sql`
    SELECT * FROM bp_test_cases WHERE id = ${id} LIMIT 1
  `);
  if (rows.length === 0) return null;
  return rows[0] as unknown as BpTestCase;
}

export async function insertTestCases(
  cases: Array<{
    bpId: string;
    testCaseId: string;
    title: string;
    preconditions: string | null;
    steps: Array<{ step: number; action: string; expected: string }>;
    expectedResult: string | null;
    ciRefs: string[];
    drcRefs: string[];
    priority: string;
    testType: string;
    source: string;
    generatedBy: string | null;
  }>,
): Promise<BpTestCase[]> {
  if (cases.length === 0) return [];
  const results: BpTestCase[] = [];
  for (const tc of cases) {
    const rows = await db.execute(sql`
      INSERT INTO bp_test_cases (
        bp_id, test_case_id, title, preconditions, steps, expected_result,
        ci_refs, drc_refs, priority, test_type, source, generated_by
      ) VALUES (
        ${tc.bpId}, ${tc.testCaseId}, ${tc.title}, ${tc.preconditions},
        ${JSON.stringify(tc.steps)}::jsonb, ${tc.expectedResult},
        ${JSON.stringify(tc.ciRefs)}::jsonb, ${JSON.stringify(tc.drcRefs)}::jsonb,
        ${tc.priority}, ${tc.testType}, ${tc.source}, ${tc.generatedBy}
      )
      RETURNING *
    `);
    results.push(rows[0] as unknown as BpTestCase);
  }
  return results;
}

export async function updateTestCaseReviewState(
  id: string,
  state: string,
  reviewedBy: string,
): Promise<BpTestCase | null> {
  const rows = await db.execute(sql`
    UPDATE bp_test_cases SET
      review_state = ${state},
      reviewed_by = ${reviewedBy}::uuid,
      updated_at = now()
    WHERE id = ${id}
    RETURNING *
  `);
  if (rows.length === 0) return null;
  return rows[0] as unknown as BpTestCase;
}

export async function getNextTestCaseId(bpId: string): Promise<string> {
  const rows = await db.execute(sql`
    SELECT COUNT(*)::int AS count FROM bp_test_cases WHERE bp_id = ${bpId}
  `);
  const count = (rows[0]?.count as number) ?? 0;
  return `TC-${String(count + 1).padStart(3, "0")}`;
}
