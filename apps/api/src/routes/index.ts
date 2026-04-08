import type { FastifyInstance } from "fastify";
import { healthRoutes } from "./health.js";
import { hierarchyRoutes } from "./hierarchy.js";
import { reviewRoutes } from "./review.js";
import { authRoutes } from "./auth.js";
import { contentRoutes } from "./content.js";
import { importExportRoutes } from "./import-export.js";
import { qualityRoutes } from "./quality.js";
import { referencesRoutes } from "./references.js";
import { variantsRoutes } from "./variants.js";
import { aiGenerateRoutes } from "./ai-generate.js";

export async function registerRoutes(app: FastifyInstance): Promise<void> {
  await app.register(healthRoutes, { prefix: "/api" });
  await app.register(hierarchyRoutes, { prefix: "/api" });
  await app.register(reviewRoutes, { prefix: "/api" });
  await app.register(authRoutes, { prefix: "/api" });
  await app.register(contentRoutes, { prefix: "/api" });
  await app.register(importExportRoutes, { prefix: "/api" });
  await app.register(qualityRoutes, { prefix: "/api" });
  await app.register(referencesRoutes, { prefix: "/api" });
  await app.register(variantsRoutes, { prefix: "/api" });
  await app.register(aiGenerateRoutes, { prefix: "/api" });
}
