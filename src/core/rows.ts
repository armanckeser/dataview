import {
  DEFAULT_DATE_PRESETS,
  type Field,
  type Option,
  filterable,
  momentOf,
  namer,
  noneValue,
  pickValues,
  searchable,
  valuesOf,
} from "./fields.js";
import { type Filter, type Sort, type View, type ViewState, isActive } from "./view.js";

// What the rows become under a view: the ones that pass, sorted, and grouped.

export interface Group<Row> {
  /** The group's key; "" for the rows in no group. */
  key: string;
  label: string;
  color?: string;
  note?: string;
  rows: Row[];
  aggregate?: unknown;
}

export interface Result<Row> {
  /** Every row that passed, sorted. Rows in several groups appear here once. */
  rows: Row[];
  /** null when the view isn't grouped. */
  groups: Group<Row>[] | null;
  /** How many rows there were before filtering and search. */
  total: number;
}

export interface Facet extends Option {
  /** How many rows hold this value, under every other filter. */
  count: number;
}

function matches<Row>(field: Field<Row>, filter: Filter, row: Row, now: number): boolean {
  if (filter.op === "range") {
    if (field.kind === "number") {
      const value = field.get(row);
      if (value === null) return false;
      return value >= Number(filter.min ?? -Infinity) && value <= Number(filter.max ?? Infinity);
    }
    const [day] = valuesOf(field, row);
    if (day === undefined) return false;
    return (filter.min === undefined || day >= String(filter.min)) && (filter.max === undefined || day <= String(filter.max));
  }
  if (filter.op === "empty" || filter.op === "filled") return (valuesOf(field, row).length === 0) === (filter.op === "empty");
  if (field.kind === "date") {
    const moment = momentOf(field.get(row));
    const presets = field.presets ?? DEFAULT_DATE_PRESETS;
    const hit = moment !== null && filter.values.some((id) => presets.find((preset) => preset.id === id)?.test(moment, now));
    return hit === (filter.op === "is");
  }
  const hit = pickValues(field, row).some((value) => filter.values.includes(value));
  return hit === (filter.op === "is");
}

function searcher<Row>(view: View<Row>, rows: readonly Row[]): (row: Row) => string {
  const named = view.fields.filter(searchable).map((field) => [field, namer(field, rows)] as const);
  return (row) => {
    const parts: (string | null | undefined)[] = [];
    for (const [field, name] of named) parts.push(...valuesOf(field, row).map(name));
    if (view.config.search) parts.push(...view.config.search(row));
    return parts.filter(Boolean).join("\n").toLowerCase();
  };
}

/** The rows that pass every filter and the search, leaving out the filter on `skip`: what that field's own menu counts. */
export function filterRows<Row>(view: View<Row>, rows: readonly Row[], state: ViewState, skip?: string, now = Date.now()): Row[] {
  const terms = state.search.toLowerCase().split(/\s+/).filter(Boolean);
  const active = Object.entries(state.filters).flatMap(([id, filter]) => {
    const field = view.field(id);
    return field && id !== skip && filterable(field) && isActive(filter) ? [[field, filter] as const] : [];
  });
  if (!terms.length && !active.length) return [...rows];
  const searchText = searcher(view, rows);
  return rows.filter((row) => {
    if (!active.every(([field, filter]) => matches(field, filter, row, now))) return false;
    if (!terms.length) return true;
    const text = searchText(row);
    return terms.every((term) => text.includes(term));
  });
}

function compareValues(a: string | number, b: string | number): number {
  return typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), undefined, { numeric: true });
}

function sortKey<Row>(field: Field<Row>, row: Row, name: (value: string) => string): string | number | null {
  if (field.kind === "number") return field.get(row);
  if (field.kind === "date") return momentOf(field.get(row));
  const [first] = valuesOf(field, row);
  return first === undefined ? null : name(first);
}

/** Rows with nothing to sort by go last either way; the view's tie-break settles the rest. */
export function sortRows<Row>(view: View<Row>, rows: readonly Row[], sort: Sort | null): Row[] {
  const field = sort && view.field(sort.field);
  const tieBreak = view.config.tieBreak ?? (() => 0);
  if (!field || !sort) return view.config.tieBreak ? [...rows].sort(tieBreak) : [...rows];
  const sign = sort.dir === "desc" ? -1 : 1;
  const name = namer(field, rows);
  const keyed = rows.map((row) => ({ row, key: sortKey(field, row, name) }));
  keyed.sort((a, b) => {
    if (a.key === null || b.key === null) return Number(a.key === null) - Number(b.key === null) || tieBreak(a.row, b.row);
    return compareValues(a.key, b.key) * sign || tieBreak(a.row, b.row);
  });
  return keyed.map(({ row }) => row);
}

function groupKeys<Row>(field: Field<Row>, row: Row): readonly string[] {
  const grouping = field.group === true ? {} : field.group ?? {};
  if (grouping.key) {
    const keys = grouping.key(row);
    return keys === null ? [] : typeof keys === "string" ? [keys] : keys;
  }
  return valuesOf(field, row);
}

export function groupRows<Row>(view: View<Row>, rows: readonly Row[], fieldId: string, sort: Sort | null): Group<Row>[] {
  const field = view.field(fieldId);
  if (!field?.group) return [{ key: "", label: "", rows: [...rows] }];
  const grouping = field.group === true ? {} : field.group;
  const members = new Map<string, Row[]>();
  const rest: Row[] = [];
  for (const row of rows) {
    const keys = groupKeys(field, row);
    if (keys.length === 0) rest.push(row);
    for (const key of keys) {
      const group = members.get(key);
      if (group) group.push(row);
      else members.set(key, [row]);
    }
  }
  const optionList = typeof grouping.order === "object" ? grouping.order : null;
  const name = namer(field, rows);
  const labelOf = (key: string, grouped: readonly Row[]) => grouping.label?.(key, grouped) ?? name(key);
  let groups: Group<Row>[];
  if (optionList) {
    groups = optionList.flatMap(({ value, label, color, note }) => {
      const grouped = members.get(value);
      return grouped ? [{ key: value, label: grouping.label?.(value, grouped) ?? label, color, note, rows: grouped }] : [];
    });
    // Keys missing from the list still show, after it, so no row disappears.
    for (const [key, grouped] of members) if (!optionList.some((option) => option.value === key)) groups.push({ key, label: labelOf(key, grouped), rows: grouped });
  } else {
    groups = [...members].map(([key, grouped]) => ({ key, label: labelOf(key, grouped), rows: grouped }));
    const order = grouping.order ?? (field.kind === "date" ? null : "size");
    if (order === "size") groups.sort((a, b) => b.rows.length - a.rows.length || a.label.localeCompare(b.label));
    else if (order === "label") groups.sort((a, b) => a.label.localeCompare(b.label));
    else if (typeof order === "function") {
      groups.sort((a, b) => order({ key: a.key, label: a.label, size: a.rows.length }, { key: b.key, label: b.label, size: b.rows.length }));
    } else groups.sort((a, b) => compareValues(b.key, a.key));
  }
  // A fixed or date order follows the sort when the view sorts by the grouped field the other way.
  const followsSort = optionList !== null || (field.kind === "date" && grouping.order === undefined);
  if (followsSort && sort?.field === field.id && sort.dir === "asc") groups.reverse();
  if (rest.length) {
    const restLabel = grouping.rest ?? (field.kind === "option" ? field.none?.label : undefined) ?? `No ${field.label.toLowerCase()}`;
    const restGroup = { key: "", label: restLabel, rows: rest };
    if (grouping.restFirst) groups.unshift(restGroup);
    else groups.push(restGroup);
  }
  if (grouping.aggregate) for (const group of groups) group.aggregate = grouping.aggregate(group.rows);
  return groups;
}

export function deriveRows<Row>(view: View<Row>, rows: readonly Row[], state: ViewState, now = Date.now()): Result<Row> {
  const passed = sortRows(view, filterRows(view, rows, state, undefined, now), state.sort);
  const groups = state.group && view.field(state.group)?.group ? groupRows(view, passed, state.group, state.sort) : null;
  return { rows: passed, groups, total: rows.length };
}

/** A field's choices with how many rows hold each, under every other filter: what a filter menu lists. */
export function facets<Row>(view: View<Row>, rows: readonly Row[], state: ViewState, fieldId: string, now = Date.now()): Facet[] {
  const field = view.field(fieldId);
  if (!field) return [];
  const passed = filterRows(view, rows, state, fieldId, now);
  if (field.kind === "date") {
    return (field.presets ?? DEFAULT_DATE_PRESETS).map(({ id, label }) => ({
      value: id,
      label,
      count: passed.filter((row) => matches(field, { op: "is", values: [id] }, row, now)).length,
    }));
  }
  const counts = new Map<string, number>();
  for (const row of passed) for (const value of new Set(pickValues(field, row))) counts.set(value, (counts.get(value) ?? 0) + 1);
  const none = noneValue(field);
  const noneFacet: Facet[] = none !== null ? [{ value: none, label: namer(field, rows)(none), count: counts.get(none) ?? 0 }] : [];
  counts.delete(none ?? "");
  if (field.kind === "option" && field.options) {
    const options = typeof field.options === "function" ? field.options(rows) : field.options;
    return [...noneFacet, ...options.filter((option) => option.value !== none).map((option) => ({ ...option, count: counts.get(option.value) ?? 0 }))];
  }
  const name = namer(field, rows);
  const found = [...counts]
    .map(([value, count]) => ({ value, label: name(value), count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  return [...noneFacet, ...found];
}

/** How many rows have no value for a field, under every other filter: the count beside "Is empty". */
export function emptyCount<Row>(view: View<Row>, rows: readonly Row[], state: ViewState, fieldId: string): number {
  const field = view.field(fieldId);
  if (!field) return 0;
  return filterRows(view, rows, state, fieldId).filter((row) => valuesOf(field, row).length === 0).length;
}

