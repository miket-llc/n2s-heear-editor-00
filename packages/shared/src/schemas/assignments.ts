import { z } from "zod";

/**
 * R-03 — Review assignment Zod schemas. The single source of truth for the
 * assignment API contract. Mirrors the `review_assignments` table shape from
 * migration 006 with ISO timestamp strings instead of Postgres TIMESTAMPTZ.
 */

export const AssignmentStatusSchema = z.enum([
  "not_started",
  "in_progress",
  "complete",
]);
export type AssignmentStatus = z.infer<typeof AssignmentStatusSchema>;

export const ReviewAssignmentSchema = z.object({
  id: z.string().uuid(),
  oc_id: z.string().uuid(),
  reviewer_id: z.string().uuid(),
  status: AssignmentStatusSchema,
  assigned_at: z.string().datetime(),
  started_at: z.string().datetime().nullable(),
  completed_at: z.string().datetime().nullable(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});
export type ReviewAssignment = z.infer<typeof ReviewAssignmentSchema>;

export const CreateAssignmentRequestSchema = z.object({
  oc_id: z.string().uuid(),
  reviewer_id: z.string().uuid(),
});
export type CreateAssignmentRequest = z.infer<
  typeof CreateAssignmentRequestSchema
>;

/**
 * Bulk-assign every OC under a value stream OR a business capability to a
 * single reviewer. Exactly one of `vs_id` / `bc_id` must be provided — the
 * refinement enforces it so the route handler can rely on the discriminator.
 */
export const BulkCreateAssignmentRequestSchema = z
  .object({
    reviewer_id: z.string().uuid(),
    scope: z.object({
      vs_id: z.string().uuid().optional(),
      bc_id: z.string().uuid().optional(),
    }),
  })
  .refine(
    (data) =>
      (data.scope.vs_id ? 1 : 0) + (data.scope.bc_id ? 1 : 0) === 1,
    { message: "scope must contain exactly one of vs_id or bc_id" },
  );
export type BulkCreateAssignmentRequest = z.infer<
  typeof BulkCreateAssignmentRequestSchema
>;

export const UpdateAssignmentRequestSchema = z.object({
  status: AssignmentStatusSchema,
});
export type UpdateAssignmentRequest = z.infer<
  typeof UpdateAssignmentRequestSchema
>;

export const AssignmentListResponseSchema = z.object({
  assignments: z.array(ReviewAssignmentSchema),
});
export type AssignmentListResponse = z.infer<
  typeof AssignmentListResponseSchema
>;

export const AssignmentResponseSchema = z.object({
  assignment: ReviewAssignmentSchema,
});
export type AssignmentResponse = z.infer<typeof AssignmentResponseSchema>;

/**
 * Bulk-create result shape. `skipped_oc_ids` lets the R-04 admin UI show
 * "3 already assigned" with a tooltip listing the conflicting OCs without
 * a second round-trip. Computed in the same transaction as the inserts.
 */
export const BulkCreateAssignmentResponseSchema = z.object({
  created: z.array(ReviewAssignmentSchema),
  skipped: z.number().int().nonnegative(),
  skipped_oc_ids: z.array(z.string().uuid()),
});
export type BulkCreateAssignmentResponse = z.infer<
  typeof BulkCreateAssignmentResponseSchema
>;
