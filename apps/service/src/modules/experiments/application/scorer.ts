import { stripVTControlCharacters } from "node:util";
import { Injectable, Logger } from "@nestjs/common";
import {
  judgedStep,
  stepsOf,
  type Reading,
  type ScoringPlace,
  type ScoringPlan,
  type ScoringStep,
  type StepEnd,
  type StepFailure,
} from "../domain/scoring.js";

/** Where a scoring's runs are kept, so that each caller keeps its own where it may be read. */
export interface ScoringLog {
  /** A run began; answers its id. */
  began(position: number, step: ScoringStep): Promise<string>;
  ended(
    runId: string,
    end: {
      readonly exitCode: number | null;
      readonly readings: readonly Reading[];
      readonly failed: boolean;
      /** What it printed, cut to its end and ready to be kept. */
      readonly output: string;
    },
  ): Promise<void>;
}

/** How a scoring ended; one that was stopped left its last run with no end. */
export type ScoringEnd =
  | { readonly kind: "scored"; readonly readings: readonly Reading[] }
  | {
      readonly kind: "failed";
      readonly runId: string;
      readonly failure: StepFailure;
      /** What was read before it failed. */
      readonly readings: readonly Reading[];
    }
  | { readonly kind: "stopped" };

/** Some of a plan's steps. */
export interface ScoringPart {
  readonly steps: readonly ScoringStep[];
  /** Readings from before, such as the start's, whose units these must keep. */
  readonly earlier: readonly Reading[];
}

/** The end of a run's output that is kept (spec 2.21, "Output kept"). */
const KEPT_OUTPUT_BYTES = 256 * 1024;
const MINUTE_MS = 60_000;

/**
 * Scores a version of the code (spec 2.21, "The score command"): runs every command of the plan in
 * order, or the `part` of them asked for, and stops at the first that fails or prints no score.
 */
@Injectable()
export class Scorer {
  private readonly logger = new Logger(Scorer.name);

  async score(
    plan: ScoringPlan,
    place: ScoringPlace,
    log: ScoringLog,
    signal: AbortSignal,
    { steps, earlier }: ScoringPart = { steps: stepsOf(plan), earlier: [] },
  ): Promise<ScoringEnd> {
    const readings: Reading[] = [];
    for (const [position, step] of steps.entries()) {
      if (signal.aborted) return { kind: "stopped" };
      const runId = await log.began(position, step);
      const end = await place
        .run({
          kind: step.kind,
          commandLine: step.command.commandLine,
          timeoutMs: step.timeLimitMinutes * MINUTE_MS,
          signal,
        })
        .catch((error: unknown) => this.couldNotRun(step, error));
      const { outcome, exitCode, output } = end;
      if (outcome === "stopped" || signal.aborted) return { kind: "stopped" };
      const judged = judgedStep(plan, step, { outcome, exitCode, output }, [
        ...earlier,
        ...readings,
      ]);
      readings.push(...judged.readings);
      await log.ended(runId, {
        exitCode: exitCode ?? null,
        readings: judged.readings,
        failed: judged.failure !== undefined,
        output: keptOutput(output),
      });
      if (judged.failure) return { kind: "failed", runId, failure: judged.failure, readings };
      if (step.command.isInstall) await place.installed();
    }
    return { kind: "scored", readings };
  }

  /** So that the run ends with why, rather than being kept as one that still goes on. */
  private couldNotRun({ command }: ScoringStep, error: unknown): StepEnd {
    this.logger.error(`The command ${command.name} of a scoring couldn't run.`, error);
    const output = error instanceof Error ? error.message : String(error);
    return { outcome: "could-not-run", exitCode: undefined, output };
  }
}

/** Without colour codes, and without NUL, which a text column can't hold. */
export function keptOutput(output: string): string {
  const bytes = Buffer.from(stripVTControlCharacters(output).replaceAll("\0", ""));
  if (bytes.length <= KEPT_OUTPUT_BYTES) return bytes.toString();
  let from = bytes.length - KEPT_OUTPUT_BYTES;
  // Never from the middle of a character: a continuation byte is 10xxxxxx.
  while (((bytes[from] ?? 0) & 0xc0) === 0x80) from += 1;
  return bytes.subarray(from).toString();
}
