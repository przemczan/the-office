import { timeMark } from "../../engine/index.domain.js";
import type { FollowedRoute } from "./pipeline-walk.js";
import { PUBLISH_RESULT_NAMES, publishResultOf } from "./publish-result.js";
import { isReadyToPublishGate, READY_TO_PUBLISH_NAME } from "./ready-to-publish-gate.js";
import { isPublishStage, type Stage } from "./stage.js";
import type { EngineRetry, StageOutcome, StageRun } from "./stage-run.js";
import type { TaskMove, TaskQueueStay } from "./task-timeline.js";

/** What happened in each stretch of a Task's Timeline (spec §2.1.8), for its details. */

/** A Stage's name; its key for one no longer in the Task's Pipeline. */
export function timelineStageName(stages: readonly Stage[], stageKey: string): string {
  if (isReadyToPublishGate({ key: stageKey })) return READY_TO_PUBLISH_NAME;
  return stages.find(({ key }) => key === stageKey)?.name ?? stageKey;
}

export function runWords(
  stages: readonly Stage[],
  run: StageRun,
  route: FollowedRoute | undefined,
): string {
  return [
    outcomeWords(stages, run),
    ...(route?.to ? [`Went on to ${timelineStageName(stages, route.to)}.`] : []),
    ...engineRetryWords(run.engineRetries ?? []),
  ].join(" ");
}

function outcomeWords(stages: readonly Stage[], run: StageRun): string {
  const { outcome } = run;
  if (!outcome) return "Running now.";
  const stage = stages.find(({ key }) => key === run.stageKey);
  const published = stage && isPublishStage(stage) ? publishResultOf(run) : undefined;
  if (published) return `${PUBLISH_RESULT_NAMES[published]}.`;
  switch (outcome.status) {
    case "done":
      return stage?.kind === "script" ? "Passed." : "Done.";
    case "needs-decision":
      return "Asked a Decision.";
    case "failed":
      return failedWords(outcome);
  }
}

function failedWords(outcome: Extract<StageOutcome, { status: "failed" }>): string {
  switch (outcome.interrupted) {
    case "pause":
      return "Paused.";
    case "stop":
      return "Stopped.";
    case "alarm":
      return "Held by the fire alarm.";
    case "restart":
      return "The Office restarted during it.";
    case "usage-window":
      return "Its engine refused a turn, as a usage window was used up.";
    case undefined:
      return "Failed.";
  }
}

function engineRetryWords(retries: readonly EngineRetry[]): string[] {
  const last = retries.at(-1);
  if (!last) return [];
  const times = retries.length === 1 ? "once" : `${retries.length} times`;
  return [
    `Its engine tried a call again ${times}, last at ${timeMark(last.at, "short")}: ${last.reason}`,
  ];
}

export function runEnvironmentWaitWords(): string {
  return "It waited for a run environment.";
}

export function gateWords(stages: readonly Stage[], { gateAction }: StageRun): string {
  if (!gateAction) return "It waits for you at the Gate.";
  const { person, byUser } = gateAction;
  const who = person?.inAutoMode ? "Auto mode" : (byUser?.name ?? "The user");
  switch (gateAction.kind) {
    case "continue":
      return `${who} let it continue.`;
    case "send-back":
      return `${who} sent it back to ${timelineStageName(stages, gateAction.stageKey)}.`;
    case "drop":
      return `${who} dropped the Task.`;
  }
}

export function decisionWords(question: string): string {
  return `The Decision “${question}”`;
}

export function consultationWords(consultant: string, question: string): string {
  return `A Consultation with ${consultant}: “${question}”`;
}

/** Why it was held: who parked it, the used-up window that held `held`, the run then, or who paused it. */
export function pausedWords({ to, by }: TaskMove, held: StageRun | undefined): string {
  if (to === "parked") return `Parked by ${by}.`;
  const refused = held?.outcome?.status === "failed" ? held.outcome.refused : undefined;
  if (refused) {
    return `The ${refused.windowWords} of ${refused.engineName} was used up until ${timeMark(refused.resetsAt, "short")}.`;
  }
  return `Paused by ${by}.`;
}

export function queueWords(waits: TaskQueueStay["waits"]): string {
  const reasons = waits.map((wait) => wait.reasons.join(" ")).filter((words) => words !== "");
  return reasons.length === 0 ? "It waited for its turn." : reasons.join(" Then: ");
}

export function noRecordWords(
  stages: readonly Stage[],
  before: StageRun | undefined,
  after: StageRun | undefined,
): string {
  const name = ({ stageKey }: StageRun): string => timelineStageName(stages, stageKey);
  const when =
    before && after
      ? ` between ${name(before)} and ${name(after)}`
      : before
        ? ` after ${name(before)}`
        : after
          ? ` before ${name(after)}`
          : "";
  return `It stood still${when}, and The Office has no reason kept.`;
}
