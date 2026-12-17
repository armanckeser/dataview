import { useCallback, useMemo, useState } from "react";
import type { Group, Result } from "../core/index.js";

// Groups as one flat list of headings and rows: what a virtualizer or a plain map draws, and what the keyboard walks.

export type Item<Row> =
  | { type: "group"; group: Group<Row>; folded: boolean }
  | { type: "row"; row: Row; id: string; /** Its place among the rows that show, for `useRows`. */ index: number; group: Group<Row> | null };

export interface Groups<Row> {
  items: Item<Row>[];
  /** The ids of the rows that show, in order: pass to `useRows` and `useSelection`. */
  ids: string[];
  folded: (key: string) => boolean;
  fold: (key: string, folded?: boolean) => void;
}

export function useGroups<Row>(result: Result<Row>, rowId: (row: Row) => string): Groups<Row> {
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());

  const { items, ids } = useMemo(() => {
    const items: Item<Row>[] = [];
    const ids: string[] = [];
    const push = (row: Row, group: Group<Row> | null) => {
      const id = rowId(row);
      items.push({ type: "row", row, id, index: ids.length, group });
      ids.push(id);
    };
    if (!result.groups) for (const row of result.rows) push(row, null);
    else {
      for (const group of result.groups) {
        const isFolded = folded.has(group.key);
        items.push({ type: "group", group, folded: isFolded });
        if (!isFolded) for (const row of group.rows) push(row, group);
      }
    }
    return { items, ids };
  }, [result, rowId, folded]);

  const fold = useCallback((key: string, next?: boolean) => {
    setFolded((current) => {
      const copy = new Set(current);
      if (next ?? !copy.has(key)) copy.add(key);
      else copy.delete(key);
      return copy;
    });
  }, []);

  return { items, ids, folded: (key) => folded.has(key), fold };
}

/** Props for the element that reads changes aloud, like "312 repos, grouped by Health". */
export const liveRegionProps = { role: "status", "aria-live": "polite", "aria-atomic": true } as const;
