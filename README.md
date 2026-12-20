# dataview

Filter, sort, group, search and save views of a list of rows in React, with keyboard and touch selection. You draw the rows: a table, a list or cards.

![Stard's stars table on dataview: grouped by health, three rows ticked from the keyboard, the selection bar at the bottom](docs/stard-table.png)

[Live demo](https://stard.armanckeser.com/organize) • [Demo source](https://github.com/armanckeser/stard/tree/main/src/components/repo-table) • [Releases](https://github.com/armanckeser/dataview/releases)

## Overview

**Contents**

- [Overview](#overview): [Features](#features), [Examples](#examples)
- [Quick start](#quick-start): [Installation](#installation), [Setup](#setup)
- [Customisations](#customisations): [Your own rows](#your-own-rows), [A field's own menu](#a-fields-own-menu), [Saved views](#saved-views), [The address](#the-address), [Styling](#styling)
- [Keyboard, touch and screen readers](#keyboard-touch-and-screen-readers)
- [Support](#support)
- [License](#license)

dataview comes in three layers. Use the core alone, add the React hooks, or add the ready-made parts too.

- `@armanckeser/dataview`: fields, filters, sorting, groups, menu counts, the address format, saved views and selection steps. No dependencies, so the same view also runs on a server.
- `@armanckeser/dataview/react`: hooks for the view, saved views, ticked rows, and keyboard and touch over the rows.
- `@armanckeser/dataview/ui`: column menus, search, filter chips, group headings, the selection bar and view tabs, on [UI SDK](https://www.npmjs.com/package/@ui-sdk/react) and Tailwind.

### Features

| Feature | Core | React | UI |
|---|---|---|---|
| Filters: is, is not, is empty, is not empty, number ranges, date presets and days | ✅ | | ✅ menus with counts |
| Sorting, with blanks last both ways and a tie-break | ✅ | | ✅ header buttons |
| Groups in a fixed order or by size, with a total per group | ✅ | ✅ folding | ✅ headings |
| "None" as a choice beside real values, like "Not in any list" | ✅ | | ✅ |
| Search across fields | ✅ | | ✅ |
| The view in the page's address, with old links still opening | ✅ | ✅ | |
| Saved views, as tabs or as pages | ✅ | ✅ | ✅ tabs |
| Hidden and reordered columns; grid or list layout | ✅ | | ✅ |
| Keyboard, mouse and touch selection | ✅ steps | ✅ | ✅ selection bar |
| Screen readers: grid roles, ticks, a live summary | | ✅ | ✅ |
| Menus as a bottom sheet on a phone | | | ✅ |

### Examples

**Stars table.** Every starred repo, grouped by health, filtered by language, ticked from the keyboard or by holding a row on a phone.

[Live demo](https://stard.armanckeser.com/organize) • [Source](https://github.com/armanckeser/stard/tree/main/src/components/repo-table)

Each test in [`test/apps`](test/apps) rebuilds one app's table on dataview (Stard's stars, Kumbara's expenses, a wishlist's cards) and checks that the links each app writes today still open the same rows.

## Quick start

### Installation

Not on npm yet. Each release carries a built tarball:

```
npm install https://github.com/armanckeser/dataview/releases/download/v0.0.3/armanckeser-dataview-0.0.3.tgz
```

The hooks need React 19. The UI parts also need `@ui-sdk/react`, `lucide-react` and Tailwind 4 with shadcn's color names. Tailwind skips `node_modules`, so add the package to the app's sources:

```css
@source "../node_modules/@armanckeser/dataview/dist";
```

### Setup

**1. Describe the rows**

```ts
import { defineView } from "@armanckeser/dataview";

const view = defineView<Repo>({
  fields: (f) => [
    f.text({ id: "name", label: "Repository", get: (r) => r.full_name }),
    f.number({ id: "stars", label: "Stars", get: (r) => r.stars }),
    f.option({ id: "language", label: "Language", get: (r) => r.language, group: true }),
    f.option({ id: "lists", label: "List", get: listsOf, none: { label: "Not in any list" } }),
    f.date({ id: "starred", label: "Starred", get: (r) => r.starred_at }),
  ],
  defaults: { sort: { field: "stars", dir: "desc" } },
});
```

A field is `text`, `number`, `date` or `option` (one value or several, like tags). Each field can filter, sort, group and be searched, and can opt out of any of those: `filter: false` makes a field that only groups. `get` is a function, so a value worked out from app state reads the same as a stored value.

**2. Hold the view**

```ts
import { mergeAddress } from "@armanckeser/dataview";
import { useDataView } from "@armanckeser/dataview/react";

const search = Route.useSearch();
const dv = useDataView(view, {
  rows: repos,
  params: search,
  onParamsChange: (next) => navigate({ search: (prev) => mergeAddress(view, prev, next), replace: true }),
});
```

`dv.result` holds the rows and groups to draw. Leave out `params` to keep the view in memory instead of the address.

**3. Draw the rows and the controls**

```tsx
import { DataViewProvider, useRows, useSelection } from "@armanckeser/dataview/react";
import { ColumnHeading, FilterChips, SearchField, SelectionBar, ViewMenu, ariaSort } from "@armanckeser/dataview/ui";

const noun = { one: "repo", many: "repos" };
const ids = dv.result.rows.map((repo) => repo.id);
const selection = useSelection(ids);
const rows = useRows({ ids, selection, onOpen: openRepo, label: "Starred repos", headerRows: 1 });

<DataViewProvider value={dv}>
  <ViewMenu noun={noun} columns />
  <SearchField label="Search repos" />
  <FilterChips noun={noun} />
  <table {...rows.gridProps}>
    <thead>
      <tr>
        {dv.columns.map((field) => (
          <th key={field.id} aria-sort={ariaSort(dv.state.sort, field)}><ColumnHeading field={field} noun={noun} /></th>
        ))}
      </tr>
    </thead>
    <tbody>
      {dv.result.rows.map((repo, index) => (
        <tr key={repo.id} {...rows.rowProps(index)}>
          {dv.columns.map((field) => <td key={field.id} {...rows.cellProps}>{String(field.get(repo) ?? "")}</td>)}
        </tr>
      ))}
    </tbody>
  </table>
  <SelectionBar selection={selection} total={ids.length} label="Selected repos">{/* bulk actions */}</SelectionBar>
</DataViewProvider>
```

The parts read the view from `DataViewProvider`, so each one can sit anywhere on the page: search in a header, the View menu in a bottom bar.

## Customisations

### Your own rows

`useRows` gives props to any element: table rows, list items or cards. For groups, `useGroups` lays headings and rows out as one flat list and keeps track of folded groups:

```tsx
const groups = useGroups(dv.result, (repo) => repo.id);
const selection = useSelection(groups.ids);
const rows = useRows({ ids: groups.ids, selection, onOpen, label: "Starred repos" });
```

A group can come in a fixed order (`group.order`), turned round when sorting that field the other way, and can carry a total (`group.aggregate`) for the heading.

### A field's own menu

`menuFor` swaps in a panel of the app's own for one field, in the column menu and in View. Stard shows "No health scores yet" there, with a button to score them, until any repo has a score.

### Sorting apart from filters

By default each field's menu in View holds its sorting, filters and grouping together. `<ViewMenu sortApart />` moves sorting to one "Sort by" row at the top, the way Letterboxd does, and leaves each field's menu for filtering and grouping. Column headers sort either way.

### Saved views

`useSavedViews({ store, builtIn })` lists views and saves, renames and removes them. `localViewStore(key)` keeps them in the browser; a store with the same two methods can keep them on a server. Where they show is up to the page:

- Tabs over the table: `ViewTabs`, with Save and Reset once the view changes.
- Pages: each page passes a built-in view as `base`, with no picker on screen.
- No saved views: skip the hook.

### The address

The address holds only what differs from `base`, so a page opens on a clean address and a link opens what the sender saw.

| Key | Example |
|---|---|
| A choice | `language=+Go,-Rust`, `lists=is-empty`, `lists=not-empty` |
| A range | `starsMin=100&starsMax=5000`, `starredMin=2026-12-01` |
| Sort | `sort=stars-high`, `sort=starred-oldest`, `sort=name-asc` |
| Group | `group=language`, `group=none` |
| Columns and layout | `columns=name,stars`, `layout=grid` |
| Clear a filter the base has | `language=*` |

`aliases` on a field and `sortAliases` on the view keep older names opening. `mergeAddress` leaves the app's own keys, like `?item=`, alone.

### Styling

The parts use shadcn's class names (`bg-popover`, `border-input`, `text-primary`, `ring`), so they take the app's theme. `ViewMenu`, `SearchField` and `SelectionBar` take a `className` too.

## Keyboard, touch and screen readers

- **Keyboard:** Tab reaches the rows once. Up, Down, Home, End, Page Up and Page Down move. Shift with a move ticks rows. Space or x ticks one, Enter opens, Ctrl or ⌘ with A ticks all, Escape clears.
- **Mouse:** a click opens, Shift-click ticks a range, Ctrl or ⌘-click ticks one. Dragging over text to copy leaves the row closed.
- **Touch:** hold a row to tick, then drag to tick more. While selecting, a tap ticks; unticking the last row ends selecting. A finger that moves scrolls the page instead.
- **Screen readers:** the rows form a `grid` whose rows count themselves (`aria-rowindex`, `aria-rowcount`), so a virtualized list reads right. Ticked rows carry `aria-selected`. `dv.summary()` and `liveRegionProps` announce changes like "312 repos, grouped by Health".
- **Buttons, links and inputs** inside a row keep their own presses.
- **Virtualizers:** `scrollToIndex` draws an off-screen row before focus moves there.

## Support

- **Bugs and questions:** [GitHub issues](https://github.com/armanckeser/dataview/issues).
- **Not built yet:** focus inside a row's cells, as a spreadsheet needs, and typing to jump to a row.
- **Checks:** `npm test` and `npm run typecheck`.

## License

MIT
