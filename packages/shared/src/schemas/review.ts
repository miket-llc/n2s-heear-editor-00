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

// Review-assignment schemas live in ./assignments.ts (R-03). The previous
// stubs that lived here had no consumers and were superseded by the
// expanded R-03 contract.

// --- Review History (R-06 Identity Trail) ---
export const ReviewHistoryEntrySchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid().nullable(),
  display_name: z.string().nullable(),
  operation: z.string(),
  field_name: z.string(),
  old_state: z.string().nullable(),
  new_state: z.string().nullable(),
  flag_note: z.string().nullable(),
  created_at: z.string(),
});
export type ReviewHistoryEntry = z.infer<typeof ReviewHistoryEntrySchema>;

export const ReviewHistoryResponseSchema = z.object({
  entries: z.array(ReviewHistoryEntrySchema),
  limit: z.number().int().nonnegative(),
  offset: z.number().int().nonnegative(),
});
export type ReviewHistoryResponse = z.infer<typeof ReviewHistoryResponseSchema>;
