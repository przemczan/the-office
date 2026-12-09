# Archived section

Covers: the Archived section of Work, archived Tasks and archived Initiatives (each with search, state filter, months, pages; a Task's Kind and Drop reason), Restore, the Archived badge, the Archive period hint.

## Where it is

- Route: `/work/archived`, a section of Work in the rail ([work-board.md](work-board.md#sections)); its label is **Archived**, with no count.
- `?kind=initiatives` shows the archived Initiatives; without it the archived Tasks show.
- Each kind keeps its own search, state filter and page in the address: `query`, `state` (`done` or `dropped`) and `page` (from 2), each left out at its default; switching the kind drops them.
- The Project filter narrows both lists ([shell.md](shell.md)).

## Layout

- A bar: the kind switch and the Archive period hint.
- Below it, the archived Tasks or the archived Initiatives, each with its filter bar, table, pages and note.

## Kind switch

- A segmented control in a group named "What is archived": **Tasks**, **Initiatives**.
- Pressing **Initiatives** adds `?kind=initiatives`; pressing **Tasks** drops it and the Initiatives' search, filter and page.
- Hint beside it, once the Archive period is read: "Done and Dropped ones leave the board <n> day(s) after they ended, or by Archive."

## Archived Tasks

### Filter bar

- A search landmark named "Filter the archived Tasks".
- The search box: label "Search archived Tasks", placeholder "Search archived Tasks, Plans and Definitions of Done"; it matches what the board's search matches in a Task ([2.1.6](../2.1.6-board-and-search.md)).
- A group named "State": the chips **All**, **Done**, **Dropped**, each with its count (thousands separated); the pressed chip is the filter.
- **Clear** (ghost) while a search or state is set.
- Changing the search or state returns to page 1 and replaces the address entry.

### Table

- Columns: **Task** (its Kind mark, [work-board.md](work-board.md#marks), and its title, linking to the Task page, [task-page.md](task-page.md); under it its Project chip and its Initiative's name, when it has one), **State** (badge with a dot, Done or Dropped), **Ended** (the day, "—" when none) and **Restore** at the right.
- A Dropped Task's State cell shows its Drop reason under the badge, muted: the reason's words as written (an older "Won't fix" or "Can't reproduce" reads as it did), or "Duplicate of <Task>" ([2.1.3](../2.1.3-tasks.md#drop-reason)); none with no reason.
- On a phone the table scrolls sideways in its own box, with the **Task** column kept in sight.
- A line per month the Task ended in sits above its run, "November 2026"; "Ended before its end was kept" where nothing dates the end.
- The one that ended last is on top.
- 25 to a page, read a page at a time from the service.
- The note "<n> more archived Tasks in other Projects" with **Show all projects** counts those the filter hides.

### Pages, Note, Empty

- Pages: as the Initiatives archive's.
- Note, under the table, with an info icon: "The one that ended last on top, by month. Restore puts a Task back on the board, in Done or Dropped, for another Archive period; its page and Threads stay readable while it is archived."
- With a search: "No archived Task matches “<query>”."
- With archived Tasks but none matching: "None matches the filters."
- With the Project filter narrowing and none in it: "None in the Projects shown."
- Otherwise: "No archived Tasks. A Done or Dropped Task comes here <n> day(s) after it ended, or by Archive in its More menu." ("once its Archive period has passed" until the period is read).

## Archived Initiatives

### Filter bar

- A search landmark named "Filter the archived Initiatives".
- The search box: label "Search archived Initiatives", placeholder "Search archived Initiatives and their outcomes".
- A group named "State": the chips **All**, **Done**, **Dropped**, each with its count (thousands separated); the pressed chip is the filter.
- **Clear** (ghost) while a search or state is set.
- Changing the search or state returns to page 1 and replaces the address entry.

### Table

- Columns: **Initiative** (its name linking to the Initiative page, [initiative-page.md](initiative-page.md); under it its Projects and its final count of Tasks), **State** (badge with a dot, Done or Dropped), **Ended** (the day, "—" when none) and **Restore** at the right.
- On a phone the table scrolls sideways in its own box, with the **Initiative** column kept in sight.
- A line per month the Initiative ended in sits above its run, "November 2026"; "Ended before its end was kept" where nothing dates the end.
- The one that ended last is on top.
- 25 to a page, read a page at a time from the service.
- The note "<n> more archived Initiatives in other Projects" with **Show all projects** counts those the filter hides.

### Pages

- A pager shows from the second page on, with the total and the page size.
- A Restore that empties the last page shows the one before it.

### Note

- Under the table, with an info icon: "The one that ended last on top, by month. Restore puts an Initiative back on the board, in Done or Dropped, for another Archive period; its page and Threads stay readable while it is archived."

### Empty

- With a search: "No archived Initiative matches “<query>”."
- With archived Initiatives but none matching: "None matches the filters."
- With the Project filter narrowing and none in it: "None in the Projects shown."
- Otherwise: "No archived Initiatives. A Done or Dropped Initiative comes here <n> day(s) after it ended, or by Archive in its card's More menu." ("once its Archive period has passed" until the period is read).

## Restore

- **Restore** (archive-restore icon, secondary, small) on each row; hover "Return it to the board in the state it had"; label "Restore <title or name>".
- One click, no confirmation: the Task or Initiative is back on the board in the state it had.
- Toasts: "<title> is back on the board." and, on archiving, "<title> is archived." (an Initiative by its name); a refusal shows as a toast with the reason.
- The Task page and the Initiative page show the same **Restore** while the record is archived.

## Archived badge

- A neutral badge with an archive icon, "Archived 25 Oct", beside the state on an archived Task's page and Initiative's page; nothing on one on the board.

## States

- Loading: the list shows nothing until it is read.
- Error: a danger alert with the error's message.
- Empty: as above for each kind.
- Narrow window: the tables wrap their wrapping columns (Task, Initiative).

## Domain facts

- [Task states](../2.1.3-tasks.md#task-states).
- [Initiatives](../2.1.4-initiatives.md).
- [Work](../2.1-work.md): [Defaults](../2.1-work.md#defaults) (the Archive period).
- [Files space › Archived and Dropped work](../2.17-files-space.md#archived-and-dropped-work) (draft).
