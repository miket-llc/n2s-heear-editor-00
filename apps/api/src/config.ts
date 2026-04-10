import { z } from "zod";
import dotenv from "dotenv";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

// Load .env from monorepo root (2 levels up from apps/api/src/)
const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: resolve(__dirname, "../../../.env") });

const ConfigSchema = z
  .object({
    DATABASE_URL: z.string().min(1),
    API_PORT: z.coerce.number().default(3000),
    API_HOST: z.string().default("0.0.0.0"),
    NODE_ENV: z
      .enum(["development", "production", "test"])
      .default("development"),
    AUTH_BYPASS: z
      .enum(["true", "false", "1", "0"])
      .default("false")
      .transform((v) => v === "true" || v === "1"),
    // 32-byte session signing key, hex-encoded (64 chars).
    // Generate with: openssl rand -hex 32
    SESSION_KEY: z
      .string()
      .regex(/^[0-9a-f]{64}$/i, "SESSION_KEY must be 64 hex chars (32 bytes)"),
    // Dev login picker. Defaults true; the transform below forces it false in
    // production regardless of env value so prod-ish environments cannot
    // enumerate users via GET /api/auth/users (returns 404 when disabled).
    DEV_LOGIN_ENABLED: z
      .enum(["true", "false", "1", "0"])
      .default("true")
      .transform((v) => v === "true" || v === "1"),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace"])
      .default("info"),
    // AI Generation (optional — feature disabled when absent)
    ANTHROPIC_API_KEY: z.string().min(1).optional(),
    ANTHROPIC_MODEL: z.string().default("claude-sonnet-4-20250514"),
  })
  .transform((cfg) => ({
    ...cfg,
    // Hard override: production never exposes the dev login picker.
    DEV_LOGIN_ENABLED:
      cfg.NODE_ENV === "production" ? false : cfg.DEV_LOGIN_ENABLED,
  }));

export const config = ConfigSchema.parse(process.env);
export type Config = z.infer<typeof ConfigSchema>;
