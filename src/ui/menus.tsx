import { type ReactNode, Suspense, use, useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Filter as FilterIcon, SlidersHorizontal } from "lucide-react";
import { type Field, describeFilter, firstDirection, isActive, sortWords } from "../core/index.js";
import { useDataViewContext } from "../react/index.js";
import { BackTo, CheckRow, Checkbox, Choice, FOCUS, type Noun, Panel, cx } from "./controls.js";

// The slider, calendar and selects weigh more than the rest of a table, so they load when a menu first opens.
// Not React.lazy: its first render suspends even once the code is here, and React holds a fallback on screen
// for 300 ms, so a preloaded menu would still open empty. Loaded parts render at once.
type Editors = { RangeFilter: typeof import("./range-filter.js").RangeFilter; PickFilter: typeof import("./pick-filter.js").PickFilter };
let editors: Editors | undefined;
let loading: Promise<Editors> | undefined;
const loadEditors = () =>
  (loading ??= Promise.all([import("./range-filter.js"), import("./pick-filter.js")]).then(
    ([range, pick]) => (editors = { RangeFilter: range.RangeFilter, PickFilter: pick.PickFilter }),
    (error: unknown) => {
      loading = undefined; // A failed download, like a dropped connection, tries again on the next open.
      throw error;
    },
  ));

/** Starts loading the filter editors, so the first menu opens filled. Call it once the table is on screen. */
export function preloadFilters() {
  void loadEditors().catch(() => {});
}

function FilterEditor<Row>({ field, noun }: { field: Field<Row>; noun: Noun }) {
  const { RangeFilter, PickFilter } = editors ?? use(loadEditors());
  if (field.kind === "number") return <RangeFilter field={field} noun={noun} />;
  if (field.kind === "option" || field.kind === "date") return <PickFilter field={field} />;
  return null;
}

const NO_GROUP = "none";
const SORT_PANEL = "\u0000sort";

/** Lets an app show its own panel for a field, like Stard's "No health scores yet". Return undefined for the usual one. */
export type MenuFor<Row> = (field: Field<Row>) => ReactNode | undefined;

/** The two ways to sort by a field, the one in use pressed. */
function SortChoice<Row>({ field }: { field: Field<Row> }) {
  const dv = useDataViewContext<Row>();
  const first = firstDirection(field);
  const directions = [first, first === "desc" ? "asc" : "desc"] as const;
  return (
    <Choice
      label={`Sort by ${field.label.toLowerCase()}`}
      value={dv.state.sort?.field === field.id ? dv.state.sort.dir : null}
      options={directions.map((dir) => ({ value: dir, label: sortWords(dv.view, field, dir) }))}
      onChange={(dir) => dv.sortBy(field.id, dir)}
    />
  );
}

/** Whether a field's menu holds anything once sorting lives elsewhere. */
const hasFilterOrGroup = (field: Field<never>) => (field.filter !== false && field.kind !== "text") || field.group !== undefined;

/** Everything one field can do: sort, filter, group. The same menu opens from a column's header and from View. */
export function FieldMenu<Row>({ field, noun, menuFor, sort = true }: {
  field: Field<Row>;
  noun: Noun;
  menuFor?: MenuFor<Row>;
  /** Set false where sorting has its own place, like View with `sortApart`. */
  sort?: boolean;
}) {
  const dv = useDataViewContext<Row>();
  const own = menuFor?.(field);
  if (own !== undefined) return <>{own}</>;
  const filters = field.filter !== false;

  return (
    <div className="space-y-4">
      {sort && field.sort !== false && <SortChoice field={field} />}
      <Suspense fallback={<div className="h-40" />}>
        {filters && field.kind !== "text" && <FilterEditor field={field} noun={noun} />}
      </Suspense>
      {field.group && (
        <div className="border-t pt-2">
          <CheckRow checked={dv.state.group === field.id} onChange={(checked) => dv.groupBy(checked ? field.id : null)}>
            Group by {field.label.toLowerCase()}
          </CheckRow>
        </div>
      )}
    </div>
  );
}

/**
 * Group, sort, filter and columns in one place, which is the only place on a phone.
 * `columns` adds a tick beside each field to show or hide it; `children` adds the app's own sections at the end.
 * `sortApart` gives sorting one "Sort by" row of its own, as Letterboxd does, and leaves each field's menu to filter and group.
 */
export function ViewMenu<Row>({ noun, columns = false, sortApart = false, menuFor, children, className }: {
  noun: Noun;
  columns?: boolean;
  sortApart?: boolean;
  menuFor?: MenuFor<Row>;
  children?: ReactNode;
  className?: string;
}) {
  const dv = useDataViewContext<Row>();
  const [opened, setOpened] = useState<string | null>(null);
  const field = opened && opened !== SORT_PANEL ? dv.view.field(opened) : undefined;
  const sorted = dv.state.sort ? dv.view.field(dv.state.sort.field) : undefined;
  const rowClass = "flex min-w-0 flex-1 items-center gap-2 self-stretch rounded-md px-1 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50";
  const shown = new Set(dv.columns.map((column) => column.id));
  const first = dv.view.fields[0]?.id;

  const toggleColumn = (id: string, on: boolean) => {
    const order = dv.view.fields.map((item) => item.id).filter((item) => (item === id ? on : shown.has(item)));
    dv.setColumns(order);
  };

  return (
    <Panel
      label="View"
      trigger={{ className: cx("inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md border border-input bg-background px-3 text-sm font-medium hover:bg-muted md:h-8", FOCUS, className), children: <><SlidersHorizontal className="size-4" /> View</> }}
      onClosed={() => setOpened(null)}
    >
      {opened === SORT_PANEL ? (
        <div className="space-y-2">
          <BackTo title="Sort by" onBack={() => setOpened(null)} />
          <div className="space-y-3">
            {dv.view.fields.filter((item) => item.sort !== false).map((item) => (
              <section key={item.id} className="space-y-1.5">
                <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{item.label}</h3>
                <SortChoice field={item} />
              </section>
            ))}
          </div>
        </div>
      ) : field ? (
        <div className="space-y-2">
          <BackTo title={field.label} onBack={() => setOpened(null)} />
          <FieldMenu field={field} noun={noun} menuFor={menuFor} sort={!sortApart} />
        </div>
      ) : (
        <div className="space-y-4">
          {sortApart && (
            <button type="button" onClick={() => setOpened(SORT_PANEL)} className={cx(rowClass, "min-h-8 w-full font-medium pointer-coarse:min-h-11")}>
              Sort by
              <span className="min-w-0 flex-1 truncate text-right text-xs font-normal text-muted-foreground">{sorted && dv.state.sort ? `${sorted.label}, ${sortWords(dv.view, sorted, dv.state.sort.dir).toLowerCase()}` : ""}</span>
              <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
            </button>
          )}
          <section className="space-y-2">
            <h3 className="font-medium">Group by</h3>
            <Choice
              label="Group by"
              value={dv.state.group ?? NO_GROUP}
              options={[{ value: NO_GROUP, label: "None" }, ...dv.view.fields.filter((item) => item.group).map((item) => ({ value: item.id, label: item.label }))]}
              onChange={(group) => dv.groupBy(group === NO_GROUP ? null : group)}
            />
          </section>
          <section>
            <h3 className="mb-1 font-medium">{columns ? "Columns" : sortApart ? "Filter" : "Sort and filter"}</h3>
            {dv.view.fields.map((item) => {
              const filter = dv.state.filters[item.id];
              const summary = isActive(filter) ? describeFilter(item, filter, dv.rows) : !sortApart && dv.state.sort?.field === item.id ? sortWords(dv.view, item, dv.state.sort.dir) : "";
              const opens = !sortApart || hasFilterOrGroup(item);
              if (!opens && !columns) return null;
              return (
                <div key={item.id} className="flex min-h-8 items-center gap-2.5 pl-1 pointer-coarse:min-h-11">
                  {columns && (
                    <Checkbox
                      aria-label={`Show ${item.label}`}
                      checked={shown.has(item.id)}
                      disabled={item.id === first}
                      onCheckedChange={(checked) => toggleColumn(item.id, checked === true)}
                    />
                  )}
                  {opens ? (
                    <button type="button" onClick={() => setOpened(item.id)} className={rowClass}>
                      {item.label}
                      <span className="min-w-0 flex-1 truncate text-right text-xs text-muted-foreground">{summary}</span>
                      <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
                    </button>
                  ) : (
                    <span className="flex-1 px-1">{item.label}</span>
                  )}
                </div>
              );
            })}
          </section>
          {children}
        </div>
      )}
    </Panel>
  );
}

/** For the header cell's aria-sort. */
export function ariaSort<Row>(sort: { field: string; dir: "asc" | "desc" } | null, field: Field<Row>): "ascending" | "descending" | undefined {
  if (sort?.field !== field.id) return undefined;
  return sort.dir === "desc" ? "descending" : "ascending";
}

/** A column's header: its name sorts, the arrow beside it opens the field's menu. Put it in a header cell with `ariaSort`. */
export function ColumnHeading<Row>({ field, noun, menuFor, menuOnly = false }: {
  field: Field<Row>;
  noun: Noun;
  menuFor?: MenuFor<Row>;
  /** Show the name in the menu's button, with no sorting from the header, like a column with nothing to sort yet. */
  menuOnly?: boolean;
}) {
  const dv = useDataViewContext<Row>();
  const sorted = dv.state.sort?.field === field.id ? dv.state.sort.dir : null;
  const filtered = isActive(dv.state.filters[field.id]);
  const isNumber = field.kind === "number";
  const Arrow = sorted === "asc" ? ArrowUp : ArrowDown;
  const hasMenu = field.kind !== "text" || field.group !== undefined;

  return (
    <div className={cx("-mx-1 flex items-center gap-0.5", isNumber && "justify-end")}>
      {!menuOnly && field.sort !== false && (
        <button type="button" onClick={() => dv.sortBy(field.id)} title={sorted ? sortWords(dv.view, field, sorted) : `Sort by ${field.label.toLowerCase()}`} className={cx("flex h-7 min-w-0 items-center gap-1 rounded-sm px-1 hover:text-primary", FOCUS)}>
          {sorted && isNumber && <Arrow className="size-3.5 text-primary" />}
          <span className="truncate">{field.label}</span>
          {sorted && !isNumber && <Arrow className="size-3.5 text-primary" />}
        </button>
      )}
      {!menuOnly && field.sort === false && <span className="truncate px-1">{field.label}</span>}
      {hasMenu && (
        <Panel
          label={field.label}
          align="end"
          trigger={{
            "aria-label": `${field.label} options${filtered ? ", filtered" : ""}`,
            className: cx("flex h-7 min-w-5 items-center justify-center gap-1 rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground data-open:bg-muted", menuOnly && "px-1 text-foreground", filtered && "text-primary", FOCUS),
            children: <>{menuOnly && field.label}{filtered ? <FilterIcon className="size-3.5 fill-current" /> : <ChevronDown className="size-3.5" />}</>,
          }}
        >
          <FieldMenu field={field} noun={noun} menuFor={menuFor} />
        </Panel>
      )}
    </div>
  );
}
