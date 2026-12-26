import type {
  Routine as RoutineResponse,
  RoutineEngine as RoutineEngineResponse,
  RoutineSchedule,
} from "@the-office/contracts";
import type { RoutineRead } from "../../application/routines.js";
import type { RoutineEngine } from "../../domain/routine-problems.js";
import { fieldsOf } from "../../domain/routine.js";

export function routineResponse(read: RoutineRead): RoutineResponse {
  const { routine } = read;
  const fields = fieldsOf(routine);
  return {
    ...fields,
    id: routine.id,
    projectId: routine.projectId,
    filesToChange: [...fields.filesToChange],
    definitionOfDone: [...fields.definitionOfDone],
    // Kept only once it has no scheduleProblems, which are the contract's own bounds.
    schedule: fields.schedule as RoutineSchedule,
    pipelineName: read.pipelineName ?? null,
    on: routine.onSince !== undefined,
    confirmed: routine.confirmation
      ? { by: routine.confirmation.by, at: routine.confirmation.at.toISOString() }
      : null,
    confirmablePartsSavedAt: routine.confirmablePartsSavedAt.toISOString(),
    nextDue: read.nextDue.map((due) => due.toISOString()),
    switchOnProblems: [...read.switchOnProblems],
    cannotRun: [...read.cannotRun],
    engines: read.engines.map(routineEngineResponse),
  };
}

export function routineEngineResponse({
  engineId,
  name,
  measure,
}: RoutineEngine): RoutineEngineResponse {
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
