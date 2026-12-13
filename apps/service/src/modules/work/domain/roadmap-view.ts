import type { Roadmap, RoadmapItem } from "./roadmap.js";
import { holds, type RecordWait, type WaitRecord } from "./waits-for.js";

// What a Roadmap's page shows (spec 2.1.7): each item's state, read from the item and its waits with
// nothing stored, the items in dependency order, and the progress.

/** An item's state on its Roadmap, the first that holds (spec 2.1.7, "An item's state"). */
export type RoadmapItemState =
  "done" | "dropped" | "waiting" | "ready-to-shape" | "shaping" | "active";

/** How a record an item waits for stands: still holding it back, Done, or Dropped. */
export type WaitStanding = "holding" | "done" | "dropped";

/** A record an item waits for, as the item's row names it. */
export interface RoadmapItemWait {
  readonly record: WaitRecord;
  readonly standing: WaitStanding;
  readonly inThisRoadmap: boolean;
}

/** An item as its Roadmap's page lists it. */
export interface RoadmapViewItem {
  readonly item: RoadmapItem;
  readonly record: WaitRecord;
  readonly state: RoadmapItemState;
  /** A Waiting Initiative's own state, as shaping goes on while it waits; undefined otherwise. */
  readonly waitingWhile: "shaping" | "active" | undefined;
  /** What it waits for, in the order the waits were added. */
  readonly waitsFor: readonly RoadmapItemWait[];
}

/** "<done> of <counted> done": Dropped items are counted in neither (spec 2.1.7, "Progress"). */
export interface RoadmapProgress {
  readonly done: number;
  readonly counted: number;
}

export interface RoadmapView {
  /** In dependency order, Dropped ones in their place. */
  readonly items: readonly RoadmapViewItem[];
  readonly progress: RoadmapProgress;
  readonly readyToShape: number;
  readonly waiting: number;
}

/** A Roadmap as its page and the Office tools read it: its items in order, with their states. */
export interface RoadmapRead {
  readonly roadmap: Roadmap;
  readonly view: RoadmapView;
  /** For each active Initiative among its items, by id, its Tasks Done of those not Dropped. */
  readonly tasks: ReadonlyMap<string, RoadmapProgress>;
}

/**
 * The Roadmap's items in order with their states and waits, from every wait and the records they
 * and the items name. An item whose record isn't among `records` is left out.
 */
export function roadmapView(
  items: readonly RoadmapItem[],
  waits: readonly RecordWait[],
  records: ReadonlyMap<string, WaitRecord>,
): RoadmapView {
  const itemIds = new Set(items.map(({ record }) => record.id));
  const viewed = items.flatMap((item): RoadmapViewItem[] => {
    const record = records.get(item.record.id);
    if (!record) return [];
    const waitsFor = waits
      .filter(({ waiting }) => waiting.id === record.id)
      .flatMap(({ waitsFor: { id } }) => records.get(id) ?? [])
      .map((waitedFor) => ({
        record: waitedFor,
        standing: standingOf(waitedFor),
        inThisRoadmap: itemIds.has(waitedFor.id),
      }));
    const state = itemState(record, waitsFor);
    const waitingWhile =
      state === "waiting" && record.kind === "initiative" && isShapingOrActive(record.state)
        ? record.state
        : undefined;
    return [{ item, record, state, waitingWhile, waitsFor }];
  });
  const ordered = dependencyOrder(viewed, waits);
  const counted = ordered.filter(({ state }) => state !== "dropped");
  return {
    items: ordered,
    progress: {
      done: counted.filter(({ state }) => state === "done").length,
      counted: counted.length,
    },
    readyToShape: ordered.filter(({ state }) => state === "ready-to-shape").length,
    waiting: ordered.filter(({ state }) => state === "waiting").length,
  };
}

/** The first state that holds: Done, Dropped, Waiting, then the record's own. */
export function itemState(
  record: Pick<WaitRecord, "kind" | "state">,
  waitsFor: readonly Pick<RoadmapItemWait, "standing">[],
): RoadmapItemState {
  if (record.kind === "initiative" && record.state === "done") return "done";
  if (record.state === "dropped") return "dropped";
  if (waitsFor.some(({ standing }) => standing === "holding")) return "waiting";
  if (record.kind === "idea") return "ready-to-shape";
  return record.state === "shaping" ? "shaping" : "active";
}

function standingOf(record: WaitRecord): WaitStanding {
  if (holds(record)) return "holding";
  return record.state === "dropped" ? "dropped" : "done";
}

function isShapingOrActive(state: WaitRecord["state"]): state is "shaping" | "active" {
  return state === "shaping" || state === "active";
}

/**
 * Each item after every item of the Roadmap it waits for, directly or through any other record, in
 * the Roadmap or not; items no wait orders keep the order they were added in (Kahn's algorithm,
 * the earliest added first among those ready). Waits close no cycle, so every item is placed.
 */
function dependencyOrder(
  items: readonly RoadmapViewItem[],
  waits: readonly RecordWait[],
): RoadmapViewItem[] {
  const edges = new Map<string, string[]>();
  for (const { waiting, waitsFor } of waits) {
    edges.set(waiting.id, [...(edges.get(waiting.id) ?? []), waitsFor.id]);
  }
  const byAdded = items.toSorted(
    (one, other) => one.item.addedAt.getTime() - other.item.addedAt.getTime(),
  );
  const before = new Map(
    byAdded.map(({ record }) => {
      const reached = reachable(edges, record.id);
      return [
        record.id,
        byAdded.filter((other) => reached.has(other.record.id)).map(({ record: { id } }) => id),
      ];
    }),
  );
  const placed = new Set<string>();
  const ordered: RoadmapViewItem[] = [];
  while (ordered.length < byAdded.length) {
    const next =
      byAdded.find(
        ({ record }) =>
          !placed.has(record.id) && (before.get(record.id) ?? []).every((id) => placed.has(id)),
      ) ?? byAdded.find(({ record }) => !placed.has(record.id));
    if (!next) break;
    placed.add(next.record.id);
    ordered.push(next);
  }
  return ordered;
}

/** Every record `from` waits for, directly or through others, `from` left out. */
function reachable(edges: ReadonlyMap<string, readonly string[]>, from: string): Set<string> {
  const seen = new Set<string>();
  const toVisit = [...(edges.get(from) ?? [])];
  for (let id = toVisit.pop(); id !== undefined; id = toVisit.pop()) {
    if (seen.has(id) || id === from) continue;
    seen.add(id);
    toVisit.push(...(edges.get(id) ?? []));
  }
  return seen;
}
