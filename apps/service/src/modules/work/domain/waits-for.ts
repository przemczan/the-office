import type { Author } from "./author.js";
import type { IdeaState } from "./idea.js";
import type { InitiativeState } from "./initiative.js";
import type { Task } from "./task.js";
import { WaitAdded, WaitRemoved } from "./wait-events.js";
import type { Wait as StartWait } from "./wait.js";

/** The two kinds of record a wait joins (spec 2.1.4, "Waits for"). */
export type WaitRecordKind = "idea" | "initiative";

/** An Idea or an Initiative a wait names, by its kind and id. */
export interface WaitRecordRef {
  readonly kind: WaitRecordKind;
  readonly id: string;
}

/** An Idea or an Initiative as waits read it: its name (an Idea's title), state and Projects. */
export interface WaitRecord extends WaitRecordRef {
  readonly name: string;
  readonly state: IdeaState | InitiativeState;
  /** An archived Initiative; an Idea is never archived. */
  readonly archived: boolean;
  /** An Idea's own Project, an Initiative's Tasks' Projects, each once; empty for Office-wide. */
  readonly projectIds: readonly string[];
  /** What a shaped Idea became: the Initiative, or a Task; undefined for any other record. */
  readonly shapedInto?:
    | { readonly kind: "initiative"; readonly id: string }
    | { readonly kind: "task"; readonly id: string };
  /** When it was Done or Dropped (an Idea only Dropped); undefined for any other state. */
  readonly endedAt?: Date;
}

/** One record waiting for another, with who added it and when. */
export interface RecordWait {
  readonly waiting: WaitRecordRef;
  readonly waitsFor: WaitRecordRef;
  readonly addedAt: Date;
  readonly addedBy: Author;
}

/** How a record's waits changed, as its History keeps it. */
export type WaitChangeKind =
  | "added"
  | "removed"
  /** The Initiative took the waits of the Idea it was shaped from. */
  | "carried-over"
  /** The record now waits for the Initiative in place of the Idea shaped into it. */
  | "replaced"
  /** The wait went as an Idea on either side of it was shaped into a Task. */
  | "removed-on-shaping";

/**
 * A line of a record's History about its waits: `name` is the record waited for (the Initiative for
 * a replaced one), `ideaTitle` the shaped Idea's title for a change made by shaping.
 */
export interface WaitChange {
  readonly record: WaitRecordRef;
  readonly change: WaitChangeKind;
  readonly name: string;
  readonly ideaTitle: string | undefined;
  readonly at: Date;
  readonly by: Author;
}

/**
 * What every change of a wait reads in the dependencies' hold: every Idea and Initiative by id,
 * every wait, and every Task, whose dependencies across Initiatives count in the cycle check.
 */
export interface WaitsHeld {
  readonly records: ReadonlyMap<string, WaitRecord>;
  readonly waits: readonly RecordWait[];
  readonly tasks: readonly Pick<Task, "id" | "initiativeId" | "blockedBy" | "state">[];
}

/** A wait added or removed, with the History line it writes. */
export interface WaitChanged<Event extends WaitAdded | WaitRemoved> {
  readonly wait: RecordWait;
  readonly change: WaitChange;
  readonly event: Event;
}

/** A refused change of a wait, with every reason, in the UI's words. */
export class WaitRefused extends Error {
  constructor(readonly reasons: readonly string[]) {
    super(reasons.join(" "));
    this.name = "WaitRefused";
  }
}

export const NOT_A_WAIT_RECORD =
  "A wait is between Ideas and Initiatives; a Task's dependencies are `add_dependency`'s.";

/**
 * `waitingId` waits for `waitsForId` (spec 2.1.4, "Waits for"), refused with the reason for a record
 * that is neither an Idea nor an Initiative, a waiting record that takes no wait, a Dropped or
 * archived record or an Idea shaped into a Task waited for, the record itself, a wait already there
 * and one that would close a cycle, counting Task dependencies across Initiatives. A wait naming an
 * Idea shaped into an Initiative is recorded as one for that Initiative.
 */
export function addWait(
  held: WaitsHeld,
  waitingId: string,
  waitsForId: string,
  by: Author,
  at: Date,
): WaitChanged<WaitAdded> {
  const waiting = takingWaits(held, waitingId);
  const named = held.records.get(waitsForId);
  if (!named) throw new WaitRefused([NOT_A_WAIT_RECORD]);
  const waitsFor = waitedForAs(held, named);
  if (waitsFor.id === waiting.id) throw new WaitRefused([`${waiting.name} can't wait for itself.`]);
  if (waitsFor.state === "dropped") {
    throw new WaitRefused([`${waitsFor.name} is Dropped, so it holds nothing back.`]);
  }
  if (waitsFor.archived) {
    throw new WaitRefused([`${waitsFor.name} is archived, so nothing waits for it.`]);
  }
  if (held.waits.some((wait) => sameWait(wait, waiting.id, waitsFor.id))) {
    throw new WaitRefused([`${waiting.name} already waits for ${waitsFor.name}.`]);
  }
  if (reaches(waitEdges(held), waitsFor.id, waiting.id)) {
    throw new WaitRefused([
      `${waitsFor.name} already waits for ${waiting.name}, so ${waiting.name} can't wait for ${waitsFor.name}.`,
    ]);
  }
  const wait = { waiting: refOf(waiting), waitsFor: refOf(waitsFor), addedAt: at, addedBy: by };
  return {
    wait,
    change: changeOf(waiting, "added", waitsFor.name, undefined, at, by),
    event: new WaitAdded(wait.waiting, wait.waitsFor, at),
  };
}

/**
 * `waitingId` no longer waits for `waitsForId`; refused when it doesn't, or takes no wait. An Idea
 * shaped into an Initiative names the wait for that Initiative, as `addWait` records it.
 */
export function removeWait(
  held: WaitsHeld,
  waitingId: string,
  waitsForId: string,
  by: Author,
  at: Date,
): WaitChanged<WaitRemoved> {
  const waiting = takingWaits(held, waitingId);
  const named = held.records.get(waitsForId);
  const waitsFor = named ? waitedForAs(held, named) : undefined;
  const wait = waitsFor && held.waits.find((each) => sameWait(each, waiting.id, waitsFor.id));
  if (!wait || !waitsFor) {
    throw new WaitRefused([`${waiting.name} doesn't wait for ${named?.name ?? waitsForId}.`]);
  }
  return {
    wait,
    change: changeOf(waiting, "removed", waitsFor.name, undefined, at, by),
    event: new WaitRemoved(wait.waiting, wait.waitsFor, at),
  };
}

/**
 * Whether a record waited for still holds back what waits for it (spec 2.1.4, "What counts as Done
 * for a wait"): an Initiative until it is Done or Dropped, an Idea while it is new, as it counts
 * only through the Initiative it is shaped into.
 */
export function holds(record: Pick<WaitRecord, "kind" | "state">): boolean {
  if (record.kind === "idea") return record.state === "new";
  return record.state !== "done" && record.state !== "dropped";
}

/** What a record waits for and what waits for it, each in the order the waits were added. */
export interface RecordWaits {
  readonly waitsFor: readonly WaitRecord[];
  readonly waitingForIt: readonly WaitRecord[];
}

export const NO_RECORD_WAITS: RecordWaits = { waitsFor: [], waitingForIt: [] };

/** What `recordId` waits for and what waits for it, Done and Dropped ones kept (spec 2.1.4). */
export function waitsOfRecord(
  recordId: string,
  waits: readonly RecordWait[],
  records: ReadonlyMap<string, WaitRecord>,
): RecordWaits {
  return {
    waitsFor: waits
      .filter(({ waiting }) => waiting.id === recordId)
      .flatMap(({ waitsFor }) => records.get(waitsFor.id) ?? []),
    waitingForIt: waits
      .filter(({ waitsFor }) => waitsFor.id === recordId)
      .flatMap(({ waiting }) => records.get(waiting.id) ?? []),
  };
}

/** The records `waitingId` waits for that still hold it back, in the order the waits were added. */
export function holdingWaits(
  waitingId: string,
  waits: readonly RecordWait[],
  records: ReadonlyMap<string, WaitRecord>,
): WaitRecord[] {
  return waits
    .filter(({ waiting }) => waiting.id === waitingId)
    .flatMap(({ waitsFor }) => records.get(waitsFor.id) ?? [])
    .filter(holds);
}

/** A record whose every wait is met, since the last of them was (spec 2.7, "Ready to shape…"). */
export interface ReadyRecord extends WaitRecord {
  readonly readySince: Date;
}

/**
 * Every record that waits for at least one other, none of which still holds it back, in the order
 * their first waits were added. A wait is met when the record it names was Done or Dropped, or when
 * it was added, whichever came last; a record ready since its last wait was met.
 */
export function readyRecords(
  waits: readonly RecordWait[],
  records: ReadonlyMap<string, WaitRecord>,
): ReadyRecord[] {
  const metAt = new Map<string, Date | null>();
  for (const { waiting, waitsFor, addedAt } of waits) {
    const named = records.get(waitsFor.id);
    const since = metAt.get(waiting.id);
    if (since === null) continue;
    if (named && holds(named)) {
      metAt.set(waiting.id, null);
      continue;
    }
    const met = latest(addedAt, named?.endedAt);
    metAt.set(waiting.id, since === undefined ? met : latest(since, met));
  }
  return [...metAt].flatMap(([id, readySince]) => {
    const record = records.get(id);
    return record && readySince ? [{ ...record, readySince }] : [];
  });
}

function latest(one: Date, other: Date | undefined): Date {
  return other && other > one ? other : one;
}

/**
 * The waits holding a waiting Initiative's Task from starting, as Start, the queue and Auto mode
 * give them (spec 2.1.5, "A waiting Initiative's Tasks are held").
 */
export function initiativeWaitHolds(holding: readonly WaitRecord[]): StartWait[] {
  return holding.map(({ kind, name }) => ({
    reason:
      kind === "initiative"
        ? `Waits for the Initiative ${name}`
        : `Waits for the Idea ${name}, not yet shaped`,
    short: `Waits for ${name}`,
    otherWork: true,
  }));
}

/** What shaping an Idea does to the waits: those removed and added, and the History lines. */
export interface WaitsOnShaping {
  readonly removed: readonly RecordWait[];
  readonly added: readonly RecordWait[];
  readonly changes: readonly WaitChange[];
}

/**
 * Shaping the Idea into the Initiative moves its waits, and the waits on it, to the Initiative
 * (spec 2.1.4, "Waits carried over on shaping"): one line on the Initiative, and one on each record
 * that waited for the Idea. It closes no cycle, as the Initiative takes the Idea's place.
 */
export function waitsOnShapingIntoInitiative(
  idea: Pick<WaitRecord, "id" | "name">,
  initiative: Pick<WaitRecord, "id" | "name">,
  waits: readonly RecordWait[],
  by: Author,
  at: Date,
): WaitsOnShaping {
  const into: WaitRecordRef = { kind: "initiative", id: initiative.id };
  const own = waits.filter(({ waiting }) => waiting.id === idea.id);
  const on = waits.filter(({ waitsFor }) => waitsFor.id === idea.id);
  const changes: WaitChange[] = [];
  if (own.length > 0 || on.length > 0) {
    changes.push(changeOf(into, "carried-over", idea.name, idea.name, at, by));
  }
  for (const { waiting } of on) {
    changes.push(changeOf(waiting, "replaced", initiative.name, idea.name, at, by));
  }
  return {
    removed: [...own, ...on],
    added: [
      ...own.map((wait) => ({ ...wait, waiting: into })),
      ...on.map((wait) => ({ ...wait, waitsFor: into })),
    ],
    changes,
  };
}

/**
 * Shaping the Idea into a Task removes its waits and the waits on it, as a Task never waits for an
 * Idea or an Initiative: a line on the Idea per wait it had, and one on each record that waited.
 */
export function waitsOnShapingIntoTask(
  idea: Pick<WaitRecord, "id" | "name">,
  waits: readonly RecordWait[],
  records: ReadonlyMap<string, WaitRecord>,
  by: Author,
  at: Date,
): WaitsOnShaping {
  const own = waits.filter(({ waiting }) => waiting.id === idea.id);
  const on = waits.filter(({ waitsFor }) => waitsFor.id === idea.id);
  const ideaRef: WaitRecordRef = { kind: "idea", id: idea.id };
  return {
    removed: [...own, ...on],
    added: [],
    changes: [
      ...own.map(({ waitsFor }) =>
        changeOf(
          ideaRef,
          "removed-on-shaping",
          records.get(waitsFor.id)?.name ?? "",
          idea.name,
          at,
          by,
        ),
      ),
      ...on.map(({ waiting }) =>
        changeOf(waiting, "removed-on-shaping", idea.name, idea.name, at, by),
      ),
    ],
  };
}

/**
 * Why the Tasks' dependencies, as they would be saved, would close a cycle with the waits between
 * Initiatives: a Task of one Initiative waiting for a Task of another counts as that Initiative
 * waiting for the other, so neither could ever start. A cycle of Task dependencies alone holds
 * nothing (spec 2.1.4: a wait adds none to a Task), so only one through a wait counts. Empty when
 * they close none; the waits and dependencies before the change closed none, so any cycle found is
 * the change's.
 */
export function dependencyCycleProblems(held: WaitsHeld): string[] {
  const edges = waitEdges(held);
  const throughAWait = (from: string, to: string): boolean =>
    held.waits.some(
      ({ waiting, waitsFor }) =>
        reaches(edges, to, waiting.id) && reaches(edges, waitsFor.id, from),
    );
  // A cycle holds at least one dependency, as no wait closes one: worded from it, the change's.
  for (const [from, tos] of dependencyEdges(held)) {
    for (const to of tos) {
      if (!throughAWait(from, to)) continue;
      const waiting = held.records.get(from)?.name ?? from;
      const waitsFor = held.records.get(to)?.name ?? to;
      return [
        `${waitsFor} already waits for ${waiting}, so a Task of ${waiting} can't wait for a Task of ${waitsFor}.`,
      ];
    }
  }
  return [];
}

/** The record as a ref, without what else waits read of it. */
export function refOf({ kind, id }: WaitRecordRef): WaitRecordRef {
  return { kind, id };
}

/** The waiting record, refused when it is none, or in a state that takes no wait. */
function takingWaits(held: WaitsHeld, waitingId: string): WaitRecord {
  const waiting = held.records.get(waitingId);
  if (!waiting) throw new WaitRefused([NOT_A_WAIT_RECORD]);
  const problem = takesNoWaitProblem(waiting);
  if (problem) throw new WaitRefused([problem]);
  return waiting;
}

/** Why the record takes no wait now: only a new Idea and a shaping or active Initiative take one. */
function takesNoWaitProblem(record: WaitRecord): string | undefined {
  if (record.archived) return `${record.name} is archived, so its waits can't change.`;
  if (record.kind === "idea") {
    if (record.state === "shaped") return `${record.name} is shaped, so its waits can't change.`;
    if (record.state === "dropped") return `${record.name} is Dropped, so its waits can't change.`;
    return undefined;
  }
  if (record.state === "done") return `${record.name} is Done, so its waits can't change.`;
  if (record.state === "dropped") return `${record.name} is Dropped, so its waits can't change.`;
  return undefined;
}

/** The record a wait naming `named` is recorded for: the Initiative a shaped Idea became. */
function waitedForAs(held: WaitsHeld, named: WaitRecord): WaitRecord {
  if (named.kind !== "idea" || named.state !== "shaped") return named;
  const into = named.shapedInto;
  const initiative = into?.kind === "initiative" ? held.records.get(into.id) : undefined;
  if (!initiative) {
    throw new WaitRefused([`${named.name} was shaped into a Task, so nothing waits for it.`]);
  }
  return initiative;
}

function sameWait(wait: RecordWait, waitingId: string, waitsForId: string): boolean {
  return wait.waiting.id === waitingId && wait.waitsFor.id === waitsForId;
}

function changeOf(
  record: WaitRecordRef,
  change: WaitChangeKind,
  name: string,
  ideaTitle: string | undefined,
  at: Date,
  by: Author,
): WaitChange {
  return { record: refOf(record), change, name, ideaTitle, at, by };
}

/**
 * Who waits for whom, by id: every wait, and every Initiative one of whose Tasks not yet Done
 * waits for such a Task of another Initiative.
 */
function waitEdges(held: WaitsHeld): Map<string, Set<string>> {
  const edges = dependencyEdges(held);
  for (const { waiting, waitsFor } of held.waits) {
    edges.set(waiting.id, (edges.get(waiting.id) ?? new Set()).add(waitsFor.id));
  }
  return edges;
}

/**
 * Every Initiative one of whose Tasks not yet Done waits for such a Task of another, by id. A
 * Dropped Task counts, as Reopen brings it back with its dependencies and checks no cycle.
 */
function dependencyEdges(held: WaitsHeld): Map<string, Set<string>> {
  const edges = new Map<string, Set<string>>();
  const add = (from: string, to: string): void => {
    edges.set(from, (edges.get(from) ?? new Set()).add(to));
  };
  const open = new Map(
    held.tasks.filter(({ state }) => state !== "done").map((task) => [task.id, task]),
  );
  for (const task of open.values()) {
    if (task.initiativeId === undefined) continue;
    for (const blockerId of task.blockedBy) {
      const blockerInitiative = open.get(blockerId)?.initiativeId;
      if (blockerInitiative !== undefined && blockerInitiative !== task.initiativeId) {
        add(task.initiativeId, blockerInitiative);
      }
    }
  }
  return edges;
}

/** Whether `from` waits for `to`, directly or through others. */
function reaches(
  edges: ReadonlyMap<string, ReadonlySet<string>>,
  from: string,
  to: string,
): boolean {
  const seen = new Set<string>();
  const toVisit = [from];
  for (let id = toVisit.pop(); id !== undefined; id = toVisit.pop()) {
    if (id === to) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    toVisit.push(...(edges.get(id) ?? []));
  }
  return false;
}
