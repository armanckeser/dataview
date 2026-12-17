import { useState } from "react";
import { Ellipsis, Plus } from "lucide-react";
import { type SavedViews, useDataViewContext } from "../react/index.js";
import { FOCUS, INPUT, Panel, SCROLL_LINE, TextButton, cx } from "./controls.js";

const TAB = "relative flex h-9 shrink-0 items-center rounded-md px-3 text-sm whitespace-nowrap text-muted-foreground hover:bg-muted hover:text-foreground aria-[current=page]:bg-muted aria-[current=page]:font-medium aria-[current=page]:text-foreground pointer-coarse:h-11";

/**
 * Saved views as tabs over the rows, like Slack Lists. Leave this out where views are pages in the app's nav.
 * When the view has changed, Save and Reset appear: Save updates a view someone saved, or names a new one.
 */
export function ViewTabs({ saved, active, onPick, allLabel = "All" }: {
  saved: SavedViews;
  /** The open view's id, or null for the page's own starting view. */
  active: string | null;
  onPick: (id: string | null) => void;
  allLabel?: string;
}) {
  const dv = useDataViewContext();
  const current = saved.find(active);
  const own = current && !current.builtIn;

  return (
    <nav aria-label="Views" className={cx("-mx-1 flex items-center gap-1 px-1", SCROLL_LINE)}>
      <button type="button" aria-current={active === null ? "page" : undefined} onClick={() => onPick(null)} className={cx(TAB, FOCUS)}>{allLabel}</button>
      {saved.views.map((view) => (
        <span key={view.id} className="flex shrink-0 items-center">
          <button type="button" aria-current={view.id === active ? "page" : undefined} onClick={() => onPick(view.id)} className={cx(TAB, FOCUS)}>{view.name}</button>
          {view.id === active && !view.builtIn && <ViewOptions saved={saved} id={view.id} name={view.name} onRemoved={() => onPick(null)} />}
        </span>
      ))}
      {dv.modified && (
        <span className="ml-1 flex shrink-0 items-center gap-3 pl-2 text-sm">
          {own && <TextButton onClick={() => { saved.update(current.id, dv.state); onPick(current.id); }}>Save</TextButton>}
          <NameView label={own ? "Save as new" : "Save view"} onSave={(name) => onPick(saved.save(name, dv.state).id)} />
          <TextButton className="text-muted-foreground" onClick={dv.reset}>Reset</TextButton>
        </span>
      )}
    </nav>
  );
}

function NameView({ label, onSave, initial = "" }: { label: string; onSave: (name: string) => void; initial?: string }) {
  const [name, setName] = useState(initial);
  return (
    <Panel label={label} trigger={{ className: cx("inline-flex items-center gap-1 rounded-sm text-primary hover:underline", FOCUS), children: <><Plus aria-hidden className="size-3.5" />{label}</> }}>
      <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); if (name.trim()) onSave(name.trim()); }}>
        <label className="block space-y-1 text-xs text-muted-foreground">
          Name
          <input autoFocus value={name} onChange={(event) => setName(event.target.value)} className={INPUT} />
        </label>
        <button type="submit" disabled={!name.trim()} className={cx("h-8 w-full rounded-md bg-primary text-sm font-medium text-primary-foreground disabled:opacity-50 pointer-coarse:h-11", FOCUS)}>Save</button>
      </form>
    </Panel>
  );
}

function ViewOptions({ saved, id, name, onRemoved }: { saved: SavedViews; id: string; name: string; onRemoved: () => void }) {
  const [draft, setDraft] = useState(name);
  return (
    <Panel label={`${name} options`} trigger={{ "aria-label": `${name} options`, className: cx("flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted", FOCUS), children: <Ellipsis className="size-4" /> }}>
      <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); if (draft.trim()) saved.rename(id, draft.trim()); }}>
        <label className="block space-y-1 text-xs text-muted-foreground">
          Name
          <input value={draft} onChange={(event) => setDraft(event.target.value)} className={INPUT} />
        </label>
        <div className="flex items-center justify-between">
          <TextButton type="submit">Rename</TextButton>
          <TextButton className="text-destructive" onClick={() => { saved.remove(id); onRemoved(); }}>Delete view</TextButton>
        </div>
      </form>
    </Panel>
  );
}
