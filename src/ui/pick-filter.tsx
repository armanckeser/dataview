import { useMemo, useState } from "react";
import { CheckIcon, ChevronDown } from "lucide-react";
import * as RadioParts from "@ui-sdk/react/radio";
import * as SelectParts from "@ui-sdk/react/select";
import { DEFAULT_DATE_PRESETS, type DateField, type Facet, type Filter, type OptionField, isActive } from "../core/index.js";
import { useDataViewContext } from "../react/index.js";
import { CheckRow, FOCUS, INPUT, POPUP, ROW, TextButton, cx, formatNumber } from "./controls.js";

type Op = "is" | "not" | "empty" | "filled";
const OPERATORS: { value: Op; label: string }[] = [
  { value: "is", label: "Is" },
  { value: "not", label: "Is not" },
  { value: "empty", label: "Is empty" },
  { value: "filled", label: "Is not empty" },
];
const SEARCH_FROM = 10;
/** Topics run to thousands; past this many, the search box finds the rest. */
const SHOWN = 100;

const SIDES = [
  { id: "on", label: "On" },
  { id: "before", label: "Before" },
  { id: "after", label: "After" },
] as const;
type Days = Partial<Record<(typeof SIDES)[number]["id"], string>>;

const shift = (day: string, days: number) => {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/** A date field reads "0002" and "0020" on the way to a typed "2024"; those are not days to filter by yet. */
const typed = (day: string | undefined) => (day && day >= "1000" ? day : undefined);

/** A filter draft that keeps its picks while someone switches between Is and Is not, and its days as they were typed. */
type Draft = { op: Op; values: readonly string[] } | ({ op: "range" } & Days);

const toDraft = (filter: Filter | undefined): Draft => {
  if (!filter) return { op: "is", values: [] };
  if (filter.op !== "range") return { op: filter.op, values: "values" in filter ? filter.values : [] };
  const min = filter.min === undefined ? undefined : String(filter.min);
  const max = filter.max === undefined ? undefined : String(filter.max);
  return min && min === max ? { op: "range", on: min } : { op: "range", before: max && shift(max, 1), after: min && shift(min, -1) };
};

const toFilter = (draft: Draft): Filter | null => {
  if (draft.op === "range") {
    const [on, before, after] = [typed(draft.on), typed(draft.before), typed(draft.after)];
    return on ? { op: "range", min: on, max: on } : { op: "range", min: after && shift(after, 1), max: before && shift(before, -1) };
  }
  if (draft.op === "empty" || draft.op === "filled") return { op: draft.op };
  return draft.values.length ? { op: draft.op, values: draft.values } : null;
};

/** Is, Is not, Is empty, Is not empty, over the values with their counts; dates also take presets and days. */
export function PickFilter<Row>({ field }: { field: OptionField<Row> | DateField<Row> }) {
  const dv = useDataViewContext<Row>();
  const [draft, setDraft] = useState<Draft>(() => toDraft(dv.state.filters[field.id]));

  function save(next: Draft) {
    setDraft(next);
    const filter = toFilter(next);
    dv.setFilter(field.id, filter && isActive(filter) ? filter : null);
  }
  const op = draft.op === "range" ? "is" : draft.op;
  const values = draft.op === "is" || draft.op === "not" ? draft.values : [];
  const active = isActive(toFilter(draft) ?? undefined);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <SelectParts.Select value={op} onValueChange={(next) => { if (next) save(next === "empty" || next === "filled" ? { op: next, values: [] } : { op: next, values }); }}>
          <SelectParts.SelectTrigger aria-label={`${field.label} condition`} className={cx("flex h-8 items-center gap-1 rounded-md border border-input bg-input/30 pr-1.5 pl-2.5 pointer-coarse:h-11", FOCUS)}>
            <SelectParts.SelectValue />
            <ChevronDown className="size-3.5 text-muted-foreground" />
          </SelectParts.SelectTrigger>
          <SelectParts.SelectContent className={cx(POPUP, "min-w-(--anchor-width) p-1 text-sm")}>
            {OPERATORS.map((operator) => (
              <SelectParts.SelectItem key={operator.value} value={operator.value} className="flex cursor-default items-center justify-between gap-4 rounded-md px-2 py-1.5 outline-none data-highlighted:bg-accent pointer-coarse:min-h-11">
                {operator.label}
                <SelectParts.SelectItemIndicator><CheckIcon className="size-3.5 text-primary" /></SelectParts.SelectItemIndicator>
              </SelectParts.SelectItem>
            ))}
          </SelectParts.SelectContent>
        </SelectParts.Select>
        {active && <TextButton onClick={() => save({ op: "is", values: [] })}>Clear</TextButton>}
      </div>
      {(op === "is" || op === "not") && (field.kind === "date"
        ? <DatePicks field={field} draft={draft} onChange={save} />
        : <ValuePicks field={field} values={values} onChange={(next) => save({ op, values: next })} />)}
    </div>
  );
}

function ValuePicks<Row>({ field, values, onChange }: { field: OptionField<Row>; values: readonly string[]; onChange: (values: string[]) => void }) {
  const dv = useDataViewContext<Row>();
  const [search, setSearch] = useState("");
  const options = useMemo(() => {
    const facets = dv.facets(field.id);
    // A picked value no row holds any more still shows, so it can be unpicked.
    const missing = values.filter((value) => !facets.some((facet) => facet.value === value)).map((value): Facet => ({ value, label: value, count: 0 }));
    return [...facets, ...missing];
  }, [dv, field.id, values]);

  const name = field.label.toLowerCase();
  const found = options.filter((option) => option.label.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <>
      {options.length > SEARCH_FROM && (
        <input type="search" aria-label={`Find a ${name}`} placeholder={`Find a ${name}`} value={search} onChange={(event) => setSearch(event.target.value)} className={INPUT} />
      )}
      <div className="max-h-60 overflow-y-auto overscroll-contain">
        {found.slice(0, SHOWN).map((option) => (
          <CheckRow
            key={option.value}
            checked={values.includes(option.value)}
            onChange={(checked) => onChange(checked ? [...values, option.value] : values.filter((value) => value !== option.value))}
          >
            {option.color && <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: option.color }} />}
            <span className="min-w-0 flex-1 truncate" title={option.label}>{option.label}</span>
            <span className="text-xs tabular-nums text-muted-foreground">{option.count}</span>
          </CheckRow>
        ))}
        {found.length === 0 && <p className="px-1 py-2 text-muted-foreground">No {name} by that name.</p>}
        {found.length > SHOWN && <p className="px-1 py-2 text-xs text-muted-foreground">{formatNumber(found.length - SHOWN)} more. Search to find them.</p>}
      </div>
    </>
  );
}

function DatePicks<Row>({ field, draft, onChange }: { field: DateField<Row>; draft: Draft; onChange: (draft: Draft) => void }) {
  const dv = useDataViewContext<Row>();
  const presets = field.presets ?? DEFAULT_DATE_PRESETS;
  const counts = useMemo(() => new Map(dv.facets(field.id).map((facet) => [facet.value, facet.count])), [dv, field.id]);
  const days: Days = draft.op === "range" ? draft : {};
  const preset = draft.op === "is" && draft.values.length === 1 ? draft.values[0]! : null;

  return (
    <div>
      <RadioParts.RadioGroup aria-label={field.label} value={preset} onValueChange={(id) => { if (id) onChange({ op: draft.op === "not" ? "not" : "is", values: [id] }); }}>
        {presets.map((item) => (
          <label key={item.id} className={ROW}>
            <RadioParts.Radio value={item.id} className="flex size-4 shrink-0 items-center justify-center rounded-full border border-input bg-input/30 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 data-checked:border-primary">
              <RadioParts.RadioIndicator className="size-2 rounded-full bg-primary" />
            </RadioParts.Radio>
            <span className="flex-1">{item.label}</span>
            <span className="text-xs tabular-nums text-muted-foreground">{counts.get(item.id) ?? 0}</span>
          </label>
        ))}
      </RadioParts.RadioGroup>
      <div className="mt-2 space-y-1 border-t pt-2">
        {SIDES.map(({ id, label }) => (
          <label key={id} className="flex items-center gap-2.5 px-1">
            <span className="w-14 shrink-0">{label}</span>
            <input
              type="date"
              max="9999-12-31"
              value={days[id] ?? ""}
              // Before and After work together as a span; On and the presets stand alone.
              onChange={(event) => onChange({ op: "range", ...(id === "on" ? {} : { before: days.before, after: days.after }), [id]: event.target.value })}
              // A date field holds a month, a day and a year to tab through. The popover counts it as one stop and would leave from the first.
              onKeyDown={(event) => { if (event.key === "Tab" && !event.shiftKey) event.stopPropagation(); }}
              className={INPUT}
            />
          </label>
        ))}
      </div>
    </div>
  );
}
