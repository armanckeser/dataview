# dataview

Filter, sort, group, search and save views of a list of rows, with keyboard and touch selection. You draw the rows: a table, a list or cards.

Built from the three tables that grew separately in Stard, Kumbara and the wishlist. The tests in `test/apps/` rewrite each app's real setup on this package and check that the links each app writes today still open the same rows.

## Install

Not on npm yet. Each GitHub release carries a built tarball:

```
npm install https://github.com/armanckeser/dataview/releases/download/v0.0.2/armanckeser-dataview-0.0.2.tgz
```

The UI parts use Tailwind classes and shadcn's color names. Tailwind skips `node_modules`, so add the package to the app's sources:

```css
@source "../node_modules/@armanckeser/dataview/dist";
```

## Three layers

| Layer | What it holds | Depends on |
|---|---|---|
| `dataview` (core) | Fields, view state, filtering, sorting, groups, menu counts, the address format, saved views, selection steps, filters in words | nothing; also runs on a server |
| `dataview/react` | Hooks: `useDataView`, `useSavedViews`, `useSelection`, `useGroups`, `useRows`, and a provider for controls placed anywhere | React |
| UI parts (next) | Header menus, filter chips, the phone's filter sheet, view tabs, the selection bar, on `@ui-sdk/react` | UI SDK |

Each layer is optional above the one before it. The wishlist uses the core and hooks with its own cards; Stard would use all three.

## Describe the rows once

```ts
const view = defineView<Repo>({
  fields: (f) => [
    f.text({ id: "name", label: "Repository", get: (r) => r.full_name }),
    f.number({ id: "health", label: "Health", get: (r) => r.health_score,
      group: { key: (r) => band(r.health_score), order: BANDS, rest: "Not scored yet" } }),
    f.option({ id: "lists", label: "List", get: listsOf, none: { label: "Not in any list" }, group: true }),
    f.date({ id: "starred", label: "Starred", get: (r) => r.starred_at }),
  ],
  defaults: { sort: { field: "health", dir: "desc" } },
  tieBreak: (a, b) => b.stars - a.stars,
});
```

There are four kinds: `text`, `number`, `date` and `option` (one value or several, like tags). A field can filter, sort, group and be searched, and can opt out of any of them (`filter: false` makes a field that only groups). `get` is a closure, so values that depend on app state, like the wishlist's cool-off maturity, are read the same way as stored ones.

What each app needed, and where the package puts it:

| Need | App | In the package |
|---|---|---|
| Pick "none" beside real values | all three | `none: { label, value }` on an option field |
| A group heading with a total | Kumbara | `group.aggregate` |
| Groups in a fixed order, turned round with the sort | Stard | `group.order: [...]` |
| Biggest group first, rest last | Kumbara, Stard | the default for options |
| Old link names keep working | Stard, Kumbara | `aliases`, `sortAliases`, and days read as 20261201 or 2026-12-01 |
| Other address values left alone (`?selected=`, `?item=`) | Kumbara, wishlist | `mergeAddress` |
| Grid or list | wishlist | `state.layout` |
| Hidden and reordered columns | Stard, Kumbara | `state.columns` |
| Pages that are views | wishlist | built-in saved views, passed as `base` |

## Keep the state where it fits

```ts
const search = Route.useSearch();
const dv = useDataView(view, {
  rows,
  base: savedViews.find(search.view)?.state, // or a page's preset, or nothing
  params: search,
  onParamsChange: (next) => navigate({ search: (prev) => mergeAddress(view, prev, next), replace: true }),
});
```

Leave out `params` to keep the state in memory. The address holds only what differs from `base`, so a page opens with a clean address, and a link opens what the sender saw. The format is the one all three apps write today: `language=+Go,-Rust`, `is-empty`, `starsMin=100`, `sort=stars-high`, `group=none`, and `*` to clear a filter the starting view has.

## Saved views are optional, and placed by the app

`useSavedViews({ store, builtIn })` lists views and saves, renames and removes them. `localViewStore(key)` keeps them in the browser; an app can keep them on its server with the same two-method store. Where they show is up to the page:

- Stard or Kumbara: tabs over the table, with Save and Reset when `dv.modified` is true.
- Wishlist: the nav's Wishlist, Purchases and Archive links each name a built-in view. There's no picker over the cards.
- A page with no saved views: don't call the hook.

## Rows: keyboard, touch, screen readers

```tsx
const groups = useGroups(dv.result, (r) => r.id);  // headings and rows as one flat list; folding
const selection = useSelection(groups.ids);
const rows = useRows({ ids: groups.ids, selection, onOpen, label: "Starred repos", headerRows: 1 });

<div {...rows.gridProps}>
  {groups.items.map((item) => item.type === "row" && <Row key={item.id} {...rows.rowProps(item.index)} />)}
</div>
```

- **Keyboard:** Tab reaches the list once. Up, Down, Home, End, Page Up and Page Down move. Shift with a move ticks rows. Space or x ticks one, Enter opens, Ctrl or ⌘ with A ticks all, Escape clears.
- **Mouse:** a click opens, Shift-click ticks a range, Ctrl or ⌘-click ticks one.
- **Touch:** hold a row to tick it, then drag to tick more. While selecting, a tap ticks. A finger that moves scrolls the page instead (Kumbara's rules, kept with their tests).
- **Screen readers:**
  - The list is a `grid` whose rows count themselves (`aria-rowindex`, `aria-rowcount`), so a virtualized list reads right.
  - Ticked rows carry `aria-selected`.
  - `dv.summary()` and `liveRegionProps` announce changes like "312 repos, grouped by Health".
- **Buttons, links and inputs** inside a row keep their own presses.
- **Virtualizers:** the hook takes positions, so it works with one. `scrollToIndex` draws an off-screen row before it takes focus.

## Not built yet

- The UI parts on `@ui-sdk/react`: header menus with Is / Is not / Is empty, a range slider with a histogram, date presets, chips, the phone's filter sheet, view tabs and the selection bar. Stard's `repo-table` already has most of these, so they move here next.
- Focus inside a row's cells, which a spreadsheet-like table would need. UI SDK's `createGridFocus` does this, and would replace the row focus in `useRows` when needed.
- Typing to jump to a row.

## Checks

```
npm test
npm run typecheck
```
