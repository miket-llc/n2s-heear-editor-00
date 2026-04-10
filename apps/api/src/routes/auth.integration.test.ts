import { describe, it, expect, beforeAll, afterAll } from "vitest";
import Fastify from "fastify";
import type { FastifyInstance } from "fastify";
import supertest from "supertest";
import postgres from "postgres";
import { registerPlugins } from "../plugins/index.js";
import { registerRoutes } from "./index.js";
import { SEED_USERS, seedUsers } from "../seed/users.js";

// R-01 + R-02 acceptance: real session login, reviewer-whitelist
// impersonation, read-only-while-impersonating mutation guard, audit log on
// every impersonate enter/exit.
//
// Started with `authBypass: false` so the production auth path runs even
// though the surrounding suite uses AUTH_BYPASS=true (vitest.config.ts).

let app: FastifyInstance;
let testSql: ReturnType<typeof postgres>;

const REVIEWER_EMAIL = "j.rodriguez@ellucian.dev";
const REVIEWER_ID = "00000000-0000-0000-0000-000000000001";
const SECOND_REVIEWER_ID = "00000000-0000-0000-0000-000000000002";
const ADMIN_EMAIL = "admin@ellucian.dev";
const ADMIN_ID = "00000000-0000-0000-0000-000000000004";
const UNKNOWN_UUID = "ffffffff-ffff-ffff-ffff-ffffffffffff";

beforeAll(async () => {
  const dbUrl =
    process.env["DATABASE_URL"] ??
    "postgresql://heear:heear@localhost:5432/heear_editor";
  testSql = postgres(dbUrl);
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

// ─── Login + me + logout ────────────────────────────────────────────────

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

  it("returns the logged-in user with impersonated_by: null", async () => {
    const agent = supertest.agent(app.server);
    await agent.post("/api/auth/login").send({ email: REVIEWER_EMAIL });

    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.email).toBe(REVIEWER_EMAIL);
    expect(me.body.impersonated_by).toBeNull();
  });

  it("admin login produces an admin /me", async () => {
    const admins = SEED_USERS.filter((u) => u.role === "admin");
    expect(admins).toHaveLength(1);

    const agent = supertest.agent(app.server);
    const login = await agent.post("/api/auth/login").send({ email: ADMIN_EMAIL });
    expect(login.status).toBe(200);
    expect(login.body.user.role).toBe("admin");

    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.role).toBe("admin");
    expect(me.body.impersonated_by).toBeNull();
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

// ─── R-02: GET /api/auth/users ──────────────────────────────────────────

describe("GET /api/auth/users (login picker)", () => {
  it("returns all seeded users when DEV_LOGIN_ENABLED=true (no session needed)", async () => {
    const res = await supertest(app.server).get("/api/auth/users");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.users)).toBe(true);
    expect(res.body.users.length).toBeGreaterThanOrEqual(SEED_USERS.length);
    const emails = res.body.users.map((u: { email: string }) => u.email);
    expect(emails).toContain(REVIEWER_EMAIL);
    expect(emails).toContain(ADMIN_EMAIL);
  });
});

// ─── R-02: GET /api/auth/impersonate-targets ────────────────────────────

describe("GET /api/auth/impersonate-targets", () => {
  it("returns reviewers (whitelist) for an authenticated admin", async () => {
    const agent = supertest.agent(app.server);
    await agent.post("/api/auth/login").send({ email: ADMIN_EMAIL });

    const res = await agent.get("/api/auth/impersonate-targets");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.users)).toBe(true);
    // Reviewer whitelist — never includes admins.
    const roles = res.body.users.map((u: { role: string }) => u.role);
    expect(roles.every((r: string) => r === "reviewer")).toBe(true);
    const emails = res.body.users.map((u: { email: string }) => u.email);
    expect(emails).toContain(REVIEWER_EMAIL);
    expect(emails).not.toContain(ADMIN_EMAIL);
  });

  it("rejects reviewers with 403", async () => {
    const agent = supertest.agent(app.server);
    await agent.post("/api/auth/login").send({ email: REVIEWER_EMAIL });
    const res = await agent.get("/api/auth/impersonate-targets");
    expect(res.status).toBe(403);
  });

  it("rejects unauthenticated callers with 401", async () => {
    const res = await supertest(app.server).get("/api/auth/impersonate-targets");
    expect(res.status).toBe(401);
  });
});

// ─── R-02: POST /api/auth/impersonate ───────────────────────────────────

describe("POST /api/auth/impersonate", () => {
  it("admin can impersonate a reviewer; /me returns reviewer + impersonated_by", async () => {
    const agent = supertest.agent(app.server);
    await agent.post("/api/auth/login").send({ email: ADMIN_EMAIL });

    const start = await agent
      .post("/api/auth/impersonate")
      .send({ user_id: REVIEWER_ID });
    expect(start.status).toBe(200);
    expect(start.body.email).toBe(REVIEWER_EMAIL);
    expect(start.body.role).toBe("reviewer");
    expect(start.body.impersonated_by).toMatchObject({
      id: ADMIN_ID,
      role: "admin",
    });

    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.email).toBe(REVIEWER_EMAIL);
    expect(me.body.role).toBe("reviewer");
    expect(me.body.impersonated_by.id).toBe(ADMIN_ID);
  });

  it("rejects nested impersonation with 409", async () => {
    const agent = supertest.agent(app.server);
    await agent.post("/api/auth/login").send({ email: ADMIN_EMAIL });
    await agent
      .post("/api/auth/impersonate")
      .send({ user_id: REVIEWER_ID });

    const second = await agent
      .post("/api/auth/impersonate")
      .send({ user_id: SECOND_REVIEWER_ID });
    expect(second.status).toBe(409);
  });

  it("rejects reviewers with 403 (admin-only)", async () => {
    const agent = supertest.agent(app.server);
    await agent.post("/api/auth/login").send({ email: REVIEWER_EMAIL });
    const res = await agent
      .post("/api/auth/impersonate")
      .send({ user_id: SECOND_REVIEWER_ID });
    expect(res.status).toBe(403);
  });

  it("rejects malformed UUID with 400 (Zod uuid)", async () => {
    const agent = supertest.agent(app.server);
    await agent.post("/api/auth/login").send({ email: ADMIN_EMAIL });
    const res = await agent
      .post("/api/auth/impersonate")
      .send({ user_id: "not-a-uuid" });
    expect(res.status).toBe(400);
  });

  it("rejects unknown user_id with 404", async () => {
    const agent = supertest.agent(app.server);
    await agent.post("/api/auth/login").send({ email: ADMIN_EMAIL });
    const res = await agent
      .post("/api/auth/impersonate")
      .send({ user_id: UNKNOWN_UUID });
    expect(res.status).toBe(404);
  });

  it("rejects impersonating another admin with 403 (reviewer whitelist)", async () => {
    const agent = supertest.agent(app.server);
    await agent.post("/api/auth/login").send({ email: ADMIN_EMAIL });
    const res = await agent
      .post("/api/auth/impersonate")
      .send({ user_id: ADMIN_ID });
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/reviewers/i);
  });

  it("writes an INSERT audit_log entry on impersonate start", async () => {
    // Clear any prior impersonate audit rows for this admin so the assertion
    // is deterministic regardless of test ordering.
    await testSql`
      DELETE FROM audit_log
      WHERE entity_type = 'user_impersonation' AND user_id = ${ADMIN_ID}
    `;

    const agent = supertest.agent(app.server);
    await agent.post("/api/auth/login").send({ email: ADMIN_EMAIL });
    await agent
      .post("/api/auth/impersonate")
      .send({ user_id: REVIEWER_ID });

    const rows = await testSql`
      SELECT operation, entity_type, entity_id, user_id, new_values
      FROM audit_log
      WHERE entity_type = 'user_impersonation' AND user_id = ${ADMIN_ID}
      ORDER BY created_at DESC
      LIMIT 1
    `;
    expect(rows).toHaveLength(1);
    const row = rows[0];
    if (!row) throw new Error("expected one audit_log row");
    expect(row.operation).toBe("INSERT");
    expect(row.entity_id).toBe(REVIEWER_ID);
    const newValues = row.new_values as Record<string, unknown>;
    expect(newValues.target_email).toBe(REVIEWER_EMAIL);
    expect(newValues.target_role).toBe("reviewer");
  });
});

// ─── R-02: read-only while impersonating ────────────────────────────────

describe("Read-only mode while impersonating", () => {
  it("allows GETs while impersonating", async () => {
    const agent = supertest.agent(app.server);
    await agent.post("/api/auth/login").send({ email: ADMIN_EMAIL });
    await agent
      .post("/api/auth/impersonate")
      .send({ user_id: REVIEWER_ID });

    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.email).toBe(REVIEWER_EMAIL);
    expect(me.body.impersonated_by).not.toBeNull();
  });

  it("rejects PUT /api/review/state with 403", async () => {
    const agent = supertest.agent(app.server);
    await agent.post("/api/auth/login").send({ email: ADMIN_EMAIL });
    await agent
      .post("/api/auth/impersonate")
      .send({ user_id: REVIEWER_ID });

    const res = await agent
      .put("/api/review/state")
      .send({
        entity_type: "business_process",
        entity_id: "00000000-0000-0000-0000-000000000999",
        field_name: "description",
        state: "confirmed",
      });
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/read-only/i);
  });

  it("allows POST /api/auth/impersonate/exit (escape hatch)", async () => {
    const agent = supertest.agent(app.server);
    await agent.post("/api/auth/login").send({ email: ADMIN_EMAIL });
    await agent
      .post("/api/auth/impersonate")
      .send({ user_id: REVIEWER_ID });

    const exit = await agent.post("/api/auth/impersonate/exit");
    expect(exit.status).toBe(200);
    expect(exit.body).toEqual({ ok: true });
  });

  it("allows POST /api/auth/logout (escape hatch)", async () => {
    const agent = supertest.agent(app.server);
    await agent.post("/api/auth/login").send({ email: ADMIN_EMAIL });
    await agent
      .post("/api/auth/impersonate")
      .send({ user_id: REVIEWER_ID });

    const out = await agent.post("/api/auth/logout");
    expect(out.status).toBe(200);

    // Session is fully cleared — including the impersonation marker.
    const after = await agent.get("/api/auth/me");
    expect(after.status).toBe(401);
  });
});

// ─── R-02: POST /api/auth/impersonate/exit ──────────────────────────────

describe("POST /api/auth/impersonate/exit", () => {
  it("restores admin identity and writes a DELETE audit_log entry", async () => {
    await testSql`
      DELETE FROM audit_log
      WHERE entity_type = 'user_impersonation' AND user_id = ${ADMIN_ID}
        AND operation = 'DELETE'
    `;

    const agent = supertest.agent(app.server);
    await agent.post("/api/auth/login").send({ email: ADMIN_EMAIL });
    await agent
      .post("/api/auth/impersonate")
      .send({ user_id: REVIEWER_ID });

    const exit = await agent.post("/api/auth/impersonate/exit");
    expect(exit.status).toBe(200);

    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.email).toBe(ADMIN_EMAIL);
    expect(me.body.role).toBe("admin");
    expect(me.body.impersonated_by).toBeNull();

    const rows = await testSql`
      SELECT operation, entity_type, entity_id, user_id, old_values
      FROM audit_log
      WHERE entity_type = 'user_impersonation' AND user_id = ${ADMIN_ID}
        AND operation = 'DELETE'
      ORDER BY created_at DESC
      LIMIT 1
    `;
    expect(rows).toHaveLength(1);
    const row = rows[0];
    if (!row) throw new Error("expected one audit_log row");
    expect(row.entity_id).toBe(REVIEWER_ID);
    const oldValues = row.old_values as Record<string, unknown>;
    expect(oldValues.target_email).toBe(REVIEWER_EMAIL);
  });

  it("rejects exit with 400 when not currently impersonating", async () => {
    const agent = supertest.agent(app.server);
    await agent.post("/api/auth/login").send({ email: ADMIN_EMAIL });
    const res = await agent.post("/api/auth/impersonate/exit");
    expect(res.status).toBe(400);
  });
});
