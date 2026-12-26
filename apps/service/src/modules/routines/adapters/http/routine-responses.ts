import type {
  Routine as RoutineResponse,
  RoutineEngine as RoutineEngineResponse,
  RoutineRun as RoutineRunResponse,
  RoutineRunResult,
  RoutineSchedule,
  TaskRoutineFinding,
} from "@the-office/contracts";
import type { FindingOrigin } from "../../application/routine-findings.js";
import type { RoutineRead } from "../../application/routines.js";
import type { RoutineEngine } from "../../domain/routine-problems.js";
import {
  quietResultOf,
  type RoutineRunRead,
  type RunTaskStatus,
} from "../../domain/routine-run.js";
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
    lastRun: read.runs.last ? routineRunResponse(read.runs.last) : null,
    openRun: read.runs.open ? routineRunResponse(read.runs.open) : null,
  };
}

export function routineRunResponse(read: RoutineRunRead): RoutineRunResponse {
  const { run, task } = read;
  // A Skipped run's Task is another run's, whose times and tokens aren't its own.
  const own = run.start.kind === "skipped" ? undefined : task;
  return {
    id: run.id,
    number: run.number,
    dueAt: run.dueAt.toISOString(),
    dueTimes: run.dueTimes,
    ranBy: run.ranBy
      ? { name: run.ranBy.kind === "user" ? run.ranBy.user.name : run.ranBy.name }
      : null,
    task: own ? { id: own.taskId, title: own.title } : null,
    result: resultOf(read),
    findings: read.findings.map(({ how, task: { id, title } }) => ({ how, task: { id, title } })),
    startedAt: own?.startedAt?.toISOString() ?? null,
    endedAt: own?.endedAt?.toISOString() ?? null,
    tokens: own?.tokens ?? 0,
  };
}

export function taskRoutineFindingResponse(origin: FindingOrigin | undefined): TaskRoutineFinding {
  if (!origin) return { finding: null };
  const { routine, runNumber, foundAgainBy, cameBackFrom } = origin;
  return {
    finding: {
      routine: { id: routine.id, title: routine.title, projectId: routine.projectId },
      runNumber,
      foundAgainBy: [...foundAgainBy],
      cameBackFrom: cameBackFrom ? { id: cameBackFrom.id, title: cameBackFrom.title } : null,
    },
  };
}

function resultOf(read: RoutineRunRead): RoutineRunResult {
  const {
    run: { start },
    task,
  } = read;
  const quiet = quietResultOf(read);
  if (quiet) return { kind: quiet };
  switch (start.kind) {
    case "skipped":
      return { kind: "skipped", openTask: task ? { id: task.taskId, title: task.title } : null };
    case "could-not-start":
      return { kind: "could-not-start", reasons: [...start.reasons] };
    case "opening":
      return task ? taskResult(task.status) : { kind: "queued", reasons: [] };
    case "opened":
      // Its Task is gone only with what it was: nothing of it is open or published.
      return task ? taskResult(task.status) : { kind: "dropped" };
  }
}

function taskResult(status: RunTaskStatus): RoutineRunResult {
  switch (status.state) {
    case "queued":
    case "parked":
      return { kind: status.state, reasons: [...status.reasons] };
    case "published": {
      const { kind, commit, pullRequestUrl = null } = status.published;
      return { kind: "published", published: { kind, commit, pullRequestUrl } };
    }
    default:
      return { kind: status.state };
  }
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
