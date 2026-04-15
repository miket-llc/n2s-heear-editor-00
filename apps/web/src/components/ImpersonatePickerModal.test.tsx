import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { ImpersonatePickerModal } from "./ImpersonatePickerModal";

// Smoke-tests the modal against a mocked fetch. The backend contract
// (role gates, reviewer whitelist, nested rejection, read-only mutation
// guard) is covered by the backend integration suite — this file only
// proves the React wiring.

const REVIEWERS = [
  {
    id: "00000000-0000-0000-0000-000000000001",
    email: "j.rodriguez@ellucian.dev",
    display_name: "Dr. Janet Rodriguez",
    role: "reviewer",
    created_at: "2024-01-01T00:00:00.000Z",
    updated_at: "2024-01-01T00:00:00.000Z",
  },
  {
    id: "00000000-0000-0000-0000-000000000002",
    email: "m.okonkwo@ellucian.dev",
    display_name: "Marcus Okonkwo",
    role: "reviewer",
    created_at: "2024-01-01T00:00:00.000Z",
    updated_at: "2024-01-01T00:00:00.000Z",
  },
];

function renderModal(onClose = vi.fn()) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return {
    onClose,
    ...render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <ImpersonatePickerModal onClose={onClose} />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  };
}

function mockFetch(
  handler: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
) {
  vi.stubGlobal("fetch", vi.fn(handler));
}

describe("ImpersonatePickerModal", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders one row per reviewer from /auth/impersonate-targets", async () => {
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/api/auth/impersonate-targets")) {
        return new Response(JSON.stringify({ users: REVIEWERS }), { status: 200 });
      }
      throw new Error(`unexpected fetch: ${url}`);
    });

    renderModal();

    await waitFor(() => {
      expect(screen.getByText("Dr. Janet Rodriguez")).toBeInTheDocument();
    });
    expect(screen.getByText("Marcus Okonkwo")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toHaveAttribute("aria-modal", "true");
  });

  it("clicking a reviewer POSTs to /auth/impersonate and closes", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    mockFetch(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      calls.push({ url, init });
      if (url.endsWith("/api/auth/impersonate-targets")) {
        return new Response(JSON.stringify({ users: REVIEWERS }), { status: 200 });
      }
      if (url.endsWith("/api/auth/impersonate")) {
        const acting = REVIEWERS[0];
        return new Response(
          JSON.stringify({
            ...acting,
            impersonated_by: {
              id: "00000000-0000-0000-0000-000000000004",
              display_name: "Toolkit Admin",
              role: "admin",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error(`unexpected fetch: ${url}`);
    });

    const onClose = vi.fn();
    renderModal(onClose);

    const row = await screen.findByTestId(
      "impersonate-pick-00000000-0000-0000-0000-000000000001",
    );
    await userEvent.click(row);

    await waitFor(() => {
      const call = calls.find((c) => c.url.endsWith("/api/auth/impersonate"));
      if (!call?.init?.body) {
        throw new Error("expected /api/auth/impersonate call with body");
      }
      expect(call.init.method).toBe("POST");
      expect(JSON.parse(call.init.body as string)).toEqual({
        user_id: "00000000-0000-0000-0000-000000000001",
      });
    });

    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
  });

  it("clicking the backdrop closes without firing impersonate", async () => {
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/api/auth/impersonate-targets")) {
        return new Response(JSON.stringify({ users: REVIEWERS }), { status: 200 });
      }
      throw new Error(`unexpected fetch: ${url}`);
    });

    const onClose = vi.fn();
    const { container } = renderModal(onClose);

    await waitFor(() => {
      expect(screen.getByText("Dr. Janet Rodriguez")).toBeInTheDocument();
    });

    const backdrop = container.querySelector(".impersonate-modal-backdrop");
    if (!backdrop) throw new Error("backdrop not found");
    await userEvent.click(backdrop);
    expect(onClose).toHaveBeenCalled();
  });

  it("shows the 403 error when the backend rejects the caller as non-admin", async () => {
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/api/auth/impersonate-targets")) {
        return new Response(
          JSON.stringify({ error: "Forbidden: requires role admin" }),
          { status: 403, statusText: "Forbidden" },
        );
      }
      throw new Error(`unexpected fetch: ${url}`);
    });

    renderModal();

    await waitFor(() => {
      expect(screen.getByText(/Only admins can impersonate/i)).toBeInTheDocument();
    });
  });
});
