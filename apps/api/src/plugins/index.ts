import type { FastifyInstance } from "fastify";
import multipart from "@fastify/multipart";
import { registerCors } from "./cors.js";
import { registerSwagger } from "./swagger.js";
import { registerAuth } from "./auth.js";

export async function registerPlugins(app: FastifyInstance): Promise<void> {
  await registerCors(app);
  await registerSwagger(app);
  await app.register(multipart, { limits: { fileSize: 50 * 1024 * 1024 } });
  await registerAuth(app);
}
