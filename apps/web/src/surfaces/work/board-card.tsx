import type {
  Project,
  QueuedTask,
  TaskState,
  UsageEstimate,
  TaskSummary,
} from "@the-office/contracts";
import { Badge, Icon, IconButton, PlainMark, Popover, usePhone } from "@the-office/ui";
import { Link } from "@tanstack/react-router";
import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { counted } from "../../shell/pipelines/pipeline-words.ts";
import { ProjectMark } from "../../shell/project-mark.tsx";
import { parkedWords, usageReasonsOf } from "../../shell/work/queue-reasons.ts";
import { KindMark, PriorityIcon } from "../../shell/work/task-state-badge.tsx";
import { useUsageEstimate } from "../../shell/work/usage-estimate-line.tsx";
import { usageEstimateWords } from "../../shell/work/usage-estimate-words.ts";
import { TASK_STATE_TONES, taskStateWords } from "../../shell/work/work-words.ts";
import { useEngineName } from "../../shell/use-engine-name.ts";
import { autoModeWords } from "./auto-mode-words.ts";
import { cardMarks, type CardMark } from "./card-marks.ts";
import { PlanOnCardButton, planningNoteWords } from "./planning-actions.tsx";
import { QueuedCardMark } from "./queue-parts.tsx";
import { RoutineCardMark } from "./routine-mark.tsx";
import { TaskMenu } from "./task-menu.tsx";
import { WorkingMark, type PersonWorking } from "./working-mark.tsx";

/** Only the states that need the user's eye colour the edge; the rest keep the normal border. */
const EDGES: Partial<Record<TaskState, string>> = {
  "waiting-on-you": "edge-decision",
  paused: "edge-paused",
  parked: "edge-parked",
  dropped: "edge-failed",
};

export interface BoardCardProps {
  readonly task: TaskSummary;
  readonly projects: readonly Project[] | undefined;
  /** The Planner's name; undefined while nobody is the Planner. */
  readonly planner: string | undefined;
  /** In Planning or Paused with a Decision open. */
  readonly waiting: boolean;
  /** Its entry in the queue for Start; undefined while it isn't queued. */
  readonly queued: QueuedTask | undefined;
  /** In the Queued column, whose cards show their place. */
  readonly inQueuedColumn?: boolean;
  /** The Tasks it is queued behind for an Overlap. */
  readonly queuedBehind: readonly TaskSummary[];
  /** The Tasks still holding it back. */
  readonly blockers: readonly TaskSummary[];
  /** The names of the people working on it now. */
  readonly peopleWorking: readonly PersonWorking[];
  /** The current Stage's name on a started Task; undefined before its first Stage run. */
  readonly stageName: string | undefined;
  readonly draggable: boolean;
  readonly dragging: boolean;
  readonly dropBefore: boolean;
  /** A card dragged down onto it lands after it. */
  readonly dropAfter: boolean;
  readonly onDragStart: () => void;
  readonly onDragEnd: () => void;
  /** What the More menu's Move to top does; undefined where the card is already first. */
  readonly moveToTop?: () => (() => void) | undefined;
  /** On a phone, a movable card's way into Reorder, in its More: the item's label and its action. */
  readonly reorderItem?: { readonly label: string; readonly onSelect: () => void };
  /**
   * While its column is being reordered: the steps the card's two buttons take, each undefined
   * where the card is at that end. Left out, the card isn't in Reorder.
   */
  readonly reorder?: { readonly onUp?: () => void; readonly onDown?: () => void };
}

/**
 * A Task on the board (docs/design/task-card-icons.html, Foot row): its title, and under it a row of
 * marks, each an icon whose words show on hover, or, for the blockers and the queue, on a press in a
 * popover with their links. The whole card is the title's link: a press on a mark that only stands
 * for words opens the Task too, and a press on one that is a button never starts a drag.
 */
export function BoardCard({
  task,
  projects,
  planner,
  waiting,
  queued,
  queuedBehind,
  blockers,
  peopleWorking,
  stageName,
  inQueuedColumn = false,
  draggable,
  dragging,
  dropBefore,
  dropAfter,
  onDragStart,
  onDragEnd,
  moveToTop,
  reorderItem,
  reorder,
}: BoardCardProps): ReactNode {
  const phone = usePhone();
  const project = projects?.find(({ id }) => id === task.projectId);
  const queuedHere = inQueuedColumn ? queued : undefined;
  // Only Ready Tasks, queued ones too, have one.
  const usageEstimate = useUsageEstimate(task.id);
  const titleLink = useRef<HTMLAnchorElement>(null);
  const markPressed = useMarkPressed();
  const marks = cardMarks({
    state: task.state,
    waiting,
    blockers: blockers.length,
    queued: queued !== undefined,
    autoMode: { on: task.autoMode, from: task.autoModeFrom },
    hasUsageEstimate: usageEstimate !== undefined,
    someoneWorking: peopleWorking.length > 0,
    atStage: stageName !== undefined,
    hasPlanner: planner !== undefined,
  });
  const classes = [
    "board-card",
    waiting ? "edge-decision" : EDGES[task.state],
    // Dashed whatever the edge's colour: a parked Task waiting on a Decision keeps both.
    task.state === "parked" && "edge-dashed",
    queuedHere?.heldByOtherWork && "held-by-other-work",
    dragging && "dragging",
    dropBefore && "drop-before",
    dropAfter && "drop-after",
  ].filter(Boolean);

  /** A mark that only stands for words opens the Task, as the rest of the card does. */
  const openFromPlainMark = (event: MouseEvent<HTMLDivElement>): void => {
    const { target, currentTarget } = event;
    // A popover's press reaches here through React's tree, though it lies outside the card.
    if (!(target instanceof Element) || !currentTarget.contains(target)) return;
    if (target.closest(".plain-mark, .board-card-working")) titleLink.current?.click();
  };

  const markOf = (mark: CardMark): ReactNode => {
    switch (mark.kind) {
      case "waiting-on-you":
        return <StateMark key={mark.kind} words="Waiting on you" icon="hand" tone="warning" />;
      case "paused":
        return (
          <StateMark
            key={mark.kind}
            words={taskStateWords("paused", task)}
            icon="pause"
            tone="warning"
          />
        );
      case "parked":
        return (
          <StateMark
            key={mark.kind}
            words={parkedWords(queued ? usageReasonsOf(queued) : [])}
            icon="square-parking"
          />
        );
      case "dropped":
        return <StateMark key={mark.kind} words={taskStateWords("dropped")} icon="circle-x" />;
      case "blocked":
        return <BlockedMark key={mark.kind} blockers={blockers} projects={projects} />;
      case "queued":
        return (
          queued && (
            <QueuedCardMark
              key={mark.kind}
              task={task}
              queued={queued}
              behind={queuedBehind}
              blockers={blockers.length}
            />
          )
        );
      case "planning":
        return <StateMark key={mark.kind} words={planningNoteWords(task, planner)} icon="map" />;
      case "auto-mode":
        return <StateMark key={mark.kind} words={autoModeWords.cardMark(mark.from)} icon="zap" />;
      case "usage-estimate":
        return usageEstimate && <UsageEstimateMark key={mark.kind} estimate={usageEstimate} />;
      case "working":
        return (
          <span key={mark.kind} className="board-card-working">
            <WorkingMark people={peopleWorking} stageName={stageName} />
          </span>
        );
      case "plan":
        return (
          <span key={mark.kind} className="board-card-plan">
            <PlanOnCardButton task={task} />
          </span>
        );
    }
  };

  return (
    <article
      className={classes.join(" ")}
      aria-label={task.title}
      data-task-id={task.id}
      draggable={draggable && !phone && !markPressed.now}
      onDragStart={(event) => {
        // A drag inside a popover reaches here through React's tree, though it lies outside the card.
        if (!event.currentTarget.contains(event.target as Node)) return;
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", task.id);
        onDragStart();
      }}
      onDragEnd={onDragEnd}
    >
      <div className="board-card-head" onClick={openFromPlainMark}>
        {queuedHere && (
          <PlainMark words={`Place ${queuedHere.place}`} className="board-card-place">
            {queuedHere.place}
          </PlainMark>
        )}
        {/* Most Tasks are Normal, so a card marks only High and Low. */}
        {task.priority !== "normal" && <PriorityIcon priority={task.priority} />}
        <Link
          ref={titleLink}
          to="/tasks/$taskId"
          params={{ taskId: task.id }}
          className="board-card-title"
          draggable={false}
          aria-disabled={reorder ? true : undefined}
          tabIndex={reorder ? -1 : undefined}
          onClick={reorder ? (event) => event.preventDefault() : undefined}
        >
          {task.title}
        </Link>
        {reorder ? (
          <ReorderButtons title={task.title} {...reorder} />
        ) : (
          <TaskMenu
            task={task}
            moveToTop={moveToTop}
            onReorder={reorderItem?.onSelect}
            reorderLabel={reorderItem?.label}
          />
        )}
      </div>
      <div
        className="board-card-marks"
        onPointerDown={markPressed.start}
        onClick={openFromPlainMark}
      >
        {project ? (
          <PlainMark words={project.name} className="board-card-project">
            <ProjectMark project={project} namedOnHover={false} />
          </PlainMark>
        ) : (
          <span className="board-card-project">{task.projectId}</span>
        )}
        {/* What the Task is, on every card, a Done one's too. */}
        <KindMark kind={task.kind} />
        {task.routineRun && <RoutineCardMark run={task.routineRun} />}
        {marks.map(markOf)}
      </div>
    </article>
  );
}

/** Move up and Move down, 44px each, disabled where the card can't go that way. */
function ReorderButtons({
  title,
  onUp,
  onDown,
}: {
  readonly title: string;
  readonly onUp?: () => void;
  readonly onDown?: () => void;
}): ReactNode {
  return (
    <span className="board-card-reorder">
      <IconButton
        icon={<Icon name="arrow-up" size={16} />}
        label={`Move up ${title}`}
        disabled={!onUp}
        onClick={onUp}
      />
      <IconButton
        icon={<Icon name="arrow-down" size={16} />}
        label={`Move down ${title}`}
        disabled={!onDown}
        onClick={onDown}
      />
    </span>
  );
}

/** A state that needs the user, or a quiet one, as its icon with its words on hover. */
function StateMark({
  words,
  icon,
  tone,
}: {
  readonly words: string;
  readonly icon: string;
  readonly tone?: "warning";
}): ReactNode {
  return (
    <PlainMark words={words} className={tone ? `card-mark card-mark-${tone}` : "card-mark"}>
      <Icon name={icon} size={13} />
    </PlainMark>
  );
}

/** The gauge, with the Usage estimate's words on hover (spec §2.1, "Usage estimates"). */
function UsageEstimateMark({ estimate }: { readonly estimate: UsageEstimate }): ReactNode {
  const engineName = useEngineName();
  return (
    <PlainMark words={usageEstimateWords(estimate, engineName)} className="card-mark">
      <Icon name="gauge" size={13} />
    </PlainMark>
  );
}

/** The lock with how many Tasks block it; a press lists them, each a link with its Project and state. */
function BlockedMark({
  blockers,
  projects,
}: {
  readonly blockers: readonly TaskSummary[];
  readonly projects: readonly Project[] | undefined;
}): ReactNode {
  const words = `Blocked by ${counted(blockers.length, "Task", "Tasks")}`;
  return (
    <Popover
      label={words}
      tooltip={`${words}: press for them`}
      triggerClassName="card-mark card-mark-pressable"
      trigger={
        <>
          <Icon name="lock" size={13} />
          {blockers.length}
        </>
      }
    >
      <p className="popover-head">
        <Icon name="lock" size={13} />
        {words}
      </p>
      <p className="popover-sub">
        {blockers.length === 1 ? "It must be Done first." : "Each must be Done first."}
      </p>
      <ul className="blockers-list">
        {blockers.map((blocker) => {
          const project = projects?.find(({ id }) => id === blocker.projectId);
          return (
            <li key={blocker.id}>
              {project ? <ProjectMark project={project} /> : <span />}
              <Link to="/tasks/$taskId" params={{ taskId: blocker.id }} draggable={false}>
                {blocker.title}
              </Link>
              <Badge tone={TASK_STATE_TONES[blocker.state]} size="sm" dot>
                {taskStateWords(blocker.state, blocker)}
              </Badge>
            </li>
          );
        })}
      </ul>
    </Popover>
  );
}

/**
 * Whether a mark that is a button, such as the lock, is being pressed: the card doesn't drag
 * meanwhile, so a press on it never starts a drag. A card still drags by a mark that only stands for
 * words, as by the rest of it.
 */
function useMarkPressed(): {
  readonly now: boolean;
  readonly start: (event: PointerEvent<HTMLElement>) => void;
} {
  const [now, setNow] = useState(false);
  useEffect(() => {
    if (!now) return;
    const end = (): void => setNow(false);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    return () => {
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
  }, [now]);
  const start = ({ target, currentTarget }: PointerEvent<HTMLElement>): void => {
    if (target instanceof Element && currentTarget.contains(target) && target.closest("button")) {
      setNow(true);
    }
  };
  return { now, start };
}
