import { Injectable } from "@nestjs/common";
import { ExperimentNotFound } from "../domain/experiment-not-found.js";
import type { Try, TryRun } from "../domain/experiment-try.js";
import { TryNotFound } from "../domain/try-not-found.js";
import { ExperimentCheckouts, type VersionChanges } from "../ports/experiment-checkouts.js";
import { ExperimentRepository, type KeptExperiment } from "../ports/experiment-repository.js";
import { ScoringRunRepository } from "../ports/scoring-run-repository.js";
import { TryRepository } from "../ports/try-repository.js";

const NO_CHANGES: VersionChanges = { files: [], diff: "", diffCut: false };

/** An Experiment's tries as its page shows them (spec 2.21, "What is kept"). */
@Injectable()
export class TryReads {
  constructor(
    private readonly repository: ExperimentRepository,
    private readonly tries: TryRepository,
    private readonly runs: ScoringRunRepository,
    private readonly checkouts: ExperimentCheckouts,
  ) {}

  /** As they came; throws ExperimentNotFound. */
  async all(id: string): Promise<readonly Try[]> {
    await this.kept(id);
    return this.tries.of(id);
  }

  /** Throws ExperimentNotFound, or TryNotFound. */
  async one(id: string, number: number): Promise<{ made: Try; runs: readonly TryRun[] }> {
    const made = await this.made(id, number);
    return { made, runs: await this.runs.ofTry(id, number) };
  }

  /** What the try changed: alone, or with every try kept before it, since the start. */
  async changes(id: string, number: number, of: "try" | "all"): Promise<VersionChanges> {
    const { experiment, start } = await this.kept(id);
    const { commit, parent } = await this.made(id, number);
    const from = of === "try" ? parent : start?.commit;
    if (!commit || !from) return NO_CHANGES;
    return this.checkouts.changesBetween(experiment, from, commit);
  }

  private async made(id: string, number: number): Promise<Try> {
    const made = (await this.all(id)).find((each) => each.number === number);
    if (!made) throw new TryNotFound(number);
    return made;
  }

  private async kept(id: string): Promise<KeptExperiment> {
    const kept = await this.repository.find(id);
    if (!kept) throw new ExperimentNotFound(id);
    return kept;
  }
}
