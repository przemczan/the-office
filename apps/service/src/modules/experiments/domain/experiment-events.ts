import { DomainEvent } from "../../../platform/events/domain-event.js";
import type { Score } from "./score.js";

/** What came out of an Experiment, never how its final check went (spec 2.21, "What ends it"). */
export type ExperimentOutcome =
  | {
      readonly kind: "ended";
      /** The finished tries. */
      readonly tries: number;
      readonly startingScore: Score | null;
      /** The last kept try's score as it stands beside the start; null when none was kept. */
      readonly bestScore: number | null;
    }
  | { readonly kind: "failed"; readonly tries: number; readonly reason: string }
  | { readonly kind: "could-not-start"; readonly reason: string };

/** An Experiment ended by itself, after its last try as a user asked, or couldn't start. */
export class ExperimentCameOut extends DomainEvent {
  constructor(
    readonly projectId: string,
    readonly experimentId: string,
    readonly title: string,
    readonly outcome: ExperimentOutcome,
  ) {
    super();
  }
}

/** An Experiment was set up, changed or removed, or got or lost its final check. */
export class ExperimentChanged extends DomainEvent {
  constructor(
    readonly projectId: string,
    readonly experimentId: string,
  ) {
    super();
  }
}
