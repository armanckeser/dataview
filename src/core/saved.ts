import type { View, ViewState } from "./view.js";
import { writeAddress } from "./address.js";

// Saved views: a named state someone can come back to. An app decides where they show (tabs over the table,
// pages in its nav, or nowhere) and where they're kept (this device, its server).

export interface SavedView {
  id: string;
  name: string;
  /** The whole state, so a view still opens the same after the app's defaults change. */
  state: ViewState;
  /** Views the app ships, like a wishlist's Purchases page; people can't rename or delete them. */
  builtIn?: boolean;
}

export interface ViewStore {
  load: () => SavedView[] | Promise<SavedView[]>;
  save: (views: SavedView[]) => void | Promise<void>;
}

/** Keeps views in this browser. */
export function localViewStore(key: string, storage: Pick<Storage, "getItem" | "setItem"> = globalThis.localStorage): ViewStore {
  return {
    load: () => {
      try {
        const kept: unknown = JSON.parse(storage.getItem(key) ?? "[]");
        return Array.isArray(kept) ? kept.filter(isSavedView) : [];
      } catch {
        return [];
      }
    },
    save: (views) => storage.setItem(key, JSON.stringify(views)),
  };
}

export function memoryViewStore(initial: SavedView[] = []): ViewStore {
  let views = initial;
  return { load: () => views, save: (next) => void (views = next) };
}

function isSavedView(value: unknown): value is SavedView {
  if (typeof value !== "object" || value === null) return false;
  const view = value as Partial<SavedView>;
  return typeof view.id === "string" && typeof view.name === "string" && typeof view.state === "object" && view.state !== null;
}

/** Whether the state has moved away from the view it started from: when "Save" and "Reset" make sense. */
export function isModified<Row>(view: View<Row>, state: ViewState, base: ViewState): boolean {
  const { search: _search, ...rest } = state;
  return Object.keys(writeAddress(view, { ...rest, search: "" }, { ...base, search: "" })).length > 0;
}

export function newViewId(name: string, taken: readonly SavedView[]): string {
  const slug = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "view";
  let id = slug;
  for (let n = 2; taken.some((view) => view.id === id); n++) id = `${slug}-${n}`;
  return id;
}
