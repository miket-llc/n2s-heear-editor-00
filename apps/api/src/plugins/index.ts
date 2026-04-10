import type { FastifyInstance } from "fastify";
import multipart from "@fastify/multipart";
import secureSession from "@fastify/secure-session";
import { config } from "../config.js";
import { registerCors } from "./cors.js";
import { registerSwagger } from "./swagger.js";
import { registerAuth } from "./auth.js";

export interface RegisterPluginsOptions {
  /** Override AUTH_BYPASS — used by the auth integration test to exercise
   *  the real session-login flow regardless of the surrounding env. */
  authBypass?: boolean;
}

export async function registerPlugins(
  app: FastifyInstance,
  opts: RegisterPluginsOptions = {},
): Promise<void> {
  await registerCors(app);
  await registerSwagger(app);
  await app.register(multipart, { limits: { fileSize: 50 * 1024 * 1024 } });
  await app.register(secureSession, {
    key: Buffer.from(config.SESSION_KEY, "hex"),
    cookieName: "heear_session",
    cookie: {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      // secure cookies require HTTPS — leave off in dev so localhost works.
      secure: false,
      maxAge: 60 * 60 * 12, // 12h
    },
  });
  await registerAuth(app, { bypass: opts.authBypass });
}
