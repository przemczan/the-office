import { Injectable } from "@nestjs/common";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { ExperimentNotFound } from "../domain/experiment-not-found.js";
import { isOutputRemoved, outputsKeptSince } from "../domain/output-kept.js";
import { ExperimentRepository } from "../ports/experiment-repository.js";
import { FinalCheckRepository } from "../ports/final-check-repository.js";
import { ScoringRunRepository } from "../ports/scoring-run-repository.js";

/** The job that removes the outputs kept long enough. */
export const OUTPUT_SWEEP = "The removal of the Experiments' old outputs";

/** The end of what a run printed; empty, and `removed`, once it was kept long enough. */
export interface RunOutput {
  readonly output: string;
  readonly removed: boolean;
}

/** What the Experiments' runs printed, and how long it is kept (spec 2.21, "Output kept"). */
@Injectable()
export class RunOutputs {
  constructor(
    private readonly experiments: ExperimentRepository,
    private readonly runs: ScoringRunRepository,
    private readonly finalChecks: FinalCheckRepository,
    private readonly schedule: Schedule,
  ) {}

  /**
   * Removes what was kept long enough now, then once a day. Started only by the service's own start,
   * never by a test app.
   */
  start(): void {
    this.schedule.daily(OUTPUT_SWEEP, async () => {
      const before = outputsKeptSince(this.schedule.now());
      await this.runs.removeOutputsOfEnded(before);
      await this.finalChecks.removeOutputsOfEnded(before);
    });
  }

  /** Of a run of its scorings; undefined when it has no such run. Throws ExperimentNotFound. */
  async ofRun(experimentId: string, runId: string): Promise<RunOutput | undefined> {
    const endedAt = await this.endOf(experimentId);
    const output = await this.runs.output(experimentId, runId);
    // Every scoring is over before its Experiment ends.
    return output === undefined ? undefined : this.asKept(output, endedAt, endedAt);
  }

  /** Of a run of its final check, for users alone; as `ofRun` else. */
  async ofFinalCheckRun(experimentId: string, runId: string): Promise<RunOutput | undefined> {
    const endedAt = await this.endOf(experimentId);
    const { atStart, atEnd } = await this.finalChecks.record(experimentId);
    const run = [...(atStart ? [atStart] : []), ...(atEnd ?? [])].find(({ id }) => id === runId);
    return run && this.asKept(run.output, endedAt, run.endedAt);
  }

  private asKept(output: string, experimentEndedAt: Date | null, runEndedAt: Date | null) {
    const removed = isOutputRemoved(experimentEndedAt, runEndedAt, this.schedule.now());
    return { output: removed ? "" : output, removed };
  }

  private async endOf(experimentId: string): Promise<Date | null> {
    const kept = await this.experiments.find(experimentId);
    if (!kept) throw new ExperimentNotFound(experimentId);
    return kept.progress.endedAt;
  }
}
