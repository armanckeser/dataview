import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type SavedView, defineView, localViewStore, mergeAddress } from "../src/core";
import {
  DataViewProvider,
  liveRegionProps,
  useDataView,
  useDataViewContext,
  useGroups,
  useRows,
  useSavedViews,
  useSelection,
} from "../src/react";

interface Repo {
  id: string;
  name: string;
  stars: number;
  language: string | null;
}

const view = defineView<Repo>({
  fields: (f) => [
    f.text({ id: "name", label: "Name", get: (repo) => repo.name }),
    f.number({ id: "stars", label: "Stars", get: (repo) => repo.stars }),
    f.option({ id: "language", label: "Language", get: (repo) => repo.language, group: true }),
  ],
  defaults: { sort: { field: "stars", dir: "desc" } },
});

const repos: Repo[] = [
  { id: "a", name: "alpha", stars: 30, language: "Go" },
  { id: "b", name: "beta", stars: 20, language: "Rust" },
  { id: "c", name: "gamma", stars: 10, language: "Go" },
  { id: "d", name: "delta", stars: 5, language: null },
];
const rowId = (repo: Repo) => repo.id;

afterEach(() => {
  cleanup();
  localStorage.clear();
});

/** A button that lives in the page's header, far from the table, and still drives it. */
function GoOnly() {
  const dv = useDataViewContext<Repo>();
  return <button type="button" onClick={() => dv.setFilter("language", { op: "is", values: ["Go"] })}>Only Go</button>;
}

function Table({ onOpen }: { onOpen: (id: string) => void }) {
  const dv = useDataViewContext<Repo>();
  const groups = useGroups(dv.result, rowId);
  const selection = useSelection(groups.ids);
  const rows = useRows({ ids: groups.ids, selection, onOpen, label: "Repos", headerRows: 1 });
  return (
    <>
      <p {...liveRegionProps}>{dv.summary({ one: "repo", many: "repos" })}{selection.count ? `, ${selection.count} selected` : ""}</p>
      <div {...rows.gridProps}>
        <div role="row" aria-rowindex={1}>{dv.columns.map((field) => <span key={field.id} role="columnheader">{field.label}</span>)}</div>
        {groups.items.map((item) =>
          item.type === "group"
            ? <div key={`g-${item.group.key}`} role="row"><span role="gridcell"><button type="button" onClick={() => groups.fold(item.group.key)}>{item.group.label}</button></span></div>
            : (
              <div key={item.id} {...rows.rowProps(item.index)}>
                {dv.columns.map((field) => <span key={field.id} {...rows.cellProps}>{String(field.kind === "number" ? field.get(item.row) : (field.get(item.row) ?? ""))}</span>)}
              </div>
            ),
        )}
      </div>
    </>
  );
}

/** Stard's page: the state in the address, saved views as tabs over the table. */
function StarsPage({ onOpen = () => {} }: { onOpen?: (id: string) => void }) {
  const [address, setAddress] = useState<Record<string, unknown>>({ tab: "x" });
  const saved = useSavedViews({ store: localViewStore("views") });
  const active = saved.find(address.view as string | undefined);
  const dv = useDataView(view, {
    rows: repos,
    base: active?.state,
    params: address,
    onParamsChange: (next) => setAddress((current) => mergeAddress(view, current, next)),
  });
  return (
    <DataViewProvider value={dv}>
      <header>
        <GoOnly />
        <nav aria-label="Views">
          <button type="button" onClick={() => setAddress({})}>All</button>
          {saved.views.map((item) => <button type="button" key={item.id} onClick={() => setAddress({ view: item.id })}>{item.name}</button>)}
          {dv.modified && <button type="button" onClick={() => { const made = saved.save("Go repos", dv.state); setAddress({ view: made.id }); }}>Save view</button>}
          {dv.modified && <button type="button" onClick={dv.reset}>Reset</button>}
        </nav>
        <pre data-testid="address">{JSON.stringify(address)}</pre>
      </header>
      <Table onOpen={onOpen} />
    </DataViewProvider>
  );
}

const rowNames = () => screen.getAllByRole("row").filter((row) => row.hasAttribute("data-row-index")).map((row) => row.textContent);
const row = (index: number) => document.querySelector<HTMLElement>(`[data-row-index="${index}"]`)!;

describe("a table page with saved views", () => {
  it("lets a control outside the table filter it, and writes the filter in the address beside the page's own", () => {
    render(<StarsPage />);
    fireEvent.click(screen.getByText("Only Go"));
    expect(rowNames()).toEqual(["alpha30Go", "gamma10Go"]);
    expect(JSON.parse(screen.getByTestId("address").textContent!)).toEqual({ tab: "x", language: "+Go" });
    expect(screen.getByRole("status").textContent).toBe("2 repos");
  });

  it("saves the view, opens it as a tab, and resets to it", () => {
    render(<StarsPage />);
    fireEvent.click(screen.getByText("Only Go"));
    fireEvent.click(screen.getByText("Save view"));
    expect(JSON.parse(localStorage.getItem("views")!)[0]).toMatchObject({ id: "go-repos", name: "Go repos" });
    expect(screen.queryByText("Save view")).toBeNull();
    expect(rowNames()).toHaveLength(2);
    fireEvent.click(screen.getByText("All"));
    expect(rowNames()).toHaveLength(4);
    fireEvent.click(screen.getByText("Go repos"));
    expect(rowNames()).toHaveLength(2);
  });

  it("walks the rows with the keyboard: one tab stop, arrows, Shift to tick, Enter to open, Escape to clear", () => {
    const onOpen = vi.fn();
    render(<StarsPage onOpen={onOpen} />);
    const grid = screen.getByRole("grid");
    expect(grid.getAttribute("aria-rowcount")).toBe("5");
    expect([0, 1, 2, 3].map((index) => row(index).tabIndex)).toEqual([0, -1, -1, -1]);
    row(0).focus();
    fireEvent.keyDown(row(0), { key: "ArrowDown" });
    expect(document.activeElement).toBe(row(1));
    expect(row(1).tabIndex).toBe(0);
    fireEvent.keyDown(row(1), { key: "ArrowDown", shiftKey: true });
    expect([0, 1, 2].map((index) => row(index).getAttribute("aria-selected"))).toEqual(["false", "true", "true"]);
    expect(screen.getByRole("status").textContent).toBe("4 repos, 2 selected");
    fireEvent.keyDown(row(2), { key: "Enter" });
    expect(onOpen).toHaveBeenCalledWith("c", 2);
    fireEvent.keyDown(row(2), { key: "End" });
    fireEvent.keyDown(row(3), { key: " " });
    expect(row(3).getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(row(3), { key: "Escape" });
    expect(document.querySelectorAll('[aria-selected="true"]')).toHaveLength(0);
    fireEvent.keyDown(row(3), { key: "a", ctrlKey: true });
    expect(document.querySelectorAll('[aria-selected="true"]')).toHaveLength(4);
  });

  it("opens a row on click, ticks a range with Shift-click, and leaves buttons inside rows alone", () => {
    const onOpen = vi.fn();
    render(<StarsPage onOpen={onOpen} />);
    fireEvent.click(row(0).firstElementChild!);
    expect(onOpen).toHaveBeenCalledWith("a", 0);
    fireEvent.click(row(0), { ctrlKey: true });
    fireEvent.click(row(2), { shiftKey: true });
    expect(document.querySelectorAll('[aria-selected="true"]')).toHaveLength(3);
  });
});

/** The wishlist's page: cards, no view picker; the nav picks a page, which is a view the app ships. */
const PAGES: SavedView[] = [
  { id: "go", name: "Go", state: { ...view.defaults, filters: { language: { op: "is", values: ["Go"] } } } },
  { id: "rest", name: "Everything else", state: { ...view.defaults, filters: { language: { op: "not", values: ["Go"] } } } },
];

function CardsPage({ page, onOpen }: { page: string; onOpen: (id: string) => void }) {
  const saved = useSavedViews({ builtIn: PAGES });
  const dv = useDataView(view, { rows: repos, base: saved.find(page)!.state });
  const groups = useGroups(dv.result, rowId);
  const selection = useSelection(groups.ids);
  const rows = useRows({ ids: groups.ids, selection, onOpen, label: "Wishlist" });
  return (
    <ul {...rows.gridProps}>
      {groups.items.map((item) => item.type === "row" && (
        <li key={item.id} {...rows.rowProps(item.index)}>
          <span {...rows.cellProps}>{item.row.name}<button type="button" aria-label={`Buy ${item.row.name}`}>Buy</button></span>
        </li>
      ))}
    </ul>
  );
}

describe("a card page with views as pages", () => {
  it("starts each page from its own view, and starts over when the page changes", () => {
    const { rerender } = render(<CardsPage page="go" onOpen={() => {}} />);
    expect(rowNames()).toEqual(["alphaBuy", "gammaBuy"]);
    rerender(<CardsPage page="rest" onOpen={() => {}} />);
    expect(rowNames()).toEqual(["betaBuy", "deltaBuy"]);
  });

  it("holds a card to start selecting, drags to tick more, then taps tick instead of opening", () => {
    vi.useFakeTimers();
    const onOpen = vi.fn();
    render(<CardsPage page="go" onOpen={onOpen} />);
    const touch = { pointerType: "touch", pointerId: 1, clientX: 10, clientY: 10 };
    fireEvent.pointerDown(row(0), touch);
    act(() => void vi.advanceTimersByTime(500));
    expect(row(0).getAttribute("aria-selected")).toBe("true");
    document.elementFromPoint = () => row(1);
    fireEvent.pointerMove(row(0), { ...touch, clientY: 60 });
    expect(row(1).getAttribute("aria-selected")).toBe("true");
    fireEvent.pointerUp(row(0), touch);
    // A tap whose click carries no pointer type, as Safari sends it, still ticks.
    fireEvent.pointerDown(row(0), touch);
    fireEvent.pointerUp(row(0), touch);
    fireEvent.click(row(0));
    expect(onOpen).not.toHaveBeenCalled();
    expect(row(0).getAttribute("aria-selected")).toBe("false");
    fireEvent.pointerDown(row(1), { pointerType: "mouse" });
    fireEvent.click(row(1));
    expect(onOpen).toHaveBeenCalledWith("c", 1);
    vi.useRealTimers();
  });

  it("stops selecting when the last tick is undone, so the next tap opens", () => {
    vi.useFakeTimers();
    const onOpen = vi.fn();
    render(<CardsPage page="go" onOpen={onOpen} />);
    const touch = { pointerType: "touch", pointerId: 1, clientX: 10, clientY: 10 };
    fireEvent.pointerDown(row(0), touch);
    act(() => void vi.advanceTimersByTime(500));
    fireEvent.pointerUp(row(0), touch);
    fireEvent.click(row(0), { pointerType: "touch" });
    fireEvent.pointerDown(row(0), touch);
    fireEvent.pointerUp(row(0), touch);
    fireEvent.click(row(0), { pointerType: "touch" });
    expect(row(0).getAttribute("aria-selected")).toBe("false");
    fireEvent.pointerDown(row(1), touch);
    fireEvent.pointerUp(row(1), touch);
    fireEvent.click(row(1), { pointerType: "touch" });
    expect(onOpen).toHaveBeenCalledWith("c", 1);
    vi.useRealTimers();
  });

  it("lets a finger that moves scroll the page instead of ticking", () => {
    vi.useFakeTimers();
    render(<CardsPage page="go" onOpen={() => {}} />);
    fireEvent.pointerDown(row(0), { pointerType: "touch", pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(row(0), { pointerType: "touch", pointerId: 1, clientX: 10, clientY: 40 });
    act(() => void vi.advanceTimersByTime(500));
    expect(row(0).getAttribute("aria-selected")).toBe("false");
    vi.useRealTimers();
  });

  it("leaves a press on a button inside a card to the button", () => {
    const onOpen = vi.fn();
    render(<CardsPage page="go" onOpen={onOpen} />);
    fireEvent.click(screen.getByLabelText("Buy alpha"));
    expect(onOpen).not.toHaveBeenCalled();
  });
});

describe("redrawing", () => {
  it("keeps the view's actions and the selection's ticks the same across renders, so memoized rows stay still", () => {
    const view = defineView<{ id: string }>({ fields: (f) => [f.text({ id: "id", label: "Id", get: (row) => row.id })] });
    const rows = [{ id: "a" }];
    const order = ["a"];
    const { result, rerender } = renderHook(() => ({
      dv: useDataView(view, { rows, params: {}, onParamsChange: () => {} }),
      picked: useSelection(order),
    }));
    const first = result.current;
    rerender();
    expect(result.current.dv.set).toBe(first.dv.set);
    expect(result.current.dv.columns).toBe(first.dv.columns);
    expect(result.current.picked.toggle).toBe(first.picked.toggle);
  });
});
