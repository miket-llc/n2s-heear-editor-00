import { defineConfig } from "vitest/config";

// R-01: tests run with explicit env so behavior is independent of the
// developer's local .env file. AUTH_BYPASS=true keeps the existing 80
// integration tests working without a session cookie. The auth integration
// test (auth.integration.test.ts) overrides this per-instance via the
// `authBypass: false` option to registerPlugins() so it can exercise the
// real login/logout/me flow.
export default defineConfig({
  test: {
    env: {
      AUTH_BYPASS: "true",
      // Deterministic 32-byte (64 hex char) test key. Not a real secret.
      SESSION_KEY:
        "00000000000000000000000000000000000000000000000000000000deadbeef",
      // R-02: dev login picker on for tests; production override only fires
      // when NODE_ENV==="production", which we never set in vitest.
      DEV_LOGIN_ENABLED: "true",
      NODE_ENV: "test",
    },
    // R-07: the review and assignments integration tests both mutate
    // review_assignments against the shared dev DB. With the default
    // file-level parallelism their beforeEach cleanup hooks race and
    // delete each other's fixtures mid-test. Serialize files to keep
    // the suite deterministic; within-file ordering is already serial.
    fileParallelism: false,
  },
});
