import { DomainEvent } from "../../../platform/events/domain-event.js";

/**
 * A Roadmap was made, changed, archived or restored, or an item joined it, left it or was replaced
 * by the Initiative its Idea was shaped into (spec 5.3, "Roadmaps live in Work").
 */
export class RoadmapChanged extends DomainEvent {
  constructor(
    readonly roadmapId: string,
    at: Date,
  ) {
    super(at);
  }
}
