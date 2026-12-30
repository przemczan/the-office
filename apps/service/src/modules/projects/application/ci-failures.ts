import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { isNewerRun, type CiWorkflowStanding } from "../domain/ci-failure.js";
import { CiFailureNotTheCodes, CiFailuresChanged } from "../domain/ci-failure-events.js";
import { orderOf, type CiFailure, type NotTheCodes } from "../domain/ci-failure-record.js";
import { CiFailureRepository } from "../ports/ci-failure-repository.js";

/** The failed CI runs of a Task, as its record shows them. */
export interface CiFailuresOfTask {
  /** The one it was opened for first, then those that joined it. */
  readonly runs: readonly [CiFailure, ...CiFailure[]];
  /** The newest run that passed after every one of `runs`; null when none did. */
  readonly passedSince: CiWorkflowStanding["lastPassed"];
}

/** Reads the failed CI runs kept, and keeps that one isn't the code's (spec §2.1.1). */
@Injectable()
export class CiFailures {
  constructor(
    private readonly failures: CiFailureRepository,
    private readonly events: EventBus,
  ) {}

  /** Undefined for a Task no failed CI run opened. */
  async ofTask(taskId: string): Promise<CiFailuresOfTask | undefined> {
    const [first, ...joined] = await this.failures.ofTask(taskId);
    if (first === undefined) return undefined;
    const { lastPassed } = await this.failures.standingOf(first);
    const passed =
      lastPassed !== null &&
      [first, ...joined].every((failure) => isNewerRun(lastPassed, orderOf(failure)));
    return { runs: [first, ...joined], passedSince: passed ? lastPassed : null };
  }

  /** What is kept of these runs, by their Project's id, each by its run and attempt. */
  ofRunsInProjects(runIds: ReadonlyMap<string, readonly number[]>): Promise<readonly CiFailure[]> {
    return this.failures.ofRunsInProjects(runIds);
  }

  /** Keeps why the Task's failure isn't the code's, once the Task is Dropped for it, and tells. */
  async reportNotTheCodes(taskId: string, why: NotTheCodes): Promise<void> {
    const record = await this.ofTask(taskId);
    if (record === undefined) throw new Error(`No failed CI run opened the Task ${taskId}.`);
    await this.failures.markNotTheCodes(taskId, why);
    const [{ projectId, workflow, branch, runNumber, url }] = record.runs;
    await this.events.publish(
      new CiFailureNotTheCodes(projectId, taskId, { workflow, branch, runNumber, url }, why),
    );
    await this.events.publish(new CiFailuresChanged(projectId));
  }
}
