import type { FastifyInstance } from "fastify";
import { parseImport, commitImport, getImportHistory } from "../services/import.service.js";
import { generateExport } from "../services/export.service.js";
import { parseCrosswalk, commitCrosswalk } from "../services/crosswalk.service.js";

export async function importExportRoutes(app: FastifyInstance): Promise<void> {
  // POST /api/import/parse — upload and parse a HEEAR workbook
  app.post("/import/parse", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ error: "Authentication required" });

    const file = await request.file();
    if (!file) {
      return reply.code(400).send({ error: "No file uploaded" });
    }

    if (!file.filename.endsWith(".xlsx")) {
      return reply.code(400).send({ error: "Only .xlsx files are accepted" });
    }

    const buffer = await file.toBuffer();
    const result = await parseImport(buffer, file.filename);

    if (!result.valid) {
      return reply.code(422).send({
        valid: false,
        errors: result.errors,
        diff: null,
      });
    }

    return {
      valid: true,
      errors: [],
      diff: result.diff,
    };
  });

  // POST /api/import/commit — commit a previously parsed import
  app.post<{
    Body: { import_id: string; delete_ids?: string[] };
  }>("/import/commit", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ error: "Authentication required" });

    const { import_id, delete_ids } = request.body;
    if (!import_id) {
      return reply.code(400).send({ error: "import_id is required" });
    }

    const result = await commitImport(import_id, user.id, delete_ids);
    if (!result) {
      return reply.code(404).send({ error: "Import not found or expired. Please re-parse the file." });
    }

    return result;
  });

  // GET /api/import/history — recent import history
  app.get("/import/history", async (_request) => {
    return getImportHistory();
  });

  // POST /api/import/crosswalk — parse a CSV crosswalk file
  app.post("/import/crosswalk", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ error: "Authentication required" });

    const file = await request.file();
    if (!file) {
      return reply.code(400).send({ error: "No file uploaded" });
    }

    if (!file.filename.endsWith(".csv")) {
      return reply.code(400).send({ error: "Only .csv files are accepted" });
    }

    const buffer = await file.toBuffer();
    const csvText = buffer.toString("utf-8");

    try {
      const result = await parseCrosswalk(csvText);
      return result;
    } catch (e) {
      return reply.code(422).send({ error: (e as Error).message });
    }
  });

  // POST /api/import/crosswalk/commit — commit a crosswalk import
  app.post<{ Body: { import_id: string } }>("/import/crosswalk/commit", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ error: "Authentication required" });

    const { import_id } = request.body;
    if (!import_id) {
      return reply.code(400).send({ error: "import_id is required" });
    }

    const result = await commitCrosswalk(import_id, user.id);
    if (!result) {
      return reply.code(404).send({ error: "Crosswalk import not found or expired. Please re-parse the file." });
    }

    return result;
  });

  // POST /api/export — generate and download a HEEAR workbook
  app.post<{
    Body: {
      scope: "full" | { type: "value_stream" | "business_capability" | "operational_capability"; id: string };
      region: string;
    };
  }>("/export", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ error: "Authentication required" });

    const { scope, region } = request.body;

    const exportScope = scope === "full"
      ? { type: "full" as const }
      : { type: scope.type, id: scope.id };

    const buffer = await generateExport(exportScope, region ?? "all");

    const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    await reply
      .header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
      .header("Content-Disposition", `attachment; filename="heear_export_${timestamp}.xlsx"`)
      .send(buffer);
  });
}
