import type { Author } from "./author.js";
import {
  isRoadmapArchived,
  ROADMAP_GOAL_MAX_LENGTH,
  ROADMAP_NAME_MAX_LENGTH,
  RoadmapRefused,
  type HeldRoadmap,
  type Roadmap,
  type RoadmapFields,
  type RoadmapItem,
  type RoadmapItemChange,
  type RoadmapItemChangeKind,
} from "./roadmap.js";
import { RoadmapChanged } from "./roadmap-events.js";
import { refOf, type WaitRecord, type WaitRecordRef } from "./waits-for.js";

// The changes of a Roadmap and its items (spec 2.1.7), pure: the repository reads what each takes
// in its hold and writes what it answers.

/** A Roadmap after a change, with the event that announces it. */
export interface RoadmapChange {
  readonly roadmap: Roadmap;
  readonly event: RoadmapChanged;
}

/** An item that joined or left a Roadmap, with its History line. */
export interface RoadmapItemMove {
  readonly item: RoadmapItem;
  readonly change: RoadmapItemChange;
  readonly event: RoadmapChanged;
}

/** A new Roadmap; refused with every reason. `knownProjectIds` are the Projects The Office has. */
export function createRoadmap(
  id: string,
  given: RoadmapFields,
  knownProjectIds: ReadonlySet<string>,
  by: Author,
  at: Date,
): RoadmapChange {
  const fields = trimmedFields(given);
  const problems = fieldProblems(fields, knownProjectIds);
  if (problems.length > 0) throw new RoadmapRefused(problems);
  const roadmap: Roadmap = {
    id,
    ...fields,
    createdAt: at,
    createdBy: by,
    archivedAt: undefined,
    archivedBy: undefined,
    restoredAt: undefined,
    restoredBy: undefined,
  };
  return { roadmap, event: new RoadmapChanged(id, at) };
}

/**
 * The Roadmap's name, goal or Projects, those given; refused with every reason while it is archived.
 * Undefined when nothing changes.
 */
export function changeRoadmap(
  roadmap: Roadmap,
  given: Partial<RoadmapFields>,
  knownProjectIds: ReadonlySet<string>,
  at: Date,
): RoadmapChange | undefined {
  refuseArchived(roadmap);
  const fields = trimmedFields({ ...roadmap, ...given });
  const problems = fieldProblems(fields, knownProjectIds, roadmap.projectIds);
  if (problems.length > 0) throw new RoadmapRefused(problems);
  if (
    fields.name === roadmap.name &&
    fields.goal === roadmap.goal &&
    sameProjects(fields.projectIds, roadmap.projectIds)
  ) {
    return undefined;
  }
  return { roadmap: { ...roadmap, ...fields }, event: new RoadmapChanged(roadmap.id, at) };
}

/** Archives the Roadmap, keeping its items; undefined when it already is (spec 2.1.7). */
export function archiveRoadmap(roadmap: Roadmap, by: Author, at: Date): RoadmapChange | undefined {
  if (isRoadmapArchived(roadmap)) return undefined;
  return {
    roadmap: { ...roadmap, archivedAt: at, archivedBy: by },
    event: new RoadmapChanged(roadmap.id, at),
  };
}

/** Brings an archived Roadmap back to the list; undefined when it isn't archived. */
export function restoreRoadmap(roadmap: Roadmap, by: Author, at: Date): RoadmapChange | undefined {
  if (!isRoadmapArchived(roadmap)) return undefined;
  return {
    roadmap: {
      ...roadmap,
      archivedAt: undefined,
      archivedBy: undefined,
      restoredAt: at,
      restoredBy: by,
    },
    event: new RoadmapChanged(roadmap.id, at),
  };
}

export const NOT_A_ROADMAP_ITEM = "A Roadmap holds Ideas and Initiatives; a Task is never an item.";

/**
 * Adds the record to the Roadmap, last by when it was added (spec 2.1.7, "Items"): refused while
 * the Roadmap is archived, for a record neither an Idea nor an Initiative, one any Roadmap holds
 * (`holder`, this one included), a Dropped one and an Idea already shaped.
 */
export function addToRoadmap(
  held: HeldRoadmap,
  record: WaitRecord | undefined,
  holder: Roadmap | undefined,
  shapedIntoInitiative: Pick<WaitRecord, "name"> | undefined,
  by: Author,
  at: Date,
): RoadmapItemMove {
  const { roadmap } = held;
  refuseArchived(roadmap);
  if (!record) throw new RoadmapRefused([NOT_A_ROADMAP_ITEM]);
  if (holder) {
    throw new RoadmapRefused([
      `${record.name} is in the Roadmap ${holder.name}: take it out there first.`,
    ]);
  }
  if (record.state === "dropped") {
    throw new RoadmapRefused([`${record.name} is Dropped, so it can't be added to a Roadmap.`]);
  }
  if (record.kind === "idea" && record.state === "shaped") {
    throw new RoadmapRefused([
      shapedIntoInitiative
        ? `${record.name} is shaped into an Initiative. Add its Initiative ${shapedIntoInitiative.name}.`
        : `${record.name} is shaped into a Task, and a Task is never an item of a Roadmap.`,
    ]);
  }
  const item: RoadmapItem = {
    roadmapId: roadmap.id,
    record: refOf(record),
    addedAt: at,
    addedBy: by,
  };
  return {
    item,
    change: itemChangeOf(record, "added", roadmap, by, at),
    event: new RoadmapChanged(roadmap.id, at),
  };
}

/** Takes the record out of the Roadmap holding it; refused while that Roadmap is archived. */
export function takeOutOfRoadmap(
  held: HeldRoadmap,
  record: Pick<WaitRecord, "kind" | "id" | "name">,
  by: Author,
  at: Date,
): RoadmapItemMove {
  const { roadmap, items } = held;
  const item = items.find(({ record: { id } }) => id === record.id);
  if (!item) throw new RoadmapRefused([`${record.name} isn't in the Roadmap ${roadmap.name}.`]);
  refuseArchived(roadmap);
  return {
    item,
    change: itemChangeOf(record, "taken-out", roadmap, by, at),
    event: new RoadmapChanged(roadmap.id, at),
  };
}

/** What shaping an Idea of a Roadmap does to it: the item now, if any, and the History lines. */
export interface RoadmapOnShaping {
  /** The Initiative's item in the Idea's place, keeping when the Idea was added; none for a Task. */
  readonly item: RoadmapItem | undefined;
  readonly changes: readonly RoadmapItemChange[];
  readonly event: RoadmapChanged;
}

/**
 * Shaping an Idea of the Roadmap (spec 2.1.7, "Items"): into an Initiative, which takes the Idea's
 * place, keeping when the Idea was added; into a Task, which is never an item, so the Idea leaves.
 * The Office's own step, so it reaches an archived Roadmap too.
 */
export function roadmapOnShaping(
  roadmap: Roadmap,
  ideaItem: RoadmapItem,
  idea: Pick<WaitRecord, "id">,
  initiative: WaitRecordRef | undefined,
  by: Author,
  at: Date,
): RoadmapOnShaping {
  const left = itemChangeOf({ kind: "idea", id: idea.id }, "left-on-shaping", roadmap, by, at);
  const event = new RoadmapChanged(roadmap.id, at);
  if (!initiative) return { item: undefined, changes: [left], event };
  return {
    item: { ...ideaItem, record: refOf(initiative) },
    changes: [left, itemChangeOf(initiative, "took-idea-place", roadmap, by, at)],
    event,
  };
}

function refuseArchived(roadmap: Roadmap): void {
  if (isRoadmapArchived(roadmap)) {
    throw new RoadmapRefused([`The Roadmap ${roadmap.name} is archived: restore it first.`]);
  }
}

function trimmedFields({ name, goal, projectIds }: RoadmapFields): RoadmapFields {
  return { name: name.trim(), goal: goal.trim(), projectIds: [...new Set(projectIds)] };
}

/**
 * Why the fields can't be saved. A Project The Office no longer has is refused only when it is
 * newly chosen, so a Roadmap whose Project was removed still saves its other fields.
 */
function fieldProblems(
  { name, goal, projectIds }: RoadmapFields,
  knownProjectIds: ReadonlySet<string>,
  keptProjectIds: readonly string[] = [],
): string[] {
  const problems: string[] = [];
  if (name === "") problems.push("A Roadmap needs a name.");
  if (name.length > ROADMAP_NAME_MAX_LENGTH) {
    problems.push(`A Roadmap's name is at most ${ROADMAP_NAME_MAX_LENGTH} characters.`);
  }
  if (goal === "") problems.push("A Roadmap needs a goal.");
  if (/[\r\n]/.test(goal) || goal.length > ROADMAP_GOAL_MAX_LENGTH) {
    problems.push(`A Roadmap's goal is one line of at most ${ROADMAP_GOAL_MAX_LENGTH} characters.`);
  }
  if (projectIds.length === 0) problems.push("A Roadmap covers at least one Project.");
  for (const projectId of projectIds) {
    if (!knownProjectIds.has(projectId) && !keptProjectIds.includes(projectId)) {
      problems.push(`There is no Project "${projectId}".`);
    }
  }
  return problems;
}

function sameProjects(one: readonly string[], other: readonly string[]): boolean {
  return one.length === other.length && one.every((id) => other.includes(id));
}

function itemChangeOf(
  record: WaitRecordRef,
  change: RoadmapItemChangeKind,
  roadmap: Roadmap,
  by: Author,
  at: Date,
): RoadmapItemChange {
  return {
    record: refOf(record),
    change,
    roadmapId: roadmap.id,
    roadmapName: roadmap.name,
    at,
    by,
  };
}
