import { useCallback, useMemo, useState } from "react";
import { type Selection, selection as steps } from "../core/index.js";

export interface RowSelection {
  /** Ticked ids among the rows in view, in their order: what a bulk action acts on. */
  ids: string[];
  count: number;
  isSelected: (id: string) => boolean;
  /** On a phone, taps tick rows instead of opening them. On once someone holds a row or presses Select. */
  selecting: boolean;
  start: () => void;
  toggle: (id: string, on?: boolean) => void;
  extendTo: (id: string) => void;
  /**
   * Paints the rows from one id to another over the selection held when the drag began.
   * By id, so the rows drawn can be fewer than `order`, like groups showing their first few.
   */
  paint: (before: Selection, from: string, to: string) => void;
  selectAll: () => void;
  clear: () => void;
  allSelected: boolean;
  raw: Selection;
}

/**
 * Ticked rows, by id. `order` is the ids in the order they show; ticks on rows that a filter hides are kept
 * but left out of `ids`, so undoing the filter brings them back.
 */
export function useSelection(order: readonly string[]): RowSelection {
  const [raw, setRaw] = useState<Selection>(steps.NO_SELECTION);
  const [started, setStarted] = useState(false);
  const ids = useMemo(() => steps.inView(raw, order), [raw, order]);
  // Select turns selecting on before anything is ticked; once ticks carry it, unticking the last one ends it.
  if (started && ids.length > 0) setStarted(false);

  const clear = useCallback(() => {
    setRaw(steps.NO_SELECTION);
    setStarted(false);
  }, []);

  // Stable, so a row drawn with React.memo redraws only when its own tick changes.
  const start = useCallback(() => setStarted(true), []);
  const toggle = useCallback((id: string, on?: boolean) => setRaw((current) => steps.toggle(current, id, on)), []);
  const extendTo = useCallback((id: string) => setRaw((current) => steps.extend(current, order, id)), [order]);
  const paint = useCallback((before: Selection, from: string, to: string) => setRaw(steps.paint(before, order, from, to)), [order]);
  const selectAll = useCallback(() => setRaw(steps.selectAll(order)), [order]);

  return {
    ids,
    count: ids.length,
    isSelected: (id) => raw.ids.has(id),
    selecting: started || ids.length > 0,
    start,
    toggle,
    extendTo,
    paint,
    selectAll,
    clear,
    allSelected: order.length > 0 && ids.length === new Set(order).size,
    raw,
  };
}
