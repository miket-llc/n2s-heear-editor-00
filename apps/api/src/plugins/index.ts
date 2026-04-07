import type { FastifyInstance } from "fastify";
import { registerCors } from "./cors.js";
import { registerSwagger } from "./swagger.js";
import { registerAuth } from "./auth.js";

export async function registerPlugins(app: FastifyInstance): Promise<void> {
  await registerCors(app);
  await registerSwagger(app);
  await registerAuth(app);
}
