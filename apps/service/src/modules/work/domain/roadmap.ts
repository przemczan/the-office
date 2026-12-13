import type { Author } from "./author.js";
import type { WaitRecordRef } from "./waits-for.js";

/** Spec 2.1.7 › Defaults, "A Roadmap's name and goal". */
export const ROADMAP_NAME_MAX_LENGTH = 80;
export const ROADMAP_GOAL_MAX_LENGTH = 160;

/**
 * A whole plan in one place (spec 2.1.7, "Roadmap"): its name, its one-line goal and the Projects
 * it covers, at least one. It has no state but archived, and never becomes Done.
 */
export interface Roadmap {
  readonly id: string;
  readonly name: string;
  readonly goal: string;
  readonly projectIds: readonly string[];
  readonly createdAt: Date;
  readonly createdBy: Author;
  readonly archivedAt: Date | undefined;
  readonly archivedBy: Author | undefined;
  readonly restoredAt: Date | undefined;
  readonly restoredBy: Author | undefined;
}

/** An Idea or an Initiative a Roadmap holds, with who added it and when. */
export interface RoadmapItem {
  readonly roadmapId: string;
  readonly record: WaitRecordRef;
  /** An Initiative that took its Idea's place keeps when the Idea was added. */
  readonly addedAt: Date;
  readonly addedBy: Author;
}

/** A Roadmap with every item it holds, as a change to it reads them. */
export interface HeldRoadmap {
  readonly roadmap: Roadmap;
  readonly items: readonly RoadmapItem[];
}

/** How an item's place in a Roadmap changed, as the item's History keeps it. */
export type RoadmapItemChangeKind =
  | "added"
  | "taken-out"
  /** The Initiative took the place of the Idea shaped into it. */
  | "took-idea-place"
  /** The Idea left the Roadmap as it was shaped, into an Initiative that took its place or a Task. */
  | "left-on-shaping";

/** A line of an Idea's or an Initiative's History about its Roadmap, with its name as it was. */
export interface RoadmapItemChange {
  readonly record: WaitRecordRef;
  readonly change: RoadmapItemChangeKind;
  readonly roadmapId: string;
  readonly roadmapName: string;
  readonly at: Date;
  readonly by: Author;
}

/** The fields a Roadmap is made with, or changed by: only those given change. */
export interface RoadmapFields {
  readonly name: string;
  readonly goal: string;
  readonly projectIds: readonly string[];
}

export function isRoadmapArchived(roadmap: Roadmap): boolean {
  return roadmap.archivedAt !== undefined;
}

/** A refused change of a Roadmap, with every reason, in the UI's words. */
export class RoadmapRefused extends Error {
  constructor(readonly reasons: readonly string[]) {
    super(reasons.join(" "));
    this.name = "RoadmapRefused";
  }
}

export class RoadmapNotFound extends Error {
  constructor(readonly roadmapId: string) {
    super(`There is no Roadmap "${roadmapId}".`);
    this.name = "RoadmapNotFound";
  }
}
