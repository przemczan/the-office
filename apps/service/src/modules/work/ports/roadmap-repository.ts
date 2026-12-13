import type { Author } from "../domain/author.js";
import type { HeldRoadmap, Roadmap, RoadmapItemChange } from "../domain/roadmap.js";
import type { RoadmapChange, RoadmapItemMove } from "../domain/roadmap-changes.js";
import type { RoadmapChanged } from "../domain/roadmap-events.js";

/** The Roadmap after an update, with the change's event, or undefined when nothing changed. */
export interface RoadmapUpdate {
  readonly held: HeldRoadmap;
  readonly event: RoadmapChanged | undefined;
}

/** An item moved in or out, with the Roadmap as it is after the move. */
export interface RoadmapItemMoved extends RoadmapItemMove {
  readonly held: HeldRoadmap;
}

/**
 * Where Roadmaps and their items are kept (spec 2.1.7). An Idea or an Initiative is in at most one
 * Roadmap; the swap when an Idea is shaped is `IdeaRepository`'s, in the shaping's transaction.
 */
export abstract class RoadmapRepository {
  abstract add(roadmap: Roadmap): Promise<void>;

  /** The Roadmap with its items, in the order they were added; undefined for no such Roadmap. */
  abstract find(id: string): Promise<HeldRoadmap | undefined>;

  /** Every Roadmap, archived ones too, the one made last first, each with its items. */
  abstract list(): Promise<readonly HeldRoadmap[]>;

  /**
   * Applies `change` to the Roadmap as stored, holding it until the result is saved. Saves nothing
   * when `change` returns undefined; throws RoadmapNotFound when there is no such Roadmap.
   */
  abstract update(
    id: string,
    change: (held: HeldRoadmap) => RoadmapChange | undefined,
  ): Promise<RoadmapUpdate>;

  /**
   * Adds the Idea or Initiative `recordId` to the Roadmap (`addToRoadmap`), checked in the Roadmap's
   * hold against the Roadmap holding it, if any, and written with the item's History line. Throws
   * RoadmapNotFound, or RoadmapRefused with the reasons.
   */
  abstract addItem(
    roadmapId: string,
    recordId: string,
    by: Author,
    at: Date,
  ): Promise<RoadmapItemMoved>;

  /**
   * Takes the Idea or Initiative `recordId` out of the Roadmap holding it (`takeOutOfRoadmap`), with
   * the item's History line. Throws RoadmapRefused when no Roadmap holds it.
   */
  abstract takeOut(recordId: string, by: Author, at: Date): Promise<RoadmapItemMoved>;

  /** The Roadmap holding the Idea or Initiative, if any. */
  abstract holderOf(recordId: string): Promise<Roadmap | undefined>;

  /** The History lines of the Idea's or the Initiative's moves in and out of Roadmaps, oldest first. */
  abstract changesOf(recordId: string): Promise<readonly RoadmapItemChange[]>;
}
