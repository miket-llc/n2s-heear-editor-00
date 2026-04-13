import { useMemo } from "react";
import type {
  OcDetail,
  BpWithReviews,
  CiWithReviews,
  DrcWithReviews,
  ContentReview,
} from "./hooks";

/**
 * R-05 — The ordered list of reviewable fields for a Review Workspace
 * session. One entry per field; the cursor walks this list via `j`/`k`.
 *
 * Ordering matches the OcDoc rendering so the cursor advances in visual
 * reading order: for each BP in `display_order`, BP fields first
 * (`description` → `workflow_steps` → `notes`), then the BP's CIs in
 * `display_order` (each CI's `configuration_object` → `notes`), then the
 * BP's DRCs in `display_order` (each DRC's `checkpoint_question` →
 * `remediation_hint`).
 *
 * A field is included only if the entity actually has a value for it —
 * there's nothing for a reviewer to bless on a null field, and including
 * it would let the cursor land on a phantom target.
 */

export type ReviewableFieldState = "unreviewed" | "confirmed" | "flagged";

export interface ReviewableField {
  entity_type: "business_process" | "configuration_item" | "delivery_readiness_checkpoint";
  entity_id: string;
  field_name: string;
  /** Which BP this field lives under — used by the workspace to auto-expand. */
  bp_id: string;
  /** The BP title, for the workspace bar's "current position" label. */
  bp_title: string;
  /** Human label for toasts / status line (e.g. "Description"). */
  label: string;
  state: ReviewableFieldState;
}

function reviewStateFor(
  reviews: ContentReview[],
  fieldName: string,
): ReviewableFieldState {
  const match = reviews.find((r) => r.field_name === fieldName);
  return match?.state ?? "unreviewed";
}

/**
 * Build the ordered reviewable-field list for an OC. This is a pure
 * function so callers can memoize it; the hook below is the React entry
 * point that memoizes on the source arrays.
 */
export function buildReviewableFields(
  detail: OcDetail | null | undefined,
  cis: CiWithReviews[] | null | undefined,
  drcs: DrcWithReviews[] | null | undefined,
): ReviewableField[] {
  if (!detail) return [];
  const out: ReviewableField[] = [];
  const cisByBp = new Map<string, CiWithReviews[]>();
  const drcsByBp = new Map<string, DrcWithReviews[]>();

  for (const ci of cis ?? []) {
    const list = cisByBp.get(ci.business_process_id) ?? [];
    list.push(ci);
    cisByBp.set(ci.business_process_id, list);
  }
  for (const drc of drcs ?? []) {
    const list = drcsByBp.get(drc.business_process_id) ?? [];
    list.push(drc);
    drcsByBp.set(drc.business_process_id, list);
  }

  const sortedBps: BpWithReviews[] = [...detail.business_processes].sort(
    (a, b) => a.display_order - b.display_order,
  );

  for (const bp of sortedBps) {
    if (bp.description) {
      out.push({
        entity_type: "business_process",
        entity_id: bp.id,
        field_name: "description",
        bp_id: bp.id,
        bp_title: bp.title,
        label: "Description",
        state: reviewStateFor(bp.reviews, "description"),
      });
    }
    if (bp.workflow_steps) {
      out.push({
        entity_type: "business_process",
        entity_id: bp.id,
        field_name: "workflow_steps",
        bp_id: bp.id,
        bp_title: bp.title,
        label: "Workflow Steps",
        state: reviewStateFor(bp.reviews, "workflow_steps"),
      });
    }
    if (bp.notes) {
      out.push({
        entity_type: "business_process",
        entity_id: bp.id,
        field_name: "notes",
        bp_id: bp.id,
        bp_title: bp.title,
        label: "Notes",
        state: reviewStateFor(bp.reviews, "notes"),
      });
    }

    const bpCis = (cisByBp.get(bp.id) ?? []).sort(
      (a, b) => a.display_order - b.display_order,
    );
    for (const ci of bpCis) {
      if (ci.configuration_object) {
        out.push({
          entity_type: "configuration_item",
          entity_id: ci.id,
          field_name: "configuration_object",
          bp_id: bp.id,
          bp_title: bp.title,
          label: `CI: ${ci.title} — config`,
          state: reviewStateFor(ci.reviews, "configuration_object"),
        });
      }
      if (ci.notes) {
        out.push({
          entity_type: "configuration_item",
          entity_id: ci.id,
          field_name: "notes",
          bp_id: bp.id,
          bp_title: bp.title,
          label: `CI: ${ci.title} — notes`,
          state: reviewStateFor(ci.reviews, "notes"),
        });
      }
    }

    const bpDrcs = (drcsByBp.get(bp.id) ?? []).sort(
      (a, b) => a.display_order - b.display_order,
    );
    for (const drc of bpDrcs) {
      if (drc.checkpoint_question) {
        out.push({
          entity_type: "delivery_readiness_checkpoint",
          entity_id: drc.id,
          field_name: "checkpoint_question",
          bp_id: bp.id,
          bp_title: bp.title,
          label: `DRC: ${drc.title} — checkpoint`,
          state: reviewStateFor(drc.reviews, "checkpoint_question"),
        });
      }
      if (drc.remediation_hint) {
        out.push({
          entity_type: "delivery_readiness_checkpoint",
          entity_id: drc.id,
          field_name: "remediation_hint",
          bp_id: bp.id,
          bp_title: bp.title,
          label: `DRC: ${drc.title} — remediation`,
          state: reviewStateFor(drc.reviews, "remediation_hint"),
        });
      }
    }
  }

  return out;
}

export function useReviewableFields(
  detail: OcDetail | null | undefined,
  cis: CiWithReviews[] | null | undefined,
  drcs: DrcWithReviews[] | null | undefined,
): ReviewableField[] {
  return useMemo(
    () => buildReviewableFields(detail, cis, drcs),
    [detail, cis, drcs],
  );
}

/**
 * Find the next reviewable field after a given cursor position. Skips
 * confirmed fields by default so `j` walks from unreviewed to unreviewed.
 * Pass `includeConfirmed` to walk every field regardless (bound to
 * shift + j/k).
 *
 * Returns the first candidate if `from` is null (used when auto-seeding
 * a workspace session) or the next candidate after `from` in the list.
 * Returns null only when nothing remains — callers use that as the
 * "nothing left to review" signal.
 */
export function nextReviewableField(
  fields: ReviewableField[],
  from: { entity_type: string; entity_id: string; field_name: string } | null,
  direction: "next" | "prev" = "next",
  includeConfirmed = false,
): ReviewableField | null {
  if (fields.length === 0) return null;

  const startIdx = from
    ? fields.findIndex(
        (f) =>
          f.entity_type === from.entity_type &&
          f.entity_id === from.entity_id &&
          f.field_name === from.field_name,
      )
    : -1;

  const step = direction === "next" ? 1 : -1;
  const len = fields.length;
  const begin = startIdx === -1 ? (direction === "next" ? 0 : len - 1) : startIdx + step;

  for (let i = 0; i < len; i++) {
    const idx = (((begin + step * i) % len) + len) % len;
    const candidate = fields[idx];
    if (!candidate) continue;
    if (includeConfirmed || candidate.state !== "confirmed") {
      return candidate;
    }
  }
  return null;
}

/**
 * Count the unreviewed + flagged fields in a list. Drives the workspace
 * bar's "X of Y reviewed" progress string and the `d` "mark done"
 * eligibility gate.
 */
export function reviewProgress(fields: ReviewableField[]): {
  total: number;
  confirmed: number;
  flagged: number;
  unreviewed: number;
} {
  let confirmed = 0;
  let flagged = 0;
  let unreviewed = 0;
  for (const f of fields) {
    if (f.state === "confirmed") confirmed++;
    else if (f.state === "flagged") flagged++;
    else unreviewed++;
  }
  return { total: fields.length, confirmed, flagged, unreviewed };
}
