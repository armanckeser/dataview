import { DEFAULT_DATE_PRESETS, type Field, namer } from "./fields.js";
import { type Filter, type View, type ViewState, isActive } from "./view.js";

// Filters in words, for chips and for what a screen reader hears: "Language is Go or Rust".

const numberFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

export const formatDay = (day: string) =>
  new Date(`${day}T00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

function formatEnd<Row>(field: Field<Row>, value: number | string): string {
  if (field.kind === "date") return formatDay(String(value));
  if (field.kind === "number" && field.format) return field.format(Number(value));
  return numberFormat.format(Number(value));
}

/** The filter's condition, without the field's name: "is Go or Rust", "100 to 500", "after Dec 1, 2026". */
export function describeFilter<Row>(field: Field<Row>, filter: Filter, rows: readonly Row[] = []): string {
  if (filter.op === "empty") return "is empty";
  if (filter.op === "filled") return "is not empty";
  if (filter.op === "range") {
    const { min, max } = filter;
    const date = field.kind === "date";
    if (min !== undefined && max !== undefined) {
      if (min === max) return `${date ? "on" : "is"} ${formatEnd(field, min)}`;
      return `${formatEnd(field, min)} to ${formatEnd(field, max)}`;
    }
    if (min !== undefined) return date ? `from ${formatEnd(field, min)}` : `${formatEnd(field, min)} and up`;
    return date ? `until ${formatEnd(field, max!)}` : `up to ${formatEnd(field, max!)}`;
  }
  const name = field.kind === "date"
    ? (id: string) => (field.presets ?? DEFAULT_DATE_PRESETS).find((preset) => preset.id === id)?.label.toLowerCase() ?? id
    : namer(field, rows);
  const names = filter.values.map(name);
  const listed = names.length > 3 ? `${names.length} picked` : names.join(" or ");
  return `${filter.op === "not" ? "is not" : "is"} ${listed}`;
}

export interface FilterChip<Row> {
  field: Field<Row>;
  filter: Filter;
  /** "Language is Go or Rust" */
  text: string;
}

export function activeFilters<Row>(view: View<Row>, state: ViewState, rows: readonly Row[] = []): FilterChip<Row>[] {
  return view.fields.flatMap((field) => {
    const filter = state.filters[field.id];
    return isActive(filter) ? [{ field, filter, text: `${field.label} ${describeFilter(field, filter, rows)}` }] : [];
  });
}

/** One line for a live region after the view changes: "312 repos, grouped by Health". */
export function summarize<Row>(view: View<Row>, state: ViewState, shown: number, noun: { one: string; many: string }): string {
  const count = `${shown.toLocaleString()} ${shown === 1 ? noun.one : noun.many}`;
  const group = state.group ? view.field(state.group)?.label : undefined;
  return group ? `${count}, grouped by ${group}` : count;
}
