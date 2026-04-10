import { sql } from "drizzle-orm";
import type { User } from "@heear/shared";
import { db } from "../db.js";

// Email convention: every read AND every write must lowercase. findUserByEmail
// lowercases its input; seedUsers lowercases on insert. Any future write site
// (admin user CRUD, SAML provisioning, etc.) MUST do the same or login lookups
// will silently fail for mixed-case emails.

interface UserRow {
  id: string;
  email: string;
  display_name: string;
  role: string;
  created_at: Date | string;
  updated_at: Date | string;
}

function rowToUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    display_name: row.display_name,
    role: row.role as User["role"],
    created_at:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : new Date(row.created_at).toISOString(),
    updated_at:
      row.updated_at instanceof Date
        ? row.updated_at.toISOString()
        : new Date(row.updated_at).toISOString(),
  };
}

export async function findUserByEmail(email: string): Promise<User | null> {
  const rows = await db.execute(sql`
    SELECT id, email, display_name, role, created_at, updated_at
    FROM users
    WHERE email = ${email.toLowerCase()}
    LIMIT 1
  `);
  if (rows.length === 0) return null;
  return rowToUser(rows[0] as unknown as UserRow);
}

export async function findUserById(id: string): Promise<User | null> {
  const rows = await db.execute(sql`
    SELECT id, email, display_name, role, created_at, updated_at
    FROM users
    WHERE id = ${id}
    LIMIT 1
  `);
  if (rows.length === 0) return null;
  return rowToUser(rows[0] as unknown as UserRow);
}

export async function listUsers(): Promise<User[]> {
  const rows = await db.execute(sql`
    SELECT id, email, display_name, role, created_at, updated_at
    FROM users
    ORDER BY role, display_name
  `);
  return (rows as unknown as UserRow[]).map(rowToUser);
}

/**
 * List users by role. Used by GET /api/auth/impersonate-targets to fetch
 * the reviewer whitelist; never expose admins or other roles through this
 * helper without auditing the caller (admin-on-admin impersonation must
 * not be possible).
 */
export async function listUsersByRole(role: User["role"]): Promise<User[]> {
  const rows = await db.execute(sql`
    SELECT id, email, display_name, role, created_at, updated_at
    FROM users
    WHERE role = ${role}
    ORDER BY display_name
  `);
  return (rows as unknown as UserRow[]).map(rowToUser);
}
