import type {
  Experiment,
  ExperimentFinalCheckAnswer,
  ExperimentFinalCheckRun,
  RoutineEngine,
} from "@the-office/contracts";
import type { ExperimentRead } from "../../application/experiments.js";
import type { FinalCheckRead } from "../../application/final-checks.js";
import type { ExperimentEngine } from "../../domain/experiment-problems.js";
import type { FinalCheckRun } from "../../domain/final-check-run.js";
import { setupOf } from "../../domain/experiment.js";
import { experimentProgressResponse } from "./experiment-try-responses.js";
import { experimentStartResponse } from "./experiment-start-response.js";

export function experimentResponse(read: ExperimentRead): Experiment {
  const { experiment, hasFinalCheck, finalCheckHasRun, personName, engine, cannotStart, hold } =
    read;
  const setup = setupOf(experiment);
  return {
    ...setup,
    commandsBefore: [...setup.commandsBefore],
    checks: [...setup.checks],
    filesThatMayChange: [...setup.filesThatMayChange],
    lockedFiles: [...setup.lockedFiles],
    id: experiment.id,
    projectId: experiment.projectId,
    state: experiment.state,
    setUpBy: { name: experiment.setUpBy.name },
    createdAt: experiment.createdAt.toISOString(),
    changedAt: experiment.changedAt.toISOString(),
    personName: personName ?? null,
    engine: experimentEngineResponse(engine),
    hasFinalCheck,
    finalCheckHasRun,
    cannotStart: [...cannotStart],
    heldBy: hold?.reason ?? null,
    heldUntil: hold?.until?.toISOString() ?? null,
    heldFor: hold?.heldFor ?? null,
    gaveWay: read.progress.gaveWay,
    start: experimentStartResponse(read),
    progress: experimentProgressResponse(read),
  };
}

export function experimentEngineResponse(
  engine: ExperimentEngine | undefined,
): RoutineEngine | null {
  if (!engine) return null;
  const { engineId, name, measure } = engine;
  return {
    engineId,
    name,
    measure:
      measure.kind === "usage-windows"
        ? {
            kind: measure.kind,
            fiveHour: measure.fiveHour ?? null,
            sevenDay: measure.sevenDay ?? null,
          }
        : {
            kind: measure.kind,
            tokens: measure.tokens ?? null,
            dollars: measure.dollars ?? null,
          },
  };
}

export function finalCheckResponse(read: FinalCheckRead): ExperimentFinalCheckAnswer {
  const { atStart, atEnd, askedAt } = read.record;
  return {
    finalCheck: read.finalCheck ?? null,
    problems: [...read.problems],
    atStart: atStart && finalCheckRunResponse(atStart),
    atEnd: atEnd && atEnd.map(finalCheckRunResponse),
    isAskedFor: askedAt !== null,
    canRun: read.canRun,
  };
}

function finalCheckRunResponse(run: FinalCheckRun): ExperimentFinalCheckRun {
  const { id, tryNumber, startedAt, endedAt, score, holdsUp, failure } = run;
  return {
    id,
    tryNumber,
    state:
      startedAt === null
        ? "to-come"
        : endedAt === null
          ? "running"
          : failure === null
            ? "done"
            : "failed",
    startedAt: startedAt?.toISOString() ?? null,
    endedAt: endedAt?.toISOString() ?? null,
    score,
    holdsUp,
    failure,
  };
}
