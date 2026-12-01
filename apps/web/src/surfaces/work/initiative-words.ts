import type { Initiative, InitiativeState, Task, TaskSummary } from "@the-office/contracts";
import type { BadgeProps } from "@the-office/ui";
import { blockersOf, blockingTasksOf } from "../../shell/work/initiative-progress.ts";
import { NOT_STARTED } from "../../shell/work/work-words.ts";
import { firstLine, withoutMarkdownMarks } from "./stage-words.ts";

export const INITIATIVE_STATE_TONES: Readonly<
  Record<InitiativeState, NonNullable<BadgeProps["tone"]>>
> = {
  shaping: "warning",
  active: "info",
  done: "success",
  dropped: "danger",
};

/** The state as its badge says it; shaping names whoever shapes Initiatives, while someone does. */
export function initiativeStateName(
  state: InitiativeState,
  shaperName: string | undefined,
): string {
  switch (state) {
    case "shaping":
      return shaperName === undefined ? "Shaping" : `Shaping with ${shaperName}`;
    case "active":
      return "Active";
    case "done":
      return "Done";
    case "dropped":
      return "Dropped";
  }
}

/** The Initiative's Tasks, in the board's order. */
export function tasksOfInitiative(
  initiative: Initiative,
  tasks: readonly TaskSummary[],
): TaskSummary[] {
  return tasks.filter(({ initiativeId }) => initiativeId === initiative.id);
}

/** The Initiative's Pipeline in the Project, a Pipeline's id; null for None. */
export function initiativePipelineIn(
  initiative: Pick<Initiative, "pipelines">,
  projectId: string,
): string | null {
  return initiative.pipelines.find((entry) => entry.projectId === projectId)?.pipelineId ?? null;
}

/**
 * Whether the Task is an Initiative's Publishing Task (spec 2.1): The Office adds one per Project
 * once the other Tasks have ended, and it publishes the Initiative's branch into the base branch.
 */
export function isPublishingTask({ madeFor }: Pick<TaskSummary, "madeFor">): boolean {
  return madeFor === "publishing";
}

/** The Initiative's Tasks but its Publishing Tasks, which the Pipeline block lists apart. */
export function ordinaryTasksOf(
  initiative: Initiative,
  tasks: readonly TaskSummary[],
): TaskSummary[] {
  return tasksOfInitiative(initiative, tasks).filter((task) => !isPublishingTask(task));
}

/** The Initiative's Publishing Tasks, in the order they were added. */
export function publishingTasksOf(
  initiative: Initiative,
  tasks: readonly TaskSummary[],
): TaskSummary[] {
  return tasksOfInitiative(initiative, tasks).filter(isPublishingTask);
}

const STARTED: readonly Task["state"][] = ["in-progress", "waiting-on-you", "paused", "parked"];

/**
 * Why a started Publishing Task waits before its next Stage: a Task added to its Initiative or
 * moved into its Project that isn't Done or Dropped yet. Undefined when nothing holds it back.
 */
export function publishingWaitWords(
  task: TaskSummary,
  tasks: readonly TaskSummary[],
): string | undefined {
  if (!isPublishingTask(task) || !STARTED.includes(task.state)) return undefined;
  const blockers = blockingTasksOf(task, tasks);
  if (blockers.length === 0) return undefined;
  const titles = blockers.map(({ title }) => `“${title}”`).join(", ");
  return `Waits for ${titles} before its next Stage.`;
}

/** What an Initiative's Drop takes with it (spec 2.1): every Task not yet Done or Dropped. */
export interface DroppedWithIt {
  readonly open: number;
  /** Those of them started, whose running Stage stops. */
  readonly started: number;
}

export function droppedWithIt(initiativeTasks: readonly TaskSummary[]): DroppedWithIt {
  const open = initiativeTasks.filter(({ state }) => state !== "done" && state !== "dropped");
  const started = open.filter(({ state }) => !NOT_STARTED.includes(state));
  return { open: open.length, started: started.length };
}

/** The Drop dialog's line on the Tasks it drops. */
export function dropTasksWords({ open, started }: DroppedWithIt): string {
  if (open === 0) return "Its Tasks are all Done or Dropped already, so it drops none.";
  const tasks = open === 1 ? "its 1 Task" : `its ${open} Tasks`;
  return `It drops ${tasks} not yet Done or Dropped, ${startedWords(open, started)}.`;
}

function startedWords(open: number, started: number): string {
  if (open === 1) return started === 1 ? "which has started: its Stage stops" : "not started yet";
  if (started === 0) return "none of them started";
  return `${started} of them started: ${started === 1 ? "its Stage stops" : "their Stages stop"}`;
}

/** What Drop did. */
export function droppedWords({ open }: Pick<DroppedWithIt, "open">): string {
  if (open === 0) return "Initiative dropped.";
  return `Initiative dropped, with its ${open === 1 ? "1 open Task" : `${open} open Tasks`}.`;
}

/** The Outcome block's folded line. */
export function outcomeSummary(outcome: string): string {
  return outcome === "" ? "Not written yet" : withoutMarkdownMarks(firstLine(outcome));
}

/** The Attachments block's folded line. */
export function attachmentsSummary(count: number): string {
  if (count === 0) return "None";
  return `${count} ${count === 1 ? "Attachment" : "Attachments"}`;
}

/** The states the Tasks fold's line counts, in its order, each only when a Task is in it. */
const TASKS_FOLD_STATES: readonly (readonly [Task["state"], string])[] = [
  ["done", "done"],
  ["in-progress", "in progress"],
  ["waiting-on-you", "waiting on you"],
  ["dropped", "dropped"],
];

/**
 * The Tasks fold's line: how many of the Initiative's own Tasks across how many Projects, then
 * what moves ("2 done · 1 in progress"), or that it is in Shaping until confirmed. `initiativeTasks`
 * leave out its Publishing Tasks, which the Pipelines card shows, and blockers from outside it.
 */
export function tasksFoldSummary(
  initiative: Pick<Initiative, "state">,
  initiativeTasks: readonly Pick<TaskSummary, "state" | "projectId">[],
): string {
  if (initiativeTasks.length === 0) return "None yet";
  const projectCount = new Set(initiativeTasks.map(({ projectId }) => projectId)).size;
  const across = `${initiativeTasks.length} across ${projectCount} ${projectCount === 1 ? "Project" : "Projects"}`;
  if (initiative.state === "shaping") return `${across} · in Shaping until you confirm`;
  const counts = TASKS_FOLD_STATES.flatMap(([state, words]) => {
    const count = initiativeTasks.filter((task) => task.state === state).length;
    return count === 0 ? [] : [`${count} ${words}`];
  });
  return [across, ...counts].join(" · ");
}

/** A kind of line the Task graph draws, as its legend samples it. */
export type GraphLineKind = "must-be-done-first" | "blocker-done" | "from-outside";

/**
 * The kinds of line the graph holds, in the legend's order: "must be Done first" always, then a
 * Done blocker's green line and an outside blocker's dashed one when an edge is drawn so.
 */
export function graphLineKinds(graph: TaskGraph): GraphLineKind[] {
  const outsideIds = new Set(
    graph.columns.flat().flatMap(({ task, outside }) => (outside ? [task.id] : [])),
  );
  return [
    "must-be-done-first",
    ...(graph.edges.some(({ blockerDone }) => blockerDone) ? (["blocker-done"] as const) : []),
    ...(graph.edges.some(({ from }) => outsideIds.has(from)) ? (["from-outside"] as const) : []),
  ];
}

/** A Task in the graph; a blocker from outside the Initiative is drawn too, marked. */
export interface GraphNode {
  readonly task: TaskSummary;
  readonly outside: boolean;
}

/** "Must be Done first": an arrow from the blocker to the Task waiting for it. */
export interface GraphEdge {
  readonly from: string;
  readonly to: string;
  readonly blockerDone: boolean;
}

export interface TaskGraph {
  /** A column per dependency depth: a Task stands right of every Task it waits for. */
  readonly columns: readonly (readonly GraphNode[])[];
  readonly edges: readonly GraphEdge[];
}

/**
 * The Initiative's Tasks and the blockers they wait for from outside it, laid out by depth over
 * the edges among them only, so an outside blocker's own blockers add no empty columns.
 */
export function taskGraph(
  initiativeTasks: readonly TaskSummary[],
  tasks: readonly TaskSummary[],
): TaskGraph {
  const inside = new Set(initiativeTasks.map(({ id }) => id));
  const outsideBlockers = uniqueById(
    initiativeTasks.flatMap((task) => blockersOf(task, tasks)).filter(({ id }) => !inside.has(id)),
  );
  const nodes: GraphNode[] = [
    ...outsideBlockers.map((task) => ({ task, outside: true })),
    ...initiativeTasks.map((task) => ({ task, outside: false })),
  ];
  const byId = new Map(nodes.map((node) => [node.task.id, node]));
  const edges = initiativeTasks.flatMap((task) =>
    task.blockedBy.flatMap((blockerId) => {
      const blocker = byId.get(blockerId)?.task;
      return blocker
        ? [{ from: blocker.id, to: task.id, blockerDone: blocker.state === "done" }]
        : [];
    }),
  );
  const depths = depthsOf(nodes, edges);
  const columns: GraphNode[][] = [];
  for (const node of nodes) {
    const depth = depths.get(node.task.id) ?? 0;
    (columns[depth] ??= []).push(node);
  }
  return {
    columns: columns.map((column) =>
      column.toSorted((first, second) => first.task.projectId.localeCompare(second.task.projectId)),
    ),
    edges,
  };
}

/** A Task of the Initiative's list, with the Tasks it waits for, those outside the Initiative marked. */
export interface TaskListRow {
  readonly task: TaskSummary;
  readonly waitsFor: readonly { readonly task: TaskSummary; readonly outside: boolean }[];
}

/**
 * The Initiative's Tasks in the order they can start, for a phone: the graph's columns one after
 * the other, so every Task comes after every Task it waits for, and within a column in the graph's
 * own order. A blocker outside the Initiative is named in the row of the Task waiting for it and
 * has no row of its own.
 */
export function taskList(
  initiativeTasks: readonly TaskSummary[],
  tasks: readonly TaskSummary[],
): TaskListRow[] {
  const inside = new Set(initiativeTasks.map(({ id }) => id));
  return taskGraph(initiativeTasks, tasks)
    .columns.flat()
    .filter(({ outside }) => !outside)
    .map(({ task }) => ({
      task,
      waitsFor: blockersOf(task, tasks).map((blocker) => ({
        task: blocker,
        outside: !inside.has(blocker.id),
      })),
    }));
}

/**
 * What a row waits for: "Waits for nothing", or "Waits for “A”, “B”" with a Done blocker marked
 * "(Done)" and one outside the Initiative "(Initiative X)", or "(outside this Initiative)" when its
 * Initiative isn't known.
 */
export function waitsForWords(
  { waitsFor }: TaskListRow,
  initiatives: readonly Pick<Initiative, "id" | "name">[] | undefined,
): string {
  if (waitsFor.length === 0) return "Waits for nothing";
  const named = waitsFor.map(({ task, outside }) => {
    const mark = outside ? outsideWords(task, initiatives) : undefined;
    return `“${task.title}”${task.state === "done" ? " (Done)" : ""}${mark ? ` (${mark})` : ""}`;
  });
  return `Waits for ${named.join(", ")}`;
}

/** Where a Task outside the Initiative stands: its Initiative's name, or that it is outside this one. */
export function outsideWords(
  task: Pick<TaskSummary, "initiativeId">,
  initiatives: readonly Pick<Initiative, "id" | "name">[] | undefined,
): string {
  const initiative = initiatives?.find(({ id }) => id === task.initiativeId);
  return initiative ? `Initiative ${initiative.name}` : "outside this Initiative";
}

function depthsOf(nodes: readonly GraphNode[], edges: readonly GraphEdge[]): Map<string, number> {
  const blockersById = new Map<string, string[]>();
  for (const { from, to } of edges) blockersById.set(to, [...(blockersById.get(to) ?? []), from]);
  const depths = new Map<string, number>();
  const depthOf = (id: string): number => {
    const known = depths.get(id);
    if (known !== undefined) return known;
    // Seeded first, so a cycle the service should never allow still ends.
    depths.set(id, 0);
    const blockers = blockersById.get(id) ?? [];
    const depth = blockers.length === 0 ? 0 : 1 + Math.max(...blockers.map(depthOf));
    depths.set(id, depth);
    return depth;
  };
  for (const { task } of nodes) depthOf(task.id);
  return depths;
}

function uniqueById(tasks: readonly TaskSummary[]): TaskSummary[] {
  return [...new Map(tasks.map((task) => [task.id, task])).values()];
}
