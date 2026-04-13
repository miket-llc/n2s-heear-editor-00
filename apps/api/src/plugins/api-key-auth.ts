import crypto from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { sql } from "drizzle-orm";
import { db } from "../db.js";

export interface ApiKeyRecord {
  id: string;
  label: string;
  rate_limit_rpm: number;
}

declare module "fastify" {
  interface FastifyRequest {
    apiKey?: ApiKeyRecord;
  }
}

export function hashApiKey(raw: string): string {
  return crypto.createHash("sha256").update(raw, "utf8").digest("hex");
}

/**
 * Looks up an API key by its SHA-256 hash, ignoring disabled rows.
 * Returned record feeds request.apiKey and the rate-limit keyGenerator.
 */
async function lookupApiKey(keyHash: string): Promise<ApiKeyRecord | null> {
  const rows = (await db.execute(sql`
    SELECT id, label, rate_limit_rpm
    FROM api_keys
    WHERE key_hash = ${keyHash} AND disabled_at IS NULL
    LIMIT 1
  `)) as unknown as ApiKeyRecord[];
  const row = rows[0];
  if (!row) return null;
  // Fire-and-forget last_used_at touch — if it races we don't care.
  void db.execute(sql`
    UPDATE api_keys SET last_used_at = now() WHERE id = ${row.id}::uuid
  `);
  return row;
}

/**
 * Attaches `request.apiKey` when X-API-Key is valid. Does NOT reject the
 * request here — route-level preHandlers decide whether the endpoint
 * requires a key. Keeps plugin concerns narrow and matches the existing
 * session auth pattern.
 */
export async function registerApiKeyAuth(app: FastifyInstance): Promise<void> {
  app.addHook("preHandler", async (request: FastifyRequest) => {
    const raw = request.headers["x-api-key"];
    const key = typeof raw === "string" ? raw.trim() : null;
    if (!key) return;
    const record = await lookupApiKey(hashApiKey(key));
    if (record) request.apiKey = record;
  });
}

/**
 * Use as a route preHandler to hard-require a valid API key. Performs the
 * lookup itself (does not depend on a global hook firing first) so the v1
 * routes work regardless of plugin-encapsulation order with rate-limit.
 * 401 on missing/invalid — does not leak whether the key exists-but-disabled.
 */
export async function requireApiKey(
  request: FastifyRequest,
  reply: import("fastify").FastifyReply,
) {
  // Belt-and-suspenders: the global hook should have set request.apiKey
  // already, but if registration order ever swaps that, the inline lookup
  // keeps the route gated correctly without depending on hook ordering.
  if (!request.apiKey) {
    const raw = request.headers["x-api-key"];
    const key = typeof raw === "string" ? raw.trim() : null;
    if (key) {
      const record = await lookupApiKey(hashApiKey(key));
      if (record) request.apiKey = record;
    }
  }
  if (!request.apiKey) {
    return reply.code(401).send({ error: "Valid X-API-Key required" });
  }
}
