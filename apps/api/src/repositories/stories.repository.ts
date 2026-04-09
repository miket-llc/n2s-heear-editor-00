import { sql } from "drizzle-orm";
import { db } from "../db.js";

export interface UserStory {
  id: string;
  story_id: string;
  title: string;
  description: string | null;
  module: string | null;
  persona: string | null;
  application: string | null;
  tier: string | null;
  triage_action: string | null;
  oc_id: string | null;
  bp_id: string | null;
  source: string;
  created_at: string;
  updated_at: string;
}

export async function getStoriesByOc(
  ocId: string,
  opts: { limit: number; offset: number; module?: string; triage_action?: string },
): Promise<{ stories: UserStory[]; total: number }> {
  // Count
  let countQuery;
  if (opts.module && opts.triage_action) {
    countQuery = db.execute(sql`
      SELECT COUNT(*)::int AS total FROM user_stories
      WHERE oc_id = ${ocId} AND module = ${opts.module} AND triage_action = ${opts.triage_action}
    `);
  } else if (opts.module) {
    countQuery = db.execute(sql`
      SELECT COUNT(*)::int AS total FROM user_stories
      WHERE oc_id = ${ocId} AND module = ${opts.module}
    `);
  } else if (opts.triage_action) {
    countQuery = db.execute(sql`
      SELECT COUNT(*)::int AS total FROM user_stories
      WHERE oc_id = ${ocId} AND triage_action = ${opts.triage_action}
    `);
  } else {
    countQuery = db.execute(sql`
      SELECT COUNT(*)::int AS total FROM user_stories WHERE oc_id = ${ocId}
    `);
  }

  // Data
  let dataQuery;
  if (opts.module && opts.triage_action) {
    dataQuery = db.execute(sql`
      SELECT * FROM user_stories
      WHERE oc_id = ${ocId} AND module = ${opts.module} AND triage_action = ${opts.triage_action}
      ORDER BY story_id LIMIT ${opts.limit} OFFSET ${opts.offset}
    `);
  } else if (opts.module) {
    dataQuery = db.execute(sql`
      SELECT * FROM user_stories
      WHERE oc_id = ${ocId} AND module = ${opts.module}
      ORDER BY story_id LIMIT ${opts.limit} OFFSET ${opts.offset}
    `);
  } else if (opts.triage_action) {
    dataQuery = db.execute(sql`
      SELECT * FROM user_stories
      WHERE oc_id = ${ocId} AND triage_action = ${opts.triage_action}
      ORDER BY story_id LIMIT ${opts.limit} OFFSET ${opts.offset}
    `);
  } else {
    dataQuery = db.execute(sql`
      SELECT * FROM user_stories WHERE oc_id = ${ocId}
      ORDER BY story_id LIMIT ${opts.limit} OFFSET ${opts.offset}
    `);
  }

  const [countRows, stories] = await Promise.all([countQuery, dataQuery]);
  const total = (countRows[0]?.total as number) ?? 0;
  return { stories: stories as unknown as UserStory[], total };
}

export async function getStoriesByBp(
  bpId: string,
  opts: { limit: number; offset: number },
): Promise<{ stories: UserStory[]; total: number }> {
  const [countRows, stories] = await Promise.all([
    db.execute(sql`
      SELECT COUNT(*)::int AS total FROM user_stories WHERE bp_id = ${bpId}
    `),
    db.execute(sql`
      SELECT * FROM user_stories WHERE bp_id = ${bpId}
      ORDER BY story_id LIMIT ${opts.limit} OFFSET ${opts.offset}
    `),
  ]);
  const total = (countRows[0]?.total as number) ?? 0;
  return { stories: stories as unknown as UserStory[], total };
}

export async function getStoryCountByOc(ocId: string): Promise<number> {
  const rows = await db.execute(sql`
    SELECT COUNT(*)::int AS total FROM user_stories WHERE oc_id = ${ocId}
  `);
  return (rows[0]?.total as number) ?? 0;
}

export async function getStoryCountByBp(bpId: string): Promise<number> {
  const rows = await db.execute(sql`
    SELECT COUNT(*)::int AS total FROM user_stories WHERE bp_id = ${bpId}
  `);
  return (rows[0]?.total as number) ?? 0;
}
