import type { FastifyInstance } from "fastify";
import { sql } from "drizzle-orm";
import { db } from "../db.js";

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get("/health", async () => {
    const result = await db.execute(sql`SELECT 1 AS ok`);
    return { status: "ok", db: result.length > 0 };
  });
}
