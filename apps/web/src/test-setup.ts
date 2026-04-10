import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

// React Testing Library: unmount and clean up between tests so DOM state
// doesn't bleed across cases. vitest's `globals: true` makes afterEach
// available without an import, but the explicit import keeps the file
// portable if globals is ever turned off.
afterEach(() => {
  cleanup();
});
