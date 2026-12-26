import { Injectable } from "@nestjs/common";
import { ExperimentNotFound } from "../domain/experiment-not-found.js";
import type { Try, TryRun } from "../domain/experiment-try.js";
import { taskOfTry, type TaskOfTry } from "../domain/try-task.js";
import { TryNotFound } from "../domain/try-not-found.js";
import { ExperimentCheckouts, type VersionChanges } from "../ports/experiment-checkouts.js";
import { ExperimentRepository, type KeptExperiment } from "../ports/experiment-repository.js";
import { ExperimentTasks } from "../ports/experiment-tasks.js";
import { ScoringRunRepository } from "../ports/scoring-run-repository.js";
import { TryRepository } from "../ports/try-repository.js";

const NO_CHANGES: VersionChanges = { files: [], diff: "", diffCut: false };

/** A try with the Task made from it, if any. */
export interface TryRead {
  readonly made: Try;
  readonly task: TaskOfTry | undefined;
}

/** An Experiment's tries as its page shows them (spec 2.21, "What is kept"). */
@Injectable()
export class TryReads {
  constructor(
    private readonly repository: ExperimentRepository,
    private readonly tries: TryRepository,
    private readonly runs: ScoringRunRepository,
    private readonly checkouts: ExperimentCheckouts,
    private readonly tasks: ExperimentTasks,
  ) {}

  /** As they came; throws ExperimentNotFound. */
  async all(id: string): Promise<readonly TryRead[]> {
    await this.kept(id);
    const [tries, tasks] = await Promise.all([this.tries.of(id), this.tasks.of(id)]);
    return tries.map((made) => ({ made, task: taskOfTry(tasks, made.number) }));
  }

  /** Throws ExperimentNotFound, or TryNotFound. */
  async one(id: string, number: number): Promise<TryRead & { runs: readonly TryRun[] }> {
    const read = await this.read(id, number);
    return { ...read, runs: await this.runs.ofTry(id, number) };
  }

  /** What the try changed: alone, or with every try kept before it, since the start. */
  async changes(id: string, number: number, of: "try" | "all"): Promise<VersionChanges> {
    const { experiment, start } = await this.kept(id);
    const { commit, parent } = (await this.read(id, number)).made;
    const from = of === "try" ? parent : start?.commit;
    if (!commit || !from) return NO_CHANGES;
    return this.checkouts.changesBetween(experiment, from, commit);
  }

  private async read(id: string, number: number): Promise<TryRead> {
    const read = (await this.all(id)).find(({ made }) => made.number === number);
    if (!read) throw new TryNotFound(number);
    return read;
  }

  private async kept(id: string): Promise<KeptExperiment> {
    const kept = await this.repository.find(id);
    if (!kept) throw new ExperimentNotFound(id);
    return kept;
  }
}
