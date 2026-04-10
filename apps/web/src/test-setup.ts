import * as matchers from "@testing-library/jest-dom/matchers";
import { afterEach, expect } from "vitest";
import { cleanup } from "@testing-library/react";

// jest-dom 6.x exposes a `/vitest` subpath that auto-extends expect, but
// vitest 4.x's expect singleton appears not to receive those matchers
// when imported via the side-effect form. The explicit `expect.extend()`
// pattern works because it operates on the same `expect` instance the
// test files import. Without this, every `toBeInTheDocument` assertion
// throws "Invalid Chai property: toBeInTheDocument".
expect.extend(matchers);

// React Testing Library: unmount and clean up between tests so DOM state
// doesn't bleed across cases. vitest's `globals: true` makes afterEach
// available without an import, but the explicit import keeps the file
// portable if globals is ever turned off.
afterEach(() => {
  cleanup();
});
