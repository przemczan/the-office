import type { DomainEvent } from "../../../platform/events/domain-event.js";
import type { Attachment } from "../domain/attachment.js";
import type { AttachmentChange } from "../domain/attachment-changes.js";
import type { AttachmentMoved } from "../domain/attachment-events.js";
import type { Idea } from "../domain/idea.js";
import type { IdeaChange, Shaping, ShapingIntoInitiative } from "../domain/idea-changes.js";
import type { PlacedIdea, PlacementHeld } from "../domain/idea-placed.js";
import type { RoadmapChanged } from "../domain/roadmap-events.js";
import type { WaitsChangedOnShaping } from "../domain/wait-events.js";

/** The Idea after an update, with the change's event, or undefined when nothing changed. */
export interface IdeaUpdate<Event extends DomainEvent> {
  readonly idea: Idea;
  readonly event: Event | undefined;
}

/** An Idea shaped into a Task, with its Attachments moved to the Task. */
export interface ShapedIdea extends Shaping {
  readonly moves: readonly AttachmentChange<AttachmentMoved>[];
  /** Set by the repository when the Idea's waits, or the waits on it, were removed. */
  readonly waitsChanged?: WaitsChangedOnShaping;
  /** Set by the repository when the Idea left its Roadmap, as a Task is never an item. */
  readonly roadmapChanged?: RoadmapChanged;
}

/** An Idea shaped into an Initiative, with its Attachments moved to the Initiative. */
export interface IdeaShapedIntoInitiative extends ShapingIntoInitiative {
  readonly moves: readonly AttachmentChange<AttachmentMoved>[];
  /** Set by the repository when the Idea's waits, or the waits on it, moved to the Initiative. */
  readonly waitsChanged?: WaitsChangedOnShaping;
  /** Set by the repository when the Initiative took the Idea's place in its Roadmap. */
  readonly roadmapChanged?: RoadmapChanged;
}

/** Where Ideas are kept. */
export abstract class IdeaRepository {
  abstract add(idea: Idea): Promise<void>;

  /**
   * Saves the new Idea, its Roadmap item and its waits `capture` makes, all or none, from the
   * Roadmap `roadmapId` names (none when left out or unknown) and every wait, holding the
   * dependencies, then the Roadmap's row, meanwhile (spec 2.1.2, "Capturing into a Roadmap").
   */
  abstract capturePlaced(
    roadmapId: string | undefined,
    capture: (held: PlacementHeld) => PlacedIdea,
  ): Promise<PlacedIdea>;

  abstract find(id: string): Promise<Idea | undefined>;

  /** Every Idea, the newest captured first. */
  abstract list(): Promise<readonly Idea[]>;

  /**
   * Applies `change` to the Idea as stored, holding it against other changes until the result is
   * saved. Saves nothing when `change` returns undefined; throws IdeaNotFound when there is no
   * such Idea.
   */
  abstract update<Event extends DomainEvent>(
    id: string,
    change: (idea: Idea) => IdeaChange<Event> | undefined,
  ): Promise<IdeaUpdate<Event>>;

  /**
   * Saves the Idea, the Task and the moved Attachments `shape` makes, all or none, from the Idea
   * and its Attachments as stored and every key on the board, holding the Idea and the board's
   * manual order meanwhile, then the dependencies as it removes the Idea's waits and the waits on
   * it (`waitsOnShapingIntoTask`). Throws IdeaNotFound when there is no such Idea.
   */
  abstract shape(
    id: string,
    shape: (
      idea: Idea,
      attachments: readonly Attachment[],
      takenOrders: readonly string[],
    ) => ShapedIdea,
  ): Promise<ShapedIdea>;

  /**
   * Saves the Idea, the Initiative and the moved Attachments `shape` makes, all or none, from the
   * Idea and its Attachments as stored, holding the Idea meanwhile, then the dependencies as it moves
   * the Idea's waits and the waits on it to the Initiative (`waitsOnShapingIntoInitiative`). Throws
   * IdeaNotFound when there is no such Idea.
   */
  abstract shapeIntoInitiative(
    id: string,
    shape: (idea: Idea, attachments: readonly Attachment[]) => IdeaShapedIntoInitiative,
  ): Promise<IdeaShapedIntoInitiative>;
}
