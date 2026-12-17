import { describe, expect, it } from "vitest";
import { type SavedView, defineView, deriveRows, isModified, readAddress, writeAddress } from "../../src/core";

// The wishlist on the package: cards in a grid or rows in a list, never a table. Its pages (Wishlist, Purchases,
// Archive) are saved views the app ships and links to from its nav, so there is no view picker over the items.

interface Item {
  id: string;
  title: string;
  price_cents: number;
  status: "wishlisted" | "purchased" | "gifted" | "tracking" | "archived";
  categories: string[];
  product_url: string | null;
  added_at: string;
}

// Maturity comes from the person's cool-off settings, so the app builds its fields inside the component.
const viewFor = (maturityOf: (item: Item) => "cooling" | "ready") =>
  defineView<Item>({
    fields: (f) => [
      f.text({ id: "title", label: "Name", param: "name", get: (item) => item.title }),
      f.number({ id: "price", label: "Price", get: (item) => item.price_cents / 100 }),
      f.date({ id: "added", label: "Date added", param: "date", get: (item) => item.added_at }),
      f.option({ id: "status", label: "Status", get: (item) => item.status }),
      f.option({
        id: "maturity", label: "Maturity", get: maturityOf,
        group: { order: [{ value: "ready", label: "Ready to treat" }, { value: "cooling", label: "Cooling off" }] },
      }),
      f.option({ id: "category", label: "Category", get: (item) => item.categories, none: { label: "Uncategorized", value: "__uncategorized__" }, group: { order: "label" } }),
      f.option({
        id: "brand", label: "Brand", get: (item) => (item.product_url ? new URL(item.product_url).hostname.replace(/^www\./, "") : null),
        group: true,
      }),
    ],
    defaults: {
      sort: { field: "added", dir: "desc" },
      group: "maturity",
      filters: { status: { op: "not", values: ["archived", "tracking"] } },
      layout: "grid",
    },
  });

const view = viewFor((item) => (item.price_cents < 5000 ? "ready" : "cooling"));

const PAGES: SavedView[] = [
  { id: "wishlist", name: "Wishlist", state: { ...view.defaults, filters: { status: { op: "is", values: ["wishlisted"] } } } },
  { id: "purchased", name: "Purchases", state: { ...view.defaults, group: null, filters: { status: { op: "is", values: ["purchased", "gifted"] } } } },
  { id: "archived", name: "Archive", state: { ...view.defaults, group: null, filters: { status: { op: "is", values: ["archived"] } } } },
];
const page = (id: string) => PAGES.find((saved) => saved.id === id)!.state;

const item = (id: string, extra: Partial<Item>): Item => ({
  id, title: id, price_cents: 1000, status: "wishlisted", categories: [], product_url: null, added_at: "2026-12-01T00:00:00Z", ...extra,
});
const items = [
  item("lamp", { price_cents: 3000, categories: ["Home"], product_url: "https://www.ikea.com/lamp", added_at: "2026-12-10T00:00:00Z" }),
  item("bike", { price_cents: 90000, categories: ["Sport"] }),
  item("mug", { status: "gifted", added_at: "2026-11-01T00:00:00Z" }),
  item("old", { status: "archived" }),
];
const ids = (rows: Item[]) => rows.map((row) => row.id);

describe("the wishlist", () => {
  it("opens each page from its nav link, as `?default=purchased` does today", () => {
    expect(ids(deriveRows(view, items, readAddress(view, {}, page("purchased"))).rows)).toEqual(["mug"]);
    expect(ids(deriveRows(view, items, readAddress(view, {}, page("archived"))).rows)).toEqual(["old"]);
  });

  it("keeps a page's address empty until someone changes it, then writes only the change", () => {
    const base = page("wishlist");
    expect(writeAddress(view, base, base)).toEqual({});
    const cheap = { ...base, filters: { ...base.filters, price: { op: "range" as const, max: 50 } } };
    expect(writeAddress(view, cheap, base)).toEqual({ priceMax: "50" });
    expect(isModified(view, cheap, base)).toBe(true);
    expect(isModified(view, { ...base, search: "lamp" }, base)).toBe(false);
  });

  it("clears a page's own filter with status=*", () => {
    const base = page("wishlist");
    const all = { ...base, filters: {} };
    expect(writeAddress(view, all, base)).toEqual({ status: "*" });
    expect(readAddress(view, { status: "*" }, base).filters).toEqual({});
  });

  it("groups by maturity, ready first", () => {
    const groups = deriveRows(view, items, page("wishlist")).groups!;
    expect(groups.map((group) => [group.label, ids(group.rows)])).toEqual([["Ready to treat", ["lamp"]], ["Cooling off", ["bike"]]]);
  });

  it("finds the uncategorized items, as the old __uncategorized__ link did", () => {
    const state = readAddress(view, { category: "+__uncategorized__" }, view.defaults);
    expect(ids(deriveRows(view, items, state).rows)).toEqual(["mug"]);
  });

  it("remembers grid or list as part of the view", () => {
    const listed = readAddress(view, { layout: "list" });
    expect(listed.layout).toBe("list");
    expect(writeAddress(view, view.defaults)).toEqual({});
  });

  it("groups by shop, read from the product's address", () => {
    const groups = deriveRows(view, items, { ...view.defaults, group: "brand" }).groups!;
    expect(groups.map((group) => group.label)).toEqual(["ikea.com", "No brand"]);
  });
});
