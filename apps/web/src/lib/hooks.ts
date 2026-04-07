import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "./api";
import type { User } from "@heear/shared";

// --- Auth ---
export function useCurrentUser() {
  return useQuery<User>({
    queryKey: ["auth", "me"],
    queryFn: () => apiFetch("/auth/me"),
  });
}

// --- Hierarchy tree ---
export interface TreeNode {
  id: string;
  external_id: string | null;
  type: string;
  title: string;
  display_order: number;
  parent_id: string | null;
  child_count: number;
  group_label?: string | null;
  children?: TreeNode[];
}

export function useFullTree() {
  return useQuery<TreeNode[]>({
    queryKey: ["hierarchy", "tree", "full"],
    queryFn: () => apiFetch("/hierarchy/tree?full=true"),
  });
}

// --- OC detail ---
export interface OcDetail {
  id: string;
  external_id: string | null;
  title: string;
  description: string | null;
  heear_v2_name: string | null;
  product_team_name: string | null;
  educause_name: string | null;
  business_capability_id: string;
  bc_title: string;
  bc_id: string;
  vs_title: string;
  vs_id: string;
  child_counts: {
    business_processes: number;
    configuration_items: number;
    delivery_readiness_checkpoints: number;
    screens_objects: number;
    integration_points: number;
  };
  review_summary: {
    confirmed: number;
    flagged: number;
    unreviewed: number;
    total: number;
  };
  business_processes: BpWithReviews[];
}

export interface BpWithReviews {
  id: string;
  external_id: string | null;
  title: string;
  description: string | null;
  notes: string | null;
  workflow_steps: string | null;
  group_label: string | null;
  display_order: number;
  ci_count: number;
  drc_count: number;
  so_count: number;
  ip_count: number;
  reviews: ContentReview[];
}

export interface ContentReview {
  id: string;
  entity_type: string;
  entity_id: string;
  field_name: string;
  state: "unreviewed" | "confirmed" | "flagged";
  reviewer_id: string | null;
  flag_note: string | null;
  created_at: string;
  updated_at: string;
}

export function useOcDetail(id: string | null) {
  return useQuery<OcDetail>({
    queryKey: ["oc", id],
    queryFn: () => apiFetch(`/hierarchy/oc/${id}`),
    enabled: !!id,
  });
}

// --- Review queue ---
export interface OCSummary {
  id: string;
  external_id: string | null;
  title: string;
  breadcrumb: { vs: string; bc: string };
  progress_pct: number;
  flag_count: number;
  last_touched: string | null;
}

export interface ReviewQueue {
  flagged: OCSummary[];
  in_progress: OCSummary[];
  not_started: OCSummary[];
  complete: OCSummary[];
}

export function useReviewQueue(userId: string | null) {
  return useQuery<ReviewQueue>({
    queryKey: ["review", "queue", userId],
    queryFn: () => apiFetch(`/review/queue?user_id=${userId}`),
    enabled: !!userId,
  });
}

// --- Review mutations ---
export function useSetReviewState() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: {
      entity_type: string;
      entity_id: string;
      field_name: string;
      state: string;
    }) =>
      apiFetch("/review/state", {
        method: "PUT",
        body: JSON.stringify(params),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["oc"] });
      void queryClient.invalidateQueries({ queryKey: ["review"] });
    },
  });
}

export function useFlagContent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: {
      entity_type: string;
      entity_id: string;
      field_name: string;
      flag_note: string;
    }) =>
      apiFetch("/review/flag", {
        method: "PUT",
        body: JSON.stringify(params),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["oc"] });
      void queryClient.invalidateQueries({ queryKey: ["review"] });
    },
  });
}

export function useResolveFlag() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: {
      entity_type: string;
      entity_id: string;
      field_name: string;
    }) =>
      apiFetch("/review/flag", {
        method: "DELETE",
        body: JSON.stringify(params),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["oc"] });
      void queryClient.invalidateQueries({ queryKey: ["review"] });
    },
  });
}
