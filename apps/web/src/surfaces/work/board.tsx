import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { TaskPlacement, TaskSummary } from "@the-office/contracts";
import { Alert, Icon, useBackCloses, usePhone } from "@the-office/ui";
import { useState, type DragEvent, type ReactNode } from "react";
import { projectQueries } from "../../api/projects.ts";
import { initiativeQueries, placeTask, taskQueries, useEveryTask } from "../../api/work.ts";
import { ImportIssuesDialog } from "../../shell/issues/import-issues-dialog.tsx";
import { issueImportOf } from "../../shell/issues/issue-words.ts";
import { InOtherProjectsNote } from "../../shell/project-filter/in-other-projects-note.tsx";
import { useProjectFilter } from "../../shell/project-filter/use-project-filter.ts";
import { useToast } from "../../shell/toasts.tsx";
import { useShaper } from "./use-shaper.ts";
import { usePlanner } from "../../shell/work/use-planner.ts";
import { useWaitingOnYouInItsState } from "../../shell/work/waiting-on-you.ts";
import { NOT_STARTED, PRIORITY_NAMES } from "../../shell/work/work-words.ts";
import { InitiativeBlock } from "./board-block.tsx";
import {
  blockDropRefusal,
  cardsOfBlock,
  columnBlocks,
  queuedBlocks,
  type ColumnItem,
} from "./board-blocks.ts";
import { BoardCard } from "./board-card.tsx";
import { ColumnChips, useChosenColumn } from "./board-column-chips.tsx";
import { cardsIn, COLUMNS, isQueued, queuedResumeOf, type Column } from "./board-columns.ts";
import { isOnBoard } from "../../shell/work/work-words.ts";
import { GroupedBoard, type PhoneColumns } from "./board-group.tsx";
import { useBoardGroupFolds } from "./board-group-folds.ts";
import { boardGroups, groupKeyOf, NO_INITIATIVE, type BoardGroup } from "./board-groups.ts";
import {
  landingBeforeHovered,
  landsAfter,
  placementAmong,
  placementByStep,
} from "./board-placement.ts";
import {
  queueTargetAt,
  queueTargetByStep,
  type QueuePointer,
  type QueueTarget,
} from "./board-queue.ts";
import { blockingTasksOf } from "../../shell/work/initiative-progress.ts";
import { FilterBar } from "./filter-bar.tsx";
import { ReorderBar } from "./board-reorder.tsx";
import { useDragEdgeScroll } from "./use-drag-edge-scroll.ts";
import { useMovingInQueue } from "./use-moving-in-queue.ts";
import { useHoldReadiness } from "./use-planning.ts";
import { useBoardFilters, useBoardGrouping } from "./use-board-filters.ts";
import { useCurrentStage, usePeopleWorking } from "./working-mark.tsx";

/**
 * Where a dragged card would land: before a card, after the card it is dragged down onto, or at the
 * end of its list.
 */
type DropTarget =
  { readonly before: string } | { readonly after: string } | { readonly endOf: string };

const STATE_REFUSAL = "A Task changes state through its actions: Plan, Mark Ready, Start.";
const GROUP_REFUSAL =
  "A card moves only within its own group: the board doesn't change a Task's Initiative.";

/**
 * The Tasks of the Projects the Project filter shows, by column (`board-columns.ts`), grouped by
 * Initiative while the switch says so (`board-groups.ts`); otherwise each column gathers an
 * Initiative's cards into a block (`board-blocks.ts`), unless the Initiative filter is set. A card
 * that hasn't started drags within its column, inside its own group or block; dropped among another
 * priority, it takes it. Queued shows the queue for Start as it is: ungrouped, its blocks hold
 * neighbouring cards only, and a card or a whole block drags anywhere in it (`board-queue.ts`).
 */
export function Board(): ReactNode {
  const tasks = useQuery(taskQueries.list());
  // An Initiative's progress counts its archived Tasks too.
  const everyTask = useEveryTask();
  const queue = useQuery(taskQueries.queue()).data ?? [];
  const projects = useQuery(projectQueries.list());
  const initiatives = useQuery(initiativeQueries.list());
  const { filters, change: changeFilters, shows, showsUnder } = useBoardFilters(tasks.data ?? []);
  const grouping = useBoardGrouping();
  const folds = useBoardGroupFolds();
  const projectFilter = useProjectFilter();
  // Blockers and placement read every Task: one in another Project still holds a Task back.
  const inProjectFilter = (task: TaskSummary): boolean => projectFilter.shows([task.projectId]);
  const onBoard = tasks.data?.filter(isOnBoard) ?? [];
  const matching = onBoard.filter(shows);
  useHoldReadiness(onBoard);
  const [dragged, setDragged] = useState<TaskSummary>();
  // The queued cards dragged together in Queued: one card, or a block's by its head.
  const [draggedInQueue, setDraggedInQueue] = useState<readonly TaskSummary[]>();
  const dragging = dragged !== undefined || draggedInQueue !== undefined;
  const [target, setTarget] = useState<DropTarget>();
  const [outlined, setOutlined] = useState<string>();
  const [importingIssues, setImportingIssues] = useState(false);
  const issueImport =
    projects.data && issueImportOf(projects.data, (id) => projectFilter.shows([id]));
  const placing = usePlacing();
  const movingInQueue = useMovingInQueue();
  useDragEdgeScroll(dragging);
  const phone = usePhone();
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const { chosen, choose } = useChosenColumn(phone ? scroller : null, COLUMNS.length);
  // Reorder belongs to the column it started in: choosing another ends it for good, so swiping
  // back doesn't bring it back (adjusted while rendering, as the chosen column comes from a scroll).
  const [reorderStarted, setReordering] = useState<{ column: Column["key"]; at: number }>();
  if (reorderStarted && (!phone || reorderStarted.at !== chosen)) setReordering(undefined);
  const reordering = phone && reorderStarted?.at === chosen ? reorderStarted.column : undefined;
  const endReorder = useBackCloses(reordering !== undefined, () => setReordering(undefined));
  const showToast = useToast();
  const waitingOnYou = useWaitingOnYouInItsState();
  const planner = usePlanner()?.card.name;
  const shaper = useShaper();
  const peopleWorkingOn = usePeopleWorking();
  const currentStageOf = useCurrentStage();

  const groups =
    grouping.grouped && tasks.data && initiatives.data
      ? boardGroups({
          tasks: tasks.data,
          initiatives: initiatives.data,
          inProjectFilter,
          matches: shows,
          chosenInitiative: filters.initiative,
        })
      : undefined;
  const foldable = groups?.kind === "all" && groups.groups.length > 1 ? groups.groups : undefined;

  // Until the Initiatives are read, or while the Initiative filter is set, every card shows loose.
  const blockInitiatives = filters.initiative ? undefined : initiatives.data;
  const blockOf = (task: TaskSummary): string =>
    blockInitiatives?.some(({ id }) => id === task.initiativeId) ? groupKeyOf(task) : NO_INITIATIVE;

  /** Also as a drag starts: one whose card left its column meanwhile never told of its end. */
  const endDrag = (): void => {
    setDragged(undefined);
    setDraggedInQueue(undefined);
    setTarget(undefined);
  };

  /** Drops the dragged card among `cards`, the column's in its group. */
  const dropInGroup = (
    column: Column,
    cards: readonly TaskSummary[],
    group: BoardGroup,
    event: DragEvent,
  ): void => {
    event.preventDefault();
    const task = dragged;
    endDrag();
    if (!task) return;
    if (groupKeyOf(task) !== group.key) {
      showToast(GROUP_REFUSAL);
      return;
    }
    if (!column.holds(task, queue)) {
      showToast(STATE_REFUSAL);
      return;
    }
    const hovered = cardUnder(event);
    const before = hovered === undefined ? undefined : landingBeforeHovered(cards, task, hovered);
    const placement = placementAmong(cards, task, before);
    if (placement) placing.mutate({ task, placement });
  };

  /** Where the dragged card lands in a column's `items`: inside its own block, or among the loose cards. */
  const blockTarget = (
    column: Column,
    items: readonly ColumnItem[],
    event: DragEvent,
  ): DropTarget | undefined => {
    const over = blockUnder(event);
    if (!dragged || blockDropRefusal(blockOf(dragged), over)) return undefined;
    return dropTargetAmong(
      cardsOfBlock(items, over),
      dragged,
      event,
      over,
      `${column.key}:${over}`,
    );
  };

  /** Drops the dragged card in a column's `items`, refusing a drop outside its own block. */
  const dropInBlock = (column: Column, items: readonly ColumnItem[], event: DragEvent): void => {
    event.preventDefault();
    const task = dragged;
    endDrag();
    if (draggedInQueue) showToast(STATE_REFUSAL);
    if (!task) return;
    if (!column.holds(task, queue)) {
      showToast(STATE_REFUSAL);
      return;
    }
    const over = blockUnder(event);
    const refusal = blockDropRefusal(blockOf(task), over);
    if (refusal) {
      showToast(refusal);
      return;
    }
    const cards = cardsOfBlock(items, over);
    const placement = placementAmong(cards, task, landingBefore(cards, task, event, over));
    if (placement) placing.mutate({ task, placement });
  };

  const moveInQueue = (moving: readonly TaskSummary[], to: QueueTarget): void =>
    movingInQueue.mutate({ taskIds: moving.map(({ id }) => id), ...to });

  /** Drops the dragged queued cards among `cards`, Queued's, whatever Initiative each is in. */
  const dropInQueue = (column: Column, cards: readonly TaskSummary[], event: DragEvent): void => {
    event.preventDefault();
    // One that started or left the queue since the drag began stays out of the move.
    const moving = draggedInQueue?.filter((task) => column.holds(task, queue)) ?? [];
    endDrag();
    if (moving.length === 0) {
      if (dragging) showToast(STATE_REFUSAL);
      return;
    }
    const to = queueTargetAt(cards, moving, queuePointerAt(event));
    if (to) moveInQueue(moving, to);
  };

  /** The cards a Reorder step moves `task` among: its block, its group's cell, or its column. */
  const stepScope = (task: TaskSummary, column: Column): readonly TaskSummary[] => {
    if (grouping.grouped) {
      const shownGroups = groups?.kind === "alone" ? [groups.group] : (groups?.groups ?? []);
      const group = shownGroups.find(({ key }) => key === groupKeyOf(task));
      return group ? cardsIn(column, group.shown, queue) : [];
    }
    const cards = cardsIn(column, matching.filter(inProjectFilter), queue);
    return cardsOfBlock(columnBlocks(cards, blockOf), blockOf(task));
  };

  const reorderOf = (
    task: TaskSummary,
    column: Column,
  ): { readonly onUp?: () => void; readonly onDown?: () => void } => {
    const stepper = (direction: "up" | "down"): (() => void) | undefined => {
      if (isQueued(column)) {
        const cards = cardsIn(column, matching.filter(inProjectFilter), queue);
        const to = queueTargetByStep(cards, task, direction, { tasks: tasks.data ?? [], queue });
        return to && (() => moveInQueue([task], to));
      }
      const placement = placementByStep(stepScope(task, column), task, direction);
      return placement ? () => placing.mutate({ task, placement }) : undefined;
    };
    return { onUp: stepper("up"), onDown: stepper("down") };
  };

  /** What Move to top does: the card first among the cards it moves among, as a drop would put it. */
  const moveToTopOf = (task: TaskSummary, column: Column): (() => void) | undefined => {
    const cards = stepScope(task, column);
    const placement = placementAmong(cards, task, cards[0]?.id);
    return placement ? () => placing.mutate({ task, placement }) : undefined;
  };

  const cardOf = (task: TaskSummary): ReactNode => {
    const peopleWorking = peopleWorkingOn(task.id);
    const queued = queuedResumeOf(task, queue);
    const column = COLUMNS.find((each) => each.holds(task, queue));
    const inQueuedColumn = column !== undefined && isQueued(column);
    // A card that hasn't started moves within its column, as by a drag; a phone moves it with
    // buttons. Grouped, Queued shows only part of the queue in each cell, so its cards don't move.
    const placeable = column && NOT_STARTED.includes(task.state) && !queued;
    const movable = placeable || (inQueuedColumn && !grouping.grouped);
    const reorderable = phone && movable;
    return (
      <BoardCard
        key={task.id}
        task={task}
        projects={projects.data}
        planner={planner}
        waiting={waitingOnYou(task)}
        queued={queued}
        queuedBehind={tasksAmong(queued?.behind ?? [], tasks.data ?? [])}
        blockers={blockingTasksOf(task, tasks.data ?? [])}
        peopleWorking={peopleWorking}
        stageName={currentStageOf(task.id)?.name}
        inQueuedColumn={inQueuedColumn}
        draggable={movable === true}
        dragging={(draggedInQueue ?? [dragged]).some((moving) => moving?.id === task.id)}
        dropBefore={target !== undefined && "before" in target && target.before === task.id}
        dropAfter={target !== undefined && "after" in target && target.after === task.id}
        onDragStart={() => {
          endDrag();
          if (inQueuedColumn) setDraggedInQueue([task]);
          else setDragged(task);
        }}
        onDragEnd={endDrag}
        moveToTop={placeable ? () => moveToTopOf(task, column) : undefined}
        reorderItem={
          reorderable
            ? {
                label: `Reorder ${column.label}`,
                onSelect: () => setReordering({ column: column.key, at: chosen }),
              }
            : undefined
        }
        reorder={reorderable && reordering === column.key ? reorderOf(task, column) : undefined}
      />
    );
  };

  /**
   * A column's cards, where a dragged card is dropped; `targetOf` says where it would land under the
   * pointer, undefined to mark nothing.
   */
  const cardsArea = ({
    children,
    isEmpty,
    targetOf,
    onDrop,
    emptyNote,
  }: {
    readonly children: ReactNode;
    readonly isEmpty: boolean;
    readonly targetOf: (event: DragEvent) => DropTarget | undefined;
    readonly onDrop: (event: DragEvent) => void;
    readonly emptyNote: boolean;
  }): ReactNode => (
    <div
      className="board-cards"
      onDragOver={(event) => {
        if (!dragging) return;
        event.preventDefault();
        setTarget(targetOf(event));
      }}
      onDrop={onDrop}
    >
      {children}
      {emptyNote && isEmpty && <div className="board-empty">Nothing here</div>}
    </div>
  );

  /** A column's items: a loose card as it is, a block as its head and its cards. */
  const itemsOf = (column: Column, items: readonly ColumnItem[]): ReactNode =>
    items.map((item) => {
      if (item.kind === "loose") return cardOf(item.card);
      const initiative = blockInitiatives?.find(({ id }) => id === item.initiativeId);
      if (!initiative) return item.cards.map(cardOf);
      return (
        <InitiativeBlock
          key={item.key}
          initiative={initiative}
          column={column}
          cards={item.cards}
          continued={item.continued}
          outlined={outlined === item.initiativeId}
          landing={
            dragged !== undefined &&
            blockOf(dragged) === item.initiativeId &&
            column.holds(dragged, queue)
          }
          onOutline={(initiativeId) => {
            if (!dragging) setOutlined(initiativeId);
          }}
          renderCard={cardOf}
          showAll={isQueued(column) || reordering === column.key}
          drag={
            isQueued(column) && !phone
              ? {
                  onStart: () => {
                    // The head leaves the pointer as its block moves, so nothing would clear it.
                    setOutlined(undefined);
                    endDrag();
                    setDraggedInQueue(item.cards);
                  },
                  onEnd: endDrag,
                }
              : undefined
          }
        />
      );
    });

  /** While a card is dragged, its column steps back around its block, or its blocks around it. */
  const draggingIn = (column: Column): "block" | "loose" | undefined => {
    if (!dragged || !blockInitiatives || !column.holds(dragged, queue)) return undefined;
    return blockOf(dragged) === NO_INITIATIVE ? "loose" : "block";
  };

  const canLandIn = (group: BoardGroup, column: Column): boolean =>
    dragged !== undefined && groupKeyOf(dragged) === group.key && column.holds(dragged, queue);

  const phoneColumns: PhoneColumns | undefined = phone
    ? {
        chosen,
        onChoose: choose,
        scrollerRef: setScroller,
        bar: reordering !== undefined && (
          <ReorderBar inQueue={reordering === "queued"} onDone={endReorder} />
        ),
      }
    : undefined;

  return (
    <>
      <FilterBar
        filters={filters}
        initiatives={
          initiatives.data?.filter(
            ({ id, projectIds }) => projectFilter.shows(projectIds) || id === filters.initiative,
          ) ?? []
        }
        onChange={changeFilters}
        grouped={grouping.grouped}
        onGroupedChange={grouping.change}
        folding={
          foldable && {
            allFolded: foldable.every((group) => !folds.isOpen(group)),
            onFoldAll: (open) => folds.setAll(foldable, open),
          }
        }
        onImportIssues={issueImport && (() => setImportingIssues(true))}
        countMatching={(sheetFilters) =>
          onBoard.filter(showsUnder(sheetFilters)).filter(inProjectFilter).length
        }
      />
      {importingIssues && issueImport && (
        <ImportIssuesDialog
          projects={issueImport.projects}
          projectId={issueImport.projectId}
          onClose={() => setImportingIssues(false)}
        />
      )}
      <InOtherProjectsNote
        count={matching.filter((task) => !inProjectFilter(task)).length}
        one="Task"
        many="Tasks"
      />
      {tasks.error && <Alert tone="danger" title={tasks.error.message} />}
      {initiatives.error && grouping.grouped && (
        <Alert tone="danger" title={initiatives.error.message} />
      )}
      {!grouping.grouped ? (
        <BoardColumns
          phone={phoneColumns}
          planner={planner}
          cardsOf={(column) => cardsIn(column, matching.filter(inProjectFilter), queue)}
          draggingIn={draggingIn}
          cardsArea={(column, cards) => {
            if (isQueued(column)) {
              return cardsArea({
                children: itemsOf(column, queuedBlocks(cards, blockOf)),
                isEmpty: cards.length === 0,
                targetOf: (event) =>
                  draggedInQueue && queueTargetAt(cards, draggedInQueue, queuePointerAt(event)),
                onDrop: (event) => dropInQueue(column, cards, event),
                emptyNote: true,
              });
            }
            const items = columnBlocks(cards, blockOf);
            return cardsArea({
              children: itemsOf(column, items),
              isEmpty: cards.length === 0,
              targetOf: (event) => blockTarget(column, items, event),
              onDrop: (event) => dropInBlock(column, items, event),
              emptyNote: true,
            });
          }}
        />
      ) : (
        groups && (
          <GroupedBoard
            grouping={groups}
            tasks={everyTask.data ?? tasks.data ?? []}
            queue={queue}
            projects={projects.data}
            shaper={shaper}
            planner={planner ?? "whoever holds Plans"}
            folds={folds}
            canLandIn={canLandIn}
            phone={phoneColumns}
            cardsArea={(group, column, cards) =>
              cardsArea({
                children: cards.map(cardOf),
                isEmpty: cards.length === 0,
                targetOf: (event) =>
                  dragged && canLandIn(group, column)
                    ? dropTargetAmong(
                        cards,
                        dragged,
                        event,
                        undefined,
                        `${group.key}:${column.key}`,
                      )
                    : undefined,
                onDrop: (event) => dropInGroup(column, cards, group, event),
                emptyNote: false,
              })
            }
          />
        )
      )}
      <p className="board-note">
        <Icon name={phone ? "arrow-up-down" : "grip-vertical"} size={13} />
        {phone
          ? phoneNote(grouping.grouped)
          : boardNote(grouping.grouped, blockInitiatives !== undefined)}
      </p>
    </>
  );
}

/**
 * The six columns in a row, each with its head and its cards; on a phone, side by side and snapping
 * one at a time, the chips in place of their sticky row of heads.
 */
function BoardColumns({
  phone,
  planner,
  cardsOf,
  draggingIn,
  cardsArea,
}: {
  /** Set on a phone: one column at a time, shown by chips. */
  readonly phone: PhoneColumns | undefined;
  readonly planner: string | undefined;
  readonly cardsOf: (column: Column) => readonly TaskSummary[];
  /** Whether a card of a block, or a loose card, is dragged in the column. */
  readonly draggingIn: (column: Column) => "block" | "loose" | undefined;
  readonly cardsArea: (column: Column, cards: readonly TaskSummary[]) => ReactNode;
}): ReactNode {
  const cardsByColumn = COLUMNS.map((column) => cardsOf(column));
  return (
    <>
      {phone && (
        <ColumnChips
          columns={COLUMNS.map((column, index) => ({
            key: column.key,
            label: column.label,
            count: cardsByColumn[index]?.length ?? 0,
          }))}
          chosen={phone.chosen}
          onChoose={phone.onChoose}
        >
          {phone.bar}
        </ColumnChips>
      )}
      <div className="board" ref={phone?.scrollerRef}>
        {COLUMNS.map((column, index) => {
          const cards = cardsByColumn[index] ?? [];
          const dragging = draggingIn(column);
          return (
            <section
              key={column.key}
              className={dragging ? `board-column dragging-${dragging}` : "board-column"}
              aria-label={column.label}
            >
              <h3>
                {column.label} <span className="board-count">{cards.length}</span>
              </h3>
              <div className="board-hint">{column.hint(planner ?? "whoever holds Plans")}</div>
              {cardsArea(column, cards)}
            </section>
          );
        })}
      </div>
    </>
  );
}

/** Moves the card where it was dropped at once, and lets the service settle its priority. */
function usePlacing() {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const listKey = taskQueries.list().queryKey;
  return useMutation({
    mutationFn: ({ task, placement }: { task: TaskSummary; placement: TaskPlacement }) =>
      placeTask(task.id, placement),
    onMutate: async ({ task, placement }) => {
      await queryClient.cancelQueries({ queryKey: listKey });
      const before = queryClient.getQueryData(listKey);
      queryClient.setQueryData(listKey, (list) => list && moved(list, task, placement));
      return { before };
    },
    onSuccess: (placed, { task }) => {
      if (placed.priority !== task.priority) {
        showToast(
          `${placed.title} is now ${PRIORITY_NAMES[placed.priority].toLowerCase()} priority.`,
        );
      }
    },
    onError: (error, _variables, context) => {
      queryClient.setQueryData(listKey, context?.before);
      showToast(error.message);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: listKey }),
  });
}

/** The list with `task` taken out and put back just before `below`, or just after `above`. */
function moved(
  list: readonly TaskSummary[],
  task: TaskSummary,
  { above, below }: TaskPlacement,
): TaskSummary[] {
  const others = list.filter(({ id }) => id !== task.id);
  const at =
    below !== null
      ? others.findIndex(({ id }) => id === below)
      : others.findIndex(({ id }) => id === above) + 1;
  return [...others.slice(0, at), task, ...others.slice(at)];
}

/** The Tasks of `ids` that are in `tasks`, in the order of `ids`. */
function tasksAmong(ids: readonly string[], tasks: readonly TaskSummary[]): TaskSummary[] {
  return ids.flatMap((id) => tasks.filter((task) => task.id === id));
}

/** The id of the card the pointer is over, if any. */
function cardUnder(event: DragEvent): string | undefined {
  const card = (event.target as Element).closest<HTMLElement>("[data-task-id]");
  return card?.dataset["taskId"];
}

/**
 * Where the dragged `task` lands among `cards` with the pointer at `event`: after the card it is
 * dragged down onto, else before the card under the pointer (`over` is the block the pointer is in
 * for `landingBefore`, none in a group), else at the end of the list `listKey`.
 */
function dropTargetAmong(
  cards: readonly TaskSummary[],
  task: TaskSummary,
  event: DragEvent,
  over: string | undefined,
  listKey: string,
): DropTarget {
  const hovered = cardUnder(event);
  if (hovered !== undefined && landsAfter(cards, task, hovered)) return { after: hovered };
  const before = over === undefined ? hovered : landingBefore(cards, task, event, over);
  return before === undefined ? { endOf: listKey } : { before };
}

/** The card the pointer is over in the column, else the first one below it. */
function queuePointerAt(event: DragEvent): QueuePointer {
  const cards = event.currentTarget.querySelectorAll<HTMLElement>("[data-task-id]");
  return { over: cardUnder(event), below: firstBelow(cards, event) };
}

/** The first of the shown cards, in their order, whose top is under the pointer. */
function firstBelow(cards: Iterable<HTMLElement>, event: DragEvent): string | undefined {
  return [...cards].find((card) => card.getBoundingClientRect().top > event.clientY)?.dataset[
    "taskId"
  ];
}

/** The Initiative whose block the pointer is over, or `NO_INITIATIVE` among the loose cards. */
function blockUnder(event: DragEvent): string {
  const block = (event.target as Element).closest<HTMLElement>("[data-initiative-block]");
  return block?.dataset["initiativeBlock"] ?? NO_INITIATIVE;
}

/**
 * The card a drop lands before in the block `over`: the card under the pointer, or the first of the
 * block's cards below it, as a block's head and the gaps between its cards and between blocks hold
 * no card. The loose cards are the column's own, its `.board-cards`' children.
 */
function landingBefore(
  cards: readonly TaskSummary[],
  task: TaskSummary,
  event: DragEvent,
  over: string,
): string | undefined {
  const under = cardUnder(event);
  if (under !== undefined) return landingBeforeHovered(cards, task, under);
  const shown = event.currentTarget.querySelectorAll<HTMLElement>(
    over === NO_INITIATIVE
      ? ":scope > [data-task-id]"
      : `[data-initiative-block="${CSS.escape(over)}"] [data-task-id]`,
  );
  return firstBelow(shown, event);
}

function boardNote(grouped: boolean, withBlocks: boolean): string {
  if (grouped) {
    return "Drag a card that has not started to reorder it within its column, inside its own group; dropping it among another priority takes that priority. Queued cards keep their place in the queue: turn Group by Initiative off to move them.";
  }
  if (withBlocks) {
    return "Drag a card that has not started to reorder it within its column, inside its Initiative's block; dropping it among another priority takes that priority. A queued card, or a whole block by its head, drags anywhere in the queue.";
  }
  return "Drag a card that has not started to reorder it within its column; dropping it among another priority takes that priority. A queued card drags anywhere in the queue.";
}

function phoneNote(grouped: boolean): string {
  const note =
    "A Task changes state through the actions in its card's More, never by moving columns. Reorder, in the same More, moves a card up or down within its column.";
  return grouped
    ? `${note} Queued cards keep their place in the queue: turn Group by Initiative off to move them.`
    : note;
}
