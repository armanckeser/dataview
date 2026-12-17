import { useCallback, useEffect, useMemo, useState } from "react";
import { type SavedView, type ViewState, type ViewStore, newViewId } from "../core/index.js";

export interface SavedViews {
  /** The app's own views first, then the ones people saved. */
  views: SavedView[];
  ready: boolean;
  find: (id: string | null | undefined) => SavedView | undefined;
  save: (name: string, state: ViewState) => SavedView;
  update: (id: string, state: ViewState) => void;
  rename: (id: string, name: string) => void;
  remove: (id: string) => void;
}

/**
 * The views people saved, and the ones the app ships. Where they show is the app's call: tabs over a table,
 * pages in a nav, or a menu. Pick one with `find`, then pass its `state` as `useDataView`'s `base`.
 */
export function useSavedViews({ store, builtIn = [] }: { store?: ViewStore; builtIn?: readonly SavedView[] }): SavedViews {
  const [saved, setSaved] = useState<SavedView[]>([]);
  const [ready, setReady] = useState(!store);

  useEffect(() => {
    if (!store) return;
    let live = true;
    void Promise.resolve(store.load()).then((views) => {
      if (!live) return;
      setSaved(views);
      setReady(true);
    });
    return () => {
      live = false;
    };
  }, [store]);

  const commit = useCallback(
    (change: (views: SavedView[]) => SavedView[]) => {
      setSaved((current) => {
        const next = change(current);
        void store?.save(next);
        return next;
      });
    },
    [store],
  );

  const views = useMemo(() => [...builtIn.map((view) => ({ ...view, builtIn: true })), ...saved], [builtIn, saved]);

  return {
    views,
    ready,
    find: (id) => (id ? views.find((view) => view.id === id) : undefined),
    save: (name, state) => {
      const view: SavedView = { id: newViewId(name, views), name, state };
      commit((current) => [...current, view]);
      return view;
    },
    update: (id, state) => commit((current) => current.map((view) => (view.id === id ? { ...view, state } : view))),
    rename: (id, name) => commit((current) => current.map((view) => (view.id === id ? { ...view, name } : view))),
    remove: (id) => commit((current) => current.filter((view) => view.id !== id)),
  };
}
