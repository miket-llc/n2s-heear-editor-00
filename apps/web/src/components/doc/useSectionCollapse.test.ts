import { describe, it, expect, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useSectionCollapse, __collapseStorage } from "./useSectionCollapse";

const ET = "business_process";
const EID = "bp-1";

describe("useSectionCollapse", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it("falls back to defaultOpen when storage is empty", () => {
    const { result } = renderHook(() =>
      useSectionCollapse(ET, EID, "workflow", true),
    );
    expect(result.current[0]).toBe(true);
  });

  it("respects defaultOpen=false on first render", () => {
    const { result } = renderHook(() =>
      useSectionCollapse(ET, EID, "workflow", false),
    );
    expect(result.current[0]).toBe(false);
  });

  it("toggle writes to sessionStorage under the shared key", () => {
    const { result } = renderHook(() =>
      useSectionCollapse(ET, EID, "workflow", true),
    );
    act(() => result.current[1]());
    expect(result.current[0]).toBe(false);
    const raw = sessionStorage.getItem(__collapseStorage.key);
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw as string);
    expect(parsed[ET][EID].workflow).toBe("closed");
  });

  it("hydrates prior state on mount (survives remount)", () => {
    __collapseStorage.write(ET, EID, "workflow", "closed");
    const { result } = renderHook(() =>
      useSectionCollapse(ET, EID, "workflow", true),
    );
    expect(result.current[0]).toBe(false);
  });

  it("re-reads storage when entity id changes", () => {
    __collapseStorage.write(ET, "bp-2", "workflow", "closed");
    const { result, rerender } = renderHook(
      ({ id }: { id: string }) => useSectionCollapse(ET, id, "workflow", true),
      { initialProps: { id: "bp-1" } },
    );
    expect(result.current[0]).toBe(true);
    rerender({ id: "bp-2" });
    expect(result.current[0]).toBe(false);
  });

  it("setOpen persists the explicit state", () => {
    const { result } = renderHook(() =>
      useSectionCollapse(ET, EID, "workflow", true),
    );
    act(() => result.current[2](false));
    expect(result.current[0]).toBe(false);
    const parsed = JSON.parse(sessionStorage.getItem(__collapseStorage.key) as string);
    expect(parsed[ET][EID].workflow).toBe("closed");
    act(() => result.current[2](true));
    expect(result.current[0]).toBe(true);
    const parsed2 = JSON.parse(sessionStorage.getItem(__collapseStorage.key) as string);
    expect(parsed2[ET][EID].workflow).toBe("open");
  });

  it("survives a corrupt storage payload", () => {
    sessionStorage.setItem(__collapseStorage.key, "not-json");
    const { result } = renderHook(() =>
      useSectionCollapse(ET, EID, "workflow", true),
    );
    expect(result.current[0]).toBe(true);
  });
});
