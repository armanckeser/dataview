import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type React from "react";
import { selection as steps, type Selection } from "../core/index.js";
import { createPress } from "../core/press.js";
import type { RowSelection } from "./use-selection.js";

// Keyboard and touch for a list of rows, drawn however the app likes: table rows, list items or cards.
//
// Keyboard (focus is on one row; Tab enters the list once and leaves it on the next press):
//   Up, Down, Home, End, Page Up, Page Down   move
//   Shift with a move                          tick the rows passed over
//   Space or x                                 tick the row; with Shift, tick up to it
//   Enter                                      open the row
//   Ctrl or ⌘ with A                           tick every row in view
//   Escape                                     clear the ticks
// Mouse: a click opens, Shift-click ticks a range, Ctrl or ⌘-click ticks one.
// Touch: hold a row to tick it and start selecting, then drag to tick more; while selecting, a tap ticks.

export interface RowsOptions {
  /** The ids in the order they show. Leave out rows in folded groups. */
  ids: readonly string[];
  /** Leave out for rows that can't be ticked. */
  selection?: RowSelection;
  onOpen?: (id: string, index: number) => void;
  /** For a virtualized list: draw a row that isn't on the page yet, so it can take focus. */
  scrollToIndex?: (index: number) => void;
  /** What a screen reader calls the list, like "Starred repos". */
  label: string;
  /** Header rows above the first row, counted in aria-rowindex. A table with a header row has 1. */
  headerRows?: number;
  holdDelay?: number;
  pageSize?: number;
}

export interface RowProps {
  role: "row";
  "aria-rowindex": number;
  "aria-selected"?: boolean;
  tabIndex: number;
  "data-row-index": number;
  "data-selected"?: "";
  "data-active"?: "";
  ref: (element: HTMLElement | null) => void;
}

export interface Rows {
  gridProps: {
    role: "grid";
    "aria-label": string;
    "aria-rowcount": number;
    "aria-multiselectable"?: boolean;
    onKeyDown: React.KeyboardEventHandler;
    onClick: React.MouseEventHandler;
    onPointerDown: React.PointerEventHandler;
    onPointerMove: React.PointerEventHandler;
    onPointerUp: React.PointerEventHandler;
    onPointerCancel: React.PointerEventHandler;
    onContextMenu: React.MouseEventHandler;
  };
  rowProps: (index: number) => RowProps;
  /** Cells inside a row take this. */
  cellProps: { role: "gridcell" };
  activeIndex: number;
  focusRow: (index: number) => void;
  /** True while a finger drags across rows, so the app can style the list. */
  painting: boolean;
}

/** Presses on these inside a row belong to them, not to the row. */
const OWN_PRESS = "a, button, input, select, textarea, label, [contenteditable], [data-row-ignore]";

const indexOf = (target: EventTarget | null): number | null => {
  const row = (target as Element | null)?.closest?.<HTMLElement>("[data-row-index]");
  const index = Number(row?.dataset.rowIndex);
  return row && !Number.isNaN(index) ? index : null;
};

const ownPress = (target: EventTarget | null, row: Element | null) => {
  const own = (target as Element | null)?.closest?.(OWN_PRESS);
  return own !== null && own !== undefined && own !== row && (row?.contains(own) ?? false);
};

export function useRows(options: RowsOptions): Rows {
  const { ids, selection, onOpen, scrollToIndex, label, headerRows = 0, holdDelay = 450, pageSize = 10 } = options;
  const [active, setActive] = useState(0);
  const [painting, setPainting] = useState(false);
  const activeIndex = Math.min(active, Math.max(0, ids.length - 1));

  const elements = useRef(new Map<number, HTMLElement>());
  const pendingFocus = useRef<number | null>(null);
  const refs = useRef(new Map<number, (element: HTMLElement | null) => void>());
  const press = useRef(createPress());
  // Some browsers send a click as a plain mouse event, so the kind of pointer comes from the press before it.
  const lastPointer = useRef("mouse");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const drag = useRef<{ anchor: string; before: Selection; last: number } | null>(null);
  const releaseVeto = useRef<(() => void) | null>(null);
  const live = useRef({ ids, selection, onOpen, scrollToIndex });
  live.current = { ids, selection, onOpen, scrollToIndex };

  const focusRow = useCallback((index: number) => {
    const count = live.current.ids.length;
    if (count === 0) return;
    const target = Math.max(0, Math.min(count - 1, index));
    setActive(target);
    const element = elements.current.get(target);
    if (element) {
      element.focus({ preventScroll: true });
      element.scrollIntoView?.({ block: "nearest" });
    } else {
      pendingFocus.current = target;
      live.current.scrollToIndex?.(target);
    }
  }, []);

  const refFor = (index: number) => {
    let ref = refs.current.get(index);
    if (!ref) {
      ref = (element) => {
        if (!element) {
          elements.current.delete(index);
          return;
        }
        elements.current.set(index, element);
        if (pendingFocus.current === index) {
          pendingFocus.current = null;
          element.focus({ preventScroll: true });
          element.scrollIntoView?.({ block: "nearest" });
        }
      };
      refs.current.set(index, ref);
    }
    return ref;
  };

  const stopTimer = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };

  const endDrag = () => {
    drag.current = null;
    setPainting(false);
    releaseVeto.current?.();
    releaseVeto.current = null;
  };

  useEffect(() => () => {
    stopTimer();
    releaseVeto.current?.();
  }, []);

  // Escape clears the ticks from anywhere on the page, unless something else, like a dialog, took it first.
  const count = selection?.count ?? 0;
  useEffect(() => {
    if (count === 0) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) live.current.selection?.clear();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [count]);

  const tickTo = (from: number, to: number) => {
    const { ids: order, selection: picked } = live.current;
    if (!picked) return;
    const toId = order[to];
    const fromId = order[from];
    if (toId === undefined || fromId === undefined) return;
    if (picked.raw.anchor === null || !picked.raw.ids.has(picked.raw.anchor)) picked.toggle(fromId, true);
    picked.extendTo(toId);
  };

  const onKeyDown: React.KeyboardEventHandler = (event) => {
    const index = indexOf(event.target);
    if (index === null || (event.target as HTMLElement).dataset.rowIndex === undefined) return;
    const { ids: order, selection: picked, onOpen: open } = live.current;
    const id = order[index];
    if (id === undefined) return;
    const mod = event.metaKey || event.ctrlKey;
    const moves: Record<string, number> = {
      ArrowDown: index + 1,
      ArrowUp: index - 1,
      Home: 0,
      End: order.length - 1,
      PageDown: index + pageSize,
      PageUp: index - pageSize,
    };
    const to = moves[event.key];
    if (to !== undefined) {
      event.preventDefault();
      const target = Math.max(0, Math.min(order.length - 1, to));
      if (event.shiftKey && picked) tickTo(index, target);
      focusRow(target);
      return;
    }
    if ((event.key === " " || (event.key === "x" && !mod)) && picked) {
      event.preventDefault();
      if (event.shiftKey) picked.extendTo(id);
      else picked.toggle(id);
    } else if (event.key === "Enter" && open) {
      event.preventDefault();
      open(id, index);
    } else if (event.key.toLowerCase() === "a" && mod && picked) {
      event.preventDefault();
      picked.selectAll();
    } else if (event.key === "Escape" && picked && picked.count > 0) {
      event.preventDefault();
      picked.clear();
    }
  };

  const onPointerDown: React.PointerEventHandler = (event) => {
    lastPointer.current = event.pointerType;
    const index = indexOf(event.target);
    const row = (event.target as Element).closest("[data-row-index]");
    if (event.pointerType === "mouse" || index === null || !live.current.selection || ownPress(event.target, row)) return;
    press.current.down(event.clientX, event.clientY);
    const pointerId = event.pointerId;
    stopTimer();
    timer.current = setTimeout(() => {
      const { ids: order, selection: picked } = live.current;
      const id = order[index];
      if (!picked || id === undefined || !press.current.fire()) return;
      navigator.vibrate?.(30);
      picked.start();
      const before = steps.toggle(picked.raw, id, true);
      picked.paint(before, id, id);
      drag.current = { anchor: id, before, last: index };
      setPainting(true);
      // The browser reads touch-action when the finger lands, so stop the page scrolling under the drag by hand.
      const veto = (touch: TouchEvent) => touch.preventDefault();
      document.addEventListener("touchmove", veto, { passive: false });
      releaseVeto.current = () => document.removeEventListener("touchmove", veto);
      try {
        (row as HTMLElement | null)?.setPointerCapture?.(pointerId);
      } catch {
        // The pointer may be gone already.
      }
    }, holdDelay);
  };

  const onPointerMove: React.PointerEventHandler = (event) => {
    if (press.current.move(event.clientX, event.clientY) === "cancelled") stopTimer();
    const painted = drag.current;
    if (!painted) return;
    const under = indexOf(document.elementFromPoint(event.clientX, event.clientY));
    if (under === null || under === painted.last) return;
    painted.last = under;
    const to = live.current.ids[under];
    if (to !== undefined) live.current.selection?.paint(painted.before, painted.anchor, to);
  };

  const onPointerUp: React.PointerEventHandler = () => {
    stopTimer();
    endDrag();
  };

  const onPointerCancel: React.PointerEventHandler = () => {
    stopTimer();
    press.current.end();
    endDrag();
  };

  const onContextMenu: React.MouseEventHandler = (event) => {
    // A held finger opens the browser's own menu; on a row that can be ticked, the hold ticks it instead.
    if (live.current.selection && (timer.current !== null || press.current.held())) event.preventDefault();
  };

  const onClick: React.MouseEventHandler = (event) => {
    if (press.current.swallowClick()) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const index = indexOf(event.target);
    const row = (event.target as Element).closest("[data-row-index]");
    if (index === null || ownPress(event.target, row)) return;
    // Dragging over text to copy it ends in a click; that isn't a press on the row.
    const text = window.getSelection?.();
    if (text && !text.isCollapsed && row?.contains(text.anchorNode)) return;
    const { ids: order, selection: picked, onOpen: open } = live.current;
    const id = order[index];
    if (id === undefined) return;
    setActive(index);
    const pointer = (event.nativeEvent as PointerEvent).pointerType || lastPointer.current;
    const touch = pointer === "touch" || pointer === "pen";
    if (picked && event.shiftKey) picked.extendTo(id);
    else if (picked && (event.metaKey || event.ctrlKey)) picked.toggle(id);
    else if (picked && touch && picked.selecting) picked.toggle(id);
    else open?.(id, index);
  };

  const selected = selection?.isSelected;
  const rowProps = (index: number): RowProps => {
    const id = ids[index];
    const isSelected = id !== undefined && (selected?.(id) ?? false);
    return {
      role: "row",
      "aria-rowindex": index + 1 + headerRows,
      ...(selection ? { "aria-selected": isSelected } : {}),
      tabIndex: index === activeIndex ? 0 : -1,
      "data-row-index": index,
      ...(isSelected ? { "data-selected": "" as const } : {}),
      ...(index === activeIndex ? { "data-active": "" as const } : {}),
      ref: refFor(index),
    };
  };

  const gridProps = useMemo(
    () => ({
      role: "grid" as const,
      "aria-label": label,
      "aria-rowcount": ids.length + headerRows,
      ...(selection ? { "aria-multiselectable": true } : {}),
      onKeyDown,
      onClick,
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onContextMenu,
    }),
    // The handlers read the latest values through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [label, ids.length, headerRows, selection !== undefined],
  );

  return { gridProps, rowProps, cellProps: { role: "gridcell" }, activeIndex, focusRow, painting };
}
