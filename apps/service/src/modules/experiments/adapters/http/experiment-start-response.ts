import type { ExperimentStart, ExperimentStartRun } from "@the-office/contracts";
import type { ExperimentRead } from "../../application/experiments.js";
import type { ScoringRun } from "../../domain/experiment-start.js";
import { checkResult, measured, stepsOf, type ScoringStep } from "../../domain/scoring.js";

/** The start with every run it has planned, those to come included; null while there is none. */
export function experimentStartResponse({
  start,
  startRuns,
}: Pick<ExperimentRead, "start" | "startRuns">): ExperimentStart | null {
  if (!start) return null;
  const { startedAt, plan, commit, scoredAt, failure } = start;
  const byPosition = new Map(startRuns.map((run) => [run.position, run]));
  const readings = startRuns.flatMap(({ end }) => end?.readings ?? []);
  return {
    startedAt: startedAt.toISOString(),
    commit,
    scoredAt: scoredAt?.toISOString() ?? null,
    runs: stepsOf(plan).map((step, position) => runResponse(step, byPosition.get(position))),
    score: measured(readings, null) ?? null,
    checks: plan.checks.map(({ check, command }, place) => ({
      check,
      commandName: command?.name ?? null,
      state: checkResult(plan, place, startRuns),
      number: measured(readings, place) ?? null,
    })),
    failure: failure && {
      reason: failure.reason,
      runId: failure.runId,
      labelNotFound: failure.labelNotFound ?? null,
    },
  };
}

function runResponse(step: ScoringStep, run: ScoringRun | undefined): ExperimentStartRun {
  return {
    id: run?.id ?? null,
    kind: step.kind,
    check: step.check,
    commandName: step.command.name,
    commandLine: step.command.commandLine,
    run: step.run,
    runs: step.runs,
    state: stateOf(run),
    startedAt: run?.startedAt.toISOString() ?? null,
    endedAt: run?.end?.endedAt.toISOString() ?? null,
    exitCode: run?.end?.exitCode ?? null,
    readings: [...(run?.end?.readings ?? [])],
  };
}

function stateOf(run: ScoringRun | undefined): ExperimentStartRun["state"] {
  if (!run) return "to-come";
  if (!run.end) return "running";
  return run.end.failed ? "failed" : "done";
}
