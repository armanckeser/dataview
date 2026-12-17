import { describe, expect, it } from "vitest";
import { type ViewState, defineView, deriveRows, facets, readAddress, selection, writeAddress } from "../../src/core";

// Stard's stars table on the package: the fields from src/components/repo-table/fields.ts, and the links people already have.

interface Repo {
  id: string;
  full_name: string;
  health_score: number | null;
  stars: number;
  language: string | null;
  topics: string[];
  pushed_at: string | null;
  starred_at: string;
  is_archived: boolean;
}

const BANDS = [
  { value: "thriving", label: "Thriving", color: "green" },
  { value: "steady", label: "Steady", color: "teal" },
  { value: "slowing", label: "Slowing", color: "amber" },
  { value: "stale", label: "Stale", color: "red" },
];
const band = (score: number) => (score >= 8 ? "thriving" : score >= 6 ? "steady" : score >= 4 ? "slowing" : "stale");

const lists = new Map([["r1", ["tools"]], ["r2", ["tools", "ai"]]]);
const LIST_NAMES: Record<string, string> = { tools: "Tools", ai: "AI" };

const view = defineView<Repo>({
  fields: (f) => [
    f.text({ id: "full_name", label: "Repository", get: (repo) => repo.full_name }),
    f.number({
      id: "health_score", label: "Health", param: "health", get: (repo) => repo.health_score,
      group: { key: (repo) => (repo.health_score === null ? null : band(repo.health_score)), order: BANDS, rest: "Not scored yet" },
    }),
    f.number({ id: "stars", label: "Stars", get: (repo) => repo.stars }),
    f.option({ id: "language", label: "Language", get: (repo) => repo.language, group: true }),
    f.option({ id: "topics", label: "Topics", get: (repo) => repo.topics, search: true }),
    f.option({
      id: "lists", label: "List", get: (repo) => lists.get(repo.id) ?? [], nameOf: (id) => LIST_NAMES[id] ?? "A deleted list",
      none: { label: "Not in any list" }, group: { restFirst: true },
    }),
    f.date({ id: "pushed_at", label: "Last push", param: "freshness", get: (repo) => repo.pushed_at }),
    f.date({ id: "starred_at", label: "Starred", param: "starred", get: (repo) => repo.starred_at }),
    f.option({ id: "archived", label: "Archived", get: (repo) => String(repo.is_archived), filter: true, sort: false, hidden: true }),
  ],
  defaults: { sort: { field: "stars", dir: "desc" }, filters: { archived: { op: "is", values: ["false"] } } },
  tieBreak: (a, b) => b.stars - a.stars,
});

const repo = (id: string, extra: Partial<Repo>): Repo => ({
  id, full_name: `me/${id}`, health_score: null, stars: 0, language: null, topics: [], pushed_at: null,
  starred_at: "2026-12-01T10:00:00Z", is_archived: false, ...extra,
});

const repos = [
  repo("r1", { health_score: 9, stars: 500, language: "Go", topics: ["cli"] }),
  repo("r2", { health_score: 3, stars: 50, language: "Rust" }),
  repo("r3", { health_score: 7, stars: 5000, language: "Go", starred_at: "2026-11-02T10:00:00Z" }),
  repo("r4", { stars: 10, is_archived: true }),
];
const ids = (rows: Repo[]) => rows.map((row) => row.id);

describe("Stard's stars table", () => {
  it("hides archived repos and sorts by stars, as the page opens today", () => {
    expect(ids(deriveRows(view, repos, view.defaults).rows)).toEqual(["r3", "r1", "r2"]);
  });

  it("reads the archived switch in the address Stard writes now", () => {
    expect(ids(deriveRows(view, repos, readAddress(view, { archived: "+true,+false" })).rows)).toHaveLength(4);
    expect(ids(deriveRows(view, repos, readAddress(view, { archived: "+true" })).rows)).toEqual(["r4"]);
  });

  it("keeps old links that named the health column health_scoreMin", () => {
    const old = defineView({ ...view.config, fields: view.fields.map((field) => (field.id === "health_score" ? { ...field, aliases: ["health_score"] } : field)) });
    const state = readAddress(old, { health_scoreMin: "5" });
    expect(state.filters.health_score).toEqual({ op: "range", min: 5, max: undefined });
    expect(writeAddress(old, state)).toEqual({ healthMin: "5" });
  });

  it("reads Stard's old date tokens as a range of days", () => {
    expect(readAddress(view, { starred: "after:2026-11-15" }).filters.starred_at).toEqual({ op: "range", min: "2026-11-16", max: undefined });
    const before = readAddress(view, { starred: "before:2026-11-15" });
    expect(ids(deriveRows(view, repos, before).rows)).toEqual(["r3"]);
  });

  it("groups by health band in its own order, turned round when sorting health lowest first", () => {
    const grouped: ViewState = { ...view.defaults, group: "health_score" };
    expect(deriveRows(view, repos, grouped).groups!.map((group) => group.label)).toEqual(["Thriving", "Steady", "Stale"]);
    const lowest = { ...grouped, sort: { field: "health_score", dir: "asc" as const } };
    expect(deriveRows(view, repos, lowest).groups!.map((group) => group.label)).toEqual(["Stale", "Steady", "Thriving"]);
    expect(deriveRows(view, repos, grouped).groups![0]!.color).toBe("green");
  });

  it("lets 'Not in any list' be picked beside a real list, and puts that pile first when grouping", () => {
    const state = readAddress(view, { lists: "+ai,+none" });
    expect(ids(deriveRows(view, repos, state).rows)).toEqual(["r3", "r2"]);
    const menu = facets(view, repos, view.defaults, "lists");
    expect(menu.map((option) => `${option.label} ${option.count}`)).toEqual(["Not in any list 1", "Tools 2", "AI 1"]);
    const grouped = deriveRows(view, repos, { ...view.defaults, group: "lists" }).groups!;
    expect(grouped.map((group) => group.label)).toEqual(["Not in any list", "Tools", "AI"]);
  });

  it("finds a repo by a topic", () => {
    expect(ids(deriveRows(view, repos, { ...view.defaults, search: "cli" }).rows)).toEqual(["r1"]);
  });

  it("opens grouped by health when the app picks that as the start, and writes group=none to undo it", () => {
    const base = { ...view.defaults, group: "health_score" };
    const flat = readAddress(view, { group: "none" }, base);
    expect(flat.group).toBeNull();
    expect(writeAddress(view, flat, base)).toEqual({ group: "none" });
    expect(writeAddress(view, base, base)).toEqual({});
  });
});

describe("Stard's older links", () => {
  it("reads a field by its id and its old date tokens with a plus", () => {
    const state = readAddress(view, { sort: "health_score-low", starred: "+after:2026-11-01,+before:2026-12-05" });
    expect(state.sort).toEqual({ field: "health_score", dir: "asc" });
    expect(state.filters.starred_at).toEqual({ op: "range", min: "2026-11-02", max: "2026-12-04" });
  });

  it("lets a date preset count rows with no date, like a repo never pushed", () => {
    const never = defineView<Repo>({
      fields: (f) => [f.date({ id: "pushed_at", label: "Last push", get: (repo) => repo.pushed_at, presets: [{ id: "dormant", label: "Over 2 years ago", test: (moment, now) => moment === null || now - moment > 730 * 86_400_000 }] })],
    });
    expect(ids(deriveRows(never, repos, readAddress(never, { pushed_at: "+dormant" })).rows)).toEqual(repos.map((one) => one.id));
  });
});

describe("Stard's ticks", () => {
  it("paints by id, so a drag over the rows drawn ticks the rows a group preview hides between them", () => {
    const order = ["a1", "a2", "a3", "b1"];
    const painted = selection.paint(selection.NO_SELECTION, order, "a2", "b1");
    expect([...painted.ids]).toEqual(["a2", "a3", "b1"]);
  });

  it("counts a repo shown in two list groups once", () => {
    const ticked = selection.toggle(selection.NO_SELECTION, "r2", true);
    expect(selection.inView(ticked, ["r2", "r1", "r2"])).toEqual(["r2"]);
  });
});
