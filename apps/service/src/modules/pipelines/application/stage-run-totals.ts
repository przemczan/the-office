import { Injectable } from "@nestjs/common";
import {
  StageRunRepository,
  type StartedStageRun,
  type TaskStart,
  type TaskTokens,
} from "../ports/stage-run-repository.js";

/** The Stage runs started since a moment, across every Task or each Task's own, for Stats (spec 2.11). */
@Injectable()
export class StageRunTotals {
  constructor(private readonly runs: StageRunRepository) {}

  /** Each run started at or after `since`, with its tokens and whether it retried its Stage. */
  since(since: Date): Promise<readonly StartedStageRun[]> {
    return this.runs.startedSince(since);
  }

  /** The tokens of each Task's runs since its own moment; a Task with no run since is left out. */
  tokensSince(starts: readonly TaskStart[]): Promise<readonly TaskTokens[]> {
    return this.runs.tokensSince(starts);
  }
}
