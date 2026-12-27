import {
  offBoardTaskKindSchema,
  shelfToolAccessKeySchema,
  shelfToolColourSchema,
  shelfToolRequestContentSchema,
  shelfToolIconSchema,
  shelfToolWaitReasonSchema,
  TASK_MADE_FOR,
  taskHolderSchema,
  taskStateSchema,
  type Now as NowResponse,
  type SinceYouLeft as SinceYouLeftResponse,
} from "@the-office/contracts";
import type {
  CurrentStage,
  FireAlarmOnNow,
  Now,
  NeedsYouItem,
  OfficeUpdateTarget,
  RunningTask,
  SinceYouLeft,
  UsageWindow,
  WaitingForYouItem,
} from "../../domain/now.js";
import { toNamedToolResponse } from "./notification-responses.js";

export function toNowResponse(now: Now): NowResponse {
  return {
    needsYou: now.needsYou.map(toNeedsYouResponse),
    waitingForYou: now.waitingForYou.map(toWaitingForYouResponse),
    running: now.running.map(toRunningResponse),
    queue: now.queue.map(({ reasons, shortReasons, usageShortReasons, madeFor, ...queued }) => ({
      ...queued,
      madeFor: toMadeForResponse(madeFor),
      reasons: [...reasons],
      shortReasons: [...shortReasons],
      usageShortReasons: [...usageShortReasons],
    })),
    shaping: now.shaping.map(({ projectIds, shapedBy, since, ...initiative }) => ({
      ...initiative,
      projectIds: [...projectIds],
      shapedBy: shapedBy ?? null,
      since: since.toISOString(),
    })),
    tokensToday: now.tokensToday,
    desks: now.desks,
    usageWindows: now.usageWindows.map(({ engineId, fiveHour, sevenDay }) => ({
      engineId,
      fiveHour: toUsageWindowResponse(fiveHour),
      sevenDay: toUsageWindowResponse(sevenDay),
    })),
    fireAlarm: now.fireAlarm ? toFireAlarmResponse(now.fireAlarm) : null,
  };
}

export function toSinceYouLeftResponse({
  leftAt,
  finished,
  fromTools,
  experiments,
}: SinceYouLeft): SinceYouLeftResponse {
  return {
    leftAt: leftAt?.toISOString() ?? null,
    finished: finished.map(({ occurredAt, ...task }) => ({
      ...task,
      occurredAt: occurredAt.toISOString(),
    })),
    fromTools: fromTools.map(({ tool, messages }) => ({
      tool: toNamedToolResponse(tool),
      messages: messages.map(({ raisedAt, ...message }) => ({
        ...message,
        raisedAt: raisedAt.toISOString(),
      })),
    })),
    experiments: experiments.map(({ occurredAt, ...experiment }) => ({
      ...experiment,
      occurredAt: occurredAt.toISOString(),
    })),
  };
}

function toUsageWindowResponse({
  percentUsed,
  resetsAt,
}: UsageWindow): NowResponse["usageWindows"][number]["fiveHour"] {
  return { percentUsed, resetsAt: resetsAt?.toISOString() ?? null };
}

function toNeedsYouResponse(item: NeedsYouItem): NowResponse["needsYou"][number] {
  const waitingSince = item.waitingSince.toISOString();
  switch (item.kind) {
    case "initiative-decision":
    case "stand-in-choice":
      return { ...item, projectIds: [...item.projectIds], waitingSince };
    case "decision": {
      const { offBoardTask, ...decision } = item;
      return {
        ...decision,
        waitingSince,
        offBoardTask: offBoardTask
          ? {
              kind: offBoardTaskKindSchema.parse(offBoardTask.kind),
              title: offBoardTask.title,
              stageName: offBoardTask.stageName,
              error: offBoardTask.error ?? null,
            }
          : null,
      };
    }
    case "gate":
    case "tool-thread-decision":
      return { ...item, waitingSince };
    case "tool-version": {
      const { id, name, icon, colour, isOn } = item.tool;
      return {
        ...item,
        tool: {
          id,
          name,
          icon: shelfToolIconSchema.parse(icon),
          colour: shelfToolColourSchema.parse(colour),
          state: isOn ? "on" : "switched-off",
        },
        asksFor: item.asksFor.map((key) => shelfToolAccessKeySchema.parse(key)),
        asksForSites:
          item.asksForSites === "whole-internet" ? item.asksForSites : [...item.asksForSites],
        waitsFor: item.waitsFor.map((reason) => shelfToolWaitReasonSchema.parse(reason)),
        waitingSince,
      };
    }
    case "tool-request":
      return {
        ...item,
        tool: {
          ...item.tool,
          icon: shelfToolIconSchema.parse(item.tool.icon),
          colour: shelfToolColourSchema.parse(item.tool.colour),
        },
        content: shelfToolRequestContentSchema.parse(item.content),
        waitingSince,
      };
  }
}

/** What The Office made the Task for, one of the contracts' kinds, or null for none. */
function toMadeForResponse(madeFor: string | undefined): NowResponse["queue"][number]["madeFor"] {
  return TASK_MADE_FOR.find((kind) => kind === madeFor) ?? null;
}

type WaitingForYouResponse = NowResponse["waitingForYou"][number];

function toWaitingForYouResponse(item: WaitingForYouItem): WaitingForYouResponse {
  const projectIds = [...item.projectIds];
  switch (item.kind) {
    case "skill-updates":
      return { ...item, skillNames: [...item.skillNames], projectIds, waitingSince: null };
    case "office-update":
      return {
        ...item,
        target: toTargetResponse(item.target),
        projectIds,
        waitingSince: item.waitingSince.toISOString(),
      };
    case "proposal":
      return {
        ...item,
        home: { ...item.home },
        projectIds,
        waitingSince: item.waitingSince.toISOString(),
      };
    case "pull-request":
    case "shaping-reply":
    case "idea-ready-to-shape":
    case "initiative-ready-to-start":
      return { ...item, projectIds, waitingSince: item.waitingSince.toISOString() };
  }
}

function toTargetResponse(
  target: OfficeUpdateTarget,
): Extract<WaitingForYouResponse, { kind: "office-update" }>["target"] {
  return target.kind === "commit"
    ? { ...target, committedAt: target.committedAt.toISOString() }
    : { ...target, publishedAt: target.publishedAt.toISOString() };
}

function toRunningResponse({
  stage,
  state,
  pausedBy,
  resumesAt,
  madeFor,
  ...task
}: RunningTask): NowResponse["running"][number] {
  return {
    ...task,
    madeFor: toMadeForResponse(madeFor),
    state: taskStateSchema.parse(state),
    pausedBy: pausedBy === undefined ? null : taskHolderSchema.parse(pausedBy),
    resumesAt: resumesAt?.toISOString() ?? null,
    stage: toStageResponse(stage),
  };
}

function toFireAlarmResponse({
  since,
  paused,
  goingOn,
  ...alarm
}: FireAlarmOnNow): NonNullable<NowResponse["fireAlarm"]> {
  return {
    ...alarm,
    since: since.toISOString(),
    goingOn: goingOn.map(({ stage, ...task }) => ({ ...task, stage: toStageResponse(stage) })),
    paused: paused.map(({ stage, resume, ...task }) => ({
      ...task,
      stage: toStageResponse(stage),
      resume: resume ? { ...resume, stageName: resume.stageName ?? null } : null,
    })),
  };
}

function toStageResponse(stage: CurrentStage | undefined): NowResponse["running"][number]["stage"] {
  return stage
    ? {
        key: stage.key,
        name: stage.name,
        role: stage.role ?? null,
        since: stage.since.toISOString(),
      }
    : null;
}
