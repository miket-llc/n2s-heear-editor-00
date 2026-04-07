import { z } from "zod";

// --- Content Review State ---
export const ReviewStateSchema = z.enum(["unreviewed", "confirmed", "flagged"]);
export type ReviewState = z.infer<typeof ReviewStateSchema>;

export const ContentReviewSchema = z.object({
  id: z.string().uuid(),
  entity_type: z.string().min(1),
  entity_id: z.string().uuid(),
  field_name: z.string().min(1),
  state: ReviewStateSchema,
  reviewer_id: z.string().uuid().nullable(),
  flag_note: z.string().nullable(),
  resolved_at: z.string().datetime().nullable(),
  resolved_by: z.string().uuid().nullable(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});
export type ContentReview = z.infer<typeof ContentReviewSchema>;

export const SetReviewStateSchema = z.object({
  entity_type: z.string().min(1),
  entity_id: z.string().uuid(),
  field_name: z.string().min(1),
  state: ReviewStateSchema,
  flag_note: z.string().nullable().optional(),
});
export type SetReviewState = z.infer<typeof SetReviewStateSchema>;

// --- Review Assignment ---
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

export const CreateAssignmentSchema = z.object({
  oc_id: z.string().uuid(),
  reviewer_id: z.string().uuid(),
});
export type CreateAssignment = z.infer<typeof CreateAssignmentSchema>;
