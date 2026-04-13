import type { FastifyInstance } from "fastify";
import { healthRoutes } from "./health.js";
import { hierarchyRoutes } from "./hierarchy.js";
import { hierarchyCrudRoutes } from "./hierarchy-crud.js";
import { reviewRoutes } from "./review.js";
import { authRoutes } from "./auth.js";
import { contentRoutes } from "./content.js";
import { importExportRoutes } from "./import-export.js";
import { qualityRoutes } from "./quality.js";
import { referencesRoutes } from "./references.js";
import { variantsRoutes } from "./variants.js";
import { aiGenerateRoutes } from "./ai-generate.js";
import { documentsRoutes } from "./documents.js";
import { diagramsRoutes } from "./diagrams.js";
import { storiesRoutes } from "./stories.js";
import { testCasesRoutes } from "./test-cases.js";
import { healRoutes } from "./heal.js";
import { assignmentsRoutes } from "./assignments.js";
import { auditLogRoutes } from "./audit-log.js";
import { v1HierarchyRoutes } from "./v1/hierarchy.js";

export async function registerRoutes(app: FastifyInstance): Promise<void> {
  await app.register(healthRoutes, { prefix: "/api" });
  await app.register(hierarchyRoutes, { prefix: "/api" });
  await app.register(hierarchyCrudRoutes, { prefix: "/api" });
  await app.register(reviewRoutes, { prefix: "/api" });
  await app.register(authRoutes, { prefix: "/api" });
  await app.register(contentRoutes, { prefix: "/api" });
  await app.register(importExportRoutes, { prefix: "/api" });
  await app.register(qualityRoutes, { prefix: "/api" });
  await app.register(referencesRoutes, { prefix: "/api" });
  await app.register(variantsRoutes, { prefix: "/api" });
  await app.register(aiGenerateRoutes, { prefix: "/api" });
  await app.register(documentsRoutes, { prefix: "/api" });
  await app.register(diagramsRoutes, { prefix: "/api" });
  await app.register(storiesRoutes, { prefix: "/api" });
  await app.register(testCasesRoutes, { prefix: "/api" });
  await app.register(healRoutes, { prefix: "/api" });
  await app.register(assignmentsRoutes, { prefix: "/api" });
  await app.register(auditLogRoutes, { prefix: "/api" });

  // W4-04 downstream read API: separate namespace, API-key auth, rate limited.
  await app.register(v1HierarchyRoutes, { prefix: "/api/v1" });
}
