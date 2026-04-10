import type { Impersonator, User } from "@heear/shared";

declare module "fastify" {
  interface FastifyRequest {
    /** The acting user — when an admin impersonates a reviewer this is the
     *  reviewer, NOT the admin. Role checks always fire against this. */
    user: User | null;
    /** Set only when an admin is currently impersonating someone, otherwise
     *  null. The auth onRequest hook hydrates this from the session cookie. */
    impersonatedBy: Impersonator | null;
  }
}
