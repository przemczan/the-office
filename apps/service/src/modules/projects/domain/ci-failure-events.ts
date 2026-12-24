import { DomainEvent } from "../../../platform/events/domain-event.js";
import type { NotTheCodes } from "./ci-failure-record.js";

/** What Work › CI runs or a Task shows of a Project's failed CI runs changed. */
export class CiFailuresChanged extends DomainEvent {
  constructor(readonly projectId: string) {
    super();
  }
}

/** The run a Notification of a failed CI run is about. */
export interface NotifiedCiRun {
  readonly workflow: string;
  readonly branch: string;
  readonly runNumber: number;
  readonly url: string;
}

/**
 * A Workflow failed on a branch again after as many Tasks in a row as The Office makes: it makes no
 * more until a run passes. Published once for each time it stops.
 */
export class CiFailureLimitReached extends DomainEvent {
  constructor(
    readonly projectId: string,
    readonly run: NotifiedCiRun,
  ) {
    super();
  }
}

/** The Planner reported that a Task's failed CI run isn't the code's; the Task is Dropped. */
export class CiFailureNotTheCodes extends DomainEvent {
  constructor(
    readonly projectId: string,
    readonly taskId: string,
    readonly run: NotifiedCiRun,
    readonly why: NotTheCodes,
  ) {
    super();
  }
}
