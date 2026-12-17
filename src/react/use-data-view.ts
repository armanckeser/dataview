import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import {
  type Direction,
  type Facet,
  type Field,
  type Filter,
  type FilterChip,
  type Params,
  type Result,
  type View,
  type ViewState,
  activeFilters,
  columnsOf,
  deriveRows,
  emptyCount,
  facets,
  firstDirection,
  isModified,
  readAddress,
  summarize,
  withFilter,
  writeAddress,
} from "../core/index.js";

export interface DataViewOptions<Row> {
  rows: readonly Row[];
  /** The view this page starts from: the view's defaults, a page's preset, or a saved view. Reset returns here. */
  base?: ViewState;
  /**
   * Keep the state in the page's address: pass the address's values and a way to change them.
   * Only the view's own names are passed to `onParamsChange`; merge them with yours (see `mergeAddress`).
   * Leave both out to keep the state in memory.
   */
  params?: Params;
  onParamsChange?: (next: Record<string, string>) => void;
}

export interface DataView<Row> {
  view: View<Row>;
  /** The rows given, before the view. */
  rows: readonly Row[];
  state: ViewState;
  base: ViewState;
  result: Result<Row>;
  /** The fields drawn, in order. */
  columns: Field<Row>[];
  set: (next: ViewState | ((state: ViewState) => ViewState)) => void;
  setFilter: (fieldId: string, filter: Filter | null) => void;
  /** Sorts by a field; asking again for the same field turns the direction round. */
  sortBy: (fieldId: string, dir?: Direction) => void;
  groupBy: (fieldId: string | null) => void;
  setSearch: (search: string) => void;
  setColumns: (columns: readonly string[] | null) => void;
  setLayout: (layout: string | null) => void;
  /** Back to the view this page started from. */
  reset: () => void;
  clearFilters: () => void;
  /** The state differs from where the page started: show Save and Reset. */
  modified: boolean;
  chips: FilterChip<Row>[];
  /** A field's choices with their counts, under every other filter. */
  facets: (fieldId: string) => Facet[];
  emptyCount: (fieldId: string) => number;
  /** "312 repos, grouped by Health", for a live region. */
  summary: (noun: { one: string; many: string }) => string;
}

export function useDataView<Row>(view: View<Row>, options: DataViewOptions<Row>): DataView<Row> {
  const { rows, params, onParamsChange } = options;
  const base = options.base ?? view.defaults;
  const inAddress = params !== undefined;

  const [local, setLocal] = useState<{ base: ViewState; state: ViewState }>({ base, state: base });
  // A new starting view, like picking another saved view, starts over from it.
  const localState = local.base === base ? local.state : base;
  if (!inAddress && local.base !== base) setLocal({ base, state: base });

  const addressKey = inAddress ? JSON.stringify(params) : "";
  const fromAddress = useMemo(
    () => (inAddress ? readAddress(view, params, base) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [view, addressKey, base],
  );
  const state = fromAddress ?? localState;

  const stateRef = useRef(state);
  stateRef.current = state;
  // Read through a ref, so an inline onParamsChange doesn't make every control and row draw again.
  const changeRef = useRef(onParamsChange);
  changeRef.current = onParamsChange;

  const set = useCallback<DataView<Row>["set"]>(
    (next) => {
      const resolved = typeof next === "function" ? next(stateRef.current) : next;
      stateRef.current = resolved;
      if (inAddress) changeRef.current?.(writeAddress(view, resolved, base));
      else setLocal({ base, state: resolved });
    },
    [inAddress, view, base],
  );

  const result = useMemo(() => deriveRows(view, rows, state), [view, rows, state]);

  return useMemo<DataView<Row>>(
    () => ({
      view,
      rows,
      state,
      base,
      result,
      columns: columnsOf(view, state),
      set,
      setFilter: (fieldId, filter) => set((current) => withFilter(current, fieldId, filter)),
      sortBy: (fieldId, dir) =>
        set((current) => {
          const field = view.field(fieldId);
          if (!field) return current;
          const turned = current.sort?.field === fieldId ? (current.sort.dir === "asc" ? "desc" : "asc") : firstDirection(field);
          return { ...current, sort: { field: fieldId, dir: dir ?? turned } };
        }),
      groupBy: (fieldId) => set((current) => ({ ...current, group: fieldId })),
      setSearch: (search) => set((current) => ({ ...current, search })),
      setColumns: (columns) => set((current) => ({ ...current, columns })),
      setLayout: (layout) => set((current) => ({ ...current, layout })),
      reset: () => set(base),
      clearFilters: () => set((current) => ({ ...current, filters: base.filters, search: "" })),
      modified: isModified(view, state, base),
      chips: activeFilters(view, state, rows),
      facets: (fieldId) => facets(view, rows, state, fieldId),
      emptyCount: (fieldId) => emptyCount(view, rows, state, fieldId),
      summary: (noun) => summarize(view, state, result.rows.length, noun),
    }),
    [view, state, base, result, set, rows],
  );
}

const DataViewContext = createContext<DataView<unknown> | null>(null);

/** Shares one view with the controls placed anywhere on the page: a filter button in the header, search in a bottom bar. */
export const DataViewProvider = DataViewContext.Provider as <Row>(props: { value: DataView<Row>; children?: React.ReactNode }) => React.ReactNode;

export function useDataViewContext<Row>(): DataView<Row> {
  const value = useContext(DataViewContext);
  if (!value) throw new Error("useDataViewContext needs a DataViewProvider above it");
  return value as DataView<Row>;
}
