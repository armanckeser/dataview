import { type Field, paramOf } from "./fields.js";
import { type Direction, type Filter, type Sort, type View, type ViewState, isActive } from "./view.js";

// How a view is written in the page's address. Only what differs from the starting view is written, so a page's
// own address stays short and a link always opens what the sender saw.
//
//   language=+Go,+Rust     is Go or Rust (a bare value means "is" too)
//   language=-Go           is not Go
//   language=is-empty      has no language; not-empty for the opposite
//   language=*             no filter, where the starting view has one
//   starsMin=100&starsMax=  a range; days for dates, like starredMin=2026-12-01 (20261201 reads too)
//   sort=stars-high        group=language | group=none   search=…   columns=name,stars   layout=grid

export type Params = Readonly<Record<string, unknown>>;

const EMPTY = "is-empty";
const FILLED = "not-empty";
const ANY = "*";
const NO_GROUP = "none";

const SUFFIX: Record<Field<never>["kind"], Record<Direction, string>> = {
  number: { desc: "high", asc: "low" },
  date: { desc: "newest", asc: "oldest" },
  text: { asc: "asc", desc: "desc" },
  option: { asc: "asc", desc: "desc" },
};

const escape = (value: string) => value.replaceAll("%", "%25").replaceAll(",", "%2C");
const unescape = (value: string) => value.replaceAll("%2C", ",").replaceAll("%25", "%");

function first(params: Params, names: readonly string[]): string | undefined {
  for (const name of names) {
    const value = params[name];
    if (value !== undefined && value !== null && value !== "") return String(value);
  }
  return undefined;
}

/** The names a field reads from: its own, then its id and its older names, so links from before a rename still open. */
const namesOf = (field: Field<never>, suffix = "") => [...new Set([paramOf(field), field.id, ...(field.aliases ?? [])])].map((name) => name + suffix);

/** 20261201 or 2026-12-01 as 2026-12-01; anything else is left out. */
function day(raw: string): string | undefined {
  const compact = /^(\d{4})(\d{2})(\d{2})$/.exec(raw);
  if (compact) return `${compact[1]}-${compact[2]}-${compact[3]}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : undefined;
}

function shiftDay(value: string, days: number): string {
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function readPick(raw: string): Filter | null {
  if (raw === EMPTY) return { op: "empty" };
  if (raw === FILLED) return { op: "filled" };
  const tokens = raw.split(",").filter((token) => token && token !== ANY).map(unescape);
  const not = tokens.filter((token) => token.startsWith("-")).map((token) => token.slice(1));
  const is = tokens.filter((token) => !token.startsWith("-")).map((token) => token.replace(/^\+/, ""));
  if (is.length) return { op: "is", values: is };
  return not.length ? { op: "not", values: not } : null;
}

/** Old date links wrote "on:", "before:" and "after:" with a day; they read as a range. */
function readDayTokens(raw: string): Filter | null {
  const tokens = raw.split(",").filter((token) => token.includes(":"));
  if (!tokens.length) return null;
  let min: string | undefined;
  let max: string | undefined;
  for (const token of tokens) {
    const [side, value] = token.replace(/^\+/, "").split(":");
    const parsed = value ? day(value) : undefined;
    if (!parsed) continue;
    if (side === "on") min = max = parsed;
    else if (side === "after") min = shiftDay(parsed, 1);
    else if (side === "before") max = shiftDay(parsed, -1);
  }
  return min === undefined && max === undefined ? null : { op: "range", min, max };
}

function readRange(field: Field<never>, params: Params): Filter | null {
  const read = (raw: string | undefined) => {
    if (raw === undefined) return undefined;
    if (field.kind === "date") return day(raw);
    const amount = Number(raw);
    return Number.isNaN(amount) ? undefined : amount;
  };
  const min = read(first(params, namesOf(field, "Min")));
  const max = read(first(params, namesOf(field, "Max")));
  return min === undefined && max === undefined ? null : { op: "range", min, max };
}

/** undefined: the address says nothing about this field. null: the address clears it. */
function readFilter(field: Field<never>, params: Params): Filter | null | undefined {
  const raw = first(params, namesOf(field));
  if (raw === ANY) return null;
  const range = field.kind === "number" || field.kind === "date" ? readRange(field, params) : null;
  if (range) return range;
  if (raw === undefined) return undefined;
  if (field.kind === "date") return readDayTokens(raw) ?? readPick(raw);
  return readPick(raw);
}

function writeFilter(field: Field<never>, filter: Filter): Record<string, string> {
  const name = paramOf(field);
  if (filter.op === "range") {
    const out: Record<string, string> = {};
    if (filter.min !== undefined) out[`${name}Min`] = String(filter.min);
    if (filter.max !== undefined) out[`${name}Max`] = String(filter.max);
    return out;
  }
  if (filter.op === "empty") return { [name]: EMPTY };
  if (filter.op === "filled") return { [name]: FILLED };
  const sign = filter.op === "not" ? "-" : "+";
  return { [name]: filter.values.map((value) => sign + escape(value)).join(",") };
}

function readSort<Row>(view: View<Row>, raw: string | undefined): Sort | undefined {
  if (raw === undefined) return undefined;
  const alias = view.config.sortAliases?.[raw];
  if (alias) return alias;
  for (const field of view.fields) {
    for (const dir of ["asc", "desc"] as const) if (namesOf(field).some((name) => raw === `${name}-${SUFFIX[field.kind][dir]}`)) return { field: field.id, dir };
  }
  return undefined;
}

const writeSort = <Row>(view: View<Row>, sort: Sort) => {
  const field = view.field(sort.field)!;
  return `${paramOf(field)}-${SUFFIX[field.kind][sort.dir]}`;
};

const byParam = <Row>(view: View<Row>, name: string) => view.fields.find((field) => namesOf(field).includes(name));

/** The state an address describes, on top of the view it starts from. */
export function readAddress<Row>(view: View<Row>, params: Params, base: ViewState = view.defaults): ViewState {
  const names = view.params;
  const filters: Record<string, Filter> = { ...base.filters };
  for (const field of view.fields) {
    const filter = readFilter(field, params);
    if (filter === null) delete filters[field.id];
    else if (filter) filters[field.id] = filter;
  }
  const rawGroup = first(params, [names.group]);
  const rawColumns = first(params, [names.columns]);
  return {
    sort: readSort(view, first(params, [names.sort])) ?? base.sort,
    group: rawGroup === undefined ? base.group : rawGroup === NO_GROUP ? null : byParam(view, rawGroup)?.group ? byParam(view, rawGroup)!.id : base.group,
    filters,
    search: first(params, [names.search]) ?? base.search,
    columns: rawColumns === undefined ? base.columns : rawColumns.split(",").flatMap((name) => byParam(view, name)?.id ?? []),
    layout: first(params, [names.layout]) ?? base.layout,
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The address for a state: only what differs from the view it starts from. */
export function writeAddress<Row>(view: View<Row>, state: ViewState, base: ViewState = view.defaults): Record<string, string> {
  const names = view.params;
  const out: Record<string, string> = {};
  if (state.sort && !same(state.sort, base.sort)) out[names.sort] = writeSort(view, state.sort);
  if (state.group !== base.group) out[names.group] = state.group === null ? NO_GROUP : paramOf(view.field(state.group)!);
  for (const field of view.fields) {
    const now = state.filters[field.id];
    const before = base.filters[field.id];
    if (same(now, before)) continue;
    if (isActive(now)) Object.assign(out, writeFilter(field, now));
    else if (isActive(before)) out[paramOf(field)] = ANY;
  }
  if (state.search && state.search !== base.search) out[names.search] = state.search;
  if (state.columns && !same(state.columns, base.columns)) out[names.columns] = state.columns.map((id) => paramOf(view.field(id)!)).join(",");
  if (state.layout && state.layout !== base.layout) out[names.layout] = state.layout;
  return out;
}

/** Whether a name in the address belongs to the view, so an app can keep its own names beside it. */
export function ownsParam<Row>(view: View<Row>, name: string): boolean {
  if (Object.values(view.params).includes(name)) return true;
  return view.fields.some((field) => namesOf(field).some((own) => name === own || name === `${own}Min` || name === `${own}Max`));
}

/** The app's own address with the view's part replaced. */
export function mergeAddress<Row>(view: View<Row>, current: Params, next: Record<string, string>): Record<string, unknown> {
  const kept = Object.fromEntries(Object.entries(current).filter(([name]) => !ownsParam(view, name)));
  return { ...kept, ...next };
}
