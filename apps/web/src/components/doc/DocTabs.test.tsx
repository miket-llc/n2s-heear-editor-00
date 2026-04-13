import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { DocTabs, DocTabPanel } from "./DocTabs";

function Harness({
  initial = "overview",
  onSelectionChange,
}: {
  initial?: string;
  onSelectionChange?: (id: string) => void;
}) {
  const [active, setActive] = useState(initial);
  return (
    <>
      <DocTabs
        tabs={[
          { id: "overview", label: "Overview" },
          { id: "docs", label: "Docs & Media", count: 3 },
          { id: "work", label: "Work" },
          { id: "history", label: "History" },
        ]}
        activeId={active}
        onChange={(id) => {
          setActive(id);
          onSelectionChange?.(id);
        }}
      />
      <DocTabPanel tabId="overview" activeId={active}>
        <div data-testid="panel-overview">overview body</div>
      </DocTabPanel>
      <DocTabPanel tabId="docs" activeId={active}>
        <div data-testid="panel-docs">docs body</div>
      </DocTabPanel>
      <DocTabPanel tabId="work" activeId={active}>
        <div data-testid="panel-work">work body</div>
      </DocTabPanel>
      <DocTabPanel tabId="history" activeId={active}>
        <div data-testid="panel-history">history body</div>
      </DocTabPanel>
    </>
  );
}

describe("DocTabs", () => {
  it("renders every non-hidden tab as role=tab", () => {
    render(<Harness />);
    expect(screen.getAllByRole("tab")).toHaveLength(4);
  });

  it("marks the active tab with aria-selected and activates its panel", () => {
    render(<Harness initial="docs" />);
    const docsTab = screen.getByRole("tab", { name: /Docs & Media/ });
    expect(docsTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("panel-docs")).toBeInTheDocument();
    // Inactive panels are not rendered (lazy mount).
    expect(screen.queryByTestId("panel-overview")).toBeNull();
  });

  it("switches exclusively — no toggle-closed state", async () => {
    const onSelectionChange = vi.fn();
    render(<Harness onSelectionChange={onSelectionChange} />);
    const docs = screen.getByRole("tab", { name: /Docs & Media/ });
    await userEvent.click(docs);
    expect(onSelectionChange).toHaveBeenLastCalledWith("docs");
    // Clicking the same tab again must not send it back to overview.
    await userEvent.click(docs);
    expect(onSelectionChange).toHaveBeenLastCalledWith("docs");
    expect(docs).toHaveAttribute("aria-selected", "true");
  });

  it("renders the count badge when > 0 only", () => {
    render(<Harness />);
    const docsTab = screen.getByRole("tab", { name: /Docs & Media/ });
    expect(docsTab.textContent).toContain("3");
    const overviewTab = screen.getByRole("tab", { name: /^Overview/ });
    expect(overviewTab.textContent).not.toMatch(/\d/);
  });

  it("supports arrow-key navigation between tabs", async () => {
    render(<Harness />);
    const overview = screen.getByRole("tab", { name: /Overview/ });
    overview.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: /Docs & Media/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await userEvent.keyboard("{End}");
    expect(screen.getByRole("tab", { name: /History/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await userEvent.keyboard("{Home}");
    expect(screen.getByRole("tab", { name: /Overview/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("skips hidden tabs in the visible list", () => {
    const tabs = [
      { id: "a", label: "A" },
      { id: "b", label: "B", hidden: true },
      { id: "c", label: "C" },
    ];
    render(
      <DocTabs tabs={tabs} activeId="a" onChange={() => undefined} />,
    );
    const labels = screen.getAllByRole("tab").map((el) => el.textContent);
    expect(labels).toEqual(["A", "C"]);
  });
});
