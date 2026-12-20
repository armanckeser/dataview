import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dayOf, defineView, localViewStore } from "../src/core";
import { DataViewProvider, useDataView, useSavedViews } from "../src/react";
import { ColumnHeading, FilterChips, NoRows, SearchField, ViewMenu, ViewTabs, ariaSort } from "../src/ui";

interface Repo {
  id: string;
  name: string;
  stars: number;
  language: string | null;
  starred: string;
}

const view = defineView<Repo>({
  fields: (f) => [
    f.text({ id: "name", label: "Name", get: (repo) => repo.name }),
    f.number({ id: "stars", label: "Stars", get: (repo) => repo.stars }),
    f.option({ id: "language", label: "Language", get: (repo) => repo.language, none: { label: "No language" }, group: true }),
    f.date({ id: "starred", label: "Starred", get: (repo) => repo.starred }),
  ],
  defaults: { sort: { field: "stars", dir: "desc" } },
});

const repos: Repo[] = [
  { id: "a", name: "alpha", stars: 30, language: "Go", starred: "2026-12-10T00:00:00Z" },
  { id: "b", name: "beta", stars: 20, language: "Rust", starred: "2026-11-10T00:00:00Z" },
  { id: "c", name: "gamma", stars: 10, language: "Go", starred: "2026-10-10T00:00:00Z" },
  { id: "d", name: "delta", stars: 5, language: null, starred: "2026-01-10T00:00:00Z" },
];
const noun = { one: "repo", many: "repos" };

function Page({ sortApart = false }: { sortApart?: boolean }) {
  const [address, setAddress] = useState<Record<string, string>>({});
  const [active, setActive] = useState<string | null>(null);
  const saved = useSavedViews({ store: localViewStore("ui-views") });
  const dv = useDataView(view, { rows: repos, base: saved.find(active)?.state, params: address, onParamsChange: setAddress });
  return (
    <DataViewProvider value={dv}>
      <ViewTabs saved={saved} active={active} onPick={(id) => { setActive(id); setAddress({}); }} />
      <ViewMenu noun={noun} columns={!sortApart} sortApart={sortApart} />
      <SearchField label="Search repos" />
      <FilterChips noun={noun} />
      {dv.result.rows.length === 0 ? <NoRows noun={noun} /> : (
        <table>
          <thead>
            <tr>{dv.columns.map((field) => <th key={field.id} aria-sort={ariaSort(dv.state.sort, field)}><ColumnHeading field={field} noun={noun} /></th>)}</tr>
          </thead>
          <tbody>{dv.result.rows.map((repo) => <tr key={repo.id}><td>{repo.name}</td></tr>)}</tbody>
        </table>
      )}
    </DataViewProvider>
  );
}

const shown = () => screen.queryAllByRole("row").slice(1).map((row) => row.textContent);
const header = (name: string) => screen.getAllByRole("columnheader").find((cell) => cell.textContent?.includes(name))!;
const tick = async (name: RegExp) => {
  const box = await screen.findByRole("checkbox", { name });
  await act(async () => void fireEvent.click(box));
};

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.startsWith("(min-width"), addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("the UI parts", () => {
  it("sorts from a header and says so to screen readers", () => {
    render(<Page />);
    expect(header("Stars").getAttribute("aria-sort")).toBe("descending");
    fireEvent.click(within(header("Name")).getByText("Name"));
    expect(shown()).toEqual(["alpha", "beta", "delta", "gamma"]);
    expect(header("Name").getAttribute("aria-sort")).toBe("ascending");
  });

  it("filters from a column's menu, picking 'none' beside a value, and shows the filter as a removable chip", async () => {
    render(<Page />);
    fireEvent.click(screen.getByRole("button", { name: "Language options" }));
    await tick(/Rust/);
    await tick(/No language/);
    expect(shown()).toEqual(["beta", "delta"]);
    const chip = screen.getByText("Language is Rust or No language");
    expect(screen.getByText("2 of 4 repos")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: `Remove: ${chip.textContent}` }));
    expect(shown()).toHaveLength(4);
  });

  it("offers a way back when nothing matches", () => {
    render(<Page />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search repos" }), { target: { value: "zzz" } });
    expect(screen.getByText("No repos match.")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Clear search" }).at(-1)!);
    expect(shown()).toHaveLength(4);
  });

  it("groups and hides columns from the View menu", async () => {
    render(<Page />);
    fireEvent.click(screen.getByRole("button", { name: "View" }));
    const menu = await screen.findByRole("dialog", { name: "View" });
    fireEvent.click(within(within(menu).getByRole("group", { name: "Group by" })).getByRole("button", { name: "Language" }));
    expect(screen.getByText("Grouped by language")).toBeTruthy();
    await tick(/Show Stars/);
    expect(screen.queryByRole("columnheader", { name: /Stars/ })).toBeNull();
  });

  it("sorts from its own row in View with sortApart, leaving each field's menu to filter", async () => {
    render(<Page sortApart />);
    fireEvent.click(screen.getByRole("button", { name: "View" }));
    const menu = await screen.findByRole("dialog", { name: "View" });
    expect(within(menu).queryByRole("button", { name: /^Name/ })).toBeNull();
    fireEvent.click(within(menu).getByRole("button", { name: /^Sort by/ }));
    fireEvent.click(within(screen.getByRole("group", { name: "Sort by stars" })).getByRole("button", { name: /Lowest/ }));
    expect(shown()).toEqual(["delta", "gamma", "beta", "alpha"]);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(within(menu).getByRole("button", { name: /^Sort by/ }).textContent).toMatch(/Stars, lowest/);
    fireEvent.click(within(menu).getAllByRole("button", { name: "Language" }).find((button) => !button.closest("[role=group]"))!);
    expect(await screen.findByRole("checkbox", { name: /Go/ })).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Sort by language" })).toBeNull();
  });

  it("saves a changed view as a tab, opens it again, and resets", async () => {
    render(<Page />);
    fireEvent.click(screen.getByRole("button", { name: "Language options" }));
    await tick(/Go/);
    fireEvent.click(screen.getByRole("button", { name: "Save view" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "Name" }), { target: { value: "Go repos" } });
    await act(async () => void fireEvent.submit(screen.getByRole("textbox", { name: "Name" }).closest("form")!));
    expect(screen.getByRole("button", { name: "Go repos" }).getAttribute("aria-current")).toBe("page");
    expect(shown()).toEqual(["alpha", "gamma"]);
    expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(shown()).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "Go repos" }));
    expect(shown()).toEqual(["alpha", "gamma"]);
    fireEvent.click(within(header("Name")).getByText("Name"));
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(shown()).toEqual(["alpha", "gamma"]);
  });

  it("filters days with a preset, counted under the other filters", async () => {
    render(<Page />);
    fireEvent.click(screen.getByRole("button", { name: "Starred options" }));
    const year = await screen.findByRole("radio", { name: /Past year/ });
    await act(async () => void fireEvent.click(year));
    expect(shown().length).toBeGreaterThan(0);
    expect(screen.getByText(/Starred is past year/)).toBeTruthy();
  });

  it("picks a month from years and months, opening the only decade and year at once, and names it in the chip", async () => {
    render(<Page />);
    fireEvent.click(screen.getByRole("button", { name: "Starred options" }));
    fireEvent.click(await screen.findByRole("button", { name: "In…" }));
    expect(screen.getByRole("button", { name: /^2026$/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^November/ }));
    expect(shown()).toEqual(["beta"]);
    expect(screen.getByText("Starred in November 2026")).toBeTruthy();
  });

  it("filters before a year picked from the list, from its first day", async () => {
    render(<Page />);
    fireEvent.click(screen.getByRole("button", { name: "Starred options" }));
    fireEvent.click(await screen.findByRole("button", { name: "Before…" }));
    fireEvent.click(screen.getByRole("button", { name: "2026" }));
    fireEvent.click(screen.getByRole("button", { name: /^2026\s*4$/ }));
    expect(screen.getByText("Starred until Dec 31, 2025")).toBeTruthy();
    expect(shown()).toEqual([]);
  });

  it("takes a day typed year first", async () => {
    render(<Page />);
    fireEvent.click(screen.getByRole("button", { name: "Starred options" }));
    fireEvent.click(await screen.findByRole("button", { name: "In…" }));
    const typed = screen.getByRole("group", { name: "Type a day, year first" });
    const [first] = within(typed).getAllByRole("spinbutton");
    fireEvent.paste(first!, { clipboardData: { getData: () => dayOf(Date.parse(repos[1]!.starred)) } });
    expect(shown()).toEqual(["beta"]);
  });

  it("filters a number range from typed ends", async () => {
    render(<Page />);
    fireEvent.click(screen.getByRole("button", { name: "Stars options" }));
    const lowest = await screen.findByRole("textbox", { name: "Lowest stars" });
    fireEvent.change(lowest, { target: { value: "15" } });
    await act(async () => void fireEvent.blur(lowest));
    expect(shown()).toEqual(["alpha", "beta"]);
  });
});
