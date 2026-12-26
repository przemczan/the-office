import { DomainEvent } from "../../../platform/events/domain-event.js";

/** An Experiment was set up, changed or removed, or got or lost its final check. */
export class ExperimentChanged extends DomainEvent {
  constructor(
    readonly projectId: string,
    readonly experimentId: string,
  ) {
    super();
  }
}
