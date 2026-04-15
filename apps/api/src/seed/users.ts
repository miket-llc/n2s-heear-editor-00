import type { Sql } from "postgres";

/**
 * Seed users for dev login (R-01).
 *
 * Three reviewers + one admin. Janet keeps her original UUID so existing
 * audit log rows and content_review.reviewer_id FKs remain valid.
 *
 * Idempotent — safe to re-run on every `make seed`.
 */

export interface SeedUser {
  id: string;
  email: string;
  display_name: string;
  role: "admin" | "reviewer";
}

export const SEED_USERS: SeedUser[] = [
  {
    // Pinned UUID — referenced by existing content_reviews and audit_log rows.
    id: "00000000-0000-0000-0000-000000000001",
    email: "j.rodriguez@ellucian.dev",
    display_name: "Dr. Janet Rodriguez",
    role: "reviewer",
  },
  {
    id: "00000000-0000-0000-0000-000000000002",
    email: "m.okonkwo@ellucian.dev",
    display_name: "Marcus Okonkwo",
    role: "reviewer",
  },
  {
    id: "00000000-0000-0000-0000-000000000003",
    email: "s.lindqvist@ellucian.dev",
    display_name: "Sara Lindqvist",
    role: "reviewer",
  },
  {
    id: "00000000-0000-0000-0000-000000000004",
    email: "admin@ellucian.dev",
    display_name: "Toolkit Admin",
    role: "admin",
  },
];

export async function seedUsers(sql: Sql): Promise<void> {
  for (const u of SEED_USERS) {
    // Lowercase on write to match findUserByEmail's lowercase-on-read.
    // Every email write site in the codebase must keep this convention or
    // login lookups will silently fail for mixed-case emails.
    const email = u.email.toLowerCase();
    await sql`
      INSERT INTO users (id, email, display_name, role)
      VALUES (${u.id}, ${email}, ${u.display_name}, ${u.role})
      ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        display_name = EXCLUDED.display_name,
        role = EXCLUDED.role
    `;
  }
  console.log(
    `Users seeded: ${String(SEED_USERS.length)} (${SEED_USERS.filter((u) => u.role === "admin").length} admin, ${SEED_USERS.filter((u) => u.role === "reviewer").length} reviewer)`,
  );
}
