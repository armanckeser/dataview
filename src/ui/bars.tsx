import { type ReactNode, useRef, useState } from "react";
import { CheckCheck, ChevronDown, Search, X } from "lucide-react";
import type { Group } from "../core/index.js";
import { type RowSelection, useDataViewContext } from "../react/index.js";
import { FOCUS, INPUT, type Noun, SCROLL_LINE, TextButton, counted, cx, formatNumber } from "./controls.js";

export function SearchField({ label, placeholder = "Search", className }: { label: string; placeholder?: string; className?: string }) {
  const dv = useDataViewContext();
  return (
    <div className={cx("relative flex-1", className)}>
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        type="search"
        enterKeyHint="search"
        aria-label={label}
        placeholder={placeholder}
        value={dv.state.search}
        onChange={(event) => dv.setSearch(event.target.value)}
        className={cx(INPUT, "h-10 pl-8 md:h-8 md:text-sm [&::-webkit-search-cancel-button]:hidden")}
      />
      {dv.state.search && (
        <button type="button" aria-label="Clear search" onClick={() => dv.setSearch("")} className={cx("absolute top-1/2 right-0.5 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted md:size-7", FOCUS)}>
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}

function Chip({ text, onRemove }: { text: string; onRemove: () => void }) {
  return (
    <span className="flex h-7 max-w-full items-center rounded-full border bg-muted/40 pl-3">
      <span className="truncate" title={text}>{text}</span>
      <button type="button" aria-label={`Remove: ${text}`} onClick={onRemove} className={cx("flex h-full items-center rounded-full pr-2.5 pl-1.5 text-muted-foreground hover:text-foreground", FOCUS)}>
        <X className="size-3" />
      </button>
    </span>
  );
}

/**
 * How many rows show, and every reason some don't, each one removable, on one line that scrolls sideways.
 * `hide` leaves out fields the app shows its own way; `before` and `after` add the app's own chips.
 */
export function FilterChips({ noun, total, hide = [], before, after }: {
  noun: Noun;
  /** The count to show "of", when it isn't every row given, like Stard leaving archived repos out. */
  total?: number;
  hide?: readonly string[];
  before?: ReactNode;
  after?: ReactNode;
}) {
  const dv = useDataViewContext();
  const shown = dv.result.rows.length;
  const of = total ?? dv.result.total;
  const grouped = dv.state.group ? dv.view.field(dv.state.group) : undefined;
  const chips = dv.chips.filter((chip) => !hide.includes(chip.field.id));

  return (
    <div className="flex h-7 items-start gap-3 text-xs">
      <span className="shrink-0 text-sm leading-7 tabular-nums text-muted-foreground" aria-live="polite">
        {shown === of ? counted(of, noun) : `${formatNumber(shown)} of ${counted(of, noun)}`}
      </span>
      <div className={cx("-my-1 -mr-4 -ml-1 flex min-w-0 flex-1 items-center gap-2 py-1 pr-4 pl-1 whitespace-nowrap *:shrink-0 md:mr-0", SCROLL_LINE)}>
        {before}
        {grouped && <Chip text={`Grouped by ${grouped.label.toLowerCase()}`} onRemove={() => dv.groupBy(null)} />}
        {chips.map((chip) => <Chip key={chip.field.id} text={chip.text} onRemove={() => dv.setFilter(chip.field.id, null)} />)}
        {after}
        {chips.length > 1 && <TextButton onClick={dv.clearFilters}>Clear filters</TextButton>}
      </div>
    </div>
  );
}

/** A group's heading, which folds it. Keeps a pinned heading in view when its group folds under it. */
export function GroupHeading<Row>({ group, folded, onToggle, noun, dot }: {
  group: Group<Row>;
  folded: boolean;
  onToggle: () => void;
  noun: Noun;
  /** A class for the dot before the name, when the group has no color of its own. */
  dot?: string;
}) {
  const button = useRef<HTMLButtonElement>(null);
  function toggle() {
    onToggle();
    if (!folded) requestAnimationFrame(() => button.current?.closest("[data-group]")?.scrollIntoView({ block: "nearest" }));
  }
  const total = group.aggregate;
  return (
    <button ref={button} type="button" aria-expanded={!folded} onClick={toggle} className={cx("flex w-full items-center gap-2 rounded-sm text-left font-medium", FOCUS)}>
      <ChevronDown aria-hidden className={cx("size-4 text-muted-foreground transition-transform", folded && "-rotate-90")} />
      {group.color ? <span aria-hidden className={cx("size-2.5 rounded-full", !group.color.startsWith("#") && group.color)} style={group.color.startsWith("#") ? { backgroundColor: group.color } : undefined} /> : dot && <span aria-hidden className={cx("size-2.5 rounded-full", dot)} />}
      {group.label}
      <span className="text-xs font-normal tabular-nums text-muted-foreground">
        {group.note && `${group.note}, `}{counted(group.rows.length, noun)}
      </span>
      {total !== undefined && total !== null && <span className="ml-auto text-xs font-medium tabular-nums">{total as ReactNode}</span>}
    </button>
  );
}

/**
 * The actions for ticked rows, floating in the thumb zone so ticking never moves what's under the finger.
 * Keeps its last count and actions while it slides away.
 */
export function SelectionBar({ selection, total, label, className, children }: {
  selection: RowSelection;
  total: number;
  /** What a screen reader calls the bar, like "Selected repos". */
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const open = selection.count > 0;
  const [last, setLast] = useState({ count: selection.count, children });
  if (open && (last.count !== selection.count || last.children !== children)) setLast({ count: selection.count, children });

  return (
    <div
      className={cx("pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] transition-[translate,opacity] duration-200 motion-reduce:transition-none", !open && "translate-y-full opacity-0", className)}
      data-open={open || undefined}
      inert={!open}
    >
      <div role="toolbar" aria-label={label} className="pointer-events-auto flex max-w-full items-center gap-0.5 rounded-2xl border border-white/10 bg-popover/85 p-1.5 shadow-2xl shadow-black/60 backdrop-blur-xl backdrop-saturate-150">
        <button type="button" aria-label="Clear selection" onClick={selection.clear} className={cx("flex size-10 items-center justify-center rounded-md hover:bg-muted", FOCUS)}>
          <X className="size-4" />
        </button>
        <span className="min-w-7 px-1 text-center font-medium tabular-nums" aria-live="polite">{last.count}</span>
        {!selection.allSelected && (
          <button type="button" aria-label={`Select all ${total}`} title={`Select all ${total}`} onClick={selection.selectAll} className={cx("flex size-10 items-center justify-center rounded-md hover:bg-muted", FOCUS)}>
            <CheckCheck className="size-4" />
          </button>
        )}
        <span aria-hidden className="mx-1 h-6 w-px shrink-0 bg-border" />
        {last.children}
      </div>
    </div>
  );
}

/** Nothing to show: no rows at all, or none that match, with the way back. `children` replaces the way back. */
export function NoRows({ noun, empty, children }: { noun: Noun; empty?: ReactNode; children?: ReactNode }) {
  const dv = useDataViewContext();
  // Only what hides rows goes: the sort and grouping someone chose stay.
  const filtered = JSON.stringify(dv.state.filters) !== JSON.stringify(dv.base.filters);
  const button = "inline-flex h-8 items-center rounded-md border border-input bg-background px-3 text-sm font-medium text-foreground hover:bg-muted";
  return (
    <div className="space-y-3 rounded-lg border py-12 text-center text-sm text-muted-foreground">
      {dv.result.total === 0 ? (empty ?? <p>No {noun.many} here yet.</p>) : children ?? (
        <>
          <p>No {noun.many} match.</p>
          {filtered || dv.state.search ? (
            <button type="button" className={cx(button, FOCUS)} onClick={dv.clearFilters}>
              {filtered && dv.state.search ? "Clear search and filters" : filtered ? "Clear filters" : "Clear search"}
            </button>
          ) : null}
        </>
      )}
    </div>
  );
}
