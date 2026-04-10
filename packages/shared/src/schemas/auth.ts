import { z } from "zod";

export const UserRoleSchema = z.enum(["admin", "editor", "reviewer", "viewer"]);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const UserSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  display_name: z.string().min(1),
  role: UserRoleSchema,
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});

export type User = z.infer<typeof UserSchema>;

// --- Dev-mode login (no passwords; SAML SSO is the production target) ---

export const LoginRequestSchema = z.object({
  email: z.string().email(),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const LoginResponseSchema = z.object({
  user: UserSchema,
});
export type LoginResponse = z.infer<typeof LoginResponseSchema>;

export const LogoutResponseSchema = z.object({
  ok: z.literal(true),
});
export type LogoutResponse = z.infer<typeof LogoutResponseSchema>;

// --- Identity surface (R-02) ---

/** Public summary of an admin currently impersonating someone else. */
export const ImpersonatorSchema = z.object({
  id: z.string().uuid(),
  display_name: z.string().min(1),
  role: UserRoleSchema,
});
export type Impersonator = z.infer<typeof ImpersonatorSchema>;

/**
 * Response shape for GET /api/auth/me.
 *
 * `impersonated_by` is non-null only when an admin has assumed a reviewer
 * identity via POST /api/auth/impersonate. The frontend uses it to render
 * the persistent red banner and to know which routes/mutations to hide.
 */
export const MeResponseSchema = UserSchema.extend({
  impersonated_by: ImpersonatorSchema.nullable(),
});
export type MeResponse = z.infer<typeof MeResponseSchema>;

/** GET /api/auth/users — login picker (DEV_LOGIN_ENABLED-gated). */
export const UserListResponseSchema = z.object({
  users: z.array(UserSchema),
});
export type UserListResponse = z.infer<typeof UserListResponseSchema>;

/**
 * GET /api/auth/impersonate-targets — admin-only list of accounts an admin
 * may impersonate. Reviewer whitelist (no admin-on-admin escalation).
 */
export const ImpersonateTargetsResponseSchema = z.object({
  users: z.array(UserSchema),
});
export type ImpersonateTargetsResponse = z.infer<
  typeof ImpersonateTargetsResponseSchema
>;

/** POST /api/auth/impersonate — admin assumes a reviewer's identity. */
export const ImpersonateRequestSchema = z.object({
  user_id: z.string().uuid(),
});
export type ImpersonateRequest = z.infer<typeof ImpersonateRequestSchema>;

export const ImpersonateExitResponseSchema = z.object({
  ok: z.literal(true),
});
export type ImpersonateExitResponse = z.infer<
  typeof ImpersonateExitResponseSchema
>;
