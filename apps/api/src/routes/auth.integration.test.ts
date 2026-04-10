import { describe, it, expect, beforeAll, afterAll } from "vitest";
import Fastify from "fastify";
import type { FastifyInstance } from "fastify";
import supertest from "supertest";
import postgres from "postgres";
import { registerPlugins } from "../plugins/index.js";
import { registerRoutes } from "./index.js";
import { SEED_USERS, seedUsers } from "../seed/users.js";

// R-01 acceptance: real session login, no AUTH_BYPASS.
//
// This file deliberately starts the API with `authBypass: false` so it
// exercises the production auth path even though the surrounding vitest
// suite runs with AUTH_BYPASS=true (set in vitest.config.ts).

let app: FastifyInstance;
let testSql: ReturnType<typeof postgres>;

const REVIEWER_EMAIL = "j.rodriguez@ellucian.dev";
const ADMIN_EMAIL = "admin@ellucian.dev";

beforeAll(async () => {
  const dbUrl =
    process.env["DATABASE_URL"] ??
    "postgresql://heear:heear@localhost:5432/heear_editor";
  testSql = postgres(dbUrl);

  // Make sure the seed users exist before the test runs — independent of
  // whether `make seed` was run recently. Idempotent.
  await seedUsers(testSql);

  app = Fastify({ logger: false });
  await registerPlugins(app, { authBypass: false });
  await registerRoutes(app);
  await app.ready();
});

afterAll(async () => {
  await app.close();
  await testSql.end();
});

describe("POST /api/auth/login", () => {
  it("logs in a known reviewer and sets a session cookie", async () => {
    const res = await supertest(app.server)
      .post("/api/auth/login")
      .send({ email: REVIEWER_EMAIL });

    expect(res.status).toBe(200);
    expect(res.body.user).toBeDefined();
    expect(res.body.user.email).toBe(REVIEWER_EMAIL);
    expect(res.body.user.role).toBe("reviewer");
    expect(res.headers["set-cookie"]).toBeDefined();
    const cookieHeader = res.headers["set-cookie"];
    const cookies = Array.isArray(cookieHeader) ? cookieHeader : [cookieHeader];
    expect(cookies.some((c: string) => c.startsWith("heear_session="))).toBe(
      true,
    );
  });

  it("rejects an unknown email with 401", async () => {
    const res = await supertest(app.server)
      .post("/api/auth/login")
      .send({ email: "nobody@nowhere.dev" });
    expect(res.status).toBe(401);
  });

  it("rejects a malformed payload with 400", async () => {
    const res = await supertest(app.server)
      .post("/api/auth/login")
      .send({ email: "not-an-email" });
    expect(res.status).toBe(400);
  });
});

describe("GET /api/auth/me", () => {
  it("returns 401 when no session cookie is present", async () => {
    const res = await supertest(app.server).get("/api/auth/me");
    expect(res.status).toBe(401);
  });

  it("returns the logged-in user after login", async () => {
    const agent = supertest.agent(app.server);
    await agent.post("/api/auth/login").send({ email: REVIEWER_EMAIL });

    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.email).toBe(REVIEWER_EMAIL);
  });

  it("seeds an admin user that login can reach", async () => {
    // Sanity: the four-user seed list should include exactly one admin.
    const admins = SEED_USERS.filter((u) => u.role === "admin");
    expect(admins).toHaveLength(1);

    const agent = supertest.agent(app.server);
    const login = await agent.post("/api/auth/login").send({ email: ADMIN_EMAIL });
    expect(login.status).toBe(200);
    expect(login.body.user.role).toBe("admin");
  });
});

describe("POST /api/auth/logout", () => {
  it("clears the session — subsequent /me returns 401", async () => {
    const agent = supertest.agent(app.server);
    await agent.post("/api/auth/login").send({ email: REVIEWER_EMAIL });
    const before = await agent.get("/api/auth/me");
    expect(before.status).toBe(200);

    const out = await agent.post("/api/auth/logout");
    expect(out.status).toBe(200);
    expect(out.body).toEqual({ ok: true });

    const after = await agent.get("/api/auth/me");
    expect(after.status).toBe(401);
  });
});

describe("Mutating routes without a session", () => {
  it("rejects PUT /api/review/state with 401 when not logged in", async () => {
    const res = await supertest(app.server)
      .put("/api/review/state")
      .send({
        entity_type: "business_process",
        entity_id: "00000000-0000-0000-0000-000000000999",
        field_name: "description",
        state: "confirmed",
      });
    expect(res.status).toBe(401);
  });
});
