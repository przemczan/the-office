import type { TokenKinds } from "./office-day.js";
import type { Notification, NamedTool, ToolMessageOpens } from "./notification.js";
import { latestPerTask, type TaskOutcome, type TaskOutcomeKind } from "./task-outcome.js";

/** A Task as Now shows it, from Work. */
export interface OfficeTask {
  readonly id: string;
  readonly title: string;
  readonly projectId: string;
  readonly state: string;
  /**
   * What holds it Paused apart from the user's own Pause: `alarm` for the fire alarm, `initiative`
   * for its Initiative's Pause, `usage-window` for its engine's used-up usage window; undefined for
   * none.
   */
  readonly pausedBy: string | undefined;
  /** When a Task the usage window paused resumes by itself; undefined otherwise. */
  readonly resumesAt: Date | undefined;
  /** What The Office made it for, if anything, such as `onboard` for an Off-board Task. */
  readonly madeFor?: string | undefined;
}

/** An Initiative as Now reads it, from Work. */
export interface OfficeInitiative {
  readonly id: string;
  readonly name: string;
  /** Shaping, active, done or dropped: Now shows only those in Shaping. */
  readonly state: string;
  /** Shaping counts from here: an Initiative is in Shaping from the moment it is made. */
  readonly createdAt: Date;
}

/** How many of an Initiative's Tasks are in one state in one Project, from Work. */
export interface InitiativeTaskCount {
  readonly projectId: string;
  readonly state: string;
  readonly count: number;
}

/** An Initiative being shaped, as Now's Shaping section shows it. */
export interface ShapingInitiative {
  readonly initiativeId: string;
  readonly title: string;
  /** The Projects its Tasks so far are in, in the order its Tasks came. */
  readonly projectIds: readonly string[];
  /** Who holds Shapes Initiatives, by their Role's key; undefined while nobody does. */
  readonly shapedBy: string | undefined;
  readonly taskCount: number;
  readonly since: Date;
}

/** The fire alarm, from Work: off, or on since it was sounded. */
/** How the fire alarm was sounded (spec §2.8), strictest first. */
export type NowFireAlarmWay = "asap" | "after-stages" | "after-tasks";

export type NowFireAlarm =
  | { readonly on: false }
  | { readonly on: true; readonly since: Date; readonly way: NowFireAlarmWay };

/** How a Task the fire alarm paused would go on at the all clear (spec §2.8), from Pipelines. */
export interface TaskResume {
  readonly kind:
    | "continues-warm"
    | "re-caches"
    | "fresh"
    | "script"
    | "publish-finished"
    | "waits-on-you"
    | "goes-on";
  readonly stageName: string | undefined;
  readonly contextTokens: number;
  readonly briefTokens: number;
  /** What resuming costs, in tokens, before work continues. */
  readonly tokens: number;
}

/**
 * A Decision that waits on the user, from Conversations: on a Task, or on no Task in one of an
 * Initiative's Threads (`initiativeId` set), or in a Thread a Shelf tool started where no user wrote
 * yet (`startedByTool` set).
 */
export interface OpenDecision {
  readonly id: string;
  readonly threadId: string;
  readonly taskId?: string | undefined;
  readonly initiativeId?: string | undefined;
  /** Who asked, by their Role's key; undefined for The Office. */
  readonly roleKey?: string | undefined;
  readonly startedByTool?: { readonly toolId: string; readonly name: string } | undefined;
  readonly askedAt: Date;
}

/**
 * An Off-board Task as Needs you reads it, from Work (spec §2.1, "Off-board Tasks"): `failed`
 * while a Stage out of tries has its Decision open (`decisionId`), `withCto` while the CTO still has
 * it; any other state carries none of these.
 */
export interface OffBoardTaskOnNow {
  readonly taskId: string;
  /** `onboard` or `run-environment-setup`. */
  readonly kind: string;
  readonly title: string;
  readonly status: {
    readonly state: string;
    readonly stageName?: string;
    readonly error?: string | undefined;
    readonly decisionId?: string | undefined;
    readonly withCto?: boolean;
  };
}

/** An Off-board Task's Stage out of tries, whose Decision is now the user's. */
export interface OffBoardTaskFailure {
  readonly kind: string;
  readonly title: string;
  readonly stageName: string;
  readonly error: string | undefined;
}

/** One of a started Task's Stages with where it stands and its runs, oldest first, from Pipelines. */
export interface StageOfTask {
  readonly stage: {
    readonly key: string;
    readonly name: string;
    readonly kind: string;
    /** The Role whose person works an Agent Stage; other kinds have none. */
    readonly role?: string;
  };
  readonly state: string;
  /** For an Agent Stage naming a duty rather than a Role, the Role working it, if anyone does. */
  readonly workedBy?: string;
  readonly runs: readonly {
    readonly startedAt: Date;
    readonly endedAt: Date | undefined;
    /** The Decisions kept on the run, of which a Gate's own in Auto mode (`kind` "gate"). */
    readonly decisions?: readonly { readonly kind: string; readonly answer?: unknown }[];
  }[];
}

/** One of an account's usage windows, from the Engine. */
export interface UsageWindow {
  readonly percentUsed: number;
  /** Undefined while the window has not begun. */
  readonly resetsAt: Date | undefined;
}

/** One engine's account's usage windows. */
export interface EngineUsageWindows {
  readonly engineId: string;
  readonly fiveHour: UsageWindow;
  readonly sevenDay: UsageWindow;
}

export interface WaitingDecision {
  readonly kind: "decision";
  readonly decisionId: string;
  readonly taskId: string;
  /** The Task's, so the Project filter can narrow what waits. */
  readonly projectId: string;
  readonly waitingSince: Date;
  /**
   * Set for an Off-board Task's out-of-tries Decision once it is the user's, the CTO having handed
   * it on; undefined for any other Decision, an Off-board Task's other questions too.
   */
  readonly offBoardTask: OffBoardTaskFailure | undefined;
}

/** A Decision on no Task, waiting in an Initiative's shaping or planning Thread. */
export interface WaitingInitiativeDecision {
  readonly kind: "initiative-decision";
  readonly decisionId: string;
  readonly initiativeId: string;
  /** The Initiative's Thread it waits in, where it is answered. */
  readonly threadId: string;
  /** The Projects the Initiative spans, so the Project filter can narrow what waits. */
  readonly projectIds: readonly string[];
  readonly waitingSince: Date;
}

export interface WaitingGate {
  readonly kind: "gate";
  readonly taskId: string;
  readonly projectId: string;
  readonly stageKey: string;
  readonly waitingSince: Date;
}

/**
 * A Stage held as its engine's usage window was used up, waiting for the user's choice of going on
 * on a Stand-in Engine now or waiting for the reset (spec 5.4), from Pipelines.
 */
export interface StandInChoiceWaiting {
  readonly taskId: string;
  readonly projectId: string;
  readonly waitingSince: Date;
  /** The used-up window's reset, as an ISO time. */
  readonly resetsAt: string;
  /** The Stand-in Engine it would move to now; null while none has room. */
  readonly standInNow: { readonly engineName: string } | null;
  /** The Stand-in Engine that had room as the Stage was held. */
  readonly asked: { readonly engineName: string };
}

/**
 * The Office's own Decision on every Stage waiting for the user's choice of a Stand-in Engine: one
 * item for them all, however many wait.
 */
export interface WaitingStandInChoices {
  readonly kind: "stand-in-choice";
  /** The Projects of the waiting Stages' Tasks, so the Project filter can narrow what waits. */
  readonly projectIds: readonly string[];
  /** The oldest waiting Stage's. */
  readonly waitingSince: Date;
  readonly count: number;
}

/** A version of a Shelf tool that waits for the user's review (spec §2.19), from the Tool shelf. */
export interface ToolVersionWaiting {
  readonly tool: {
    readonly id: string;
    readonly name: string;
    readonly icon: string;
    readonly colour: string;
    /** Null while it is on. */
    readonly switchedOff: object | null;
  };
  readonly version: number;
  readonly madeAt: Date;
  /** What it asks for beyond what the tool is allowed now. */
  readonly asksFor: readonly string[];
  /** The sites it asks for beyond those the tool may reach now. */
  readonly asksForSites: readonly string[] | "whole-internet";
  /** Why else it waits. */
  readonly waitsFor: readonly ToolVersionWaitReason[];
}

export type ToolVersionWaitReason =
  | { readonly kind: "maker-lacks"; readonly lacks: readonly string[] }
  | { readonly kind: "older-data"; readonly by: string }
  | { readonly kind: "made-from-waiting"; readonly version: number };

export interface WaitingToolVersion extends Omit<ToolVersionWaiting, "madeAt" | "tool"> {
  readonly kind: "tool-version";
  readonly tool: Omit<ToolVersionWaiting["tool"], "switchedOff"> & { readonly isOn: boolean };
  /** When the version was made. */
  readonly waitingSince: Date;
}

/**
 * What a Shelf tool asked first from the background, an Idea or a Task to create, change, drop or
 * start, or a question to a person, which waits for the user's answer (spec §2.19), from the Tool shelf.
 */
export interface ToolRequestWaiting {
  readonly id: string;
  readonly toolId: string;
  readonly toolName: string;
  readonly toolIcon: string;
  readonly toolColour: string;
  /** The whole of it as it would be made, which the contracts' schema reads. */
  readonly content:
    | { readonly record: "idea" | "task" }
    | {
        readonly record: "change" | "drop" | "start";
        readonly of: "task" | "idea";
        /** The record's own title. */
        readonly title: string;
      }
    | { readonly record: "question"; readonly person: { readonly name: string } };
  readonly askedAt: Date;
  /** Past it, it can't be answered any more. */
  readonly answerableUntil: Date;
}

export interface WaitingToolRequest {
  readonly kind: "tool-request";
  readonly requestId: string;
  readonly tool: Omit<ToolVersionWaiting["tool"], "switchedOff">;
  readonly content: ToolRequestWaiting["content"];
  /** When the tool asked. */
  readonly waitingSince: Date;
}

/**
 * A Decision or a held call in a Thread a Shelf tool started, while no user wrote there (spec
 * §2.19.1, "Off limits to every tool"), answered in the Thread.
 */
export interface WaitingToolThreadDecision {
  readonly kind: "tool-thread-decision";
  readonly decisionId: string;
  readonly threadId: string;
  /** Whose chat the Thread is in, who waits. */
  readonly roleKey: string;
  /** The tool by its name as it asked. */
  readonly tool: { readonly id: string; readonly name: string };
  readonly waitingSince: Date;
}

/** What waits on the user. A message from a person joins with tier 2 (the user's answer of 2026-10-27). */
export type NeedsYouItem =
  | WaitingDecision
  | WaitingInitiativeDecision
  | WaitingGate
  | WaitingStandInChoices
  | WaitingToolVersion
  | WaitingToolRequest
  | WaitingToolThreadDecision;

/** Where a Proposal's Thread lives, from Conversations. */
export type ProposalHome =
  | { readonly kind: "chat"; readonly roleKey: string }
  | { readonly kind: "task"; readonly taskId: string }
  | { readonly kind: "initiative"; readonly initiativeId: string };

/** A Proposal not yet applied or declined, from Conversations. */
export interface OpenProposal {
  readonly id: string;
  readonly threadId: string;
  /** Who drafted it, by their Role's key. */
  readonly draftedBy: string;
  readonly draftedAt: Date;
  readonly home: ProposalHome;
  /** The Skill whose update it drafts, for a skill update; undefined for any other change. */
  readonly skillUpdate: string | undefined;
}

/** An open pull request whose checks fail or which has conflicts, from Projects. */
export interface PullRequestNeedingAttention {
  readonly id: string;
  readonly projectId: string;
  readonly taskId: string;
  readonly number: number;
  readonly url: string;
  readonly checksFailing: boolean;
  readonly conflicts: boolean;
  /** When its status was last read, or when it was opened before the first read. */
  readonly waitingSince: Date;
}

/** What an Office update would install, from Office-updates. */
export type OfficeUpdateTarget =
  | {
      readonly kind: "commit";
      readonly commit: string;
      readonly shortCommit: string;
      readonly subject: string;
      readonly committedAt: Date;
    }
  | {
      readonly kind: "release";
      readonly version: string;
      readonly name: string;
      readonly publishedAt: Date;
      readonly url: string;
    };

/** The Office update the last check found, while none is scheduled, from Office-updates. */
export interface OfficeUpdateFound {
  readonly target: OfficeUpdateTarget;
  /** When this target was first found. */
  readonly foundAt: Date;
}

/** An Initiative whose shaper has answered and waits on the user's reply, from Conversations. */
export interface ShapingReply {
  readonly initiativeId: string;
  readonly threadId: string;
  /** The shaper, by their Role's key. */
  readonly roleKey: string;
  /** The shaper's last message. */
  readonly answeredAt: Date;
}

export interface WaitingProposal {
  readonly kind: "proposal";
  readonly proposalId: string;
  readonly threadId: string;
  readonly draftedBy: string;
  readonly home: ProposalHome;
  readonly projectIds: readonly string[];
  readonly waitingSince: Date;
}

export interface WaitingPullRequest {
  readonly kind: "pull-request";
  readonly pullRequestId: string;
  readonly taskId: string;
  readonly number: number;
  readonly url: string;
  readonly checksFailing: boolean;
  readonly conflicts: boolean;
  readonly projectIds: readonly string[];
  readonly waitingSince: Date;
}

/** Every installed Skill with an update available, as one item. */
export interface WaitingSkillUpdates {
  readonly kind: "skill-updates";
  readonly skillNames: readonly string[];
  readonly count: number;
  readonly projectIds: readonly string[];
  /** An update has no time it was found. */
  readonly waitingSince: undefined;
}

export interface WaitingOfficeUpdate {
  readonly kind: "office-update";
  readonly target: OfficeUpdateTarget;
  readonly projectIds: readonly string[];
  readonly waitingSince: Date;
}

export interface WaitingShapingReply {
  readonly kind: "shaping-reply";
  readonly initiativeId: string;
  readonly threadId: string;
  readonly roleKey: string;
  readonly projectIds: readonly string[];
  readonly waitingSince: Date;
}

/**
 * An Idea ready to shape or an Initiative ready to start, from Work's waits (spec §2.7, "Ready to
 * shape and ready to start on Now"): its name (an Idea's title), its Projects, and since when.
 */
export interface ReadyRecord {
  readonly id: string;
  readonly name: string;
  /** An Idea's own Project, an Initiative's Tasks' Projects; empty for an Office-wide Idea. */
  readonly projectIds: readonly string[];
  /** When its last wait was met. */
  readonly readySince: Date;
}

export interface WaitingIdeaReadyToShape {
  readonly kind: "idea-ready-to-shape";
  readonly ideaId: string;
  readonly title: string;
  readonly projectIds: readonly string[];
  readonly waitingSince: Date;
}

export interface WaitingInitiativeReadyToStart {
  readonly kind: "initiative-ready-to-start";
  readonly initiativeId: string;
  readonly title: string;
  readonly projectIds: readonly string[];
  readonly waitingSince: Date;
}

/**
 * What waits on the user without blocking anyone (spec §2.4.2, "Waiting for you"). No Project
 * (`projectIds` empty) is Office-wide, shown whatever the Project filter.
 */
export type WaitingForYouItem =
  | WaitingProposal
  | WaitingPullRequest
  | WaitingSkillUpdates
  | WaitingOfficeUpdate
  | WaitingShapingReply
  | WaitingIdeaReadyToShape
  | WaitingInitiativeReadyToStart;

/** The Stage a started Task is at: the one with its latest run. */
export interface CurrentStage {
  readonly key: string;
  readonly name: string;
  readonly role: string | undefined;
  /** When the Stage's latest run started: time in Stage counts from here. */
  readonly since: Date;
}

/** A started Task: at its desk (In progress, Waiting on you or Paused) or Parked, at none. */
export interface RunningTask {
  readonly taskId: string;
  readonly title: string;
  readonly projectId: string;
  readonly state: string;
  /** What holds it Paused, as `OfficeTask.pausedBy` says. */
  readonly pausedBy: string | undefined;
  readonly resumesAt: Date | undefined;
  /** Undefined before its first Stage run. */
  readonly stage: CurrentStage | undefined;
  /** As `OfficeTask.madeFor` says. */
  readonly madeFor: string | undefined;
}

export interface FinishedTask {
  readonly taskId: string;
  readonly title: string;
  readonly projectId: string;
  readonly outcome: TaskOutcomeKind;
  readonly occurredAt: Date;
}

/** A Task in Work's queue for Start, with the waits that hold it, from Work. */
export interface QueuedOnNow {
  readonly taskId: string;
  readonly reasons: readonly string[];
  /** One per reason, in the same order, as Work's queue words them for a card. */
  readonly shortReasons: readonly string[];
  /** The short reasons among `shortReasons` that are usage's, as Work's queue keeps them. */
  readonly usageShortReasons: readonly string[];
}

/** A queued Task as Now shows it: its place, counted from 1, and why it waits. */
export interface QueuedTask {
  readonly taskId: string;
  readonly title: string;
  readonly projectId: string;
  /** As `OfficeTask.madeFor` says. */
  readonly madeFor: string | undefined;
  readonly place: number;
  readonly reasons: readonly string[];
  readonly shortReasons: readonly string[];
  readonly usageShortReasons: readonly string[];
}

/** A Task the fire alarm paused, with how it would go on at the all clear. */
export interface AlarmPausedTask {
  readonly taskId: string;
  readonly title: string;
  readonly projectId: string;
  readonly stage: CurrentStage | undefined;
  /** Undefined while its Stage is still stopping at its safe point. */
  readonly resume: TaskResume | undefined;
}

/** A started Task a softer fire alarm lets go on, with the Stage it is at. */
export interface AlarmGoingOnTask {
  readonly taskId: string;
  readonly title: string;
  readonly projectId: string;
  readonly stage: CurrentStage | undefined;
}

/**
 * The fire alarm while it is on (spec §2.8): stopping until every Stage it holds has reached its
 * safe point, then the plan the all clear follows, each Task resuming unless the user holds or
 * drops it.
 */
export interface FireAlarmOnNow {
  readonly since: Date;
  readonly way: NowFireAlarmWay;
  readonly stopping: boolean;
  /** Each Task it paused, in the order Now runs them. */
  readonly paused: readonly AlarmPausedTask[];
  /**
   * Each started Task a softer way lets go on, In progress or Waiting on you, in the order Now runs
   * them: to the end of its Stage after the current Stages, of its Task after the current Tasks.
   * None under ASAP.
   */
  readonly goingOn: readonly AlarmGoingOnTask[];
  /** What resuming every one of them costs, in tokens. */
  readonly resumeTokens: number;
}

/** The running Tasks against the Office-wide limit (spec §2.2 Defaults). */
export interface Desks {
  readonly inUse: number;
  readonly limit: number;
}

/** Now and the status strip (spec §4): what needs the user, what runs, and the Office's figures. */
export interface Now {
  /** Oldest first. */
  readonly needsYou: readonly NeedsYouItem[];
  /**
   * Oldest first, undated items last. Counted apart: it never adds to Needs you's count or the tab
   * title.
   */
  readonly waitingForYou: readonly WaitingForYouItem[];
  readonly running: readonly RunningTask[];
  /** The queue for Start, first place first (spec §2.1, "A queue for Start"). */
  readonly queue: readonly QueuedTask[];
  /** The Initiatives in Shaping, oldest first (the user's request of 2026-11-15). */
  readonly shaping: readonly ShapingInitiative[];
  readonly tokensToday: TokenKinds;
  readonly desks: Desks;
  /** Each engine's whose account's windows were read, in the order each was first read. */
  readonly usageWindows: readonly EngineUsageWindows[];
  /** Undefined while the fire alarm is off. */
  readonly fireAlarm: FireAlarmOnNow | undefined;
}

/** What one Shelf tool told a user, still open, under the name and mark it had at the latest. */
export interface ToolMessages {
  readonly tool: NamedTool;
  /** Latest first, one at least. */
  readonly messages: readonly {
    readonly id: string;
    readonly line: string;
    readonly opens: ToolMessageOpens;
    readonly raisedAt: Date;
  }[];
}

/**
 * Since you left for one user (spec §4): where it begins, at the start of their own last absence,
 * each Task's and Experiment's latest outcome since then and what tools told them since. Now is
 * shared by every user; this is each one's own.
 */
export interface SinceYouLeft {
  /** Undefined until the user is first seen. */
  readonly leftAt: Date | undefined;
  /** Each Task's latest outcome since the user left, latest first. */
  readonly finished: readonly FinishedTask[];
  /** Each Experiment's latest outcome since the user left, latest first. */
  readonly experiments: readonly FinishedExperiment[];
  /** The tool that spoke last first. */
  readonly fromTools: readonly ToolMessages[];
}

export interface FinishedExperiment {
  readonly experimentId: string;
  readonly projectId: string;
  /** Its Notification's line. */
  readonly line: string;
  readonly occurredAt: Date;
}

/** Nothing yet, for a user never seen. */
export const NEVER_LEFT: SinceYouLeft = {
  leftAt: undefined,
  finished: [],
  experiments: [],
  fromTools: [],
};

/**
 * Since you left from where it begins and the outcomes since then, of the Tasks Work knows, with
 * `experimentsTold`, the Experiments' Notifications raised since, oldest first, and what of
 * `reaching`, the open Notifications that reach the user, tools told them since.
 */
export function sinceYouLeftOf(
  leftAt: Date,
  outcomes: readonly TaskOutcome[],
  tasks: readonly OfficeTask[],
  experimentsTold: readonly Notification[],
  reaching: readonly Notification[],
): SinceYouLeft {
  return {
    leftAt,
    finished: finishedTasksOf(outcomes, tasks),
    experiments: finishedExperimentsOf(experimentsTold),
    fromTools: toolMessagesOf(
      reaching.filter(({ raisedAt }) => raisedAt.getTime() >= leftAt.getTime()),
    ),
  };
}

function toolMessagesOf(notifications: readonly Notification[]): ToolMessages[] {
  const latestFirst = notifications.toSorted(
    (one, other) => other.raisedAt.getTime() - one.raisedAt.getTime(),
  );
  const byTool = new Map<
    string,
    { tool: NamedTool; messages: ToolMessages["messages"][number][] }
  >();
  for (const { id, line, pointsTo, raisedAt } of latestFirst) {
    if (pointsTo.kind !== "tool-message") continue;
    const { tool, opens } = pointsTo;
    const told = byTool.get(tool.id) ?? { tool, messages: [] };
    told.messages.push({ id, line, opens, raisedAt });
    byTool.set(tool.id, told);
  }
  return [...byTool.values()];
}

function finishedExperimentsOf(told: readonly Notification[]): FinishedExperiment[] {
  const latest = new Map<string, FinishedExperiment>();
  for (const { pointsTo, line, raisedAt } of told) {
    if (pointsTo.kind !== "experiment") continue;
    const { experimentId, projectId } = pointsTo;
    latest.set(experimentId, { experimentId, projectId, line, occurredAt: raisedAt });
  }
  return [...latest.values()].toSorted(
    (one, other) => other.occurredAt.getTime() - one.occurredAt.getTime(),
  );
}

export interface StartedTask {
  readonly task: OfficeTask;
  /** Undefined while it has no Stages of its own. */
  readonly stages: readonly StageOfTask[] | undefined;
}

/** What Now is made of, as read from the modules that own each part. */
export interface NowParts {
  readonly started: readonly StartedTask[];
  readonly openDecisions: readonly OpenDecision[];
  /** First place first. */
  readonly queued: readonly QueuedOnNow[];
  /** The Tasks the open Decisions and the queue name, at least. */
  readonly tasks: readonly OfficeTask[];
  /** The Off-board Tasks among those waiting on the user with a Decision open, at least. */
  readonly offBoardTasks: readonly OffBoardTaskOnNow[];
  readonly initiatives: readonly OfficeInitiative[];
  /** Each Initiative's Tasks, by the Initiative's id. */
  readonly initiativeTaskCounts: ReadonlyMap<string, readonly InitiativeTaskCount[]>;
  /** Who holds Shapes Initiatives, by their Role's key; undefined while nobody does. */
  readonly shaper: string | undefined;
  readonly tokensToday: TokenKinds;
  readonly officeWideLimit: number;
  readonly usageWindows: readonly EngineUsageWindows[];
  readonly fireAlarm: NowFireAlarm;
  /** How each Task the alarm paused would resume, by its id; read only while the alarm is on. */
  readonly resumes: ReadonlyMap<string, TaskResume | undefined>;
  readonly standInChoices: readonly StandInChoiceWaiting[];
  readonly toolVersions: readonly ToolVersionWaiting[];
  readonly toolRequests: readonly ToolRequestWaiting[];
  readonly openProposals: readonly OpenProposal[];
  readonly pullRequests: readonly PullRequestNeedingAttention[];
  /** The installed Skills with an update available, by name. */
  readonly skillUpdates: readonly string[];
  /** Undefined while none is found or one is scheduled. */
  readonly officeUpdate: OfficeUpdateFound | undefined;
  /** For the Initiatives in Shaping alone. */
  readonly shapingReplies: readonly ShapingReply[];
  /** The new Ideas whose every wait is met. */
  readonly readyToShape: readonly ReadyRecord[];
  /** The active Initiatives whose every wait is met, none of whose Tasks has started. */
  readonly readyToStart: readonly ReadyRecord[];
}

export function nowOf(parts: NowParts): Now {
  const gates = parts.started.flatMap(({ task, stages }) => {
    const gate = stages && waitingGateOf(task, stages);
    return gate ? [gate] : [];
  });
  const atDesks = parts.started.filter(({ task }) => task.state !== "parked");
  // A Parked Task holds no desk, so it is listed last (spec §2.4.5, "Park and Unpark").
  const parked = parts.started.filter(({ task }) => task.state === "parked");
  const running = [...atDesks, ...parked].map(({ task, stages }) => ({
    taskId: task.id,
    title: task.title,
    projectId: task.projectId,
    state: task.state,
    pausedBy: task.pausedBy,
    resumesAt: task.resumesAt,
    stage: stages && currentStageOf(stages),
    madeFor: task.madeFor,
  }));
  return {
    needsYou: needsYouOf(parts, gates),
    waitingForYou: waitingForYouOf(parts),
    running,
    queue: queueOf(parts.queued, parts.tasks),
    shaping: shapingOf(parts),
    tokensToday: parts.tokensToday,
    desks: { inUse: atDesks.length, limit: parts.officeWideLimit },
    usageWindows: parts.usageWindows,
    fireAlarm: fireAlarmOf(parts, running),
  };
}

function fireAlarmOf(
  { fireAlarm, started, resumes }: NowParts,
  running: readonly RunningTask[],
): FireAlarmOnNow | undefined {
  if (!fireAlarm.on) return undefined;
  const pausedIds = new Set(
    started.filter(({ task }) => task.pausedBy === "alarm").map(({ task }) => task.id),
  );
  const paused = running
    .filter(({ taskId }) => pausedIds.has(taskId))
    .map(({ taskId, title, projectId, stage }) => ({
      taskId,
      title,
      projectId,
      stage,
      resume: resumes.get(taskId),
    }));
  // ASAP lets nothing go on: a Task it hasn't paused yet is a sounding still under way.
  const goingOn =
    fireAlarm.way === "asap"
      ? []
      : running
          // A Parked Task's walk is held, as a Paused one's is.
          .filter(({ state }) => state !== "paused" && state !== "parked")
          .map(({ taskId, title, projectId, stage }) => ({ taskId, title, projectId, stage }));
  return {
    since: fireAlarm.since,
    way: fireAlarm.way,
    stopping: paused.some(({ resume }) => resume === undefined),
    goingOn,
    paused,
    resumeTokens: paused.reduce((sum, { resume }) => sum + (resume?.tokens ?? 0), 0),
  };
}

/**
 * The Initiatives in Shaping, oldest first, each with its Tasks so far and their Projects; a Task
 * Dropped no longer counts.
 */
function shapingOf({ initiatives, initiativeTaskCounts, shaper }: NowParts): ShapingInitiative[] {
  return initiatives
    .filter(({ state }) => state === "shaping")
    .toSorted(
      (one, other) =>
        one.createdAt.getTime() - other.createdAt.getTime() || one.id.localeCompare(other.id),
    )
    .map(({ id, name, createdAt }) => {
      const live = liveTasksOf(initiativeTaskCounts.get(id));
      return {
        initiativeId: id,
        title: name,
        projectIds: projectsOf(live),
        shapedBy: shaper,
        taskCount: live.reduce((total, { count }) => total + count, 0),
        since: createdAt,
      };
    });
}

/** An Initiative's Tasks but those Dropped, which no longer count. */
function liveTasksOf(
  counts: readonly InitiativeTaskCount[] | undefined,
): readonly InitiativeTaskCount[] {
  return (counts ?? []).filter(({ state }) => state !== "dropped");
}

/** The Projects an Initiative spans: those of its Tasks not Dropped, in the order its Tasks came. */
function projectsOf(counts: readonly InitiativeTaskCount[] | undefined): string[] {
  return [...new Set(liveTasksOf(counts).map(({ projectId }) => projectId))];
}

/** An Initiative in one of these has ended: its Decisions on no Task no longer wait. */
const ENDED_INITIATIVE_STATES: readonly string[] = ["done", "dropped"];

function queueOf(queued: readonly QueuedOnNow[], tasks: readonly OfficeTask[]): QueuedTask[] {
  return queued.flatMap(({ taskId, reasons, shortReasons, usageShortReasons }, index) => {
    const task = tasks.find(({ id }) => id === taskId);
    if (!task) return [];
    return [
      {
        taskId,
        title: task.title,
        projectId: task.projectId,
        madeFor: task.madeFor,
        place: index + 1,
        reasons,
        shortReasons,
        usageShortReasons,
      },
    ];
  });
}

/**
 * The Gate the Task waits at, if it does: since the Gate's run ended as the Task reached it. None
 * while the Gate's choice is open as its Decision in Auto mode (spec §2.3.3): put to a person, it
 * isn't the user's, and waiting on the user, its Decision card stands for it.
 */
export function waitingGateOf(
  task: Pick<OfficeTask, "id" | "projectId">,
  stages: readonly StageOfTask[],
): WaitingGate | undefined {
  const gate = stages.find(
    ({ stage, state }) => stage.kind === "gate" && state === "waiting-on-you",
  );
  const run = gate?.runs.at(-1);
  if (!gate || !run) return undefined;
  if (run.decisions?.some(({ kind, answer }) => kind === "gate" && answer === undefined)) {
    return undefined;
  }
  return {
    kind: "gate",
    taskId: task.id,
    projectId: task.projectId,
    stageKey: gate.stage.key,
    waitingSince: run.endedAt ?? run.startedAt,
  };
}

export function currentStageOf(stages: readonly StageOfTask[]): CurrentStage | undefined {
  let current: (StageOfTask & { readonly since: Date }) | undefined;
  for (const stage of stages) {
    const latest = stage.runs.at(-1);
    if (latest && (!current || latest.startedAt.getTime() >= current.since.getTime())) {
      current = { ...stage, since: latest.startedAt };
    }
  }
  return (
    current && {
      key: current.stage.key,
      name: current.stage.name,
      role: current.stage.role ?? current.workedBy,
      since: current.since,
    }
  );
}

/**
 * A Decision on a Task Work no longer knows is left out, as is one on an Initiative Work no longer
 * knows or that ended (Done or Dropped).
 */
function needsYouOf(
  {
    openDecisions,
    tasks,
    offBoardTasks,
    initiatives,
    initiativeTaskCounts,
    standInChoices,
    toolVersions,
    toolRequests,
  }: NowParts,
  gates: readonly WaitingGate[],
): NeedsYouItem[] {
  const tasksById = new Map(tasks.map((task) => [task.id, task]));
  const failures = offBoardFailuresOf(offBoardTasks);
  const initiativesById = new Map(initiatives.map((initiative) => [initiative.id, initiative]));
  const waiting: NeedsYouItem[] = [
    ...openDecisions.flatMap((decision): NeedsYouItem[] => {
      const { id, threadId, taskId, initiativeId, roleKey, startedByTool, askedAt } = decision;
      if (startedByTool) {
        return roleKey === undefined
          ? []
          : [
              {
                kind: "tool-thread-decision",
                decisionId: id,
                threadId,
                roleKey,
                tool: { id: startedByTool.toolId, name: startedByTool.name },
                waitingSince: askedAt,
              },
            ];
      }
      if (taskId !== undefined) {
        const task = tasksById.get(taskId);
        return task
          ? [
              {
                kind: "decision",
                decisionId: id,
                taskId,
                projectId: task.projectId,
                waitingSince: askedAt,
                offBoardTask: failures.get(id),
              },
            ]
          : [];
      }
      const initiative = initiativeId === undefined ? undefined : initiativesById.get(initiativeId);
      if (!initiative || ENDED_INITIATIVE_STATES.includes(initiative.state)) return [];
      return [
        {
          kind: "initiative-decision",
          decisionId: id,
          initiativeId: initiative.id,
          threadId,
          projectIds: projectsOf(initiativeTaskCounts.get(initiative.id)),
          waitingSince: askedAt,
        },
      ];
    }),
    ...gates,
    ...waitingStandInChoicesOf(standInChoices),
    ...toolVersions.map(waitingToolVersionOf),
    ...toolRequests.map(waitingToolRequestOf),
  ];
  return waiting.toSorted(
    (one, other) => one.waitingSince.getTime() - other.waitingSince.getTime(),
  );
}

/**
 * Each Off-board Task's out-of-tries Decision that is now the user's, by the Decision's id: the CTO,
 * asked first, has handed it on.
 */
function offBoardFailuresOf(
  offBoardTasks: readonly OffBoardTaskOnNow[],
): ReadonlyMap<string, OffBoardTaskFailure> {
  return new Map(
    offBoardTasks.flatMap(({ kind, title, status }): [string, OffBoardTaskFailure][] =>
      status.state === "failed" &&
      status.decisionId !== undefined &&
      status.stageName !== undefined &&
      status.withCto === false
        ? [[status.decisionId, { kind, title, stageName: status.stageName, error: status.error }]]
        : [],
    ),
  );
}

/** A Task in one of these has ended: its Proposals no longer wait. */
const ENDED_TASK_STATES: readonly string[] = ["done", "dropped"];

/**
 * What waits on the user without blocking anyone, oldest first and undated items last. A Proposal
 * whose Task Work no longer knows or that ended is left out, as is one whose Initiative Work no
 * longer knows or that ended; a Skill already drafted as an open Proposal of its update is left
 * out of the Skill updates.
 */
function waitingForYouOf(parts: NowParts): WaitingForYouItem[] {
  const waiting: WaitingForYouItem[] = [
    ...waitingProposalsOf(parts),
    ...parts.pullRequests.map(({ id, projectId, ...pullRequest }): WaitingPullRequest => ({
      kind: "pull-request",
      pullRequestId: id,
      ...pullRequest,
      projectIds: [projectId],
    })),
    ...waitingSkillUpdatesOf(parts),
    ...(parts.officeUpdate
      ? [
          {
            kind: "office-update" as const,
            target: parts.officeUpdate.target,
            projectIds: [],
            waitingSince: parts.officeUpdate.foundAt,
          },
        ]
      : []),
    ...waitingShapingRepliesOf(parts),
    ...parts.readyToShape.map(({ id, name, projectIds, readySince }): WaitingIdeaReadyToShape => ({
      kind: "idea-ready-to-shape",
      ideaId: id,
      title: name,
      projectIds,
      waitingSince: readySince,
    })),
    ...parts.readyToStart.map(
      ({ id, name, projectIds, readySince }): WaitingInitiativeReadyToStart => ({
        kind: "initiative-ready-to-start",
        initiativeId: id,
        title: name,
        projectIds,
        waitingSince: readySince,
      }),
    ),
  ];
  return waiting.toSorted(
    (one, other) =>
      timeOrLast(one.waitingSince) - timeOrLast(other.waitingSince) ||
      one.kind.localeCompare(other.kind),
  );
}

function timeOrLast(at: Date | undefined): number {
  return at?.getTime() ?? Number.POSITIVE_INFINITY;
}

function waitingProposalsOf({
  openProposals,
  tasks,
  initiatives,
  initiativeTaskCounts,
}: NowParts): WaitingProposal[] {
  const tasksById = new Map(tasks.map((task) => [task.id, task]));
  const initiativesById = new Map(initiatives.map((initiative) => [initiative.id, initiative]));
  const projectIdsOf = (home: ProposalHome): readonly string[] | undefined => {
    switch (home.kind) {
      case "chat":
        return [];
      case "task": {
        const task = tasksById.get(home.taskId);
        return task && !ENDED_TASK_STATES.includes(task.state) ? [task.projectId] : undefined;
      }
      case "initiative": {
        const initiative = initiativesById.get(home.initiativeId);
        return initiative && !ENDED_INITIATIVE_STATES.includes(initiative.state)
          ? projectsOf(initiativeTaskCounts.get(initiative.id))
          : undefined;
      }
    }
  };
  return openProposals.flatMap(({ id, threadId, draftedBy, draftedAt, home }) => {
    const projectIds = projectIdsOf(home);
    return projectIds
      ? [
          {
            kind: "proposal" as const,
            proposalId: id,
            threadId,
            draftedBy,
            home,
            projectIds,
            waitingSince: draftedAt,
          },
        ]
      : [];
  });
}

/** One item for every Skill with an update not yet drafted as an open Proposal, none for none. */
function waitingSkillUpdatesOf({ skillUpdates, openProposals }: NowParts): WaitingSkillUpdates[] {
  const drafted = new Set(openProposals.flatMap(({ skillUpdate }) => skillUpdate ?? []));
  const skillNames = skillUpdates.filter((name) => !drafted.has(name));
  if (skillNames.length === 0) return [];
  return [
    {
      kind: "skill-updates",
      skillNames,
      count: skillNames.length,
      projectIds: [],
      waitingSince: undefined,
    },
  ];
}

/** Only an Initiative still in Shaping waits on the user's reply. */
function waitingShapingRepliesOf({
  shapingReplies,
  initiatives,
  initiativeTaskCounts,
}: NowParts): WaitingShapingReply[] {
  const shaping = new Set(
    initiatives.filter(({ state }) => state === "shaping").map(({ id }) => id),
  );
  return shapingReplies
    .filter(({ initiativeId }) => shaping.has(initiativeId))
    .map(({ initiativeId, threadId, roleKey, answeredAt }) => ({
      kind: "shaping-reply",
      initiativeId,
      threadId,
      roleKey,
      projectIds: projectsOf(initiativeTaskCounts.get(initiativeId)),
      waitingSince: answeredAt,
    }));
}

/** One item for every Stage waiting for the choice, none while none waits. */
function waitingStandInChoicesOf(
  choices: readonly StandInChoiceWaiting[],
): WaitingStandInChoices[] {
  if (choices.length === 0) return [];
  const since = Math.min(...choices.map(({ waitingSince }) => waitingSince.getTime()));
  return [
    {
      kind: "stand-in-choice",
      projectIds: [...new Set(choices.map(({ projectId }) => projectId))],
      waitingSince: new Date(since),
      count: choices.length,
    },
  ];
}

function waitingToolVersionOf({
  tool: { id, name, icon, colour, switchedOff },
  version,
  madeAt,
  asksFor,
  asksForSites,
  waitsFor,
}: ToolVersionWaiting): WaitingToolVersion {
  return {
    kind: "tool-version",
    tool: { id, name, icon, colour, isOn: switchedOff === null },
    version,
    asksFor,
    asksForSites,
    waitsFor,
    waitingSince: madeAt,
  };
}

function waitingToolRequestOf({
  id,
  toolId,
  toolName,
  toolIcon,
  toolColour,
  content,
  askedAt,
}: ToolRequestWaiting): WaitingToolRequest {
  return {
    kind: "tool-request",
    requestId: id,
    tool: { id: toolId, name: toolName, icon: toolIcon, colour: toolColour },
    content,
    waitingSince: askedAt,
  };
}

/** An outcome of a Task Work no longer knows is left out. */
function finishedTasksOf(
  outcomes: readonly TaskOutcome[],
  tasks: readonly OfficeTask[],
): FinishedTask[] {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  return latestPerTask(outcomes).flatMap(({ taskId, outcome, occurredAt }) => {
    const task = byId.get(taskId);
    return task
      ? [{ taskId, title: task.title, projectId: task.projectId, outcome, occurredAt }]
      : [];
  });
}
