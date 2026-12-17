// Which rows are ticked, as pure steps over a set of ids. The anchor is where a Shift range starts.

export interface Selection {
  ids: ReadonlySet<string>;
  anchor: string | null;
}

export const NO_SELECTION: Selection = { ids: new Set(), anchor: null };

export function toggle(selection: Selection, id: string, on = !selection.ids.has(id)): Selection {
  const ids = new Set(selection.ids);
  if (on) ids.add(id);
  else ids.delete(id);
  return { ids, anchor: id };
}

/** Ticks every row from the anchor to `to`, in the order the rows show, on top of what's ticked. */
export function extend(selection: Selection, order: readonly string[], to: string): Selection {
  const from = selection.anchor === null ? -1 : order.indexOf(selection.anchor);
  const end = order.indexOf(to);
  if (end < 0) return selection;
  const start = from < 0 ? end : from;
  const ids = new Set(selection.ids);
  for (let i = Math.min(start, end); i <= Math.max(start, end); i++) ids.add(order[i]!);
  return { ids, anchor: selection.anchor ?? to };
}

/** Ticks the rows from one id to another, as a press-and-drag paints them, keeping what was ticked before the drag. */
export function paint(before: Selection, order: readonly string[], from: string, to: string): Selection {
  const start = order.indexOf(from);
  const end = order.indexOf(to);
  if (start < 0 || end < 0) return before;
  const ids = new Set(before.ids);
  for (let i = Math.min(start, end); i <= Math.max(start, end); i++) ids.add(order[i]!);
  return { ids, anchor: from };
}

export function selectAll(order: readonly string[]): Selection {
  return { ids: new Set(order), anchor: order[0] ?? null };
}

/** The ticked ids among the rows in view, in their order: what a bulk action acts on. */
export function inView(selection: Selection, order: readonly string[]): string[] {
  // A row can show twice, like a repo in two grouped lists; it counts once.
  return [...new Set(order)].filter((id) => selection.ids.has(id));
}
