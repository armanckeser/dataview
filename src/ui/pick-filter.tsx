import { useMemo, useState } from "react";
import { CheckIcon, ChevronDown, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import * as CalendarParts from "@ui-sdk/react/calendar";
import { DateInput } from "@ui-sdk/react/date-input";
import * as RadioParts from "@ui-sdk/react/radio";
import * as SelectParts from "@ui-sdk/react/select";
import { DEFAULT_DATE_PRESETS, type DateField, type Facet, type Filter, type OptionField, dayOf, formatDay, isActive } from "../core/index.js";
import { useDataViewContext } from "../react/index.js";
import { BackTo, CheckRow, FOCUS, INPUT, POPUP, ROW, TextButton, cx, formatNumber } from "./controls.js";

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

/** A filter draft that keeps its picks while someone switches between Is and Is not. */
type Draft = { op: Op; values: readonly string[] } | { op: "range"; min?: string; max?: string };

const toDraft = (filter: Filter | undefined): Draft => {
  if (!filter) return { op: "is", values: [] };
  if (filter.op === "range") return { op: "range", min: filter.min === undefined ? undefined : String(filter.min), max: filter.max === undefined ? undefined : String(filter.max) };
  return { op: filter.op, values: "values" in filter ? filter.values : [] };
};

const toFilter = (draft: Draft): Filter | null => {
  if (draft.op === "range") return { op: "range", min: draft.min, max: draft.max };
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

const SIDES = [
  { id: "on", label: "On" },
  { id: "before", label: "Before" },
  { id: "after", label: "After" },
] as const;
type Side = (typeof SIDES)[number]["id"];

const shift = (day: string, days: number) => {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/** A range of days read back as On, Before and After, the way people pick them. */
function sidesOf(draft: Draft): Partial<Record<Side, string>> {
  if (draft.op !== "range") return {};
  if (draft.min !== undefined && draft.min === draft.max) return { on: draft.min };
  return {
    ...(draft.max !== undefined ? { before: shift(draft.max, 1) } : {}),
    ...(draft.min !== undefined ? { after: shift(draft.min, -1) } : {}),
  };
}

function DatePicks<Row>({ field, draft, onChange }: { field: DateField<Row>; draft: Draft; onChange: (draft: Draft) => void }) {
  const dv = useDataViewContext<Row>();
  const [picking, setPicking] = useState<Side | null>(null);
  const presets = field.presets ?? DEFAULT_DATE_PRESETS;
  const counts = useMemo(() => new Map(dv.facets(field.id).map((facet) => [facet.value, facet.count])), [dv, field.id]);
  const sides = sidesOf(draft);
  const preset = draft.op === "is" && draft.values.length === 1 ? draft.values[0]! : null;

  if (picking) {
    const label = SIDES.find((side) => side.id === picking)!.label;
    const pick = (day: string) => {
      // Before and After work together as a span; On and the presets stand alone.
      const next: Partial<Record<Side, string>> = { ...sides, on: undefined, [picking]: day };
      onChange(picking === "on"
        ? { op: "range", min: day, max: day }
        : { op: "range", min: next.after && shift(next.after, 1), max: next.before && shift(next.before, -1) });
      setPicking(null);
    };
    return (
      <div className="space-y-2">
        <BackTo onBack={() => setPicking(null)} title={label} />
        <p className="text-xs text-muted-foreground">Type a day, year first, or pick below.</p>
        <DateInput
          aria-label="Type a day, year first"
          locale="en-CA"
          defaultValue={sides[picking]}
          onValueChange={(day) => { if (day) pick(day); }}
          className={cx(INPUT, "flex items-center gap-0.5 tabular-nums [&_input]:bg-transparent [&_input]:outline-none")}
        />
        <DayPicker value={sides[picking]} onPick={pick} />
      </div>
    );
  }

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
      <div className="mt-2 border-t pt-2">
        {SIDES.map((side) => {
          const day = sides[side.id];
          return (
            <button key={side.id} type="button" onClick={() => setPicking(side.id)} className="flex min-h-8 w-full items-center justify-between rounded-md px-1 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11">
              {day ? <span>{side.label} <span className="font-medium text-primary">{formatDay(day)}</span></span> : `${side.label}…`}
              {!day && <Plus className="size-3.5 text-muted-foreground" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const STEP = "flex size-8 items-center justify-center rounded-md outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 data-disabled:opacity-30";

function DayPicker({ value, onPick }: { value?: string; onPick: (day: string) => void }) {
  return (
    <CalendarParts.Calendar defaultValue={value} max={dayOf(Date.now())} weekdayFormat="narrow" onValueChange={(day) => { if (typeof day === "string") onPick(day); }}>
      <div className="mb-1 flex items-center justify-between">
        <CalendarParts.CalendarPrevious className={STEP}><ChevronLeft className="size-4" /></CalendarParts.CalendarPrevious>
        <CalendarParts.CalendarHeading className="font-medium" />
        <CalendarParts.CalendarNext className={STEP}><ChevronRight className="size-4" /></CalendarParts.CalendarNext>
      </div>
      <CalendarParts.CalendarGrid className="w-full table-fixed text-center [&_tr]:border-0!">
        <CalendarParts.CalendarWeekdays>
          {(index) => <CalendarParts.CalendarWeekday index={index} className="h-8 text-xs font-normal text-muted-foreground" />}
        </CalendarParts.CalendarWeekdays>
        <CalendarParts.CalendarWeeks>
          {(cell) => (
            <CalendarParts.CalendarDay
              value={cell.date}
              className="h-8 cursor-pointer rounded-md tabular-nums outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 data-disabled:pointer-events-none data-disabled:opacity-30 data-outside:text-muted-foreground data-selected:bg-primary data-selected:text-primary-foreground data-today:font-bold pointer-coarse:h-11"
            />
          )}
        </CalendarParts.CalendarWeeks>
      </CalendarParts.CalendarGrid>
    </CalendarParts.Calendar>
  );
}
