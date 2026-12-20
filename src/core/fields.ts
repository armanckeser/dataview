// A field says how to read one thing from a row, and what the view may do with it: filter, sort, group, search.
// The app writes its fields once; filters, sorting, groups, the page's address and saved views all come from them.

export interface Option {
  value: string;
  label: string;
  color?: string;
  note?: string;
}

/** One group heading before its rows are known: what an `order` function compares. */
export interface GroupHead {
  key: string;
  label: string;
  size: number;
}

export interface Grouping<Row> {
  /** The group or groups a row belongs to. A row in none goes under `rest`. Each kind has a default. */
  key?: (row: Row) => string | readonly string[] | null;
  /**
   * The order of the groups:
   * - a list of options: that order, written highest or newest first, and turned round when the view sorts this field the other way;
   * - "size": the biggest group first (the default for options and text);
   * - "label": A to Z;
   * - a compare function over group heads.
   * Dates default to the newest day first.
   */
  order?: readonly Option[] | "size" | "label" | ((a: GroupHead, b: GroupHead) => number);
  /** The heading for a key, when the field's own names are not enough, like "Today" for a day. */
  label?: (key: string, rows: readonly Row[]) => string;
  /** The heading over rows that belong to no group. Defaults to "No <label>". */
  rest?: string;
  restFirst?: boolean;
  /** A summary shown in each heading, like a group's net total. The renderer decides how it looks. */
  aggregate?: (rows: readonly Row[]) => unknown;
}

export interface DatePreset {
  id: string;
  label: string;
  /** Whether a moment, in milliseconds, falls in the preset. A row with no date passes null, which a preset like "Over 2 years ago" may count. */
  test: (moment: number | null, now: number) => boolean;
}

interface FieldBase<Row> {
  id: string;
  label: string;
  /** Its name in the page's address. Defaults to `id`. */
  param?: string;
  /** Older names in the address that still read, so old links keep working. */
  aliases?: readonly string[];
  /** Set false for a field that only groups or only sorts, so filter menus leave it out. */
  filter?: boolean;
  /** Set false to keep the field out of sorting. */
  sort?: boolean;
  /** Search reads this field. Text fields are searched unless set false. */
  search?: boolean;
  /** Offer this field as a grouping. `true` uses the defaults for its kind. */
  group?: Grouping<Row> | true;
  /** Hidden until someone shows it. */
  hidden?: boolean;
}

export interface TextField<Row> extends FieldBase<Row> {
  kind: "text";
  get: (row: Row) => string | null;
}

/** How a number's slider moves: whole steps from 0 to `steps`, each standing for a value. */
export interface Scale {
  min: number;
  max: number;
  steps: number;
  /** Bars in the histogram over the slider. */
  bins: number;
  /** The smallest difference someone can type. */
  precision: number;
  toValue: (step: number) => number;
  toStep: (value: number) => number;
}

export interface NumberField<Row> extends FieldBase<Row> {
  kind: "number";
  get: (row: Row) => number | null;
  format?: (value: number) => string;
  /** The slider's scale. Defaults to even steps between the lowest and highest value in the rows. */
  scale?: (rows: readonly Row[]) => Scale;
}

export interface DateField<Row> extends FieldBase<Row> {
  kind: "date";
  /** An ISO string, milliseconds or a Date. */
  get: (row: Row) => string | number | Date | null;
  /** The choices in a date filter, like "Past week". Defaults to past week, month and year. */
  presets?: readonly DatePreset[];
}

export interface OptionField<Row> extends FieldBase<Row> {
  kind: "option";
  /** One value, several (like tags), or none. */
  get: (row: Row) => string | readonly string[] | null;
  /** What a filter offers. Without it, the values found in the rows, named by `nameOf`. */
  options?: readonly Option[] | ((rows: readonly Row[]) => readonly Option[]);
  /** The name shown for a value. Defaults to the option's label, then the value itself. */
  nameOf?: (value: string) => string;
  /**
   * Lets "none" be picked beside real values, like "Uncategorized" or "Not in any list": rows with no value
   * count as holding `value` in filters and menus, and head the rest group. `value` defaults to "none".
   */
  none?: { label: string; value?: string };
}

export type Field<Row> = TextField<Row> | NumberField<Row> | DateField<Row> | OptionField<Row>;
export type FieldKind = Field<unknown>["kind"];

type Spec<F> = Omit<F, "kind">;

/** Builders that fix the row type once, so each field needs no type argument. */
export interface FieldBuilders<Row> {
  text: (spec: Spec<TextField<Row>>) => TextField<Row>;
  number: (spec: Spec<NumberField<Row>>) => NumberField<Row>;
  date: (spec: Spec<DateField<Row>>) => DateField<Row>;
  option: (spec: Spec<OptionField<Row>>) => OptionField<Row>;
}

export function fieldsFor<Row>(): FieldBuilders<Row> {
  return {
    text: (spec) => ({ kind: "text", ...spec }),
    number: (spec) => ({ kind: "number", ...spec }),
    date: (spec) => ({ kind: "date", ...spec }),
    option: (spec) => ({ kind: "option", ...spec }),
  };
}

const DAY_MS = 86_400_000;

export const DEFAULT_DATE_PRESETS: readonly DatePreset[] = [
  { id: "week", label: "Past week", test: (moment, now) => moment !== null && now - moment < 7 * DAY_MS },
  { id: "month", label: "Past month", test: (moment, now) => moment !== null && now - moment < 30 * DAY_MS },
  { id: "year", label: "Past year", test: (moment, now) => moment !== null && now - moment < 365 * DAY_MS },
];

export const paramOf = (field: Field<never>): string => field.param ?? field.id;

export const filterable = (field: Field<never>): boolean => field.filter !== false;

export const sortable = (field: Field<never>): boolean => field.sort !== false;

export const groupable = (field: Field<never>): boolean => field.group !== undefined;

export const searchable = (field: Field<never>): boolean => field.search ?? field.kind === "text";

/** The values a row holds for a field, as strings: what filters and groups compare. */
export function valuesOf<Row>(field: Field<Row>, row: Row): readonly string[] {
  if (field.kind === "option") {
    const value = field.get(row);
    if (value === null) return [];
    return typeof value === "string" ? [value] : value;
  }
  if (field.kind === "date") {
    const moment = momentOf(field.get(row));
    return moment === null ? [] : [dayOf(moment)];
  }
  const value = field.get(row);
  return value === null ? [] : [String(value)];
}

export function momentOf(value: string | number | Date | null): number | null {
  if (value === null) return null;
  const moment = value instanceof Date ? value.getTime() : typeof value === "number" ? value : Date.parse(value);
  return Number.isNaN(moment) ? null : moment;
}

/** The day a moment falls on where the reader is, as 2026-12-13. */
export function dayOf(moment: number): string {
  const date = new Date(moment);
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * The first and last day of a span written the way days sort: "202" is the 2020s, "2024" a year,
 * "2024-03" a month and "2024-03-05" one day. A filter on a span is a range between them.
 */
export function spanOf(key: string): { min: string; max: string } {
  if (key.length === 3) return { min: `${key}0-01-01`, max: `${key}9-12-31` };
  if (key.length === 4) return { min: `${key}-01-01`, max: `${key}-12-31` };
  if (key.length === 7) {
    const [year, month] = key.split("-").map(Number);
    return { min: `${key}-01`, max: `${key}-${String(new Date(Date.UTC(year!, month!, 0)).getUTCDate())}` };
  }
  return { min: key, max: key };
}

export const noneValue = (field: Field<never>): string | null => (field.kind === "option" && field.none ? field.none.value ?? "none" : null);

/** The values a filter or a menu compares: a row with none holds the field's "none" value, when it has one. */
export function pickValues<Row>(field: Field<Row>, row: Row): readonly string[] {
  const values = valuesOf(field, row);
  const none = noneValue(field);
  return values.length === 0 && none !== null ? [none] : values;
}

/** Names a field's values, reading its options once. */
export function namer<Row>(field: Field<Row>, rows: readonly Row[] = []): (value: string) => string {
  if (field.kind !== "option") return (value) => value;
  const none = noneValue(field);
  if (field.nameOf) {
    const own = field.nameOf;
    return (value) => (value === none ? field.none!.label : own(value));
  }
  const options = typeof field.options === "function" ? field.options(rows) : field.options;
  const labels = new Map(options?.map((option) => [option.value, option.label]));
  if (none !== null) labels.set(none, field.none!.label);
  return (value) => labels.get(value) ?? value;
}

/** Even steps from the lowest value to the highest, whole numbers when every value is whole. */
export function linearScale(values: readonly number[], steps = 100, bins = 20): Scale {
  const min = values.length ? Math.min(0, ...values) : 0;
  const max = values.length ? Math.max(min + 1, ...values) : 1;
  const whole = values.every(Number.isInteger);
  const span = max - min;
  const count = whole ? Math.min(steps, span) : steps;
  const toValue = (step: number) => {
    const value = min + (span * step) / count;
    return whole ? Math.round(value) : Number(value.toPrecision(6));
  };
  return { min, max, steps: count, bins: Math.min(bins, count + 1), precision: whole ? 1 : Number((span / count).toPrecision(1)), toValue, toStep: (value) => ((value - min) / span) * count };
}

/** Steps that multiply, for counts that run from 0 to hundreds of thousands, like stars. */
export function countScale(values: readonly number[], perTenfold = 10, bins = 20): Scale {
  const max = values.reduce((top, value) => Math.max(top, value), 1);
  // Whole numbers only, each once: two steps on the same count would trap the arrow keys between them.
  const stops = [0];
  for (let step = 0; stops[stops.length - 1]! < max; step++) {
    const stop = Math.min(max, Math.round(Number((10 ** (step / perTenfold)).toPrecision(2))));
    if (stop > stops[stops.length - 1]!) stops.push(stop);
  }
  const steps = stops.length - 1;
  return {
    min: 0, max, steps, bins, precision: 1,
    toStep: (value) => {
      const above = stops.findIndex((stop) => stop > value);
      return above < 0 ? steps : above - 1 + (value - stops[above - 1]!) / (stops[above]! - stops[above - 1]!);
    },
    toValue: (step) => {
      const below = Math.min(steps - 1, Math.floor(step));
      return Math.round(stops[below]! + (stops[below + 1]! - stops[below]!) * (step - below));
    },
  };
}

export function scaleOf<Row>(field: NumberField<Row>, rows: readonly Row[]): Scale {
  if (field.scale) return field.scale(rows);
  return linearScale(rows.flatMap((row) => field.get(row) ?? []));
}
