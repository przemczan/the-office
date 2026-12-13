import type { Author } from "./author.js";
import { trimmedNewIdea, type NewIdea } from "./idea.js";
import { captureIdea, type IdeaChange } from "./idea-changes.js";
import type { IdeaCaptured } from "./idea-events.js";
import { IdeaRefused } from "./idea-refused.js";
import { RoadmapNotFound, RoadmapRefused, type HeldRoadmap, type Roadmap } from "./roadmap.js";
import { addToRoadmap, type RoadmapItemMove } from "./roadmap-changes.js";
import type { WaitAdded } from "./wait-events.js";
import {
  addWait,
  WaitRefused,
  type WaitChanged,
  type WaitRecord,
  type WaitsHeld,
} from "./waits-for.js";

// Capturing an Idea straight into a Roadmap with what it waits for (spec 2.1.2, "Capturing into a
// Roadmap"), pure: the Roadmap's and the waits' own rules decide, all or nothing.

/** A new Idea as `capture_idea` makes it: its id, fields, who captured it and when. */
export interface IdeaCapture {
  readonly id: string;
  readonly given: NewIdea;
  readonly capturedBy: Author;
  readonly capturedAt: Date;
  readonly foundWhileWorkingOn?: string;
}

/** Where the new Idea goes: a Roadmap, by its id, and the Ideas and Initiatives it waits for. */
export interface IdeaPlacement {
  readonly roadmapId: string | undefined;
  readonly waitsFor: readonly string[];
}

/** What the capture reads in its hold: the Roadmap named, if there is one, and every wait. */
export interface PlacementHeld {
  readonly roadmap: HeldRoadmap | undefined;
  readonly waits: WaitsHeld;
}

/** The new Idea with its Roadmap item, added last, and its waits, in the order given. */
export interface PlacedIdea {
  readonly captured: IdeaChange<IdeaCaptured>;
  readonly roadmap: Roadmap | undefined;
  readonly roadmapItem: RoadmapItemMove | undefined;
  readonly waits: readonly WaitChanged<WaitAdded>[];
}

/**
 * The new Idea, last in the Roadmap named and waiting for each record named, as `add_to_roadmap`
 * and `add_wait` would take them. Refused with every reason at once, `problemsFound` first (what
 * the caller found before the hold, such as an unknown Project), so nothing is saved.
 */
export function captureIdeaPlaced(
  capture: IdeaCapture,
  placement: IdeaPlacement,
  held: PlacementHeld,
  problemsFound: readonly string[] = [],
): PlacedIdea {
  const problems = [...problemsFound];
  const { id, capturedBy: by, capturedAt: at } = capture;
  const captured = refusedInto(problems, () =>
    captureIdea(id, capture.given, by, at, capture.foundWhileWorkingOn),
  );
  const record = newIdeaRecord(id, capture.given);
  const roadmapItem =
    placement.roadmapId === undefined
      ? undefined
      : roadmapItemOf(problems, held.roadmap, placement.roadmapId, record, by, at);
  const waits = waitsOf(problems, held.waits, record, placement.waitsFor, by, at);
  if (problems.length > 0 || !captured) throw new IdeaRefused(problems);
  return { captured, roadmap: held.roadmap?.roadmap, roadmapItem, waits };
}

/** The new Idea as waits and Roadmaps read it, before it is saved. */
function newIdeaRecord(id: string, given: NewIdea): WaitRecord {
  const { title, projectId } = trimmedNewIdea(given);
  return {
    kind: "idea",
    id,
    name: title,
    state: "new",
    archived: false,
    projectIds: projectId === undefined ? [] : [projectId],
  };
}

function roadmapItemOf(
  problems: string[],
  held: HeldRoadmap | undefined,
  roadmapId: string,
  record: WaitRecord,
  by: Author,
  at: Date,
): RoadmapItemMove | undefined {
  if (!held) {
    problems.push(new RoadmapNotFound(roadmapId).message);
    return undefined;
  }
  // A new Idea is in no Roadmap yet and never shaped.
  return refusedInto(problems, () => addToRoadmap(held, record, undefined, undefined, by, at));
}

/** Each wait in turn, each counting the ones before it, so a record named twice is one wait. */
function waitsOf(
  problems: string[],
  held: WaitsHeld,
  record: WaitRecord,
  waitsForIds: readonly string[],
  by: Author,
  at: Date,
): WaitChanged<WaitAdded>[] {
  let withNewIdea: WaitsHeld = { ...held, records: new Map(held.records).set(record.id, record) };
  const added: WaitChanged<WaitAdded>[] = [];
  for (const waitsForId of new Set(waitsForIds)) {
    if (!held.records.has(waitsForId)) {
      problems.push(`There is no Idea or Initiative "${waitsForId}".`);
      continue;
    }
    const wait = refusedInto(problems, () => addWait(withNewIdea, record.id, waitsForId, by, at));
    if (!wait) continue;
    added.push(wait);
    withNewIdea = { ...withNewIdea, waits: [...withNewIdea.waits, wait.wait] };
  }
  return added;
}

/** What `decide` answers, or undefined with its reasons kept in `problems` when it is refused. */
function refusedInto<Decided>(problems: string[], decide: () => Decided): Decided | undefined {
  try {
    return decide();
  } catch (error) {
    if (
      error instanceof IdeaRefused ||
      error instanceof RoadmapRefused ||
      error instanceof WaitRefused
    ) {
      problems.push(...error.reasons);
      return undefined;
    }
    throw error;
  }
}
