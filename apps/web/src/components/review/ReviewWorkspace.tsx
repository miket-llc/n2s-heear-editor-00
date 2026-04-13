import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ErrorBoundary } from "../ErrorBoundary";
import { OcDoc } from "../OcDoc";
import {
  useCisByOc,
  useCurrentUser,
  useDrcsByOc,
  useFlagContent,
  useMyAssignments,
  useOcDetail,
  useResolveFlag,
  useReviewQueue,
  useSetReviewState,
  useUpdateAssignmentStatus,
} from "../../lib/hooks";
import { useAppStore } from "../../store/app-store";
import {
  nextReviewableField,
  reviewProgress,
  useReviewableFields,
} from "../../lib/use-reviewable-fields";
import type { ReviewableField } from "../../lib/use-reviewable-fields";
import {
  useReviewWorkspaceKeys,
  type ReviewKeyAction,
} from "../../lib/use-review-workspace-keys";
import { ReviewQueue } from "./ReviewQueue";
import { ReviewHistory } from "./ReviewHistory";
import { ReviewWorkspaceBar } from "./ReviewWorkspaceBar";
import {
  ReviewSuccessToast,
  type ReviewToastSpec,
} from "./ReviewSuccessToast";
import { ReviewHelpOverlay } from "./ReviewHelpOverlay";

/**
 * R-05 — Review Workspace root.
 *
 * Mounts when `activeMode === "review"`. Replaces the shared
 * Navigator + document split for this mode so R-10's regression fence
 * (Review mode does not mount `<Navigator>`) holds. Distinct shell,
 * distinct queue pane, distinct keyboard-first interaction model —
 * but it delegates document rendering to the existing OcDoc so the
 * locked design language (lineage bar, section review bar, content
 * state colors) stays authoritative.
 *
 * Terminology note: the R-05 brief called this a "cockpit"
 * metaphorically. In the product stack "the cockpit" means the
 * downstream consulting workflow, so this file and every identifier
 * uses "workspace" — see plan file for the full terminology note.
 */

interface FlagDraft {
  field: ReviewableField;
  note: string;
}

export function ReviewWorkspace() {
  const { ocId: ocIdParam } = useParams<{ ocId?: string }>();
  const navigate = useNavigate();

  const reviewCursor = useAppStore((s) => s.reviewCursor);
  const setReviewCursor = useAppStore((s) => s.setReviewCursor);
  const setSelectedNode = useAppStore((s) => s.setSelectedNode);

  const { data: me } = useCurrentUser();
  const { data: queue } = useReviewQueue();
  const { data: assignmentsResp } = useMyAssignments();

  const ocId = ocIdParam ?? null;
  const { data: ocDetail, isLoading: ocLoading, error: ocError } = useOcDetail(ocId);
  const { data: cis } = useCisByOc(ocId);
  const { data: drcs } = useDrcsByOc(ocId);

  const fields = useReviewableFields(ocDetail, cis, drcs);
  const progress = useMemo(() => reviewProgress(fields), [fields]);

  const setReviewState = useSetReviewState();
  const flagContent = useFlagContent();
  const resolveFlag = useResolveFlag();
  const updateAssignmentStatus = useUpdateAssignmentStatus();

  const [toast, setToast] = useState<ReviewToastSpec | null>(null);
  const toastSeq = useRef(0);
  const [helpOpen, setHelpOpen] = useState(false);
  const [flagDraft, setFlagDraft] = useState<FlagDraft | null>(null);

  const impersonating = !!me?.impersonated_by;
  const myAssignments = useMemo(
    () => assignmentsResp?.assignments ?? [],
    [assignmentsResp],
  );
  const currentAssignment = useMemo(
    () => myAssignments.find((a) => a.oc_id === ocId) ?? null,
    [myAssignments, ocId],
  );

  // Sync selectedNode from the URL so OcDoc's internal breadcrumb
  // navigation / cache keys resolve correctly. Also clears any prior
  // selection from Explore mode.
  useEffect(() => {
    if (!ocId) {
      setSelectedNode(null);
      return;
    }
    setSelectedNode({ type: "operational_capability", id: ocId });
  }, [ocId, setSelectedNode]);

  // Clear the cursor whenever the OC changes so stale focus from the
  // previous OC doesn't leak across. The next effect re-seeds it.
  useEffect(() => {
    setReviewCursor(null);
    setFlagDraft(null);
  }, [ocId, setReviewCursor]);

  // Auto-seed the cursor to the first unreviewed field once the OC
  // data has landed. If all fields are confirmed we leave the cursor
  // null and the workspace bar surfaces the "mark done" CTA instead.
  useEffect(() => {
    if (!ocId || fields.length === 0) return;
    if (reviewCursor && reviewCursor.entity_id) return; // already seeded
    const seed = nextReviewableField(fields, null);
    if (!seed) return;
    setReviewCursor({
      entity_type: seed.entity_type,
      entity_id: seed.entity_id,
      field_name: seed.field_name,
      bp_id: seed.bp_id,
    });
  }, [ocId, fields, reviewCursor, setReviewCursor]);

  // Derive the currently-focused field object from the cursor so the
  // workspace bar and auto-expand logic have a real reference.
  const currentField = useMemo<ReviewableField | null>(() => {
    if (!reviewCursor) return null;
    return (
      fields.find(
        (f) =>
          f.entity_type === reviewCursor.entity_type &&
          f.entity_id === reviewCursor.entity_id &&
          f.field_name === reviewCursor.field_name,
      ) ?? null
    );
  }, [fields, reviewCursor]);

  const showToast = useCallback((spec: Omit<ReviewToastSpec, "seq">) => {
    toastSeq.current += 1;
    setToast({ ...spec, seq: toastSeq.current });
  }, []);

  const advanceCursor = useCallback(
    (direction: "next" | "prev", includeConfirmed: boolean) => {
      if (fields.length === 0) return;
      const next = nextReviewableField(
        fields,
        reviewCursor
          ? {
              entity_type: reviewCursor.entity_type,
              entity_id: reviewCursor.entity_id,
              field_name: reviewCursor.field_name,
            }
          : null,
        direction,
        includeConfirmed,
      );
      if (!next) {
        showToast({
          kind: "complete",
          label: "No unreviewed fields remaining",
        });
        return;
      }
      setReviewCursor({
        entity_type: next.entity_type,
        entity_id: next.entity_id,
        field_name: next.field_name,
        bp_id: next.bp_id,
      });
    },
    [fields, reviewCursor, setReviewCursor, showToast],
  );

  // Stamp the assignment as in_progress on the reviewer's first
  // action. Idempotent: once the assignment is past `not_started` we
  // never re-fire. Fire-and-forget — failure does not block the user.
  const maybeStampInProgress = useCallback(() => {
    if (!currentAssignment) return;
    if (currentAssignment.status !== "not_started") return;
    if (impersonating) return;
    updateAssignmentStatus.mutate({
      id: currentAssignment.id,
      status: "in_progress",
    });
  }, [currentAssignment, impersonating, updateAssignmentStatus]);

  const allOcs = useMemo(() => {
    if (!queue) return [] as string[];
    return [
      ...queue.flagged,
      ...queue.in_progress,
      ...queue.not_started,
      ...queue.complete,
    ].map((o) => o.id);
  }, [queue]);

  const jumpOc = useCallback(
    (direction: 1 | -1) => {
      if (allOcs.length === 0) return;
      const currentIdx = ocId ? allOcs.indexOf(ocId) : -1;
      const nextIdx =
        currentIdx === -1
          ? direction === 1
            ? 0
            : allOcs.length - 1
          : (currentIdx + direction + allOcs.length) % allOcs.length;
      const target = allOcs[nextIdx];
      if (target) navigate(`/queue/${target}`);
    },
    [allOcs, ocId, navigate],
  );

  const handleAction = useCallback(
    (action: ReviewKeyAction) => {
      if (action.type === "toggleHelp") {
        setHelpOpen((v) => !v);
        return;
      }
      if (action.type === "escape") {
        if (helpOpen) {
          setHelpOpen(false);
          return;
        }
        if (flagDraft) {
          setFlagDraft(null);
          return;
        }
        return;
      }
      if (helpOpen || flagDraft) return;

      if (action.type === "next" || action.type === "prev") {
        advanceCursor(
          action.type === "next" ? "next" : "prev",
          action.includeConfirmed,
        );
        return;
      }

      if (action.type === "nextOc") {
        jumpOc(1);
        return;
      }
      if (action.type === "prevOc") {
        jumpOc(-1);
        return;
      }

      if (impersonating) {
        showToast({
          kind: "error",
          label: "Read-only while impersonating",
          detail: "Exit impersonation to edit",
        });
        return;
      }

      if (action.type === "confirm") {
        if (!currentField) return;
        if (currentField.state === "confirmed") {
          advanceCursor("next", false);
          return;
        }
        maybeStampInProgress();
        setReviewState.mutate(
          {
            entity_type: currentField.entity_type,
            entity_id: currentField.entity_id,
            field_name: currentField.field_name,
            state: "confirmed",
          },
          {
            onError: (err) => {
              showToast({ kind: "error", label: err.message });
            },
            onSuccess: () => {
              showToast({
                kind: "confirm",
                label: "Confirmed",
                detail: `${currentField.bp_title} \u00B7 ${currentField.label}`,
              });
              advanceCursor("next", false);
            },
          },
        );
        return;
      }

      if (action.type === "flag") {
        if (!currentField) return;
        setFlagDraft({ field: currentField, note: "" });
        return;
      }

      if (action.type === "unmark") {
        if (!currentField || currentField.state !== "confirmed") return;
        maybeStampInProgress();
        setReviewState.mutate(
          {
            entity_type: currentField.entity_type,
            entity_id: currentField.entity_id,
            field_name: currentField.field_name,
            state: "unreviewed",
          },
          {
            onError: (err) => {
              showToast({ kind: "error", label: err.message });
            },
            onSuccess: () => {
              showToast({
                kind: "resolve",
                label: "Unmarked",
                detail: `${currentField.bp_title} \u00B7 ${currentField.label}`,
              });
            },
          },
        );
        return;
      }

      if (action.type === "resolve") {
        if (!currentField || currentField.state !== "flagged") return;
        maybeStampInProgress();
        resolveFlag.mutate(
          {
            entity_type: currentField.entity_type,
            entity_id: currentField.entity_id,
            field_name: currentField.field_name,
          },
          {
            onError: (err) => {
              showToast({ kind: "error", label: err.message });
            },
            onSuccess: () => {
              showToast({
                kind: "resolve",
                label: "Flag resolved",
                detail: `${currentField.bp_title} \u00B7 ${currentField.label}`,
              });
              advanceCursor("next", false);
            },
          },
        );
        return;
      }

      if (action.type === "markDone") {
        handleMarkDone();
        return;
      }
    },
    [
      helpOpen,
      flagDraft,
      advanceCursor,
      jumpOc,
      impersonating,
      currentField,
      maybeStampInProgress,
      setReviewState,
      resolveFlag,
      showToast,
    ],
  );

  // Read-only gate blocks mutations whenever impersonating, no
  // current assignment exists, or the user is currently editing a
  // flag note (the flag draft owns the text-input focus).
  const keysEnabled = !impersonating && !flagDraft && !helpOpen;

  useReviewWorkspaceKeys({
    enabled: true, // we still want ? and escape even when mutations are gated
    onAction: (action) => {
      if (!keysEnabled) {
        // Allow only help + escape while gated.
        if (action.type === "toggleHelp" || action.type === "escape") {
          handleAction(action);
        }
        return;
      }
      handleAction(action);
    },
  });

  const canComplete =
    !!currentAssignment &&
    currentAssignment.status !== "complete" &&
    progress.total > 0 &&
    progress.confirmed === progress.total &&
    progress.flagged === 0;

  function handleMarkDone() {
    if (!currentAssignment || !canComplete || impersonating) return;
    updateAssignmentStatus.mutate(
      { id: currentAssignment.id, status: "complete" },
      {
        onError: (err) => {
          showToast({ kind: "error", label: err.message });
        },
        onSuccess: () => {
          showToast({
            kind: "complete",
            label: "Assignment complete",
            detail: ocDetail?.title ?? "",
          });
          jumpOc(1);
        },
      },
    );
  }

  const handleSubmitFlag = () => {
    if (!flagDraft) return;
    const trimmed = flagDraft.note.trim();
    if (!trimmed) return;
    const { field } = flagDraft;
    maybeStampInProgress();
    flagContent.mutate(
      {
        entity_type: field.entity_type,
        entity_id: field.entity_id,
        field_name: field.field_name,
        flag_note: trimmed,
      },
      {
        onError: (err) => {
          showToast({ kind: "error", label: err.message });
        },
        onSuccess: () => {
          showToast({
            kind: "flag",
            label: "Flagged",
            detail: `${field.bp_title} \u00B7 ${field.label}`,
          });
          setFlagDraft(null);
          advanceCursor("next", false);
        },
      },
    );
  };

  const forceExpandedBpIds = useMemo(() => {
    const set = new Set<string>();
    if (currentField) set.add(currentField.bp_id);
    return set;
  }, [currentField]);

  const focusedField = currentField
    ? {
        entity_type: currentField.entity_type,
        entity_id: currentField.entity_id,
        field_name: currentField.field_name,
      }
    : null;

  const readOnlyReason = impersonating
    ? "Read-only while impersonating"
    : !currentAssignment && ocId
      ? "Not assigned to you"
      : undefined;

  const mutationInFlight =
    setReviewState.isPending ||
    flagContent.isPending ||
    resolveFlag.isPending ||
    updateAssignmentStatus.isPending;

  return (
    <div className="review-workspace" data-testid="review-workspace">
      <aside
        className="review-workspace-queue-pane"
        aria-label="Assigned review queue"
      >
        <ErrorBoundary fallbackLabel="Queue failed to load">
          <ReviewQueue activeOcId={ocId} />
        </ErrorBoundary>
      </aside>

      <main
        id="main-content"
        className="review-workspace-main"
        aria-label="Review workspace"
      >
        <ErrorBoundary fallbackLabel="Document failed to load">
          {!ocId && (
            <div className="review-workspace-empty">
              <div className="review-workspace-empty-title">
                Pick an assigned OC
              </div>
              <div className="review-workspace-empty-hint">
                Select a queue item on the left or press <kbd>n</kbd> to
                jump to the next one. Press <kbd>?</kbd> for the full
                shortcut list.
              </div>
            </div>
          )}
          {ocId && ocLoading && (
            <div className="editor-empty">
              <div className="editor-empty-hint">Loading...</div>
            </div>
          )}
          {ocId && ocError && (
            <div className="error-boundary">
              <div className="error-boundary-icon">!</div>
              <div className="error-boundary-label">Failed to load OC</div>
              <div className="error-boundary-detail">{ocError.message}</div>
            </div>
          )}
          {ocId && ocDetail && (
            <OcDoc
              detail={ocDetail}
              forceExpandedBpIds={forceExpandedBpIds}
              focusedField={focusedField}
            />
          )}
        </ErrorBoundary>
      </main>

      <aside
        className="review-workspace-history-pane"
        aria-label="Field activity history"
      >
        <ErrorBoundary fallbackLabel="History failed to load">
          <ReviewHistory
            entityType={currentField?.entity_type ?? null}
            entityId={currentField?.entity_id ?? null}
            fieldName={currentField?.field_name ?? null}
            fieldLabel={
              currentField
                ? `${currentField.bp_title} \u00B7 ${currentField.label}`
                : null
            }
          />
        </ErrorBoundary>
      </aside>

      {ocId && (
        <ReviewWorkspaceBar
          progress={progress}
          currentField={currentField}
          canComplete={canComplete}
          readOnly={impersonating || !currentAssignment}
          readOnlyReason={readOnlyReason}
          marking={mutationInFlight}
          onMarkDone={handleMarkDone}
          onOpenHelp={() => setHelpOpen(true)}
        />
      )}

      <ReviewSuccessToast toast={toast} onDismiss={() => setToast(null)} />

      <ReviewHelpOverlay open={helpOpen} onClose={() => setHelpOpen(false)} />

      {flagDraft && (
        <div
          className="review-flag-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Flag field"
          data-testid="review-flag-modal"
        >
          <div className="review-flag-modal-panel">
            <div className="review-flag-modal-header">
              <div className="review-flag-modal-title">
                Flag {flagDraft.field.bp_title} &rsaquo;{" "}
                {flagDraft.field.label}
              </div>
              <button
                type="button"
                className="review-flag-modal-close"
                onClick={() => setFlagDraft(null)}
                aria-label="Cancel flag"
              >
                &times;
              </button>
            </div>
            <textarea
              className="review-flag-modal-textarea"
              placeholder="Describe the issue or correction needed..."
              autoFocus
              value={flagDraft.note}
              onChange={(e) =>
                setFlagDraft({ ...flagDraft, note: e.target.value })
              }
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmitFlag();
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  setFlagDraft(null);
                }
              }}
              rows={4}
            />
            <div className="review-flag-modal-actions">
              <button
                type="button"
                className="state-btn"
                onClick={() => setFlagDraft(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="state-btn flag"
                onClick={handleSubmitFlag}
                disabled={!flagDraft.note.trim()}
              >
                Submit flag
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
