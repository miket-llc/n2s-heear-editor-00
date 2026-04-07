import type { User } from "@heear/shared";

declare module "fastify" {
  interface FastifyRequest {
    user: User | null;
  }
}
