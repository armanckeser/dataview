import { type Field, type FieldBuilders, fieldsFor } from "./fields.js";

// A view is one way of looking at the rows: which pass, in what order, in which groups, which columns show.
// The state is plain data, so it fits in an address, a saved view or a server.

export type Direction = "asc" | "desc";

export type Filter =
  | { op: "is"; values: readonly string[] }
  | { op: "not"; values: readonly string[] }
  | { op: "empty" }
  | { op: "filled" }
  /** Numbers, or days written 2026-12-13. Both ends included. */
  | { op: "range"; min?: number | string; max?: number | string };

export interface Sort {
  field: string;
  dir: Direction;
}

export interface ViewState {
  sort: Sort | null;
  /** The field the rows are grouped by, or null for one list. */
  group: string | null;
  filters: Readonly<Record<string, Filter>>;
  search: string;
  /** The fields drawn, in order, or null for every field not hidden by default, in the order they were defined. */
  columns: readonly string[] | null;
  /** How the rows are drawn, when the app offers more than one way: "table", "grid", "list". */
  layout: string | null;
}

export const EMPTY_STATE: ViewState = { sort: null, group: null, filters: {}, search: "", columns: null, layout: null };

/** The address's own names, when an app already uses others. */
export interface ParamNames {
  sort: string;
  group: string;
  search: string;
  columns: string;
  layout: string;
}

export interface ViewConfig<Row> {
  fields: readonly Field<Row>[] | ((f: FieldBuilders<Row>) => readonly Field<Row>[]);
  /** The starting state. A page or a saved view can start from another. */
  defaults?: Partial<ViewState>;
  /** Extra text search reads, beside the searchable fields. */
  search?: (row: Row) => readonly (string | null | undefined)[];
  /** Settles ties in every sort, like more stars first. */
  tieBreak?: (a: Row, b: Row) => number;
  params?: Partial<ParamNames>;
  /** Older sort names in the address, like { "name-az": { field: "name", dir: "asc" } }. */
  sortAliases?: Readonly<Record<string, Sort>>;
  /** Words for each sort direction, when the defaults don't fit, like "Largest amount first". */
  sortWords?: (field: Field<Row>, dir: Direction) => string | undefined;
}

export interface View<Row> {
  fields: readonly Field<Row>[];
  field: (id: string) => Field<Row> | undefined;
  defaults: ViewState;
  params: ParamNames;
  config: ViewConfig<Row>;
}

const PARAMS: ParamNames = { sort: "sort", group: "group", search: "search", columns: "columns", layout: "layout" };

export function defineView<Row>(config: ViewConfig<Row>): View<Row> {
  const fields = typeof config.fields === "function" ? config.fields(fieldsFor<Row>()) : config.fields;
  const byId = new Map(fields.map((field) => [field.id, field]));
  if (byId.size !== fields.length) throw new Error("Two fields share an id");
  const defaults = { ...EMPTY_STATE, ...config.defaults };
  for (const id of [defaults.sort?.field, defaults.group, ...Object.keys(defaults.filters)]) {
    if (id && !byId.has(id)) throw new Error(`The defaults name a field that doesn't exist: ${id}`);
  }
  return { fields, field: (id) => byId.get(id), defaults, params: { ...PARAMS, ...config.params }, config };
}

export function isActive(filter: Filter | undefined): filter is Filter {
  if (!filter) return false;
  if (filter.op === "range") return filter.min !== undefined || filter.max !== undefined;
  if (filter.op === "is" || filter.op === "not") return filter.values.length > 0;
  return true;
}

/** The fields drawn, in order. */
export function columnsOf<Row>(view: View<Row>, state: ViewState): Field<Row>[] {
  if (state.columns === null) return view.fields.filter((field) => !field.hidden);
  return state.columns.flatMap((id) => view.field(id) ?? []);
}

export function withFilter(state: ViewState, id: string, filter: Filter | null): ViewState {
  const filters = { ...state.filters };
  if (filter && isActive(filter)) filters[id] = filter;
  else delete filters[id];
  return { ...state, filters };
}

export const firstDirection = (field: Field<never>): Direction => (field.kind === "number" || field.kind === "date" ? "desc" : "asc");

const SORT_WORDS = {
  number: { desc: "Highest first", asc: "Lowest first" },
  date: { desc: "Newest first", asc: "Oldest first" },
  text: { asc: "A to Z", desc: "Z to A" },
  option: { asc: "A to Z", desc: "Z to A" },
} as const;

export function sortWords<Row>(view: View<Row>, field: Field<Row>, dir: Direction): string {
  return view.config.sortWords?.(field, dir) ?? SORT_WORDS[field.kind][dir];
}
