import type { FastifyInstance } from "fastify";
import { healthRoutes } from "./health.js";
import { hierarchyRoutes } from "./hierarchy.js";
import { reviewRoutes } from "./review.js";
import { authRoutes } from "./auth.js";

export async function registerRoutes(app: FastifyInstance): Promise<void> {
  await app.register(healthRoutes, { prefix: "/api" });
  await app.register(hierarchyRoutes, { prefix: "/api" });
  await app.register(reviewRoutes, { prefix: "/api" });
  await app.register(authRoutes, { prefix: "/api" });
}
