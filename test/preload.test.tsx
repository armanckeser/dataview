import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { defineView } from "../src/core";
import { DataViewProvider, useDataView } from "../src/react";
import { ViewMenu, preloadFilters } from "../src/ui";

// Its own file, so no other test has loaded the filter editors first.

interface Repo { id: string; stars: number; language: string }

const view = defineView<Repo>({
  fields: (f) => [
    f.number({ id: "stars", label: "Stars", get: (repo) => repo.stars }),
    f.option({ id: "language", label: "Language", get: (repo) => repo.language }),
  ],
});
const repos: Repo[] = [{ id: "a", stars: 30, language: "Go" }, { id: "b", stars: 5, language: "Rust" }];

function Page() {
  const dv = useDataView(view, { rows: repos });
  return <DataViewProvider value={dv}><ViewMenu noun={{ one: "repo", many: "repos" }} /></DataViewProvider>;
}

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.startsWith("(min-width"), addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("opens a preloaded filter already filled, with no empty space while React holds a fallback", async () => {
  preloadFilters();
  await act(() => new Promise((done) => setTimeout(done, 50)));
  render(<Page />);
  fireEvent.click(screen.getByRole("button", { name: "View" }));
  fireEvent.click(await screen.findByRole("button", { name: /^Stars/ }));
  expect(screen.getByRole("textbox", { name: "Lowest stars" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  fireEvent.click(screen.getByRole("button", { name: /^Language/ }));
  expect(screen.getByRole("checkbox", { name: /Go/ })).toBeTruthy();
});
