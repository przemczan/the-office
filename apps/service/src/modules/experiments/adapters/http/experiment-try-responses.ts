import type {
  ExperimentProgress,
  ExperimentTry,
  ExperimentTryChanges,
  ExperimentTryDetail,
  ExperimentTryRun,
  ExperimentTryTask,
  ExperimentTryTaskDraft,
} from "@the-office/contracts";
import type { ExperimentRead } from "../../application/experiments.js";
import type { TryRead } from "../../application/try-reads.js";
import type { TryTaskDraft } from "../../application/try-tasks.js";
import {
  bestAmong,
  finishedAmong,
  runningAmong,
  type TriesProgress,
  type Try,
  type TryRun,
} from "../../domain/experiment-try.js";
import { nothingBetterInARow } from "../../domain/tries-end.js";
import { improvementNeeded } from "../../domain/try-comparison.js";
import type { TaskOfTry } from "../../domain/try-task.js";
import type { VersionChanges } from "../../ports/experiment-checkouts.js";

/** How far the tries are; null until the start is scored. */
export function experimentProgressResponse({
  experiment,
  start,
  progress,
  tries,
}: ExperimentRead): ExperimentProgress | null {
  if (!start?.scoredAt) return null;
  const finished = finishedAmong(tries);
  const { threadId, varying, spread, tokensSpent, stopAfterTry } = progress;
  return {
    threadId,
    finished: finished.map(({ number, result, standing }) => ({ number, result, standing })),
    running: runningResponse(runningAmong(tries)),
    best: bestResponse(bestAmong(tries)),
    nothingBetterInARow: nothingBetterInARow(finished.map(({ result }) => result)),
    varying,
    spread,
    improvementNeeded: improvementNeeded(experiment.smallestImprovement, { varying, spread }),
    tokensSpent,
    stopAfterTry,
    inFinalCheck: progress.endReason !== null && progress.endedAt === null,
    end: endResponse(progress),
  };
}

export function experimentTryResponse({ made, task }: TryRead): ExperimentTry {
  const { number, state, result, change, reason, why, score, best, standing, checks } = made;
  return {
    number,
    state,
    result,
    startedAt: made.startedAt.toISOString(),
    finishedAt: made.finishedAt?.toISOString() ?? null,
    change,
    reason,
    why,
    score,
    best,
    standing,
    checks: [...checks],
    task: task ? experimentTryTaskResponse(task) : null,
  };
}

export function experimentTryTaskResponse({ id, title, state }: TaskOfTry): ExperimentTryTask {
  return { id, title, state };
}

export function experimentTryTaskDraftResponse(draft: TryTaskDraft): ExperimentTryTaskDraft {
  return { ...draft, conflictedFiles: [...draft.conflictedFiles] };
}

export function experimentTryDetailResponse({
  runs,
  ...read
}: TryRead & { readonly runs: readonly TryRun[] }): ExperimentTryDetail {
  const isScored = read.made.state === "scoring";
  return {
    ...experimentTryResponse(read),
    runs: runs.map((run) => runResponse(run, isScored)),
  };
}

export function experimentTryChangesResponse(changes: VersionChanges): ExperimentTryChanges {
  const { files, diff, diffCut } = changes;
  return {
    files: files.map(({ path, previousPath, lines, deleted }) => ({
      path,
      previousPath: previousPath ?? null,
      lines: lines ?? null,
      deleted,
    })),
    diff,
    diffCut,
  };
}

function runningResponse(running: Try | undefined): ExperimentProgress["running"] {
  if (!running) return null;
  const { number, state, startedAt } = running;
  return {
    number,
    state: state === "scoring" ? "scoring" : "making",
    startedAt: startedAt.toISOString(),
  };
}

function bestResponse(best: Try | undefined): ExperimentProgress["best"] {
  if (!best || best.standing === null) return null;
  const { number, change, standing } = best;
  return { number, change, standing };
}

function endResponse({
  result,
  endReason,
  endedAt,
  endWords,
}: TriesProgress): ExperimentProgress["end"] {
  if (!result || !endedAt) return null;
  return {
    at: endedAt.toISOString(),
    result,
    reason: endReason ?? "",
    agentsWords: endWords,
  };
}

function runResponse(
  { id, step, startedAt, end, ofBest }: TryRun,
  isScored: boolean,
): ExperimentTryRun {
  return {
    id,
    ofBest,
    kind: step.kind,
    check: step.check,
    commandName: step.command.name,
    commandLine: step.command.commandLine,
    run: step.run,
    runs: step.runs,
    state: end ? (end.failed ? "failed" : "done") : isScored ? "running" : "stopped",
    startedAt: startedAt.toISOString(),
    endedAt: end?.endedAt.toISOString() ?? null,
    exitCode: end?.exitCode ?? null,
    readings: [...(end?.readings ?? [])],
  };
}
