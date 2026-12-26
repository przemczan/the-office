import type { Experiment, ExperimentFinalCheckAnswer, RoutineEngine } from "@the-office/contracts";
import type { ExperimentRead } from "../../application/experiments.js";
import type { FinalCheckRead } from "../../application/final-checks.js";
import type { ExperimentEngine } from "../../domain/experiment-problems.js";
import { setupOf } from "../../domain/experiment.js";
import { experimentProgressResponse } from "./experiment-try-responses.js";
import { experimentStartResponse } from "./experiment-start-response.js";

export function experimentResponse(read: ExperimentRead): Experiment {
  const { experiment, hasFinalCheck, personName, engine, cannotStart, hold } = read;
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
  return { finalCheck: read.finalCheck ?? null, problems: [...read.problems] };
}
