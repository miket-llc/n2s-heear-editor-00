import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { LoginPage } from "./LoginPage";

// First frontend test in the repo (R-02). Mocks `fetch` directly so the
// component exercises the real apiFetch + react-query path; nothing about
// the LoginPage itself is mocked.

const SEED = [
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
  {
    id: "00000000-0000-0000-0000-000000000003",
    email: "s.lindqvist@ellucian.dev",
    display_name: "Sara Lindqvist",
    role: "reviewer",
    created_at: "2024-01-01T00:00:00.000Z",
    updated_at: "2024-01-01T00:00:00.000Z",
  },
  {
    id: "00000000-0000-0000-0000-000000000004",
    email: "admin@ellucian.dev",
    display_name: "Toolkit Admin",
    role: "admin",
    created_at: "2024-01-01T00:00:00.000Z",
    updated_at: "2024-01-01T00:00:00.000Z",
  },
];

function renderLogin() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/login"]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<div>HOME</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function mockFetch(handler: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>) {
  vi.stubGlobal("fetch", vi.fn(handler));
}

describe("LoginPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders one card per seeded user", async () => {
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/api/auth/users")) {
        return new Response(JSON.stringify({ users: SEED }), { status: 200 });
      }
      throw new Error(`unexpected fetch: ${url}`);
    });

    renderLogin();

    await waitFor(() => {
      expect(screen.getByText("Dr. Janet Rodriguez")).toBeInTheDocument();
    });
    expect(screen.getByText("Marcus Okonkwo")).toBeInTheDocument();
    expect(screen.getByText("Sara Lindqvist")).toBeInTheDocument();
    expect(screen.getByText("Toolkit Admin")).toBeInTheDocument();
  });

  it("clicking a card POSTs to /api/auth/login with the email", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    mockFetch(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      calls.push({ url, init });
      if (url.endsWith("/api/auth/users")) {
        return new Response(JSON.stringify({ users: SEED }), { status: 200 });
      }
      if (url.endsWith("/api/auth/login")) {
        return new Response(
          JSON.stringify({ user: SEED[0] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error(`unexpected fetch: ${url}`);
    });

    renderLogin();

    const btn = await screen.findByTestId("login-pick-j.rodriguez@ellucian.dev");
    await userEvent.click(btn);

    await waitFor(() => {
      const loginCall = calls.find((c) => c.url.endsWith("/api/auth/login"));
      if (!loginCall?.init?.body) {
        throw new Error("expected /api/auth/login call with a body");
      }
      expect(loginCall.init.method).toBe("POST");
      expect(JSON.parse(loginCall.init.body as string)).toEqual({
        email: "j.rodriguez@ellucian.dev",
      });
    });
  });

  it("shows the dev-disabled message on a 404", async () => {
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/api/auth/users")) {
        return new Response(JSON.stringify({ error: "Not found" }), {
          status: 404,
          statusText: "Not Found",
        });
      }
      throw new Error(`unexpected fetch: ${url}`);
    });

    renderLogin();

    await waitFor(() => {
      expect(
        screen.getByText(/Dev login is disabled/i),
      ).toBeInTheDocument();
    });
  });
});
