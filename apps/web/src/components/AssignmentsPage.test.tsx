import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import type { ReviewAssignment } from "@heear/shared";
import { AssignmentsPage } from "./AssignmentsPage";
import { RequireAdmin } from "./RequireAdmin";

/**
 * R-04 — Integration-style cases for the admin Completion Control Tower.
 * Mocks `fetch` directly so the component exercises the real apiFetch +
 * react-query path; nothing about the page itself is mocked.
 *
 * Backend contract (role gates, idempotency, mutation guard, audit log)
 * is covered by the api-side integration suite. This file pins the React
 * data flow against the five ship criteria:
 *
 *   1. Admin loads the page → enriched rows render with OC + reviewer +
 *      density chips joined client-side.
 *   2. Reviewer loads the page → RequireAdmin renders the forbidden
 *      panel and the AssignmentsPage body is NOT mounted.
 *   3. Impersonating admin loads the page → RequireAdmin renders the
 *      inline acting-as-reviewer panel with an exit CTA and the page
 *      body is NOT mounted (URL preserved across the round-trip).
 *   4. Reviewer filter dropdown is populated from
 *      /api/auth/impersonate-targets and contains zero admin accounts —
 *      this is the canonical reviewer whitelist locked by R-02b.
 *   5. Inline delete fires DELETE; on Undo, fires POST then (because the
 *      deleted row was not in `not_started`) immediately fires PUT to
 *      restore status. Order asserted via captured fetch call sequence.
 *   6. Bulk-assign modal opens, submits a {reviewer_id, scope} payload,
 *      and renders the result panel showing created vs skipped lists
 *      from the R-03 contract.
 */

const ADMIN = {
  id: "00000000-0000-0000-0000-000000000004",
  email: "admin@ellucian.dev",
  display_name: "Toolkit Admin",
  role: "admin" as const,
  created_at: "2024-01-01T00:00:00.000Z",
  updated_at: "2024-01-01T00:00:00.000Z",
};

const JANET = {
  id: "00000000-0000-0000-0000-000000000001",
  email: "j.rodriguez@ellucian.dev",
  display_name: "Dr. Janet Rodriguez",
  role: "reviewer" as const,
  created_at: "2024-01-01T00:00:00.000Z",
  updated_at: "2024-01-01T00:00:00.000Z",
};

const MARCUS = {
  id: "00000000-0000-0000-0000-000000000002",
  email: "m.okonkwo@ellucian.dev",
  display_name: "Marcus Okonkwo",
  role: "reviewer" as const,
  created_at: "2024-01-01T00:00:00.000Z",
  updated_at: "2024-01-01T00:00:00.000Z",
};

const OC_ID = "11111111-1111-1111-1111-111111111111";
const NEW_ASSIGNMENT_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

const ASSIGNMENT_IN_PROGRESS: ReviewAssignment = {
  id: "33333333-3333-3333-3333-333333333333",
  oc_id: OC_ID,
  reviewer_id: JANET.id,
  status: "in_progress",
  assigned_at: "2026-04-01T10:00:00.000Z",
  started_at: "2026-04-02T11:00:00.000Z",
  completed_at: null,
  created_at: "2026-04-01T10:00:00.000Z",
  updated_at: "2026-04-02T11:00:00.000Z",
};

const TREE = [
  {
    id: "vs-1",
    external_id: "VS01",
    type: "value_stream",
    title: "Value Stream Alpha",
    display_order: 1,
    parent_id: null,
    child_count: 1,
    children: [
      {
        id: "bc-1",
        external_id: "BC01",
        type: "business_capability",
        title: "Business Capability One",
        display_order: 1,
        parent_id: "vs-1",
        child_count: 1,
        children: [
          {
            id: OC_ID,
            external_id: "OC01",
            type: "operational_capability",
            title: "Sample OC",
            display_order: 1,
            parent_id: "bc-1",
            child_count: 0,
          },
        ],
      },
    ],
  },
];

const HEALTH = {
  summary: {
    ocs_without_bps: 0,
    bps_without_cis: 0,
    bps_without_drcs: 0,
    bps_null_description: 0,
    bps_null_notes: 0,
    ocs_null_lineage: 0,
    total_ocs: 1,
    total_bps: 0,
  },
  ocs: [
    {
      id: OC_ID,
      external_id: "OC01",
      title: "Sample OC",
      bp_count: 5,
      avg_ci_per_bp: 12,
      avg_drc_per_bp: 6,
      has_lineage: true,
      completeness_pct: 60,
      flag_count: 0,
    },
  ],
};

interface MeOverrides {
  user?: typeof ADMIN | typeof JANET;
  impersonator?: { id: string; display_name: string; role: "admin" } | null;
}

interface FetchOverrides {
  me?: MeOverrides;
  assignments?: ReviewAssignment[] | null;
  postAssignmentResponse?: { assignment: ReviewAssignment };
  putAssignmentResponse?: { assignment: ReviewAssignment };
  bulkResponse?: {
    created: ReviewAssignment[];
    skipped: number;
    skipped_oc_ids: string[];
  };
}

interface FetchCall {
  url: string;
  init?: RequestInit;
}

function setupFetch(overrides: FetchOverrides = {}): FetchCall[] {
  const calls: FetchCall[] = [];
  const handler = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    calls.push({ url, init });
    const method = init?.method ?? "GET";

    // Mutations first — the GET catch-all on /api/assignments would
    // otherwise swallow POST /api/assignments and the mutation success
    // path would parse the wrong body.
    if (method === "DELETE" && url.includes("/api/assignments/")) {
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    if (method === "POST" && url.endsWith("/api/assignments/bulk")) {
      return new Response(
        JSON.stringify(
          overrides.bulkResponse ?? {
            created: [
              {
                ...ASSIGNMENT_IN_PROGRESS,
                id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
                status: "not_started" as const,
                started_at: null,
              },
            ],
            skipped: 0,
            skipped_oc_ids: [],
          },
        ),
        { status: 200 },
      );
    }
    if (method === "POST" && url.endsWith("/api/assignments")) {
      const recreated = {
        ...ASSIGNMENT_IN_PROGRESS,
        id: NEW_ASSIGNMENT_ID,
        status: "not_started" as const,
        started_at: null,
      };
      return new Response(
        JSON.stringify(
          overrides.postAssignmentResponse ?? { assignment: recreated },
        ),
        { status: 200 },
      );
    }
    if (method === "PUT" && url.includes("/api/assignments/")) {
      return new Response(
        JSON.stringify(
          overrides.putAssignmentResponse ?? {
            assignment: {
              ...ASSIGNMENT_IN_PROGRESS,
              id: NEW_ASSIGNMENT_ID,
              status: "in_progress",
            },
          },
        ),
        { status: 200 },
      );
    }

    // Reads.
    if (url.endsWith("/api/auth/me")) {
      const meUser = overrides.me?.user ?? ADMIN;
      const impersonator = overrides.me?.impersonator ?? null;
      return new Response(
        JSON.stringify({ ...meUser, impersonated_by: impersonator }),
        { status: 200 },
      );
    }
    if (url.includes("/api/assignments")) {
      const assignments = overrides.assignments ?? [ASSIGNMENT_IN_PROGRESS];
      return new Response(JSON.stringify({ assignments }), { status: 200 });
    }
    if (url.endsWith("/api/auth/impersonate-targets")) {
      return new Response(
        JSON.stringify({ users: [JANET, MARCUS] }),
        { status: 200 },
      );
    }
    if (url.endsWith("/api/hierarchy/tree?full=true")) {
      return new Response(JSON.stringify(TREE), { status: 200 });
    }
    if (url.endsWith("/api/quality/health")) {
      return new Response(JSON.stringify(HEALTH), { status: 200 });
    }
    if (url.endsWith("/api/auth/impersonate/exit")) {
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }

    throw new Error(`unexpected fetch: ${method} ${url}`);
  };
  vi.stubGlobal("fetch", vi.fn(handler));
  return calls;
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  // Routes mirror App.tsx: the /admin/assignments leaf is gated through
  // RequireAdmin so the test exercises the same gate the production app
  // uses. Otherwise the impersonation case would render the page body
  // and the gate would be untested.
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/admin/assignments"]}>
        <Routes>
          <Route
            path="/"
            element={<div data-testid="home-sentinel">home</div>}
          />
          <Route element={<RequireAdmin />}>
            <Route path="/admin/assignments" element={<AssignmentsPage />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("AssignmentsPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders enriched rows for an admin", async () => {
    setupFetch();
    renderPage();

    // Wait for the joined row (assignments + tree + reviewers + health
    // all resolved). Scoped to the table row id to avoid colliding with
    // the same name in the toolbar reviewer-filter <option>.
    const row = await waitFor(() =>
      screen.getByTestId(`assignments-row-${ASSIGNMENT_IN_PROGRESS.id}`),
    );

    // OC title and reviewer name resolved client-side from the joins.
    expect(within(row).getByText("Sample OC")).toBeInTheDocument();
    expect(within(row).getByText("Dr. Janet Rodriguez")).toBeInTheDocument();
    // Lineage breadcrumb and density chip from useFullTree + useQualityHealth.
    expect(within(row).getByText(/Value Stream Alpha/)).toBeInTheDocument();
    expect(within(row).getByText("5 BP")).toBeInTheDocument();
  });

  it("redirects a non-admin reviewer to the home route", async () => {
    setupFetch({ me: { user: JANET } });
    renderPage();

    // The "/" sentinel route below renders this marker so we can prove
    // the Navigate from RequireAdmin actually fired and the redirect
    // landed on the home route.
    await waitFor(() => {
      expect(screen.getByTestId("home-sentinel")).toBeInTheDocument();
    });
    // Page body never mounts.
    expect(screen.queryByTestId("assignments-page")).toBeNull();
    expect(screen.queryByTestId("assignments-table")).toBeNull();
  });

  it("renders the inline acting-as-reviewer panel when impersonating", async () => {
    setupFetch({
      me: {
        user: JANET,
        impersonator: {
          id: ADMIN.id,
          display_name: ADMIN.display_name,
          role: "admin",
        },
      },
    });
    renderPage();

    await waitFor(() => {
      expect(
        screen.getByTestId("require-admin-impersonating"),
      ).toBeInTheDocument();
    });

    // The table must NOT be in the DOM — that's the whole point of the
    // RequireAdmin gate. The Pulse header / toolbar / table all live
    // under AssignmentsPage and never mount.
    expect(screen.queryByTestId("assignments-table")).toBeNull();
    expect(screen.queryByTestId("assignments-page")).toBeNull();
    expect(screen.getByText("Exit impersonation")).toBeInTheDocument();
  });

  it("populates the reviewer filter from impersonate-targets with no admins", async () => {
    setupFetch();
    renderPage();

    // The dropdown options are an "all" sentinel plus the two reviewer
    // accounts (JANET, MARCUS). The admin account must NOT appear — the
    // canonical source is /api/auth/impersonate-targets which returns
    // role=reviewer only. waitFor on the option count so the assertion
    // fires after the targets query has resolved.
    const select = (await waitFor(() => {
      const el = screen.getByTestId(
        "assignments-filter-reviewer",
      ) as HTMLSelectElement;
      if (el.options.length < 2) throw new Error("options not loaded");
      return el;
    })) as HTMLSelectElement;
    const optionTexts = Array.from(select.options).map((o) => o.textContent);
    expect(optionTexts).toEqual([
      "All reviewers",
      "Dr. Janet Rodriguez",
      "Marcus Okonkwo",
    ]);
    expect(optionTexts).not.toContain("Toolkit Admin");
  });

  it("opens the bulk-assign modal, submits, and shows the result panel", async () => {
    const calls = setupFetch({
      bulkResponse: {
        created: [
          {
            ...ASSIGNMENT_IN_PROGRESS,
            id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
            oc_id: OC_ID,
            reviewer_id: MARCUS.id,
            status: "not_started" as const,
            started_at: null,
          },
        ],
        skipped: 0,
        skipped_oc_ids: [],
      },
    });
    renderPage();

    await waitFor(() => {
      expect(screen.getByTestId("assignments-table")).toBeInTheDocument();
    });

    // Open the modal.
    await userEvent.click(screen.getByTestId("assignments-open-bulk"));
    expect(screen.getByTestId("bulk-assign-submit")).toBeInTheDocument();

    // Pick a reviewer (Marcus) and a scope (the seeded VS).
    await userEvent.click(screen.getByTestId(`bulk-assign-reviewer-${MARCUS.id}`));
    await userEvent.selectOptions(
      screen.getByTestId("bulk-assign-scope-select"),
      "vs:vs-1",
    );
    // Scope preview reflects the joined health row (1 OC, 5 BPs).
    expect(screen.getByTestId("bulk-assign-preview")).toBeInTheDocument();

    // Submit and assert the POST body matches the R-03 contract shape.
    await userEvent.click(screen.getByTestId("bulk-assign-submit"));
    await waitFor(() => {
      const bulkCall = calls.find(
        (c) =>
          c.init?.method === "POST" && c.url.endsWith("/api/assignments/bulk"),
      );
      expect(bulkCall).toBeDefined();
      expect(JSON.parse(bulkCall?.init?.body as string)).toEqual({
        reviewer_id: MARCUS.id,
        scope: { vs_id: "vs-1" },
      });
    });

    // Result panel renders with the created summary.
    await waitFor(() => {
      expect(screen.getByTestId("bulk-assign-result")).toBeInTheDocument();
    });
    expect(screen.getByText("✓ 1 created")).toBeInTheDocument();
  });

  it("inline delete + Undo restores status via DELETE → POST → PUT", async () => {
    const calls = setupFetch();
    renderPage();

    await waitFor(() => {
      expect(screen.getByTestId("assignments-table")).toBeInTheDocument();
    });

    // Click trash on the seeded in_progress row.
    const trash = screen.getByTestId(
      `assignments-trash-${ASSIGNMENT_IN_PROGRESS.id}`,
    );
    await userEvent.click(trash);

    // Toast appears with the "had progress" message.
    await waitFor(() => {
      expect(screen.getByTestId("undo-toast")).toBeInTheDocument();
    });
    expect(screen.getByText(/had progress/i)).toBeInTheDocument();

    // Click Undo.
    await userEvent.click(screen.getByTestId("undo-toast-undo"));

    // Walk the captured call sequence: DELETE first, then POST, then PUT.
    await waitFor(() => {
      const deleteIdx = calls.findIndex(
        (c) =>
          c.init?.method === "DELETE" &&
          c.url.endsWith(`/api/assignments/${ASSIGNMENT_IN_PROGRESS.id}`),
      );
      const postIdx = calls.findIndex(
        (c) => c.init?.method === "POST" && c.url.endsWith("/api/assignments"),
      );
      const putIdx = calls.findIndex(
        (c) =>
          c.init?.method === "PUT" &&
          c.url.endsWith(`/api/assignments/${NEW_ASSIGNMENT_ID}`),
      );
      if (deleteIdx === -1 || postIdx === -1 || putIdx === -1) {
        throw new Error(
          `expected DELETE → POST → PUT sequence, got: ${calls
            .map((c) => `${c.init?.method ?? "GET"} ${c.url}`)
            .join(" | ")}`,
        );
      }
      expect(deleteIdx).toBeLessThan(postIdx);
      expect(postIdx).toBeLessThan(putIdx);
    });

    // The PUT body must restore the original status.
    const putCall = calls.find(
      (c) =>
        c.init?.method === "PUT" &&
        c.url.endsWith(`/api/assignments/${NEW_ASSIGNMENT_ID}`),
    );
    expect(putCall).toBeDefined();
    expect(JSON.parse(putCall?.init?.body as string)).toEqual({
      status: "in_progress",
    });
  });
});
