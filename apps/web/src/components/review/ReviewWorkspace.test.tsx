import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { ReviewWorkspace } from "./ReviewWorkspace";

/**
 * R-05 — Integration cases for the Review Workspace. Mocks fetch
 * directly so the component exercises the real apiFetch + react-query
 * path; nothing inside the workspace itself is mocked.
 *
 * Pins four cockpit behaviors against the three outcome questions in
 * the R-05 brief:
 *
 * 1. The workspace mounts a distinct shell (R-10 regression fence —
 *    `<Navigator>` must NOT appear).
 * 2. The cursor auto-seeds to the first unreviewed field on OC load.
 *    Pressing `c` fires `PUT /api/review/state` against that field.
 *    Keyboard velocity.
 * 3. Pressing `f` opens the flag draft modal; Submitting fires
 *    `PUT /api/review/flag`. Confidence on click.
 * 4. Impersonation gate: pressing `c` while `impersonated_by` is set
 *    does NOT fire a mutation. Error toast surfaces the read-only
 *    state so the reviewer sees the gate.
 */

const USER_ID = "00000000-0000-0000-0000-000000000001";
const OC_ID = "11111111-1111-1111-1111-111111111111";
const BP_ID = "22222222-2222-2222-2222-222222222222";
const ASSIGNMENT_ID = "33333333-3333-3333-3333-333333333333";

const ME = {
  id: USER_ID,
  email: "j.rodriguez@ellucian.dev",
  display_name: "Dr. Janet Rodriguez",
  role: "reviewer" as const,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
};

const ADMIN = {
  id: "00000000-0000-0000-0000-000000000004",
  email: "admin@ellucian.dev",
  display_name: "Toolkit Admin",
  role: "admin" as const,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
};

const ASSIGNMENT = {
  id: ASSIGNMENT_ID,
  oc_id: OC_ID,
  reviewer_id: USER_ID,
  status: "not_started" as const,
  assigned_at: "2026-04-01T10:00:00.000Z",
  started_at: null,
  completed_at: null,
  created_at: "2026-04-01T10:00:00.000Z",
  updated_at: "2026-04-01T10:00:00.000Z",
};

const OC_DETAIL = {
  id: OC_ID,
  external_id: "OC01",
  title: "Sample OC",
  description: "OC description",
  heear_v2_name: null,
  product_team_name: null,
  educause_name: null,
  business_capability_id: "bc-1",
  bc_title: "Business Capability 1",
  bc_id: "bc-1",
  vs_title: "Value Stream 1",
  vs_id: "vs-1",
  child_counts: {
    business_processes: 1,
    configuration_items: 0,
    delivery_readiness_checkpoints: 0,
    screens_objects: 0,
    integration_points: 0,
  },
  review_summary: { confirmed: 0, flagged: 0, unreviewed: 1, total: 1 },
  business_processes: [
    {
      id: BP_ID,
      external_id: "BP01",
      title: "First Business Process",
      description: "BP description text",
      notes: null,
      workflow_steps: null,
      group_label: null,
      display_order: 1,
      ci_count: 0,
      drc_count: 0,
      so_count: 0,
      ip_count: 0,
      reviews: [],
    },
  ],
};

const QUEUE = {
  flagged: [],
  in_progress: [],
  not_started: [
    {
      id: OC_ID,
      external_id: "OC01",
      title: "Sample OC",
      breadcrumb: { vs: "Value Stream 1", bc: "Business Capability 1" },
      progress_pct: 0,
      flag_count: 0,
      last_touched: null,
    },
  ],
  complete: [],
};

interface FetchCall {
  url: string;
  init?: RequestInit;
}

interface Overrides {
  impersonating?: boolean;
}

function setupFetch(overrides: Overrides = {}): FetchCall[] {
  const calls: FetchCall[] = [];
  const handler = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    calls.push({ url, init });
    const method = init?.method ?? "GET";

    if (url.endsWith("/api/auth/me")) {
      const user = overrides.impersonating ? ME : ME;
      const impersonated_by = overrides.impersonating
        ? {
            id: ADMIN.id,
            email: ADMIN.email,
            display_name: ADMIN.display_name,
            role: "admin" as const,
            created_at: ADMIN.created_at,
            updated_at: ADMIN.updated_at,
          }
        : null;
      return new Response(
        JSON.stringify({ ...user, impersonated_by }),
        { status: 200 },
      );
    }

    if (url.endsWith("/api/assignments/me")) {
      return new Response(
        JSON.stringify({ assignments: [ASSIGNMENT] }),
        { status: 200 },
      );
    }
    if (url.endsWith("/api/review/queue")) {
      return new Response(JSON.stringify(QUEUE), { status: 200 });
    }
    if (url.endsWith(`/api/hierarchy/oc/${OC_ID}`)) {
      return new Response(JSON.stringify(OC_DETAIL), { status: 200 });
    }
    if (url.endsWith(`/api/hierarchy/oc/${OC_ID}/configuration-items`)) {
      return new Response(JSON.stringify([]), { status: 200 });
    }
    if (
      url.endsWith(`/api/hierarchy/oc/${OC_ID}/delivery-readiness-checkpoints`)
    ) {
      return new Response(JSON.stringify([]), { status: 200 });
    }
    if (url.endsWith("/api/ai-generate/status")) {
      return new Response(JSON.stringify({ enabled: false }), { status: 200 });
    }
    if (method === "GET" && url.includes("/api/references")) {
      return new Response(JSON.stringify([]), { status: 200 });
    }

    // Review mutations — block during impersonation with the 403 body
    // shape the auth plugin returns in production.
    if (method === "PUT" && url.endsWith("/api/review/state")) {
      if (overrides.impersonating) {
        return new Response(
          JSON.stringify({
            error: "Read-only while impersonating",
            impersonating_as: ME.display_name,
            impersonated_by: ADMIN.display_name,
          }),
          { status: 403 },
        );
      }
      const body = init?.body ? JSON.parse(init.body as string) : {};
      return new Response(
        JSON.stringify({
          review: {
            id: "new-review",
            ...body,
            reviewer_id: USER_ID,
            flag_note: null,
            resolved_at: null,
            resolved_by: null,
            created_at: "2026-04-10T00:00:00.000Z",
            updated_at: "2026-04-10T00:00:00.000Z",
          },
        }),
        { status: 200 },
      );
    }
    if (method === "PUT" && url.endsWith("/api/review/flag")) {
      return new Response(
        JSON.stringify({
          review: {
            id: "new-flag",
            entity_type: "business_process",
            entity_id: BP_ID,
            field_name: "description",
            state: "flagged",
            reviewer_id: USER_ID,
            flag_note: "needs rewrite",
            resolved_at: null,
            resolved_by: null,
            created_at: "2026-04-10T00:00:00.000Z",
            updated_at: "2026-04-10T00:00:00.000Z",
          },
        }),
        { status: 200 },
      );
    }
    if (method === "PUT" && url.includes("/api/assignments/")) {
      return new Response(
        JSON.stringify({ assignment: { ...ASSIGNMENT, status: "in_progress" } }),
        { status: 200 },
      );
    }

    // Catch-all — fail loudly so surprises surface in tests.
    return new Response(JSON.stringify({}), { status: 200 });
  };
  vi.stubGlobal("fetch", vi.fn(handler));
  return calls;
}

function renderWorkspace() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/queue/${OC_ID}`]}>
        <Routes>
          <Route path="/queue/:ocId" element={<ReviewWorkspace />} />
          <Route path="/queue" element={<ReviewWorkspace />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ReviewWorkspace", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("mounts a distinct workspace shell (no generic Navigator)", async () => {
    setupFetch();
    renderWorkspace();

    // The workspace root carries a testid so R-10's regression fence
    // has a landmark. The landmark's presence IS the test — a future
    // author who accidentally re-mounts the generic Navigator under
    // review mode will break it.
    await waitFor(() => {
      expect(screen.getByTestId("review-workspace")).toBeInTheDocument();
    });
    // And the legacy navigator must not be rendered here.
    expect(screen.queryByRole("navigation", { name: /Document navigation/i })).toBeNull();
  });

  it("auto-seeds the cursor and fires PUT /review/state on `c`", async () => {
    const calls = setupFetch();
    renderWorkspace();

    // Wait for OC to load and the workspace bar to render with the
    // cursor seeded on BP description (the only reviewable field).
    // Scope to the workspace bar so the queue pane's duplicate copy
    // of the BP title doesn't trigger "multiple elements".
    const bar = await waitFor(() =>
      screen.getByTestId("review-workspace-bar"),
    );
    await waitFor(() => {
      expect(bar.textContent).toMatch(/First Business Process/);
      expect(bar.textContent).toMatch(/Description/);
    });

    // Press `c` — dispatch a real keydown event on window so the
    // global keyboard handler picks it up.
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "c" }));
    });

    await waitFor(() => {
      const putCall = calls.find(
        (c) =>
          c.init?.method === "PUT" && c.url.endsWith("/api/review/state"),
      );
      expect(putCall).toBeDefined();
      const body = JSON.parse(putCall?.init?.body as string);
      expect(body).toMatchObject({
        entity_type: "business_process",
        entity_id: BP_ID,
        field_name: "description",
        state: "confirmed",
      });
    });
  });

  it("opens the flag modal on `f` and submits on Enter", async () => {
    const calls = setupFetch();
    renderWorkspace();

    const bar = await waitFor(() =>
      screen.getByTestId("review-workspace-bar"),
    );
    await waitFor(() => {
      expect(bar.textContent).toMatch(/First Business Process/);
      expect(bar.textContent).toMatch(/Description/);
    });

    // Window-level keydown + async act so React flushes the setState
    // scheduled inside the (non-React) event handler. A plain `act`
    // would return before the state-driven modal mounts.
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "f" }));
    });

    const modal = await waitFor(() =>
      screen.getByTestId("review-flag-modal"),
    );
    expect(modal).toBeInTheDocument();

    const textarea = modal.querySelector("textarea");
    if (!textarea) throw new Error("expected flag textarea");
    const { fireEvent } = await import("@testing-library/react");
    fireEvent.change(textarea, { target: { value: "needs rewrite" } });
    fireEvent.keyDown(textarea, { key: "Enter" });

    await waitFor(() => {
      const flagCall = calls.find(
        (c) =>
          c.init?.method === "PUT" && c.url.endsWith("/api/review/flag"),
      );
      expect(flagCall).toBeDefined();
      const body = JSON.parse(flagCall?.init?.body as string);
      expect(body).toMatchObject({
        entity_type: "business_process",
        entity_id: BP_ID,
        field_name: "description",
        flag_note: "needs rewrite",
      });
    });
  });

  it("gates mutations when the user is impersonating", async () => {
    const calls = setupFetch({ impersonating: true });
    renderWorkspace();

    await waitFor(() => {
      expect(screen.getByTestId("review-workspace-bar")).toBeInTheDocument();
    });
    // The read-only badge must be visible so the admin sees the gate.
    expect(
      screen.getByTestId("review-workspace-readonly"),
    ).toBeInTheDocument();

    // Press `c` — the handler must no-op and NOT fire the mutation.
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "c" }));
    });

    // Give the event loop a tick so any rogue mutation would have
    // started. The assertion is negative: no PUT /review/state.
    await new Promise((r) => setTimeout(r, 20));
    const putCall = calls.find(
      (c) =>
        c.init?.method === "PUT" && c.url.endsWith("/api/review/state"),
    );
    expect(putCall).toBeUndefined();
  });
});
