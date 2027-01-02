# Work surface: map

## Owns

- The Work board (`board-columns.ts`, `board-card.tsx`, `card-marks.ts`, filters `board-filters.ts`/`filter-bar.tsx`, Saved views, grouping `board-grouping.ts`/`board-groups.ts`, Initiative blocks `board-blocks.ts`, moving in the Queued column `board-queue.ts`).
- Ideas, the Initiatives section (`initiatives-board.tsx`), the Archived section (`archived-page.tsx`), Pull requests, CI runs and Days. Work's sections belong to the shell.
- The Task page (`task-page.tsx`): record tabs and folds (`record-fold.tsx`, `record-folds.ts`), Needs you card, Before Ready, planning parts, commit message, Kinds and Bugs, CI failure (`ci-failure-section.tsx`), Pipeline rail and Stage history (`pipeline-rail.tsx`, `pipeline-progress.ts`, `stage-history-window.tsx`, `run-details.tsx`).
- A Task's Timeline: `timeline-strip.tsx`, `timeline-window.tsx`, `timeline-list.tsx` (phone), `task-timeline-words.ts` (`timeline-words.ts` is the conversation's).
- A Done Task's Check yourself list (`check-yourself-block.tsx`), after its Definition of Done.
- A diff's files, a Task's or a try's: `changed-files.tsx`.
- There too: diagram, "Edit for this Task", Start and the queue (`start-action.tsx`, `queue-parts.tsx`), conversation tabs (`task-conversation.tsx`, `person-tab.tsx`), Devices, Auto mode section (`auto-mode-section.tsx`, shared with the Initiative page's switch), Engine fold, History.
- The Initiative page (`initiative-page.tsx`): Task graph (`task-graph.tsx`, drawn by the wait graph) and, on a phone, the Tasks list (`task-list.tsx`), planning words, Pipelines block and editor, Start Ready Tasks, Pause/Resume, Back to Shaping, membership, test instances, Engine fold, conversation (`initiative-conversation.tsx`).
- The wait graph (`wait-graph.tsx`, layout `wait-graph-layout.ts`, arrows `wait-graph-routes.ts`, hover `wait-graph-highlight.ts`): any items in columns by wait depth with their waits and legend; the caller draws each node through `renderNode`, spreading its `nodeProps` on the node's root.
- Waits for between Ideas and Initiatives (`waits-section.tsx`, `waits-words.ts`): the Idea card's lines, the Initiative's fold, Add a wait and the Waiting badge, all filtered from one `GET /waits`.
- Roadmaps: the list (`roadmaps-page.tsx`, its Archived fold per browser in `archived-roadmaps-fold.ts`), a Roadmap's page (`roadmap-page.tsx`) with its Diagram (`roadmap-diagram.tsx`, on the wait graph), a list on a phone, and the Roadmap chip and Add to a Roadmap… / Take out of the Roadmap on the Idea card and Initiative menu (`roadmap-parts.tsx`); words in `roadmap-words.ts`.
- A Roadmap item's menu (`roadmap-item-menu.tsx`): a new Idea's actions from `useIdeaShapingActions`' `menuItems`, and Remove from the Roadmap with its window.
- Experiments: the list (`experiments-page.tsx`), a page (`experiment-page.tsx`, an open try's address too), its chart (`experiment-chart.tsx`), tries (`experiment-tries-tab.tsx`), the set-up window (`experiment-setup-window.tsx`).
- `RecordAction`s (`record-actions.tsx`): each head action defined once, shown as a button and in the More menu.
- A running Script Stage streams its commands' output in run details (`use-live-command-output.ts`, the shell's `streamed-log-view.tsx`), and shows the saved outputs after.

## Talks to

- The service through `src/api/` (see [the web app's map](../../MAP.md)); writes to Tasks, Ideas and Initiatives go through `callOfficeAction`.
- The shell's Work kit (`shell/work/`), Pipelines kit, Decision and Gate cards, test-instance and device parts, `ImportIssuesDialog`.

## Traps

- Whatever shows an Experiment's final check, its refusal included, sits inside `data-private`.
- `GET /tasks` answers board Tasks as `TaskSummary` (no long texts); read the Task by id for those. Anything that looks a Task up by id or may name an archived one reads `useEveryTask()`.
- Cards share one readiness list the Board holds (`useHoldReadiness`), as they remount.
- `isOnBoard` (`shell/work/work-words.ts`, which the section counts share) keeps Off-board Tasks, Shaping Tasks and archived Tasks off the board, counts and search; blockers and graphs still read them. `NOT_STARTED` holds Shaping, so Shaping checks itself (`PARTS_EDITED_IN`).
- On a phone the Task page's Go to goes to `TaskMenu`'s `goTo` (the head passes `RecordActions` none); the control bar's `.control-bar-hold` and `.control-bar-next` are `display: contents` above 600px, and the design system's buttons style inline: phone, tinted and ghost rules use `!important`.
- Plan with… opens the Planner's Thread in Backlog without moving the Task: whether it is open is the conversation tabs' (`usePlannersThreadOpen`), never the Task's state or `hasPlanningThread`; a board card reads only what is cached.
- Reported met and the user's own statements are read from `GET /tasks/:id/stages` (`definitionOfDoneMet`, `definitionOfDoneYours`), never worked out here nor from a statement's words; no Reported met count holds the user's own.
- The conversation's tab and the first tab are chosen once; only the address moves them. Looking at a tab opens nothing (`useFirstMessage` opens the Thread on the first message).
- The conversation drawer (≤900px) is always mounted, hidden by `visibility`; links open or close it by what the address gained.
- `use-timeline-scroll.ts` never moves a reader who scrolled up; only the log scrolls, never the page.
- A card's popover lies on the body but React bubbles its events: card handlers act only on the card's own DOM.
- An Initiative block is a `group`, never a region or heading: e2e tests find columns by region and `h3`; lookups of another `group` must be exact.
- Wait graph routing is fitted to `.wait-graph-columns`' 44px gap (`EDGE_ROUTING`); arrowheads are paths, never SVG markers; `EDGE_ROUTING.stroke` matches the CSS stroke.
- On a phone the Tasks list replaces the graph; never mount both, since the graph measures its boxes.
- A Roadmap item's node is a box holding its link and its menu beside it, never a button inside the link; the menu is a `FloatingMenu`, as `.wait-graph` clips what is drawn inside it.
- The board's phone controls (chips, Filters button and sheet, Reorder item and buttons) are chosen in React with `usePhone()`, so jsdom and the accessible names see one version.
- Phone columns snap in a scroller (`.board`, or the grouped `.board-groups` with `100cqi` cells); a column's place is its index times the scroller's width. `useChosenColumn` follows the scroll and a chip press locks it until `scrollend`.
- Reorder reuses `usePlacing` and `placementAmong` (`placementByStep`); it ends on Done, Back and a change of the chosen column.
- A card dragged down lands after the card it is dropped on (`landsAfter`; "before" the one below is no move). Move to top reuses `placementAmong(stepScope(…), task, firstId)`. `use-drag-edge-scroll.ts` scrolls near the scroller's edges, so e2e drags keep both cards clear of them (`dragByMouse`).
- Queued shows the queue as it is: `queuedBlocks`, never `columnBlocks`. Its drags and Reorder go through `useMovingInQueue` (`POST /queue/move`), never `usePlacing`, so Initiative and priority stay.
- Drop dialogs keep their counts from the click on.
- Attachments' Add is the shell's Add menu (`attach-from-files-space.tsx` hosts the Files space picker); New Task and Capture an Idea hold picks until the record exists.
- Removing Attachments (`select-attachments.tsx`): Task tab, Initiative fold and Idea card share `SelectableAttachments`; the selection lives in each owner (its Select button is outside the body), and Remove goes through `POST /attachments/remove` all or none, never per-Attachment.
- A folded body stays mounted; whatever starts from a fold's side and must be seen calls `fold.open`. Only the Needs you card carries the Decision's element id.
- Command outputs are read per run under their own key; Days' past queries are `staleTime: Infinity` and today comes from the service, never the browser's clock.
- The working mark keeps its least width (`.board-card-working`, basis 0); the Stage label is `contain: inline-size`.
- Refs and workflow files are read under `["manual-workflows", …]`, apart from `["ci-runs"]`.
- Devices: a serial board's key holds a tab-lived id (match again by USB ids); a pairing code is never kept (no query key, URL, storage or log); nothing on the page closes a relay on unmount.
- A Roadmap's page is a root route outside `WorkPage`, as an Initiative's is, so it names itself in the top bar; every Roadmap query is under `ROADMAPS`, which the work events in `api/work.ts` invalidate.
- Tests find a person's Model and Effort selects through their `role="group"`; register device transports on top of the module's.

## Spec

- [2.1 Work](../../../../../docs/spec/2.1-work.md), [2.1.3 Tasks](../../../../../docs/spec/2.1.3-tasks.md), [2.1.4 Initiatives](../../../../../docs/spec/2.1.4-initiatives.md), [2.1.6 Board and search](../../../../../docs/spec/2.1.6-board-and-search.md), [2.1.7 Roadmaps](../../../../../docs/spec/2.1.7-roadmaps.md), [2.1.8 Timeline](../../../../../docs/spec/2.1.8-timeline.md)
- [screens/work-board.md](../../../../../docs/spec/screens/work-board.md), [screens/task-page.md](../../../../../docs/spec/screens/task-page.md), [screens/initiative-page.md](../../../../../docs/spec/screens/initiative-page.md), [screens/initiatives-tab.md](../../../../../docs/spec/screens/initiatives-tab.md), [screens/roadmaps.md](../../../../../docs/spec/screens/roadmaps.md)
- [2.21 Experiments](../../../../../docs/spec/2.21-experiments.md), [screens/experiments.md](../../../../../docs/spec/screens/experiments.md)
- [screens/ideas.md](../../../../../docs/spec/screens/ideas.md), [screens/archived.md](../../../../../docs/spec/screens/archived.md), [screens/pull-requests.md](../../../../../docs/spec/screens/pull-requests.md), [screens/ci-runs.md](../../../../../docs/spec/screens/ci-runs.md), [screens/days.md](../../../../../docs/spec/screens/days.md)

<!-- Generated by `npm run maps` from the code; edit only above this line. -->

## Used by

Imports only, tests left out: not links made while the app runs (domain events, ports bound in `app.module.ts`).

- `apps/web/src`: ArchivedPage, ArchivedSearch, Board, BoardGrouping, CiRunsPage, DaysPage, ExperimentPage, ExperimentsPage, IdeasPage, InitiativePage, InitiativesBoard, InitiativesFilters, PullRequestsPage, RoadmapPage, RoadmapsPage, TaskPage, WorkPage, archivedSearchOf, boardFiltersOf, boardGroupingOf, initiativesFiltersOf, pageOf

## Files

[FILES.md](FILES.md) lists every file with what it exports.
