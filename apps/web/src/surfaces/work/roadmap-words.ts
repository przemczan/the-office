import {
  ROADMAP_GOAL_MAX_LENGTH,
  ROADMAP_NAME_MAX_LENGTH,
  type Idea,
  type Initiative,
  type Roadmap,
  type RoadmapItem,
  type RoadmapItemState,
  type RoadmapItemWait,
  type RoadmapProgress,
  type RoadmapSummary,
} from "@the-office/contracts";
import type { BadgeProps } from "@the-office/ui";
import {
  waitGraph,
  type WaitGraphLayout,
  type WaitGraphLineKind,
  type WaitGraphNode,
} from "./wait-graph-layout.ts";
import type { WaitCandidate } from "./waits-words.ts";

/** The Roadmaps list's head line (spec screens/roadmaps.md, "Roadmaps list"). */
export const ROADMAPS_HEAD_LINE = "A plan of Ideas and Initiatives, in the order they can be done.";

export const NO_ROADMAPS_YET =
  "No Roadmaps yet. Make one with New Roadmap, or ask the CTO to plan one with you.";

export const NO_ROADMAP_IN_PROJECTS_SHOWN = "No Roadmap in the Projects shown.";

export const ITEMS_LIST_NAME = "Items in the order they can be done";

export const ITEMS_LIST_LINE = "Each item stands after every item it waits for.";

/** The Items fold's summary: how many items the Roadmap holds. */
export function itemsFoldSummary(count: number): string {
  if (count === 0) return "None yet";
  return count === 1 ? "1 item" : `${count} items`;
}

export const NO_ITEM_IN_ROADMAP =
  "Nothing in this Roadmap yet. Add an Idea or an Initiative to it.";

/**
 * A Roadmap's progress (spec 2.1.7, "Progress"): "No item yet" with none, "All done" once every
 * item is Done or Dropped, else "<done> of <counted> done".
 */
export function roadmapProgressWords(progress: RoadmapProgress, itemCount: number): string {
  if (itemCount === 0) return "No item yet";
  if (progress.done === progress.counted) return "All done";
  return `${progress.done} of ${progress.counted} done`;
}

/** "<n> ready to shape · <n> waiting", each count only while above 0; undefined with neither. */
export function roadmapCountsWords({
  readyToShape,
  waiting,
}: Pick<RoadmapSummary, "readyToShape" | "waiting">): string | undefined {
  const parts = [
    ...(readyToShape > 0 ? [`${readyToShape} ready to shape`] : []),
    ...(waiting > 0 ? [`${waiting} waiting`] : []),
  ];
  return parts.length === 0 ? undefined : parts.join(" · ");
}

/** "· made by <name> · <day>", after the Project chips on a Roadmap's page. */
export function madeByWords(createdBy: string, day: string): string {
  return `· made by ${createdBy} · ${day}`;
}

/** An item's state badge: its words, icon and tone (spec screens/roadmaps.md, "Items"). */
export interface ItemStateMark {
  readonly name: string;
  readonly icon?: string;
  readonly tone: NonNullable<BadgeProps["tone"]>;
}

export const ITEM_STATE_MARKS: Readonly<Record<RoadmapItemState, ItemStateMark>> = {
  waiting: { name: "Waiting", icon: "hourglass", tone: "warning" },
  "ready-to-shape": { name: "Ready to shape", icon: "lightbulb", tone: "accent" },
  shaping: { name: "Shaping", tone: "neutral" },
  active: { name: "Active", tone: "info" },
  done: { name: "Done", icon: "check", tone: "success" },
  dropped: { name: "Dropped", tone: "neutral" },
};

/** The state badge's words: "Waiting · Shaping" for a Waiting Initiative, else its state's name. */
export function itemStateWords({
  state,
  waitingWhile,
}: Pick<RoadmapItem, "state" | "waitingWhile">): string {
  const { name } = ITEM_STATE_MARKS[state];
  if (state !== "waiting" || waitingWhile === null) return name;
  return `${name} · ${ITEM_STATE_MARKS[waitingWhile].name}`;
}

/** "<done> of <counted> Tasks done" on an active Initiative's row, waiting or not. */
export function itemTasksWords({
  state,
  waitingWhile,
  tasks,
}: Pick<RoadmapItem, "state" | "waitingWhile" | "tasks">): string | undefined {
  if (tasks === null || tasks.counted === 0) return undefined;
  if (state !== "active" && waitingWhile !== "active") return undefined;
  return `${tasks.done} of ${tasks.counted} Tasks done`;
}

/** What follows a record the item waits for: "(done)", "(dropped)", "(outside this Roadmap)". */
export function waitMarkWords(wait: Pick<RoadmapItemWait, "standing" | "inThisRoadmap">): string {
  const marks = [
    ...(wait.standing === "done" ? ["(done)"] : []),
    ...(wait.standing === "dropped" ? ["(dropped)"] : []),
    ...(wait.inThisRoadmap ? [] : ["(outside this Roadmap)"]),
  ];
  return marks.join(" ");
}

/** What each kind of the Diagram's lines means, in the Roadmap's words. */
export const ROADMAP_LINE_WORDS: Readonly<Record<WaitGraphLineKind, string>> = {
  waits: "must be Done or Dropped first",
  done: "the item it waits for is Done",
  outside: "from outside this Roadmap",
};

/** A node of the Roadmap's Diagram: one of its items, or a record from outside it an item waits for. */
export type RoadmapGraphRecord =
  | { readonly outside: false; readonly item: RoadmapItem }
  | { readonly outside: true; readonly record: RoadmapItemWait };

/**
 * The Roadmap's items as a wait graph (spec screens/roadmaps.md, "Diagram"): the records from
 * outside it that its items wait for first, each once, then its items in the Roadmap's own order,
 * Dropped ones too, laid out by wait depth. A wait on a Done record is done; a wait on a Dropped one
 * is an ordinary wait, its node showing that it no longer holds.
 */
export function roadmapWaitGraph({
  items,
}: Pick<Roadmap, "items">): WaitGraphLayout<RoadmapGraphRecord> {
  const itemIds = new Set(items.map(({ id }) => id));
  const outsideRecords = new Map<string, RoadmapItemWait>();
  for (const wait of items.flatMap(({ waitsFor }) => waitsFor)) {
    if (!wait.inThisRoadmap && !itemIds.has(wait.id) && !outsideRecords.has(wait.id)) {
      outsideRecords.set(wait.id, wait);
    }
  }
  const nodes: WaitGraphNode<RoadmapGraphRecord>[] = [
    ...[...outsideRecords.values()].map((record) => ({
      id: record.id,
      item: { outside: true, record } as const,
      outside: true,
    })),
    ...items.map((item) => ({
      id: item.id,
      item: { outside: false, item } as const,
      outside: false,
    })),
  ];
  const waits = items.flatMap((item) =>
    item.waitsFor.map((wait) => ({ from: wait.id, to: item.id, done: wait.standing === "done" })),
  );
  return waitGraph(nodes, waits);
}

/** An item not yet shaped: Ready to shape, or Waiting for what it waits for. */
export function isNewItem({ state }: Pick<RoadmapItem, "state">): boolean {
  return state === "ready-to-shape" || state === "waiting";
}

/** The title of the window Remove from the Roadmap opens. */
export function removeItemTitle(name: string): string {
  return `Remove ${name} from the Roadmap?`;
}

/** What Remove from the Roadmap does, as its window says it. */
export function removeItemWords(name: string, roadmapName: string): string {
  return `${name} stays as it is; only ${roadmapName} no longer lists it.`;
}

/** The alert's title in that window when the service refused. */
export const ITEM_NOT_REMOVED = "The item can't be removed";

export function createdToast(name: string): string {
  return `Roadmap created: ${name}.`;
}

export function savedToast(name: string): string {
  return `Roadmap saved: ${name}.`;
}

export function archivedToast(name: string): string {
  return `${name} is archived.`;
}

export function restoredToast(name: string): string {
  return `${name} is back among the Roadmaps.`;
}

/** After an item joins a Roadmap, from its page, an Idea's card or an Initiative's page. */
export function addedToast(itemName: string, roadmapName: string): string {
  return `${itemName} is in the Roadmap ${roadmapName}.`;
}

/** After Add an item added every chosen item: the one item's toast, or how many joined. */
export function addedAllToast(itemNames: readonly string[], roadmapName: string): string {
  const [only] = itemNames;
  if (itemNames.length === 1 && only !== undefined) return addedToast(only, roadmapName);
  return `${itemNames.length} items are in the Roadmap ${roadmapName}.`;
}

/** The alert's title when Add an item's service refused some of the chosen items. */
export function notAddedTitle(refusedCount: number): string {
  return refusedCount === 1 ? "The item can't be added" : `${refusedCount} items can't be added`;
}

export function takenOutToast(itemName: string, roadmapName: string): string {
  return `${itemName} is no longer in the Roadmap ${roadmapName}.`;
}

/** A Roadmap's name, goal and Projects as New Roadmap and Edit hold them. */
export interface RoadmapDraft {
  readonly name: string;
  readonly goal: string;
  readonly projectIds: readonly string[];
}

/**
 * Why the draft can't be saved yet, or undefined once it can: a name, a goal on one line and a
 * Project, within the limits (spec 2.1.7, "A Roadmap's name and goal").
 */
export function draftProblem({ name, goal, projectIds }: RoadmapDraft): string | undefined {
  if (name.trim() === "") return "Give the Roadmap a name.";
  if (name.trim().length > ROADMAP_NAME_MAX_LENGTH) {
    return `A name is at most ${ROADMAP_NAME_MAX_LENGTH} characters.`;
  }
  if (goal.trim() === "") return "Give the Roadmap a goal.";
  if (goal.trim().length > ROADMAP_GOAL_MAX_LENGTH) {
    return `A goal is at most ${ROADMAP_GOAL_MAX_LENGTH} characters.`;
  }
  if (/[\r\n]/.test(goal)) return "A goal is one line.";
  if (projectIds.length === 0) return "Choose a Project.";
  return undefined;
}

/**
 * What a new Roadmap's Projects start as: those the Project filter shows while it is narrowed, else
 * the one Project when there is only one, else none.
 */
export function firstProjectsFor(
  filter: "all" | readonly string[],
  projectIds: readonly string[],
): string[] {
  if (filter !== "all") return projectIds.filter((id) => filter.includes(id));
  return projectIds.length === 1 ? [...projectIds] : [];
}

/** The Projects offered, those chosen first, each group in the Projects' own order. */
export function projectsChosenFirst<Item extends { readonly id: string }>(
  projects: readonly Item[],
  chosen: readonly string[],
): Item[] {
  return [
    ...projects.filter(({ id }) => chosen.includes(id)),
    ...projects.filter(({ id }) => !chosen.includes(id)),
  ];
}

function byName(a: WaitCandidate, b: WaitCandidate): number {
  return a.name.localeCompare(b.name);
}

/**
 * What Add an item offers: new Ideas and Initiatives not Dropped, in no Roadmap, Office-wide or in
 * at least one of the Roadmap's Projects (spec screens/roadmaps.md, "Add an item"). Initiatives
 * first, then Ideas, each by name.
 */
export function roadmapCandidates(
  ideas: readonly Idea[],
  initiatives: readonly Initiative[],
  roadmaps: readonly Pick<RoadmapSummary, "items">[],
  roadmapProjectIds: readonly string[],
): WaitCandidate[] {
  const held = new Set(roadmaps.flatMap(({ items }) => items.map(({ id }) => id)));
  const inRoadmapProjects = ({ projectIds }: WaitCandidate): boolean =>
    projectIds.length === 0 || projectIds.some((id) => roadmapProjectIds.includes(id));
  return [
    ...initiatives
      .filter(({ id, state }) => state !== "dropped" && !held.has(id))
      .map(({ id, name, projectIds }): WaitCandidate => ({
        kind: "initiative",
        id,
        name,
        projectIds,
      }))
      .filter(inRoadmapProjects)
      .toSorted(byName),
    ...ideas
      .filter(({ id, state }) => state === "new" && !held.has(id))
      .map(({ id, title, projectId }): WaitCandidate => ({
        kind: "idea",
        id,
        name: title,
        projectIds: projectId === null ? [] : [projectId],
      }))
      .filter(inRoadmapProjects)
      .toSorted(byName),
  ];
}

export function nothingToAddWords(roadmapName: string): string {
  return `Nothing to add: every new Idea and Initiative of ${roadmapName}'s Projects is in a Roadmap. Capture an Idea first.`;
}

/** Add an item's button: "Add", or "Add <n>" with several chosen. */
export function addButtonWords(chosenCount: number): string {
  return chosenCount > 1 ? `Add ${chosenCount}` : "Add";
}

/** The Roadmaps an Idea or Initiative can be added to from its own page: those not archived. */
export function roadmapsToAddTo<Summary extends Pick<RoadmapSummary, "archivedAt">>(
  roadmaps: readonly Summary[],
): Summary[] {
  return roadmaps.filter(({ archivedAt }) => archivedAt === null);
}
