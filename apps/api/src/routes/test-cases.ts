import type { FastifyInstance } from "fastify";
import { fetchTestCases, generateTestCases, setTestCaseReviewState } from "../services/test-cases.service.js";

export async function testCasesRoutes(app: FastifyInstance): Promise<void> {
  // GET /api/test-cases/bp/:bpId
  app.get<{ Params: { bpId: string } }>(
    "/test-cases/bp/:bpId",
    async (request) => {
      return fetchTestCases(request.params.bpId);
    },
  );

  // POST /api/ai/generate-test-cases
  app.post<{
    Body: {
      bp_id: string;
      scope?: "full" | "regression" | "smoke";
      include_ci_validation?: boolean;
      include_drc_verification?: boolean;
    };
  }>("/ai/generate-test-cases", async (request, reply) => {
    const { bp_id, scope, include_ci_validation, include_drc_verification } = request.body;

    if (!bp_id) {
      return reply.code(400).send({ error: "bp_id is required" });
    }

    const userId = request.user?.id ?? "00000000-0000-0000-0000-000000000001";
    return generateTestCases({
      bpId: bp_id,
      scope: scope ?? "full",
      includeCiValidation: include_ci_validation ?? true,
      includeDrcVerification: include_drc_verification ?? true,
      userId,
    });
  });

  // PUT /api/test-cases/:id/review
  app.put<{
    Params: { id: string };
    Body: { state: string };
  }>("/test-cases/:id/review", async (request, reply) => {
    const { state } = request.body;
    if (!["unreviewed", "confirmed", "flagged", "rejected"].includes(state)) {
      return reply.code(400).send({ error: "Invalid state" });
    }

    const userId = request.user?.id ?? "00000000-0000-0000-0000-000000000001";
    const tc = await setTestCaseReviewState(request.params.id, state, userId);
    if (!tc) {
      return reply.code(404).send({ error: "Not found" });
    }
    return tc;
  });
}
