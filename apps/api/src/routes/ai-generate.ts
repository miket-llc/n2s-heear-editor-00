import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  isAiEnabled,
  generateForBp,
} from "../services/ai-generate.service.js";

const GenerateBody = z.object({
  ci_count: z.number().int().min(1).max(20).default(5),
  drc_count: z.number().int().min(1).max(15).default(3),
});

export async function aiGenerateRoutes(app: FastifyInstance): Promise<void> {
  // GET /api/ai-generate/status — feature flag check
  app.get("/ai-generate/status", async () => {
    return { enabled: isAiEnabled() };
  });

  // POST /api/ai-generate/bp/:bpId — generate CIs & DRCs for a BP
  app.post<{ Params: { bpId: string } }>(
    "/ai-generate/bp/:bpId",
    async (request, reply) => {
      const user = request.user;
      if (!user) {
        return reply.code(401).send({ error: "Authentication required" });
      }

      const bpIdResult = z.string().uuid().safeParse(request.params.bpId);
      if (!bpIdResult.success) {
        return reply.code(400).send({ error: "Invalid BP ID format" });
      }

      const bodyResult = GenerateBody.safeParse(request.body ?? {});
      if (!bodyResult.success) {
        return reply
          .code(400)
          .send({ error: "Invalid request body", details: bodyResult.error.issues });
      }

      if (!isAiEnabled()) {
        return reply
          .code(503)
          .send({ error: "AI generation is not configured. Set ANTHROPIC_API_KEY." });
      }

      try {
        const result = await generateForBp({
          bpId: bpIdResult.data,
          ciCount: bodyResult.data.ci_count,
          drcCount: bodyResult.data.drc_count,
          userId: user.id,
        });
        return result;
      } catch (err) {
        const error = err as Error & { statusCode?: number };
        if (error.statusCode === 404) {
          return reply.code(404).send({ error: "Business Process not found" });
        }
        if (error.statusCode === 422) {
          return reply
            .code(422)
            .send({ error: "AI returned an invalid response. Please try again." });
        }
        request.log.error(err, "AI generation failed");
        return reply
          .code(500)
          .send({ error: "AI generation failed. Please try again." });
      }
    },
  );
}
