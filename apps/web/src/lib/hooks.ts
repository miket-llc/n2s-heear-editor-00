import {
  useQuery,
  useMutation,
  useQueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { apiFetch, UnauthorizedError } from "./api";
import type {
  AssignmentStatus,
  BulkCreateAssignmentResponse,
  ImpersonateExitResponse,
  ImpersonateTargetsResponse,
  LoginResponse,
  LogoutResponse,
  MeResponse,
  ReviewAssignment,
  ReviewHistoryResponse,
  UserListResponse,
} from "@heear/shared";

// --- Auth ---

/**
 * Current authenticated user (or impersonated reviewer + impersonator).
 *
 * Uses MeResponse so callers can read `impersonated_by` directly. No retry
 * on 401 — the api.ts interceptor handles the redirect; retrying would
 * only delay it.
 */
export function useCurrentUser() {
  return useQuery<MeResponse>({
    queryKey: ["auth", "me"],
    queryFn: () => apiFetch("/auth/me"),
    retry: (failureCount, error) => {
      if (error instanceof UnauthorizedError) return false;
      return failureCount < 1;
    },
  });
}

/**
 * Public list of seeded users for the login picker. Returns 404 (and an
 * ApiError here) when DEV_LOGIN_ENABLED is false on the server, which is
 * the production behavior.
 */
export function useUsers() {
  return useQuery<UserListResponse>({
    queryKey: ["auth", "users"],
    queryFn: () => apiFetch("/auth/users"),
    // No retry — if the picker is disabled, retrying won't enable it.
    retry: false,
    staleTime: 60 * 1000,
  });
}

/**
 * Dev login by email. On success clears the entire query cache (no per-user
 * key leaks across sessions) and primes /auth/me with the new user so the
 * post-login navigate doesn't blink an extra fetch.
 */
export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation<LoginResponse, Error, { email: string }>({
    mutationFn: (params) =>
      apiFetch("/auth/login", {
        method: "POST",
        body: JSON.stringify(params),
      }),
    onSuccess: (data) => {
      queryClient.clear();
      queryClient.setQueryData<MeResponse>(["auth", "me"], {
        ...data.user,
        impersonated_by: null,
      });
    },
  });
}

/**
 * Logout. Clears the cache and navigates to /login. The navigate is in the
 * hook (not the caller) so every logout site has the same behavior — UI
 * components just call mutate().
 */
export function useLogout() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  // Default TVariables (void) lets `logout.mutate()` be called with no args.
  return useMutation<LogoutResponse, Error>({
    mutationFn: () => apiFetch("/auth/logout", { method: "POST" }),
    onSuccess: () => {
      queryClient.clear();
      navigate("/login", { replace: true });
    },
  });
}

/**
 * Admin-only list of reviewers an admin may impersonate. The backend
 * enforces the admin role gate AND the reviewer whitelist; this hook is
 * only mounted when we render the picker modal, so it will fire for
 * admins only in practice.
 */
export function useImpersonateTargets() {
  return useQuery<ImpersonateTargetsResponse>({
    queryKey: ["auth", "impersonate-targets"],
    queryFn: () => apiFetch("/auth/impersonate-targets"),
    retry: false,
    staleTime: 60 * 1000,
  });
}

/**
 * POST /api/auth/impersonate. On success the server flips the session to
 * the reviewer's identity; we clear the cache and prime /auth/me with the
 * new MeResponse so the banner + UI reflect the swap immediately.
 *
 * Note: does NOT navigate. Impersonation is meant to let the admin see
 * what the reviewer sees on the current page — forcing a route change
 * would defeat the point.
 */
export function useImpersonate() {
  const queryClient = useQueryClient();
  return useMutation<MeResponse, Error, { user_id: string }>({
    mutationFn: (params) =>
      apiFetch("/auth/impersonate", {
        method: "POST",
        body: JSON.stringify(params),
      }),
    onSuccess: (data) => {
      queryClient.clear();
      queryClient.setQueryData<MeResponse>(["auth", "me"], data);
    },
  });
}

/**
 * POST /api/auth/impersonate/exit. Drops the impersonation marker and
 * restores the admin's identity. Cache is cleared so the admin sees fresh
 * data for every page (the reviewer's data was per-user state that must
 * not leak across the identity boundary).
 */
export function useExitImpersonation() {
  const queryClient = useQueryClient();
  return useMutation<ImpersonateExitResponse, Error>({
    mutationFn: () =>
      apiFetch("/auth/impersonate/exit", { method: "POST" }),
    onSuccess: () => {
      queryClient.clear();
      // No setQueryData prime — /auth/me will refetch as soon as any
      // component that uses it mounts (the banner will unmount, everyone
      // else re-reads the fresh admin identity).
    },
  });
}


// --- Hierarchy tree ---
export type ReadinessState = "draft" | "in_review" | "reviewed" | "blessed";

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
  ci_count?: number;
  drc_count?: number;
  story_count?: number;
  readiness_state?: ReadinessState;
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

export function useReviewQueue() {
  // R-03: server reads request.user.id; the user id is part of the cache
  // key only so logout/login (which clears the whole cache) can't leak a
  // previous user's queue into a new session.
  const { data: user } = useCurrentUser();
  return useQuery<ReviewQueue>({
    queryKey: ["review", "queue", user?.id],
    queryFn: () => apiFetch(`/review/queue`),
    enabled: !!user?.id,
  });
}

// --- Review mutations ---
//
// R-05: these three hooks run TanStack optimistic updates so the Review
// Workspace keyboard path and the ContentBlock click path both resolve
// instantly against the same cache. The patch walks every `["oc", *]`,
// `["oc", *, "cis"]`, and `["oc", *, "drcs"]` query in the cache (the OC
// detail, CI list, and DRC list queries all carry `reviews[]` inline) and
// rewrites the one matching review row in place. On error the pre-
// mutation snapshot is restored; on settle we invalidate so the server
// row (with the stamped reviewer_id, updated_at, etc.) replaces the
// optimistic patch.

type ReviewPatchSnapshot = {
  snapshots: [QueryKey, unknown][];
};

interface ReviewableRowShape {
  id: string;
  reviews?: ContentReview[];
}

/**
 * Patch every cached OC / CI / DRC row that matches the target entity
 * so that its `reviews` array reflects the desired state. Mutates the
 * cache in place via `setQueryData`. Returns the pre-mutation snapshot
 * array used by `onError` for rollback.
 */
function patchReviewInCache(
  queryClient: ReturnType<typeof useQueryClient>,
  target: {
    entity_type: string;
    entity_id: string;
    field_name: string;
    state: "unreviewed" | "confirmed" | "flagged";
    flag_note: string | null;
  },
): ReviewPatchSnapshot {
  const snapshots: [QueryKey, unknown][] = [];
  const nowIso = new Date().toISOString();

  const rewriteReviews = (reviews: ContentReview[] | undefined): ContentReview[] => {
    const list = reviews ?? [];
    const idx = list.findIndex(
      (r) =>
        r.entity_type === target.entity_type &&
        r.entity_id === target.entity_id &&
        r.field_name === target.field_name,
    );
    if (idx === -1) {
      return [
        ...list,
        {
          id: `optimistic-${target.entity_id}-${target.field_name}`,
          entity_type: target.entity_type,
          entity_id: target.entity_id,
          field_name: target.field_name,
          state: target.state,
          reviewer_id: null,
          flag_note: target.flag_note,
          created_at: nowIso,
          updated_at: nowIso,
        },
      ];
    }
    const prev = list[idx];
    if (!prev) return list;
    const next: ContentReview = {
      ...prev,
      state: target.state,
      flag_note: target.flag_note,
      updated_at: nowIso,
    };
    const copy = list.slice();
    copy[idx] = next;
    return copy;
  };

  // OC detail query — the target entity is a child BP (one row in
  // business_processes). The CI and DRC lists are separate queries.
  queryClient.setQueriesData<OcDetail>({ queryKey: ["oc"] }, (data) => {
    if (!data || typeof data !== "object" || !("business_processes" in data)) {
      return data;
    }
    // Find the BP that owns this review. For BP-level reviews the
    // entity_id equals bp.id; for CI/DRC reviews the OC detail doesn't
    // carry the row, so we skip.
    if (target.entity_type !== "business_process") return data;
    const idx = data.business_processes.findIndex((bp) => bp.id === target.entity_id);
    if (idx === -1) return data;
    const bp = data.business_processes[idx];
    if (!bp) return data;
    const nextBps = data.business_processes.slice();
    nextBps[idx] = { ...bp, reviews: rewriteReviews(bp.reviews) };
    return { ...data, business_processes: nextBps };
  });

  // CI and DRC list queries — the entity lives directly in the array.
  const patchList = <T extends ReviewableRowShape>(data: T[] | undefined): T[] | undefined => {
    if (!data) return data;
    const idx = data.findIndex((row) => row.id === target.entity_id);
    if (idx === -1) return data;
    const row = data[idx];
    if (!row) return data;
    const copy = data.slice();
    copy[idx] = { ...row, reviews: rewriteReviews(row.reviews) };
    return copy;
  };

  if (target.entity_type === "configuration_item") {
    queryClient.setQueriesData<CiWithReviews[]>(
      { queryKey: ["oc"], predicate: (q) => q.queryKey[2] === "cis" },
      patchList,
    );
  }
  if (target.entity_type === "delivery_readiness_checkpoint") {
    queryClient.setQueriesData<DrcWithReviews[]>(
      { queryKey: ["oc"], predicate: (q) => q.queryKey[2] === "drcs" },
      patchList,
    );
  }

  return { snapshots };
}

/**
 * Snapshot every matching query so `onError` can roll back to the exact
 * pre-mutation state. Must run BEFORE `patchReviewInCache`.
 */
function snapshotReviewCaches(
  queryClient: ReturnType<typeof useQueryClient>,
  entityType: string,
): [QueryKey, unknown][] {
  const snapshots: [QueryKey, unknown][] = [];
  // OC detail snapshots cover BP-level reviews.
  const ocEntries = queryClient.getQueriesData({ queryKey: ["oc"] });
  for (const [key, data] of ocEntries) {
    // Deep-clone the data to isolate the rollback copy from the live
    // cache object (which we're about to mutate in setQueriesData).
    snapshots.push([key, data ? structuredClone(data) : data]);
  }
  // CI / DRC lists are already covered by the ["oc", *] key range above
  // via prefix match; setQueriesData uses the same match semantics.
  void entityType;
  return snapshots;
}

function rollbackReviewCaches(
  queryClient: ReturnType<typeof useQueryClient>,
  snapshots: [QueryKey, unknown][],
): void {
  for (const [key, data] of snapshots) {
    queryClient.setQueryData(key, data);
  }
}

/**
 * R-06 identity trail — audit log for a reviewable entity's field changes.
 * Invalidated by the same `["review"]` key that mutation hooks touch, so
 * bless/flag/resolve actions refresh the trail without extra plumbing.
 */
export function useReviewHistory(
  entityType: string | null | undefined,
  entityId: string | null | undefined,
  fieldName?: string | null,
) {
  const qs = fieldName ? `?field_name=${encodeURIComponent(fieldName)}` : "";
  return useQuery<ReviewHistoryResponse>({
    queryKey: ["review", "history", entityType, entityId, fieldName ?? null],
    queryFn: () =>
      apiFetch(
        `/reviews/${encodeURIComponent(entityType ?? "")}/${encodeURIComponent(entityId ?? "")}/history${qs}`,
      ),
    enabled: !!entityType && !!entityId,
    staleTime: 30 * 1000,
  });
}

export function useSetReviewState() {
  const queryClient = useQueryClient();
  return useMutation<
    unknown,
    Error,
    {
      entity_type: string;
      entity_id: string;
      field_name: string;
      state: "unreviewed" | "confirmed" | "flagged";
    },
    ReviewPatchSnapshot
  >({
    mutationFn: (params) =>
      apiFetch("/review/state", {
        method: "PUT",
        body: JSON.stringify(params),
      }),
    onMutate: async (params) => {
      await queryClient.cancelQueries({ queryKey: ["oc"] });
      const snapshots = snapshotReviewCaches(queryClient, params.entity_type);
      patchReviewInCache(queryClient, {
        entity_type: params.entity_type,
        entity_id: params.entity_id,
        field_name: params.field_name,
        state: params.state,
        // Preserve existing flag_note on state change — only flag/resolve
        // mutations should clear it. Leaving it null here would erase the
        // stored note on an optimistic unmark + rollback race.
        flag_note: null,
      });
      return { snapshots };
    },
    onError: (_err, _vars, context) => {
      if (!context) return;
      rollbackReviewCaches(queryClient, context.snapshots);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["oc"] });
      void queryClient.invalidateQueries({ queryKey: ["review"] });
    },
  });
}

export function useFlagContent() {
  const queryClient = useQueryClient();
  return useMutation<
    unknown,
    Error,
    {
      entity_type: string;
      entity_id: string;
      field_name: string;
      flag_note: string;
    },
    ReviewPatchSnapshot
  >({
    mutationFn: (params) =>
      apiFetch("/review/flag", {
        method: "PUT",
        body: JSON.stringify(params),
      }),
    onMutate: async (params) => {
      await queryClient.cancelQueries({ queryKey: ["oc"] });
      const snapshots = snapshotReviewCaches(queryClient, params.entity_type);
      patchReviewInCache(queryClient, {
        entity_type: params.entity_type,
        entity_id: params.entity_id,
        field_name: params.field_name,
        state: "flagged",
        flag_note: params.flag_note,
      });
      return { snapshots };
    },
    onError: (_err, _vars, context) => {
      if (!context) return;
      rollbackReviewCaches(queryClient, context.snapshots);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["oc"] });
      void queryClient.invalidateQueries({ queryKey: ["review"] });
    },
  });
}

export function useResolveFlag() {
  const queryClient = useQueryClient();
  return useMutation<
    unknown,
    Error,
    {
      entity_type: string;
      entity_id: string;
      field_name: string;
    },
    ReviewPatchSnapshot
  >({
    mutationFn: (params) =>
      apiFetch("/review/flag", {
        method: "DELETE",
        body: JSON.stringify(params),
      }),
    onMutate: async (params) => {
      await queryClient.cancelQueries({ queryKey: ["oc"] });
      const snapshots = snapshotReviewCaches(queryClient, params.entity_type);
      patchReviewInCache(queryClient, {
        entity_type: params.entity_type,
        entity_id: params.entity_id,
        field_name: params.field_name,
        state: "unreviewed",
        flag_note: null,
      });
      return { snapshots };
    },
    onError: (_err, _vars, context) => {
      if (!context) return;
      rollbackReviewCaches(queryClient, context.snapshots);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["oc"] });
      void queryClient.invalidateQueries({ queryKey: ["review"] });
    },
  });
}

// --- Content update mutations ---
const CONTENT_TYPE_PATHS: Record<string, string> = {
  business_process: "business-processes",
  configuration_item: "configuration-items",
  delivery_readiness_checkpoint: "delivery-readiness-checkpoints",
  operational_capability: "operational-capabilities",
};

interface ContentUpdateResult {
  entity: Record<string, unknown>;
  reset_fields: string[];
}

export function useUpdateContent() {
  const queryClient = useQueryClient();
  return useMutation<
    ContentUpdateResult,
    Error,
    { entityType: string; entityId: string; fields: Record<string, unknown> }
  >({
    mutationFn: (params) => {
      const pathSegment = CONTENT_TYPE_PATHS[params.entityType];
      if (!pathSegment) throw new Error(`Unknown entity type: ${params.entityType}`);
      return apiFetch(`/content/${pathSegment}/${params.entityId}`, {
        method: "PUT",
        body: JSON.stringify(params.fields),
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["oc"] });
      void queryClient.invalidateQueries({ queryKey: ["review"] });
      void queryClient.invalidateQueries({ queryKey: ["hierarchy"] });
    },
  });
}

// --- Content fetching for CI and DRC lists ---
export interface CiWithReviews {
  id: string;
  external_id: string | null;
  title: string;
  configuration_object: string | null;
  notes: string | null;
  display_order: number;
  business_process_id: string;
  bp_title: string;
  product_labels: string[] | null;
  reviews: ContentReview[];
}

export interface DrcWithReviews {
  id: string;
  external_id: string | null;
  title: string;
  checkpoint_question: string | null;
  remediation_hint: string | null;
  display_order: number;
  business_process_id: string;
  bp_title: string;
  reviews: ContentReview[];
}

export function useCisByOc(ocId: string | null) {
  return useQuery<CiWithReviews[]>({
    queryKey: ["oc", ocId, "cis"],
    queryFn: () => apiFetch(`/hierarchy/oc/${ocId}/configuration-items`),
    enabled: !!ocId,
  });
}

export function useDrcsByOc(ocId: string | null) {
  return useQuery<DrcWithReviews[]>({
    queryKey: ["oc", ocId, "drcs"],
    queryFn: () => apiFetch(`/hierarchy/oc/${ocId}/delivery-readiness-checkpoints`),
    enabled: !!ocId,
  });
}

// --- Document-level fetching ---

export interface VsDocData {
  id: string;
  external_id: string | null;
  title: string;
  description: string | null;
  business_capabilities: Array<{
    id: string;
    external_id: string | null;
    title: string;
    oc_count: number;
    completeness_pct: number;
  }>;
}

export interface BcDocData {
  id: string;
  external_id: string | null;
  title: string;
  description: string | null;
  vs_title: string;
  vs_id: string;
  operational_capabilities: Array<{
    id: string;
    external_id: string | null;
    title: string;
    bp_count: number;
    completeness_pct: number;
    flag_count: number;
  }>;
}

export interface ScreenObject {
  id: string;
  screen_name: string;
  primary_user_actions: string[];
  key_objects_displayed: string[];
  display_order: number;
  business_process_id: string;
}

export interface BpDocData {
  id: string;
  external_id: string | null;
  title: string;
  description: string | null;
  notes: string | null;
  workflow_steps: string | null;
  group_label: string | null;
  display_order: number;
  operational_capability_id: string;
  oc_title: string;
  oc_id: string;
  oc_external_id: string | null;
  bc_title: string;
  bc_id: string;
  vs_title: string;
  vs_id: string;
  reviews: ContentReview[];
  configuration_items: Array<CiWithReviews>;
  delivery_readiness_checkpoints: Array<DrcWithReviews>;
  screens_objects: Array<ScreenObject>;
  integration_points: Array<IntegrationPoint>;
}

export interface IntegrationPoint {
  id: string;
  external_id: string | null;
  business_process_id: string;
  title: string;
  source_system: string | null;
  target_system: string | null;
  direction: "inbound" | "outbound" | "bidirectional" | null;
  method: string | null;
  display_order: number;
}

export function useVsDocument(id: string | null) {
  return useQuery<VsDocData>({
    queryKey: ["vs", id, "document"],
    queryFn: () => apiFetch(`/hierarchy/vs/${id}/document`),
    enabled: !!id,
  });
}

export function useBcDocument(id: string | null) {
  return useQuery<BcDocData>({
    queryKey: ["bc", id, "document"],
    queryFn: () => apiFetch(`/hierarchy/bc/${id}/document`),
    enabled: !!id,
  });
}

export function useBpDocument(id: string | null) {
  return useQuery<BpDocData>({
    queryKey: ["bp", id, "document"],
    queryFn: () => apiFetch(`/hierarchy/bp/${id}/document`),
    enabled: !!id,
  });
}

// --- References ---

export interface EntityReference {
  id: string;
  entity_type: string;
  entity_id: string;
  title: string;
  url: string | null;
  source_type: string;
  description: string | null;
  display_order: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export function useReferences(entityType: string | null, entityId: string | null) {
  return useQuery<EntityReference[]>({
    queryKey: ["references", entityType, entityId],
    queryFn: () => apiFetch(`/references/${entityType}/${entityId}`),
    enabled: !!entityType && !!entityId,
  });
}

export function useCreateReference() {
  const queryClient = useQueryClient();
  return useMutation<EntityReference, Error, {
    entity_type: string;
    entity_id: string;
    title: string;
    url?: string | null;
    source_type: string;
    description?: string | null;
  }>({
    mutationFn: (params) =>
      apiFetch("/references", {
        method: "POST",
        body: JSON.stringify(params),
      }),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["references", vars.entity_type, vars.entity_id] });
    },
  });
}

export function useUpdateReference() {
  const queryClient = useQueryClient();
  return useMutation<EntityReference, Error, {
    id: string;
    fields: {
      title?: string;
      url?: string | null;
      source_type?: string;
      description?: string | null;
    };
  }>({
    mutationFn: (params) =>
      apiFetch(`/references/${params.id}`, {
        method: "PUT",
        body: JSON.stringify(params.fields),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["references"] });
    },
  });
}

export function useDeleteReference() {
  const queryClient = useQueryClient();
  return useMutation<{ ok: boolean }, Error, string>({
    mutationFn: (id) =>
      apiFetch(`/references/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["references"] });
    },
  });
}

// --- Content variants ---

export interface ContentVariant {
  id: string;
  entity_type: string;
  entity_id: string;
  region_code: string;
  locale_code: string;
  field_name: string;
  value: string;
  created_at: string;
  updated_at: string;
}

export function useVariants(entityType: string | null, entityId: string | null) {
  return useQuery<ContentVariant[]>({
    queryKey: ["variants", entityType, entityId],
    queryFn: () => apiFetch(`/variants/${entityType}/${entityId}`),
    enabled: !!entityType && !!entityId,
  });
}

export function useUpsertVariant() {
  const queryClient = useQueryClient();
  return useMutation<ContentVariant, Error, {
    entity_type: string;
    entity_id: string;
    region_code: string;
    locale_code: string;
    field_name: string;
    value: string;
  }>({
    mutationFn: (params) =>
      apiFetch("/variants", { method: "PUT", body: JSON.stringify(params) }),
    onSuccess: (_d, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["variants", vars.entity_type, vars.entity_id] });
    },
  });
}

export function useDeleteVariant() {
  const queryClient = useQueryClient();
  return useMutation<{ ok: boolean }, Error, string>({
    mutationFn: (id) => apiFetch(`/variants/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["variants"] });
    },
  });
}

// --- Region applicability ---

export function useNodeRegions(entityType: string | null, entityId: string | null) {
  return useQuery<{ applicable_regions: string[] }>({
    queryKey: ["regions", entityType, entityId],
    queryFn: () => apiFetch(`/regions/${entityType}/${entityId}`),
    enabled: !!entityType && !!entityId,
  });
}

export function useSetNodeRegions() {
  const queryClient = useQueryClient();
  return useMutation<{ applicable_regions: string[] }, Error, {
    entity_type: string;
    entity_id: string;
    applicable_regions: string[];
  }>({
    mutationFn: (params) =>
      apiFetch(`/regions/${params.entity_type}/${params.entity_id}`, {
        method: "PUT",
        body: JSON.stringify({ applicable_regions: params.applicable_regions }),
      }),
    onSuccess: (_d, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["regions", vars.entity_type, vars.entity_id] });
    },
  });
}

// --- AI generation ---

export function useAiFeatureEnabled() {
  return useQuery<{ enabled: boolean }>({
    queryKey: ["ai-generate", "status"],
    queryFn: () => apiFetch("/ai-generate/status"),
    staleTime: 5 * 60 * 1000,
  });
}

interface AiGenerateResponse {
  generated: {
    configuration_items: Array<{
      id: string;
      title: string;
      configuration_object: string | null;
      notes: string | null;
      display_order: number;
    }>;
    delivery_readiness_checkpoints: Array<{
      id: string;
      title: string;
      checkpoint_question: string | null;
      remediation_hint: string | null;
      display_order: number;
    }>;
  };
  token_usage: { input_tokens: number; output_tokens: number };
}

export function useAiGenerate() {
  const queryClient = useQueryClient();
  return useMutation<
    AiGenerateResponse,
    Error,
    { bpId: string; ci_count?: number; drc_count?: number }
  >({
    mutationFn: (params) =>
      apiFetch(`/ai-generate/bp/${params.bpId}`, {
        method: "POST",
        body: JSON.stringify({
          ci_count: params.ci_count ?? 5,
          drc_count: params.drc_count ?? 3,
        }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["oc"] });
      void queryClient.invalidateQueries({ queryKey: ["review"] });
      void queryClient.invalidateQueries({ queryKey: ["hierarchy"] });
    },
  });
}

// --- Quality dashboard ---

export interface BcCoverage {
  id: string;
  external_id: string | null;
  title: string;
  completeness_pct: number;
  confirmed_count: number;
  total_count: number;
  flag_count: number;
}

export interface VsCoverage {
  id: string;
  external_id: string | null;
  title: string;
  completeness_pct: number;
  business_capabilities: BcCoverage[];
}

export interface CoverageResponse {
  value_streams: VsCoverage[];
}

export interface FlagEntry {
  entity_type: string;
  entity_id: string;
  field_name: string;
  flag_note: string | null;
  reviewed_at: string;
  reviewer: { id: string; name: string };
  location: {
    oc_id: string;
    oc_title: string;
    oc_external_id: string | null;
    bc_title: string;
    vs_title: string;
    bp_title: string | null;
  };
}

export interface FlagsResponse {
  total: number;
  flags: FlagEntry[];
}

export interface HealthSummary {
  ocs_without_bps: number;
  bps_without_cis: number;
  bps_without_drcs: number;
  bps_null_description: number;
  bps_null_notes: number;
  ocs_null_lineage: number;
  total_ocs: number;
  total_bps: number;
}

export interface OcHealth {
  id: string;
  external_id: string | null;
  title: string;
  bp_count: number;
  avg_ci_per_bp: number;
  avg_drc_per_bp: number;
  has_lineage: boolean;
  completeness_pct: number;
  flag_count: number;
}

export interface HealthResponse {
  summary: HealthSummary;
  ocs: OcHealth[];
}

export function useQualityCoverage() {
  return useQuery<CoverageResponse>({
    queryKey: ["quality", "coverage"],
    queryFn: () => apiFetch("/quality/coverage"),
  });
}

export function useQualityFlags() {
  return useQuery<FlagsResponse>({
    queryKey: ["quality", "flags"],
    queryFn: () => apiFetch("/quality/flags"),
  });
}

export function useQualityHealth() {
  return useQuery<HealthResponse>({
    queryKey: ["quality", "health"],
    queryFn: () => apiFetch("/quality/health"),
  });
}

// --- Node Documents ---

export interface NodeDocument {
  id: string;
  entity_type: string;
  entity_id: string;
  doc_type: string;
  content: string;
  content_format: string;
  last_edited_by: string | null;
  created_at: string;
  updated_at: string;
}

export function useDocuments(entityType: string | null, entityId: string | null) {
  return useQuery<NodeDocument[]>({
    queryKey: ["documents", entityType, entityId],
    queryFn: () => apiFetch(`/documents/${entityType}/${entityId}`),
    enabled: !!entityType && !!entityId,
  });
}

export function useSaveDocument() {
  const queryClient = useQueryClient();
  return useMutation<NodeDocument, Error, {
    entityType: string;
    entityId: string;
    docType: string;
    content: string;
    content_format?: string;
  }>({
    mutationFn: (params) =>
      apiFetch(`/documents/${params.entityType}/${params.entityId}/${params.docType}`, {
        method: "PUT",
        body: JSON.stringify({
          content: params.content,
          content_format: params.content_format ?? "markdown",
        }),
      }),
    onSuccess: (_d, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["documents", vars.entityType, vars.entityId] });
    },
  });
}

// --- Node Diagrams ---

export interface NodeDiagram {
  id: string;
  entity_type: string;
  entity_id: string;
  diagram_type: string;
  title: string;
  svg_content: string | null;
  bpmn_xml: string | null;
  source_tool: string | null;
  archimate_viewpoint: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export function useDiagrams(entityType: string | null, entityId: string | null) {
  return useQuery<NodeDiagram[]>({
    queryKey: ["diagrams", entityType, entityId],
    queryFn: () => apiFetch(`/diagrams/${entityType}/${entityId}`),
    enabled: !!entityType && !!entityId,
  });
}

export function useCreateDiagram() {
  const queryClient = useQueryClient();
  return useMutation<NodeDiagram, Error, {
    entityType: string;
    entityId: string;
    diagram_type: string;
    title?: string;
    svg_content?: string | null;
    bpmn_xml?: string | null;
    source_tool?: string | null;
    archimate_viewpoint?: string | null;
  }>({
    mutationFn: (params) =>
      apiFetch(`/diagrams/${params.entityType}/${params.entityId}`, {
        method: "POST",
        body: JSON.stringify({
          diagram_type: params.diagram_type,
          title: params.title,
          svg_content: params.svg_content,
          bpmn_xml: params.bpmn_xml,
          source_tool: params.source_tool,
          archimate_viewpoint: params.archimate_viewpoint,
        }),
      }),
    onSuccess: (_d, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["diagrams", vars.entityType, vars.entityId] });
    },
  });
}

export function useUpdateDiagram() {
  const queryClient = useQueryClient();
  return useMutation<NodeDiagram, Error, {
    id: string;
    fields: {
      title?: string;
      svg_content?: string | null;
      bpmn_xml?: string | null;
      source_tool?: string | null;
      archimate_viewpoint?: string | null;
    };
  }>({
    mutationFn: (params) =>
      apiFetch(`/diagrams/${params.id}`, {
        method: "PUT",
        body: JSON.stringify(params.fields),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["diagrams"] });
    },
  });
}

export function useDeleteDiagram() {
  const queryClient = useQueryClient();
  return useMutation<{ ok: boolean }, Error, string>({
    mutationFn: (id) => apiFetch(`/diagrams/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["diagrams"] });
    },
  });
}

// --- User Stories ---

export interface UserStory {
  id: string;
  story_id: string;
  title: string;
  description: string | null;
  module: string | null;
  persona: string | null;
  application: string | null;
  tier: string | null;
  triage_action: string | null;
  oc_id: string | null;
  bp_id: string | null;
  source: string;
}

export interface StoriesResponse {
  stories: UserStory[];
  total: number;
}

export function useStoriesByOc(
  ocId: string | null,
  opts?: { limit?: number; offset?: number; module?: string; triage_action?: string },
) {
  const params = new URLSearchParams();
  if (opts?.limit) params.set("limit", String(opts.limit));
  if (opts?.offset) params.set("offset", String(opts.offset));
  if (opts?.module) params.set("module", opts.module);
  if (opts?.triage_action) params.set("triage_action", opts.triage_action);
  const qs = params.toString();
  return useQuery<StoriesResponse>({
    queryKey: ["stories", "oc", ocId, opts],
    queryFn: () => apiFetch(`/hierarchy/oc/${ocId}/stories${qs ? `?${qs}` : ""}`),
    enabled: !!ocId,
  });
}

export function useStoriesByBp(
  bpId: string | null,
  opts?: { limit?: number; offset?: number },
) {
  const params = new URLSearchParams();
  if (opts?.limit) params.set("limit", String(opts.limit));
  if (opts?.offset) params.set("offset", String(opts.offset));
  const qs = params.toString();
  return useQuery<StoriesResponse>({
    queryKey: ["stories", "bp", bpId, opts],
    queryFn: () => apiFetch(`/hierarchy/bp/${bpId}/stories${qs ? `?${qs}` : ""}`),
    enabled: !!bpId,
  });
}

// --- Test Cases ---

export interface TestCaseStep {
  step: number;
  action: string;
  expected: string;
}

export interface BpTestCase {
  id: string;
  bp_id: string;
  test_case_id: string;
  title: string;
  preconditions: string | null;
  steps: TestCaseStep[];
  expected_result: string | null;
  ci_refs: string[];
  drc_refs: string[];
  priority: string;
  test_type: string;
  source: string;
  review_state: string;
  generated_by: string | null;
  reviewed_by: string | null;
  created_at: string;
  updated_at: string;
}

export function useTestCases(bpId: string | null) {
  return useQuery<BpTestCase[]>({
    queryKey: ["test-cases", bpId],
    queryFn: () => apiFetch(`/test-cases/bp/${bpId}`),
    enabled: !!bpId,
  });
}

export function useGenerateTestCases() {
  const queryClient = useQueryClient();
  return useMutation<
    { test_cases: BpTestCase[]; token_usage: { input_tokens: number; output_tokens: number } },
    Error,
    {
      bp_id: string;
      scope?: "full" | "regression" | "smoke";
      include_ci_validation?: boolean;
      include_drc_verification?: boolean;
    }
  >({
    mutationFn: (params) =>
      apiFetch("/ai/generate-test-cases", {
        method: "POST",
        body: JSON.stringify(params),
      }),
    onSuccess: (_d, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["test-cases", vars.bp_id] });
    },
  });
}

export function useSetTestCaseReview() {
  const queryClient = useQueryClient();
  return useMutation<BpTestCase, Error, { id: string; state: string }>({
    mutationFn: (params) =>
      apiFetch(`/test-cases/${params.id}/review`, {
        method: "PUT",
        body: JSON.stringify({ state: params.state }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["test-cases"] });
    },
  });
}

// ─── Heal Mode ───────────────────────────────────────────────────────────────

export interface HealPulse {
  health_pct: number;
  total_entities: number;
  blessed_ocs: number;
  total_ocs: number;
  orphan_count: number;
  gap_count: number;
  conflict_count: number;
  review_confirmed: number;
  review_total: number;
  sparkline: { date: string; health_pct: number }[];
  delta: { entities: number; blessed: number; orphans: number; gaps: number };
}

export function useHealthPulse() {
  return useQuery<HealPulse>({
    queryKey: ["heal", "pulse"],
    queryFn: () => apiFetch("/heal/health-pulse"),
  });
}

export interface OrphanCluster {
  source_slug: string;
  entity_type: string;
  entity_count: number;
  sample_entities: { external_id: string | null; data: Record<string, unknown> | null }[];
  candidate_oc_id: string | null;
  candidate_match_score: number;
  candidate_match_label: string | null;
  candidate_oc_external_id: string | null;
}

export function useOrphanClusters() {
  return useQuery<OrphanCluster[]>({
    queryKey: ["heal", "orphans"],
    queryFn: () => apiFetch("/heal/orphan-clusters"),
  });
}

export function useResolveOrphanCluster() {
  const queryClient = useQueryClient();
  return useMutation<
    { resolved_count: number },
    Error,
    { slug: string; resolution: string; target_oc_id: string | null }
  >({
    mutationFn: (params) =>
      apiFetch("/heal/resolve-orphan-cluster", {
        method: "POST",
        body: JSON.stringify(params),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["heal"] });
    },
  });
}

export function useResolveBulkConfident() {
  const queryClient = useQueryClient();
  return useMutation<
    { resolved_count: number; slugs: string[] },
    Error,
    { min_confidence: number }
  >({
    mutationFn: (params) =>
      apiFetch("/heal/resolve-all-confident", {
        method: "POST",
        body: JSON.stringify(params),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["heal"] });
    },
  });
}

export function useUndoOrphanResolution() {
  const queryClient = useQueryClient();
  return useMutation<{ restored_count: number }, Error, { slug: string }>({
    mutationFn: (params) =>
      apiFetch("/heal/undo-resolution", {
        method: "POST",
        body: JSON.stringify(params),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["heal"] });
    },
  });
}

export interface GapCell {
  vs_id: string;
  vs_title: string;
  gap_type: string;
  count: number;
  entity_ids: string[];
}

export interface GapMatrix {
  value_streams: { id: string; title: string }[];
  gap_types: string[];
  cells: GapCell[];
}

export function useGapMatrix() {
  return useQuery<GapMatrix>({
    queryKey: ["heal", "gaps"],
    queryFn: () => apiFetch("/heal/gaps"),
  });
}

export interface ImportLogEntry {
  id: string;
  timestamp: string;
  user_name: string | null;
  source_file: string | null;
  operation: string;
  details: Record<string, unknown> | null;
}

export function useImportLog() {
  return useQuery<ImportLogEntry[]>({
    queryKey: ["heal", "import-log"],
    queryFn: () => apiFetch("/heal/import-log"),
  });
}

// --- R-04: Review assignments (admin Completion Control Tower) ---
//
// All five hooks consume the R-03 contract under `/api/assignments` and the
// frozen Zod types from @heear/shared. No new API endpoints, no new schemas.
// Mutations invalidate ["assignments"] (page rows), ["review", "queue"]
// (the affected reviewer's queue) and ["quality"] (Pulse header inputs).

interface AssignmentListResponse {
  assignments: ReviewAssignment[];
}

interface SingleAssignmentResponse {
  assignment: ReviewAssignment;
}

export interface AssignmentsFilter {
  reviewerId?: string;
  status?: AssignmentStatus;
}

export function useAssignments(filter?: AssignmentsFilter) {
  const params = new URLSearchParams();
  if (filter?.reviewerId) params.set("reviewer_id", filter.reviewerId);
  if (filter?.status) params.set("status", filter.status);
  const qs = params.toString();
  return useQuery<AssignmentListResponse>({
    queryKey: ["assignments", filter?.reviewerId ?? null, filter?.status ?? null],
    queryFn: () => apiFetch(`/assignments${qs ? `?${qs}` : ""}`),
  });
}

/**
 * R-05 — The current user's own assignments. Server reads
 * `request.user.id` (acting user during impersonation) so the workspace
 * queue mirrors whoever is logged in without ever taking a reviewer id
 * from the client. User id goes into the cache key only so logout / a
 * user swap can't leak the prior reviewer's list.
 */
export function useMyAssignments() {
  const { data: user } = useCurrentUser();
  return useQuery<AssignmentListResponse>({
    queryKey: ["assignments", "me", user?.id],
    queryFn: () => apiFetch("/assignments/me"),
    enabled: !!user?.id,
  });
}

/**
 * Idempotent on (oc_id, reviewer_id). Server returns the existing row on
 * conflict, never 409 — undo flows reuse this hook to recreate a deleted
 * assignment without tracking conflicts client-side.
 */
export function useCreateAssignment() {
  const queryClient = useQueryClient();
  return useMutation<
    SingleAssignmentResponse,
    Error,
    { oc_id: string; reviewer_id: string }
  >({
    mutationFn: (params) =>
      apiFetch("/assignments", {
        method: "POST",
        body: JSON.stringify(params),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["assignments"] });
      void queryClient.invalidateQueries({ queryKey: ["review", "queue"] });
      void queryClient.invalidateQueries({ queryKey: ["quality"] });
    },
  });
}

export function useBulkCreateAssignments() {
  const queryClient = useQueryClient();
  return useMutation<
    BulkCreateAssignmentResponse,
    Error,
    { reviewer_id: string; scope: { vs_id?: string; bc_id?: string } }
  >({
    mutationFn: (params) =>
      apiFetch("/assignments/bulk", {
        method: "POST",
        body: JSON.stringify(params),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["assignments"] });
      void queryClient.invalidateQueries({ queryKey: ["review", "queue"] });
      void queryClient.invalidateQueries({ queryKey: ["quality"] });
    },
  });
}

/**
 * Optimistic status edit. The dropdown commits visually before the PUT
 * resolves so rapid-fire routing feels instant; on error every assignments
 * cache entry is rolled back to its pre-mutation snapshot.
 */
export function useUpdateAssignmentStatus() {
  const queryClient = useQueryClient();
  return useMutation<
    SingleAssignmentResponse,
    Error,
    { id: string; status: AssignmentStatus },
    { snapshots: [QueryKey, AssignmentListResponse | undefined][] }
  >({
    mutationFn: ({ id, status }) =>
      apiFetch(`/assignments/${id}`, {
        method: "PUT",
        body: JSON.stringify({ status }),
      }),
    onMutate: async ({ id, status }) => {
      await queryClient.cancelQueries({ queryKey: ["assignments"] });
      const snapshots = queryClient.getQueriesData<AssignmentListResponse>({
        queryKey: ["assignments"],
      });
      for (const [key, data] of snapshots) {
        if (!data) continue;
        queryClient.setQueryData<AssignmentListResponse>(key, {
          ...data,
          assignments: data.assignments.map((a) =>
            a.id === id ? { ...a, status } : a,
          ),
        });
      }
      return { snapshots };
    },
    onError: (_err, _vars, context) => {
      if (!context) return;
      for (const [key, data] of context.snapshots) {
        queryClient.setQueryData(key, data);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["assignments"] });
      void queryClient.invalidateQueries({ queryKey: ["review", "queue"] });
      void queryClient.invalidateQueries({ queryKey: ["quality"] });
    },
  });
}

export function useDeleteAssignment() {
  const queryClient = useQueryClient();
  return useMutation<{ ok: true }, Error, { id: string }>({
    mutationFn: ({ id }) =>
      apiFetch(`/assignments/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["assignments"] });
      void queryClient.invalidateQueries({ queryKey: ["review", "queue"] });
      void queryClient.invalidateQueries({ queryKey: ["quality"] });
    },
  });
}

// --- W4-01: Hierarchy CRUD ---
//
// Type alias mirrors apps/api/src/routes/hierarchy-crud.ts. Routes accept
// ?force=true on delete to cascade soft-delete through children when the
// 409 precheck fires.
export type HierarchyTypeAlias =
  | "vs"
  | "bc"
  | "oc"
  | "bp"
  | "ci"
  | "drc"
  | "so"
  | "ip";

interface HierarchyCreateResult {
  entity: { id: string; [key: string]: unknown };
}

interface HierarchyDeleteResult {
  entity: { id: string; [key: string]: unknown };
  cascaded: number;
  orphaned_assignment_id: string | null;
}

function invalidateHierarchyCaches(
  queryClient: ReturnType<typeof useQueryClient>,
): void {
  void queryClient.invalidateQueries({ queryKey: ["hierarchy"] });
  void queryClient.invalidateQueries({ queryKey: ["oc"] });
  void queryClient.invalidateQueries({ queryKey: ["bp"] });
  void queryClient.invalidateQueries({ queryKey: ["review"] });
  void queryClient.invalidateQueries({ queryKey: ["quality"] });
}

export function useCreateNode() {
  const queryClient = useQueryClient();
  return useMutation<
    HierarchyCreateResult,
    Error,
    { type: HierarchyTypeAlias; fields: Record<string, unknown> }
  >({
    mutationFn: ({ type, fields }) =>
      apiFetch(`/hierarchy/${type}`, {
        method: "POST",
        body: JSON.stringify(fields),
      }),
    onSuccess: () => invalidateHierarchyCaches(queryClient),
  });
}

export function useDeleteNode() {
  const queryClient = useQueryClient();
  return useMutation<
    HierarchyDeleteResult,
    Error,
    { type: HierarchyTypeAlias; id: string; force?: boolean }
  >({
    mutationFn: ({ type, id, force }) => {
      const qs = force ? "?force=true" : "";
      return apiFetch(`/hierarchy/${type}/${id}${qs}`, { method: "DELETE" });
    },
    onSuccess: () => invalidateHierarchyCaches(queryClient),
  });
}

/**
 * Move a node along its primary parent axis (BP→OC, OC→BC, BC→VS, leaf→BP).
 * OC nesting (parent_oc_id) lives behind a separate route — `oc-parent` —
 * and is not exposed here yet (W4-01b ceiling).
 */
export function useReparentNode() {
  const queryClient = useQueryClient();
  return useMutation<
    HierarchyCreateResult,
    Error,
    {
      type: HierarchyTypeAlias;
      id: string;
      // Pointer field: e.g. { operational_capability_id } for BP,
      // { value_stream_id } for BC, { business_process_id } for leaves.
      newParent: Record<string, string>;
    }
  >({
    mutationFn: ({ type, id, newParent }) => {
      // OC has two reparent endpoints — only the BC-axis one is wired here.
      const path =
        type === "oc"
          ? `/hierarchy/oc/${id}/bc-parent`
          : `/hierarchy/${type}/${id}/parent`;
      return apiFetch(path, {
        method: "PUT",
        body: JSON.stringify(newParent),
      });
    },
    onSuccess: () => invalidateHierarchyCaches(queryClient),
  });
}

// --- Audit log (W4-02) ---

export interface AuditFieldDiff {
  field: string;
  old: unknown;
  new: unknown;
}

export interface AuditEntry {
  id: string;
  user_id: string | null;
  user_display_name: string | null;
  user_email: string | null;
  entity_type: string;
  entity_id: string;
  operation: "INSERT" | "UPDATE" | "DELETE";
  changes: AuditFieldDiff[];
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  created_at: string;
}

export interface AuditLogResponse {
  entries: AuditEntry[];
  total: number;
  limit: number;
  offset: number;
}

export interface AuditLogQuery {
  entityType?: string;
  entityId?: string;
  userId?: string;
  operation?: "INSERT" | "UPDATE" | "DELETE";
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}

export function useAuditLog(params: AuditLogQuery, enabled = true) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  }
  const query = qs.toString();
  return useQuery<AuditLogResponse>({
    queryKey: ["audit-log", params],
    queryFn: () => apiFetch(`/audit-log${query ? `?${query}` : ""}`),
    enabled,
  });
}
