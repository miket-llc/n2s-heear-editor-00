import Fastify from "fastify";
import { config } from "./config.js";
import { registerPlugins } from "./plugins/index.js";
import { registerRoutes } from "./routes/index.js";

const app = Fastify({
  logger: {
    level: config.LOG_LEVEL,
  },
});

await registerPlugins(app);
await registerRoutes(app);

try {
  await app.listen({ port: config.API_PORT, host: config.API_HOST });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
