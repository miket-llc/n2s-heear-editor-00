import type { Impersonator, User } from "@heear/shared";
import { findUserById } from "../repositories/users.repository.js";
import { writeAuditLog } from "../repositories/review.repository.js";

export type ImpersonateError =
  | { kind: "not_found" }
  | { kind: "not_a_reviewer"; targetRole: User["role"] };

export interface ImpersonateOk {
  kind: "ok";
  acting: User;
  impersonator: Impersonator;
}

/**
 * Resolve the impersonation target and write the audit log entry. Returns
 * a discriminated union so the route handler can map outcomes to HTTP codes
 * without leaking service internals.
 *
 * Audit log entry: operation=INSERT, entity_type='user_impersonation',
 * entity_id=target user id, user_id=admin id, new_values=target details.
 */
export async function startImpersonation(params: {
  admin: User;
  targetUserId: string;
}): Promise<ImpersonateOk | ImpersonateError> {
  const target = await findUserById(params.targetUserId);
  if (!target) return { kind: "not_found" };

  // Reviewer whitelist — admin-on-admin (or anything else) is forbidden.
  // This is the security gate the prompt called out specifically: never let
  // an admin assume another admin's identity to ladder up.
  if (target.role !== "reviewer") {
    return { kind: "not_a_reviewer", targetRole: target.role };
  }

  await writeAuditLog({
    userId: params.admin.id,
    entityType: "user_impersonation",
    entityId: target.id,
    operation: "INSERT",
    oldValues: null,
    newValues: {
      target_email: target.email,
      target_display_name: target.display_name,
      target_role: target.role,
      admin_email: params.admin.email,
    },
  });

  const impersonator: Impersonator = {
    id: params.admin.id,
    display_name: params.admin.display_name,
    role: params.admin.role,
  };

  return { kind: "ok", acting: target, impersonator };
}

/** Audit-log impersonation end. Caller is responsible for clearing the session. */
export async function endImpersonation(params: {
  admin: Impersonator;
  acting: User;
}): Promise<void> {
  await writeAuditLog({
    userId: params.admin.id,
    entityType: "user_impersonation",
    entityId: params.acting.id,
    operation: "DELETE",
    oldValues: {
      target_email: params.acting.email,
      target_display_name: params.acting.display_name,
      target_role: params.acting.role,
      admin_id: params.admin.id,
    },
    newValues: null,
  });
}
