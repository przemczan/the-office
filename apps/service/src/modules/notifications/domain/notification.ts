import type { ExperimentOutcome } from "../../experiments/index.domain.js";
import { withTimeMarksWorded } from "../../engine/index.domain.js";
import type { StandInChoiceWaiting, ToolRequestWaiting } from "./now.js";
import {
  isToolMessageKind,
  levelsOf,
  NOTIFICATION_KINDS,
  toolMessageKind,
  WINDOW_NEARLY_USED_PERCENT,
  type Channel,
  type NotificationKind,
  type ToolMessageKind,
} from "./notification-kinds.js";

/** A Shelf tool by its name and mark; the contract closes the icons and colours. */
export interface NamedTool {
  readonly id: string;
  readonly name: string;
  readonly icon: string;
  readonly colour: string;
}

/** What pressing a tool's own Notification opens; a file by its path in the tool's own folder. */
export type ToolMessageOpens =
  | { readonly kind: "tool" }
  | { readonly kind: "file"; readonly path: string }
  | { readonly kind: "task" | "idea" | "initiative"; readonly id: string }
  /** Another site, which the web asks about first when the tool didn't name it. */
  | { readonly kind: "address"; readonly address: string };

/** What a Notification opens: the thing that waits or happened (spec §2.7). */
export type Pointer =
  | { readonly kind: "decision"; readonly decisionId: string; readonly taskId: string }
  | { readonly kind: "gate"; readonly taskId: string; readonly stageKey: string }
  | { readonly kind: "task"; readonly taskId: string }
  /**
   * The Initiative page; for a Decision on no Task in one of its Threads, that Thread with the
   * Decision brought into view.
   */
  | {
      readonly kind: "initiative";
      readonly initiativeId: string;
      readonly decisionId?: string;
      readonly threadId?: string;
    }
  /**
   * The Office's own state, as Now and the status strip show it; an engine down names its engine,
   * so each engine's is raised, and handled, on its own.
   */
  | { readonly kind: "office"; readonly engineId?: string }
  /** Now, where Needs you and Since you left show what a Notification gathered. */
  | { readonly kind: "since-you-left" }
  /** Settings › Updates, with the last Office update's result and its log. */
  | { readonly kind: "office-update" }
  /** Now's Needs you, with the card of the Stages waiting for a Stand-in Engine. */
  | { readonly kind: "stand-in-choice" }
  /**
   * A test instance, in the Test instances fold of its Initiative's page, or of its Project's Test
   * targets when it is linked to none.
   */
  | {
      readonly kind: "test-instance";
      readonly instanceId: string;
      readonly projectId: string;
      readonly initiativeId?: string;
    }
  /** An Action run, in its Action's History in the Project's Actions section, its log open. */
  | {
      readonly kind: "action-run";
      readonly runId: string;
      readonly projectId: string;
      readonly actionKey: string;
    }
  /**
   * A failed CI run, by its link on the code host: the Task it opened, when the Notification is
   * about one, else Work › CI runs.
   */
  | {
      readonly kind: "ci-run";
      readonly projectId: string;
      readonly url: string;
      readonly taskId?: string;
    }
  /**
   * A Files space, opened at its root: an Unreachable or full one's (spec §2.17, "Notifications").
   * A release before the one that leaves out unknown pointers can't read it.
   */
  | { readonly kind: "files-space"; readonly filesSpaceId: string }
  /** A Routine, open in its Project's Routines section. */
  | { readonly kind: "routine"; readonly projectId: string; readonly routineId: string }
  /** An Experiment's page. */
  | { readonly kind: "experiment"; readonly projectId: string; readonly experimentId: string }
  /**
   * A Shelf tool, opened at its record (spec §2.7, "Tool shelf Notifications"), where what it asks
   * first from the background, named by its request, waits too.
   */
  | { readonly kind: "shelf-tool"; readonly toolId: string; readonly requestId?: string }
  /** A Decision in a person's Thread a Shelf tool started, opened in their chat. */
  | {
      readonly kind: "tool-thread";
      readonly roleKey: string;
      readonly threadId: string;
      readonly decisionId: string;
    }
  /** What a Shelf tool told the users, by its name and mark as they were then. */
  | {
      readonly kind: "tool-message";
      readonly tool: NamedTool;
      readonly opens: ToolMessageOpens;
    };

/**
 * A Notification that stands for others rather than for a kind (spec §2.7 Defaults): Outcomes
 * landing close together, collapsed into one, or the summary of what quiet hours held. Neither is a
 * kind in the tree, so neither is a row of the grid.
 */
export type GatheringKind = "collapsed-outcomes" | "quiet-hours-summary";

/** Every gathering kind, a record so a new `GatheringKind` must be named here. */
const GATHERING_KINDS: Readonly<Record<GatheringKind, true>> = {
  "collapsed-outcomes": true,
  "quiet-hours-summary": true,
};

const KNOWN_KINDS: ReadonlySet<string> = new Set([
  ...NOTIFICATION_KINDS,
  ...Object.keys(GATHERING_KINDS),
]);

/** Every kind of pointer this release reads, a record so a new `Pointer` must be named here. */
const POINTER_KINDS: Readonly<Record<Pointer["kind"], true>> = {
  decision: true,
  gate: true,
  task: true,
  initiative: true,
  office: true,
  "since-you-left": true,
  "office-update": true,
  "stand-in-choice": true,
  "test-instance": true,
  "action-run": true,
  "ci-run": true,
  "files-space": true,
  routine: true,
  experiment: true,
  "shelf-tool": true,
  "tool-thread": true,
  "tool-message": true,
};

/**
 * Whether this release knows a stored Notification's kind and pointer. A newer release's row
 * (after a rollback) is left out of every read rather than failing it, and stays as it is for the
 * release that knows it (spec §5.3, The Files space's first migrations).
 */
export function isKnownNotification(kind: string, pointsTo: { readonly kind: string }): boolean {
  const isKnownKind = KNOWN_KINDS.has(kind) || isToolMessageKind(kind);
  return isKnownKind && Object.hasOwn(POINTER_KINDS, pointsTo.kind);
}

/**
 * A pointer to something that waits on the user or happened, one fact shared by every user and
 * cleared for all of them once the user handles that thing, never by reading it. Each user receives
 * it on the channels their own routing gives it (`Delivery`).
 */
export interface Notification {
  readonly id: string;
  readonly kind: NotificationKind | ToolMessageKind | GatheringKind;
  /**
   * Who speaks, by their Role's key; undefined when The Office does, in the UI's own voice: a Task
   * with nobody on it, or an Initiative done while nobody holds Shapes Initiatives (spec §2.7
   * Defaults); undefined too for a `tool-message`, whose pointer names the tool that speaks.
   */
  readonly roleKey: string | undefined;
  /** In the person's first person, or the UI's own voice when nobody speaks. */
  readonly line: string;
  /**
   * The line cut to fit the status strip, in nobody's voice as the strip names who speaks beside
   * it; undefined for the kinds that have none, which the strip shows by `line`.
   */
  readonly shortLine: string | undefined;
  /**
   * The instant its line names, as a usage window's reset; its `line` and `shortLine` then hold
   * `{time}` where the time goes, which each channel words in its reader's time zone
   * (`withTimeWorded` for those outside the browser). Undefined when it names none.
   */
  readonly at: Date | undefined;
  readonly pointsTo: Pointer;
  readonly raisedAt: Date;
  /**
   * The Notifications it stands for, when it gathers others; it is cleared once none of them is
   * open. Collapsed Outcomes also take their place in its user's list.
   */
  readonly gathers: readonly string[];
  /**
   * The one user it is for, by id, when it gathers what their own batching or quiet hours held;
   * undefined for the shared Notifications every user sees.
   */
  readonly forUser: string | undefined;
}

/** How a Notification reaches one user: the channels their routing gives it, and what is held. */
export interface Delivery {
  readonly notificationId: string;
  readonly userId: string;
  /** Where the user's routing sends it; never empty, as a user with nothing routed has none. */
  readonly channels: readonly Channel[];
  /** The channels the user's quiet hours hold it from, until their summary goes. */
  readonly held: readonly Channel[];
  /** When it went to the user's phone; undefined until it does. */
  readonly phonePushedAt: Date | undefined;
}

/**
 * A Notification as one user receives it: with their delivery's channels, held and phone push, or
 * none of them when their routing gives it no channel.
 */
export interface ReceivedNotification extends Notification {
  readonly channels: readonly Channel[];
  readonly held: readonly Channel[];
  readonly phonePushedAt: Date | undefined;
}

/** What a Notification says, before it has an id and a time. */
export interface NotificationDraft {
  readonly kind: NotificationKind | ToolMessageKind;
  readonly roleKey: string | undefined;
  readonly line: string;
  readonly shortLine: string | undefined;
  /** The instant its lines name at `{time}`; none for most kinds. */
  readonly at?: Date;
  readonly pointsTo: Pointer;
}

/** The draft raised now, shared by every user. */
export function notificationOf(draft: NotificationDraft, id: string, raisedAt: Date): Notification {
  return { ...draft, at: draft.at, id, raisedAt, gathers: [], forUser: undefined };
}

/** A Decision waits on the user: its asker's question, or The Office's. */
export function decisionWaiting(decision: {
  readonly id: string;
  readonly taskId: string;
  readonly roleKey: string | undefined;
  /** The Decision in one line: its first question, and how many more it asks. */
  readonly question: string;
}): NotificationDraft {
  return {
    kind: "needs-you.decision",
    roleKey: decision.roleKey,
    line: decision.roleKey ? `I need your answer: ${decision.question}` : decision.question,
    shortLine: undefined,
    pointsTo: { kind: "decision", decisionId: decision.id, taskId: decision.taskId },
  };
}

/**
 * A Decision on no Task waits on the user in one of an Initiative's Threads: its asker's question,
 * naming the Initiative, opening the Initiative's page at that Thread.
 */
export function decisionWaitingOnInitiative(decision: {
  readonly id: string;
  readonly threadId: string;
  readonly initiativeId: string;
  /** The Initiative's title, as the line names it. */
  readonly initiativeTitle: string;
  readonly roleKey: string | undefined;
  /** The Decision in one line: its first question, and how many more it asks. */
  readonly question: string;
}): NotificationDraft {
  const about = `On the Initiative ${decision.initiativeTitle}`;
  return {
    kind: "needs-you.decision",
    roleKey: decision.roleKey,
    line: decision.roleKey
      ? `${about}, I need your answer: ${decision.question}`
      : `${about}: ${decision.question}`,
    shortLine: undefined,
    pointsTo: {
      kind: "initiative",
      initiativeId: decision.initiativeId,
      decisionId: decision.id,
      threadId: decision.threadId,
    },
  };
}

/**
 * Stages paused by a used-up usage window wait for the user's choice of a Stand-in Engine (spec
 * 5.4): The Office's own Decision, one for them all, from `defaultPerson` as the Office kinds are.
 * It names the Stand-in Engine the first would move to now, or the one it was held asking while
 * none has room, and that Stage's reset at `{time}`.
 */
export function standInChoiceWaiting(
  waiting: readonly [StandInChoiceWaiting, ...StandInChoiceWaiting[]],
  defaultPerson: string | undefined,
): NotificationDraft {
  const [first] = waiting;
  const standIn = first.standInNow?.engineName ?? first.asked.engineName;
  const stages =
    waiting.length === 1 ? "1 paused Stage waits" : `${waiting.length} paused Stages wait`;
  return {
    kind: "needs-you.decision",
    roleKey: defaultPerson,
    line: `${stages} for your choice: switch to ${standIn}, or wait for the reset at ${TIME}.`,
    shortLine: undefined,
    at: new Date(first.resetsAt),
    pointsTo: { kind: "stand-in-choice" },
  };
}

/**
 * A Decision or a held call waits on the user in a Thread a Shelf tool started, which nobody may have
 * open (spec §2.19.1, "Off limits to every tool"): it names the tool, and its person asks.
 */
export function decisionWaitingInToolThread(decision: {
  readonly id: string;
  readonly threadId: string;
  readonly roleKey: string;
  readonly toolName: string;
  /** The Decision in one line: its first question, and how many more it asks. */
  readonly question: string;
}): NotificationDraft {
  const { id, threadId, roleKey, toolName, question } = decision;
  return {
    kind: "needs-you.decision",
    roleKey,
    line: `In a Thread the tool ${toolName} started, I need your answer: ${question}`,
    shortLine: undefined,
    pointsTo: { kind: "tool-thread", roleKey, threadId, decisionId: id },
  };
}

/**
 * A Shelf tool asks from the background whether it may create an Idea or a Task, or put a question to
 * a person (spec §2.7, "Tool shelf Notifications"), from `defaultPerson` as the Office kinds are. Its
 * title or question is left out, as it is the tool's words, not theirs.
 */
export function toolRequestWaiting(
  request: Pick<ToolRequestWaiting, "id" | "toolId" | "toolName" | "content">,
  defaultPerson: string | undefined,
): NotificationDraft {
  return {
    kind: "needs-you.tool-request",
    roleKey: defaultPerson,
    line: `The tool ${request.toolName} asks to ${asksTo(request.content)}, and waits for your answer.`,
    shortLine: undefined,
    pointsTo: { kind: "shelf-tool", toolId: request.toolId, requestId: request.id },
  };
}

function asksTo(content: ToolRequestWaiting["content"]): string {
  switch (content.record) {
    case "task":
      return "create a Task";
    case "idea":
      return "capture an Idea";
    case "question":
      return `put a question to ${content.person.name}`;
    case "change":
    case "drop":
    case "start":
      return `${content.record} the ${content.of === "task" ? "Task" : "Idea"} “${content.title}”`;
  }
}

/** The Task's person brought the work to a Gate. */
export function gateWaiting(
  taskId: string,
  gate: { readonly key: string; readonly name: string },
  personRole: string | undefined,
): NotificationDraft {
  return {
    kind: "needs-you.gate",
    roleKey: personRole,
    line: personRole
      ? `My work is ready for your look at ${gate.name}.`
      : `${gate.name} waits for your look.`,
    shortLine: undefined,
    pointsTo: { kind: "gate", taskId, stageKey: gate.key },
  };
}

export function taskDone(taskId: string, personRole: string | undefined): NotificationDraft {
  return taskOutcome("outcomes.task-done", taskId, personRole, "I finished the Task.", "Done.");
}

/**
 * Why a Stage failed for good (spec §2.7 Defaults: a failed Task): no failure route left, a route
 * at its limit (to `toName`, or End when undefined), or the Definition of Done not met.
 */
export type Failure =
  | { readonly kind: "no-retries-left"; readonly stageName: string }
  | { readonly kind: "route-limit"; readonly stageName: string; readonly toName?: string }
  | { readonly kind: "definition-of-done" };

export function taskFailed(
  taskId: string,
  personRole: string | undefined,
  failure: Failure,
): NotificationDraft {
  const [firstPerson, officeVoice] = failureWords(failure);
  return taskOutcome("outcomes.task-failed", taskId, personRole, firstPerson, officeVoice);
}

/** A failure in the person's own words and in The Office's. */
function failureWords(failure: Failure): readonly [string, string] {
  switch (failure.kind) {
    case "no-retries-left":
      return [
        `${failure.stageName} failed and I have no retries left.`,
        `${failure.stageName} failed with no retries left.`,
      ];
    case "route-limit": {
      const route = `${failure.stageName}'s route to ${failure.toName ?? "End"}`;
      return [`${route} reached its limit, so I stopped.`, `${route} reached its limit.`];
    }
    case "definition-of-done":
      return [
        "I ran every Stage, but the Definition of Done isn't met.",
        "Every Stage ran, but the Definition of Done isn't met.",
      ];
  }
}

/** Held by Pause, or by Stop, which keeps the work as Pause does but ends the running step. */
export function taskPaused(
  taskId: string,
  personRole: string | undefined,
  how: "pause" | "stop",
): NotificationDraft {
  return how === "pause"
    ? taskOutcome(
        "outcomes.task-paused",
        taskId,
        personRole,
        "I paused at a safe point.",
        "Paused.",
      )
    : taskOutcome("outcomes.task-paused", taskId, personRole, "I stopped where I was.", "Stopped.");
}

/**
 * Start refused a Ready Task in Auto mode (spec §2.7): `reasons` say why, and the Task stays Ready
 * for the user to start by hand or to put right what holds it.
 */
export function taskNotStarted(taskId: string, reasons: readonly string[]): NotificationDraft {
  return taskOutcome(
    "outcomes.task-not-started",
    taskId,
    undefined,
    "",
    `Auto mode couldn't start it: ${reasons.join(" ")}`,
  );
}

/**
 * Paused by The Office as its engine refused a turn for a used-up usage window (spec 2.1): why,
 * and when it resumes by itself. `window` is the usage window as the user reads it.
 */
export function taskPausedByUsageWindow(
  taskId: string,
  personRole: string | undefined,
  { engineName, window, resetsAt }: UsedUpWindowWords,
): NotificationDraft {
  return {
    ...taskOutcome(
      "outcomes.task-paused",
      taskId,
      personRole,
      `I paused: ${engineName}'s ${window} is used up. I'll go on at ${TIME}.`,
      `Paused: ${engineName}'s ${window} is used up. Resumes at ${TIME}.`,
    ),
    at: resetsAt,
  };
}

/** A used-up usage window, worded: the engine's name, the window as the user reads it, its reset. */
export interface UsedUpWindowWords {
  readonly engineName: string;
  readonly window: string;
  readonly resetsAt: Date;
}

/**
 * Where a Notification's lines put the time it names (`at`): the browser words it in its own time
 * zone, and `withTimeWorded` in the user's last reported one (the service's until one is known)
 * for the channels outside the browser.
 */
export const TIME = "{time}";

/**
 * Its lines with the time they name (`at`) and any time marks worded in `timeZone`, the user's
 * most recently reported one (the service's when undefined), for a channel that has no browser to
 * word them (the phone); unchanged when they hold none.
 */
export function withTimeWorded<Worded extends Pick<Notification, "line" | "shortLine" | "at">>(
  notification: Worded,
  now: Date,
  timeZone?: string,
): Worded {
  const { at } = notification;
  const word = (text: string): string => {
    const named = at === undefined ? text : text.replaceAll(TIME, clockWords(at, now, timeZone));
    return withTimeMarksWorded(named, (instant, form) => {
      const { time, day } = namedTime(new Date(instant), now, timeZone);
      if (form === "short") return day === undefined ? time : `${day} ${time}`;
      return day === undefined ? `at ${time}` : `on ${day} at ${time}`;
    });
  };
  const line = word(notification.line);
  const shortLine = notification.shortLine === undefined ? undefined : word(notification.shortLine);
  if (line === notification.line && shortLine === notification.shortLine) return notification;
  return { ...notification, line, shortLine };
}

/** "14:00" on `now`'s day, "Mon 17 Nov 14:00" on another. */
function clockWords(at: Date, now: Date, timeZone: string | undefined): string {
  const { time, day } = namedTime(at, now, timeZone);
  return day === undefined ? time : `${day} ${time}`;
}

/** The time of day in `timeZone`, and the day too when it isn't `now`'s in that zone. */
function namedTime(
  at: Date,
  now: Date,
  timeZone: string | undefined,
): { readonly time: string; readonly day?: string } {
  const time = at.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  });
  const dayKey = (instant: Date): string => instant.toLocaleDateString("en-CA", { timeZone });
  if (dayKey(at) === dayKey(now)) return { time };
  const day = at.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone,
  });
  return { time, day: day.replace(",", "") };
}

function taskOutcome(
  kind: NotificationKind,
  taskId: string,
  personRole: string | undefined,
  firstPerson: string,
  officeVoice: string,
): NotificationDraft {
  return {
    kind,
    roleKey: personRole,
    line: personRole ? firstPerson : officeVoice,
    shortLine: undefined,
    pointsTo: { kind: "task", taskId },
  };
}

/**
 * Every Task of an Initiative is Done: from whoever holds Shapes Initiatives, or in the UI's own
 * voice while nobody does.
 */
export function initiativeDone(
  initiativeId: string,
  shaper: string | undefined,
): NotificationDraft {
  return {
    kind: "outcomes.initiative-done",
    roleKey: shaper,
    line: shaper
      ? "Our Initiative is done: every one of its Tasks is Done."
      : "The Initiative is done.",
    shortLine: undefined,
    pointsTo: { kind: "initiative", initiativeId },
  };
}

/** The test instance a Notification is about, and where it runs. */
export interface TestInstanceWords {
  readonly instanceId: string;
  readonly projectId: string;
  /** Undefined when it is linked to no Initiative. */
  readonly initiativeId: string | undefined;
  /** Its Initiative's title; undefined when it is linked to none or the Initiative isn't known. */
  readonly initiativeTitle: string | undefined;
  readonly branch: string | undefined;
  readonly targetName: string;
}

/**
 * Test instance Outcomes are in the UI's own voice, as the user launched the instance themselves
 * (spec §2.7 Defaults, "Test instance Outcomes").
 */
export function testInstanceRunning(instance: TestInstanceWords): NotificationDraft {
  return testInstanceOutcome(
    "outcomes.test-instance.running",
    instance,
    `${instance.targetName} ${placeOf(instance)} is Running.`,
  );
}

export function testInstanceBuilt(
  instance: TestInstanceWords,
  files: readonly string[],
): NotificationDraft {
  const made = files.length > 0 ? `: ${files.join(", ")}.` : ".";
  return testInstanceOutcome(
    "outcomes.test-instance.built",
    instance,
    `${instance.targetName} ${placeOf(instance)} is Built${made}`,
  );
}

/** "Install on Pixel on main is Installed." (spec §2.7, "Test instance Outcomes"). */
export function testInstanceInstalled(instance: TestInstanceWords): NotificationDraft {
  return testInstanceOutcome(
    "outcomes.test-instance.installed",
    instance,
    `${instance.targetName} ${placeOf(instance)} is Installed.`,
  );
}

export function testInstanceFailed(instance: TestInstanceWords, reason: string): NotificationDraft {
  return testInstanceOutcome(
    "outcomes.test-instance.failed",
    instance,
    `${instance.targetName} ${placeOf(instance)} failed: ${reason}`,
  );
}

/** "in <Initiative>" for a linked instance, "on <branch>" otherwise. */
function placeOf({ initiativeTitle, branch }: TestInstanceWords): string {
  if (initiativeTitle !== undefined) return `in ${initiativeTitle}`;
  return branch === undefined ? "in its Initiative" : `on ${branch}`;
}

function testInstanceOutcome(
  kind: NotificationKind,
  { instanceId, projectId, initiativeId }: TestInstanceWords,
  line: string,
): NotificationDraft {
  return {
    kind,
    roleKey: undefined,
    line,
    shortLine: undefined,
    // No initiativeId field when unlinked: a pointer read back from storage has none either.
    pointsTo:
      initiativeId === undefined
        ? { kind: "test-instance", instanceId, projectId }
        : { kind: "test-instance", instanceId, projectId, initiativeId },
  };
}

/** The Action run a Notification is about. */
export interface ActionRunWords {
  readonly runId: string;
  readonly projectId: string;
  readonly actionKey: string;
  readonly actionName: string;
  /** The branch it ran from. */
  readonly branch: string;
}

/**
 * Action run Outcomes are in the UI's own voice, naming the Action, then what it ran from (spec
 * §2.7, "Action run Outcomes").
 */
export function actionRunSucceeded(run: ActionRunWords): NotificationDraft {
  return actionRunOutcome(
    "outcomes.action-run.succeeded",
    run,
    `${run.actionName} on ${run.branch} succeeded.`,
  );
}

export function actionRunFailed(run: ActionRunWords, reason: string): NotificationDraft {
  return actionRunOutcome(
    "outcomes.action-run.failed",
    run,
    `${run.actionName} on ${run.branch} failed: ${reason}`,
  );
}

function actionRunOutcome(
  kind: NotificationKind,
  { runId, projectId, actionKey }: ActionRunWords,
  line: string,
): NotificationDraft {
  return {
    kind,
    roleKey: undefined,
    line,
    shortLine: undefined,
    pointsTo: { kind: "action-run", runId, projectId, actionKey },
  };
}

/** A Routine's run couldn't start, for reasons somebody must settle (spec §2.20). */
export function routineCouldNotStart(
  {
    projectId,
    routineId,
    title,
  }: { readonly projectId: string; readonly routineId: string; readonly title: string },
  reasons: readonly string[],
): NotificationDraft {
  return {
    kind: "outcomes.routine-could-not-start",
    roleKey: undefined,
    line: `${title} couldn't start: ${reasons.join(" ")}`,
    shortLine: undefined,
    pointsTo: { kind: "routine", projectId, routineId },
  };
}

/** What came out of an Experiment, in the UI's own voice (spec §2.21, "What ends it"). */
export function experimentCameOut({
  projectId,
  experimentId,
  title,
  outcome,
}: {
  readonly projectId: string;
  readonly experimentId: string;
  readonly title: string;
  readonly outcome: ExperimentOutcome;
}): NotificationDraft {
  return {
    kind: "outcomes.experiment",
    roleKey: undefined,
    line: `${title} ${experimentWords(outcome)}`,
    shortLine: undefined,
    pointsTo: { kind: "experiment", projectId, experimentId },
  };
}

function experimentWords(outcome: ExperimentOutcome): string {
  if (outcome.kind === "could-not-start") return `couldn't start: ${sentence(outcome.reason)}`;
  const tries = `${outcome.tries} ${outcome.tries === 1 ? "try" : "tries"}`;
  if (outcome.kind === "failed") {
    return `failed after ${tries}: ${sentence(outcome.reason)} The tries so far are kept.`;
  }
  const { startingScore, bestScore } = outcome;
  const unit = startingScore?.unit ?? "";
  const start = startingScore && scoreWords(startingScore.value, unit);
  if (bestScore === null) {
    return `ended after ${tries}: none was kept${start ? `, still ${start}` : ""}.`;
  }
  return `ended after ${tries}: ${start ? `${start} → ` : ""}${scoreWords(bestScore, unit)}.`;
}

/** The reason ending in one full stop, whether or not it came with one. */
function sentence(reason: string): string {
  return `${reason.replace(/\.+$/, "")}.`;
}

/** As the Experiment's page words a score: "61.2 s", "84%". */
function scoreWords(value: number, unit: string): string {
  const digits = value.toLocaleString("en-US", { maximumSignificantDigits: 10 });
  return unit === "" || unit === "%" ? `${digits}${unit}` : `${digits} ${unit}`;
}

/** The failed CI run a Notification is about. */
export interface CiRunWords {
  readonly projectId: string;
  readonly workflow: string;
  readonly branch: string;
  readonly runNumber: number;
  readonly url: string;
}

/** A Task's failed CI run isn't the code's, so only the user can do something about it. */
export function ciFailureNotTheCodes(
  run: CiRunWords,
  taskId: string,
  { reason, toDo }: { readonly reason: string; readonly toDo: string },
): NotificationDraft {
  return {
    ...ciFailureOutcome(
      "outcomes.ci-failure.not-the-codes",
      `${run.workflow} #${run.runNumber} on ${run.branch} failed, and it isn't the code's: ${reason} What you have to do: ${toDo}`,
    ),
    pointsTo: { kind: "ci-run", projectId: run.projectId, url: run.url, taskId },
  };
}

/** The Office stopped making Tasks for a Workflow that fails on after `tasksInARow` of them. */
export function ciFailureLimitReached(run: CiRunWords, tasksInARow: number): NotificationDraft {
  return {
    ...ciFailureOutcome(
      "outcomes.ci-failure.limit-reached",
      `${run.workflow} #${run.runNumber} on ${run.branch} failed after ${tasksInARow} fix Tasks in a row. No more are opened until a run passes.`,
    ),
    pointsTo: { kind: "ci-run", projectId: run.projectId, url: run.url },
  };
}

function ciFailureOutcome(
  kind: NotificationKind,
  line: string,
): Omit<NotificationDraft, "pointsTo"> {
  return { kind, roleKey: undefined, line, shortLine: undefined };
}

/**
 * Office kinds come from `defaultPerson`, by their Role's key: whoever holds Default person to talk
 * to, or the Caretaker while nobody does (spec §2.7 and its Defaults); in the UI's own voice
 * without one.
 */
export function windowNearlyUsed(
  engine: NamedEngine,
  percentUsed: number,
  defaultPerson: string | undefined,
): NotificationDraft {
  const percent = Math.round(percentUsed);
  return engineKind(
    engine,
    "office.window.nearly-used",
    defaultPerson,
    `We've used ${percent}% of ${engine.name}'s 5-hour window.`,
    `${percent}% of ${engine.name}'s 5-hour window is used.`,
    `${engine.name}: ${percent}% of 5-hour window`,
  );
}

export function windowReset(
  engine: NamedEngine,
  defaultPerson: string | undefined,
): NotificationDraft {
  return engineKind(
    engine,
    "office.window.reset",
    defaultPerson,
    `${engine.name}'s 5-hour window reset, so we have all of it again.`,
    `${engine.name}'s 5-hour window reset.`,
    `${engine.name}'s window reset`,
  );
}

/** The engine refuses turns until the window's reset; Tasks on it pause and wait (spec 2.7). */
export function windowUsedUp(
  engine: NamedEngine,
  { window, resetsAt }: Pick<UsedUpWindowWords, "window" | "resetsAt">,
  defaultPerson: string | undefined,
): NotificationDraft {
  return {
    ...engineKind(
      engine,
      "office.window.used-up",
      defaultPerson,
      `${engine.name}'s ${window} is used up until ${TIME}. I've paused the Tasks on it, and the rest wait.`,
      `${engine.name}'s ${window} is used up until ${TIME}. Tasks on it are paused and wait.`,
      `${engine.name} used up until ${TIME}`,
    ),
    at: resetsAt,
  };
}

export function engineDown(
  engine: NamedEngine,
  reason: string,
  defaultPerson: string | undefined,
): NotificationDraft {
  return engineKind(
    engine,
    "office.down.engine",
    defaultPerson,
    `I can't reach ${engine.name}: ${reason}`,
    `${engine.name} is down: ${reason}`,
    `${engine.name} is down`,
  );
}

/** The launcher updated The Office to `to` (spec §5.1 Defaults, "Updating The Office"). */
export function officeUpdated(to: string, defaultPerson: string | undefined): NotificationDraft {
  return {
    ...officeKind(
      "office.update.done",
      defaultPerson,
      `I updated The Office to ${to}.`,
      `The Office updated to ${to}.`,
      `Updated to ${to}`,
    ),
    pointsTo: { kind: "office-update" },
  };
}

/** The launcher's update failed at `step` and went back to `from`; the log is in Settings › Updates. */
export function officeUpdateFailed(
  step: string,
  from: string,
  defaultPerson: string | undefined,
): NotificationDraft {
  return {
    ...officeKind(
      "office.update.failed",
      defaultPerson,
      `The Office's update failed at ${step}, so I took it back to ${from}. The log is in Settings › Updates.`,
      `The Office's update failed at ${step}; it is back on ${from}. The log is in Settings › Updates.`,
      `Update failed, back on ${from}`,
    ),
    pointsTo: { kind: "office-update" },
  };
}

/** A Files space, as its Notifications name it. */
export interface NamedFilesSpace {
  readonly id: string;
  readonly name: string;
}

/**
 * A call to the Files space's storage failed as unreachable or not allowed (spec §2.17,
 * "Connection check"); raised once until a call to it succeeds.
 */
export function filesSpaceUnreachable(
  filesSpace: NamedFilesSpace,
  error: string,
  defaultPerson: string | undefined,
): NotificationDraft {
  return filesSpaceKind(
    filesSpace,
    "office.files-space.unreachable",
    defaultPerson,
    `I can't reach the Files space ${filesSpace.name}: ${error}`,
    `The Files space ${filesSpace.name} can't be reached: ${error}`,
    `${filesSpace.name} can't be reached`,
  );
}

/**
 * The Files space's storage refused a write as full (spec §2.17, "A full storage"); raised once
 * until a write to it succeeds.
 */
export function filesSpaceFull(
  filesSpace: NamedFilesSpace,
  defaultPerson: string | undefined,
): NotificationDraft {
  return filesSpaceKind(
    filesSpace,
    "office.files-space.full",
    defaultPerson,
    `The Files space ${filesSpace.name} is full: its storage refused a write, so nothing more goes in until it has room.`,
    `The Files space ${filesSpace.name} is full: its storage refused a write.`,
    `${filesSpace.name} is full`,
  );
}

/**
 * A Shelf tool reached its limit of Ideas and Tasks an hour (spec §2.7, "Tool shelf
 * Notifications").
 */
export function shelfToolCreateLimit(
  tool: { readonly id: string; readonly name: string },
  createsAnHour: number,
  defaultPerson: string | undefined,
): NotificationDraft {
  const reached = `reached its limit of ${createsAnHour} Ideas and Tasks an hour`;
  return {
    ...officeKind(
      "office.shelf-tool.create-limit",
      defaultPerson,
      `I'm refusing more from the tool ${tool.name}: it ${reached}.`,
      `The tool ${tool.name} ${reached}. More are refused for now.`,
      `${tool.name} reached its limit`,
    ),
    pointsTo: { kind: "shelf-tool", toolId: tool.id },
  };
}

/** Why a tool's background part was stopped: so many runs failed in a row, or ran within an hour. */
export interface BackgroundStopped {
  readonly why: "failing" | "too-often";
  readonly runs: number;
}

/** The Office stopped a Shelf tool's background part (spec §2.19, "When it is stopped"). */
export function shelfToolBackgroundStopped(
  tool: { readonly id: string; readonly name: string },
  { why, runs }: BackgroundStopped,
  defaultPerson: string | undefined,
): NotificationDraft {
  const because =
    why === "failing" ? `${runs} runs failed in a row` : `it ran ${runs} times within an hour`;
  return {
    ...officeKind(
      "office.shelf-tool.background-stopped",
      defaultPerson,
      `I stopped the background part of the tool ${tool.name}: ${because}.`,
      `The background part of the tool ${tool.name} was stopped: ${because}.`,
      `${tool.name}'s background part stopped`,
    ),
    pointsTo: { kind: "shelf-tool", toolId: tool.id },
  };
}

/** A Shelf tool used its tokens for the office day, which turns at midnight (spec §2.7). */
export function shelfToolTokenLimit(
  tool: { readonly id: string; readonly name: string },
  tokenLimit: number,
  defaultPerson: string | undefined,
): NotificationDraft {
  const tokens = `${tokenLimit.toLocaleString("en-US")} tokens for today`;
  const until = "It asks and starts nothing more until 00:00.";
  return {
    ...officeKind(
      "office.shelf-tool.token-limit",
      defaultPerson,
      `I'm holding back the tool ${tool.name}: it used its ${tokens}. ${until}`,
      `The tool ${tool.name} used its ${tokens}. ${until}`,
      `${tool.name} used its tokens for today`,
    ),
    pointsTo: { kind: "shelf-tool", toolId: tool.id },
  };
}

/** What a Shelf tool tells the users itself, in its own words (spec §2.7). */
export function toolMessage(
  tool: NamedTool,
  text: string,
  opens: ToolMessageOpens,
): NotificationDraft {
  return {
    kind: toolMessageKind(tool.id),
    roleKey: undefined,
    line: text,
    shortLine: undefined,
    pointsTo: { kind: "tool-message", tool, opens },
  };
}

/** An Office kind about one Files space, kept and handled apart from every other one's. */
function filesSpaceKind(
  filesSpace: NamedFilesSpace,
  kind: NotificationKind,
  defaultPerson: string | undefined,
  firstPerson: string,
  officeVoice: string,
  shortLine: string,
): NotificationDraft {
  return {
    ...officeKind(kind, defaultPerson, firstPerson, officeVoice, shortLine),
    pointsTo: { kind: "files-space", filesSpaceId: filesSpace.id },
  };
}

interface NamedEngine {
  readonly id: string;
  readonly name: string;
}

/** An Office kind about one engine, kept and handled apart from every other engine's. */
function engineKind(
  engine: NamedEngine,
  kind: NotificationKind,
  defaultPerson: string | undefined,
  firstPerson: string,
  officeVoice: string,
  shortLine: string,
): NotificationDraft {
  return {
    ...officeKind(kind, defaultPerson, firstPerson, officeVoice, shortLine),
    pointsTo: { kind: "office", engineId: engine.id },
  };
}

function officeKind(
  kind: NotificationKind,
  defaultPerson: string | undefined,
  firstPerson: string,
  officeVoice: string,
  shortLine: string,
): NotificationDraft {
  return {
    kind,
    roleKey: defaultPerson,
    line: defaultPerson ? firstPerson : officeVoice,
    shortLine,
    pointsTo: { kind: "office" },
  };
}

/** A reading of an engine's 5-hour window: how much is used, and when it resets. */
export interface WindowReading {
  readonly percentUsed: number;
  /** Undefined while the window has not begun. */
  readonly resetsAt: Date | undefined;
}

const FIVE_HOURS_MS = 5 * 60 * 60 * 1000;
/** How far two readings' reset times may differ by rounding and still name the same moment. */
const RESET_TOLERANCE_MS = 60 * 1000;

/**
 * How an engine's 5-hour window moved between two of its readings, as Notifications tell it. It
 * resets only once the previous reading's reset time came (`now`, The Office's clock), or the
 * current reading's window began at or after it; a lower reading before then is a reading that
 * dipped, neither a reset nor a crossing of nearly used.
 */
export function windowMove(
  previous: WindowReading,
  current: WindowReading,
  now: Date,
): "nearly-used" | "reset" | undefined {
  const reset = windowHasReset(previous, current, now);
  if (reset && current.percentUsed < previous.percentUsed) return "reset";
  // A new window starts from nothing; within one, a lower reading than the last says nothing new.
  const before = reset ? 0 : previous.percentUsed;
  if (before < WINDOW_NEARLY_USED_PERCENT && current.percentUsed >= WINDOW_NEARLY_USED_PERCENT) {
    return "nearly-used";
  }
  return undefined;
}

/** Whether the window of the previous reading ended before the current one. */
export function windowHasReset(
  previous: WindowReading,
  current: WindowReading,
  now: Date,
): boolean {
  if (previous.resetsAt === undefined) return false;
  if (now.getTime() >= previous.resetsAt.getTime()) return true;
  if (current.resetsAt === undefined) return false;
  const began = current.resetsAt.getTime() - FIVE_HOURS_MS;
  return began >= previous.resetsAt.getTime() - RESET_TOLERANCE_MS;
}

/** What the user did, or what came about, that handles what some Notifications point to. */
export type Handling =
  /**
   * Answering a Decision, or asking it again, handles it; answering one on a Task also handles the
   * failure it was opened about.
   */
  | {
      readonly kind: "decision-answered";
      readonly decisionId: string;
      readonly taskId: string | undefined;
    }
  /**
   * Dropping its Task, or ending its Initiative for one on no Task, closed the Decision, which no
   * longer waits on the user.
   */
  | { readonly kind: "decision-closed"; readonly decisionId: string }
  | { readonly kind: "gate-acted"; readonly taskId: string }
  | { readonly kind: "task-resumed"; readonly taskId: string }
  /** The Task left Ready (started, dropped or moved), so Auto mode has nothing left to start. */
  | { readonly kind: "task-left-ready"; readonly taskId: string }
  /** The user opened the Task, which is where its outcome is looked at. */
  | { readonly kind: "task-opened"; readonly taskId: string }
  /** The user opened the Initiative, where it shows as done, with its test instances. */
  | { readonly kind: "initiative-opened"; readonly initiativeId: string }
  /** The user opened the Project's Test targets, with its test instances. */
  | { readonly kind: "test-instances-opened"; readonly projectId: string }
  /** A test instance moved to another state, so what was told of the last one is stale. */
  | { readonly kind: "test-instance-moved"; readonly instanceId: string }
  /**
   * The user opened an Action's History, or a later run of the Action ended, so what was told of
   * its earlier runs is looked at or stale.
   */
  | {
      readonly kind: "action-history-opened";
      readonly projectId: string;
      readonly actionKey: string;
    }
  /** The user opened Work › CI runs, where each failed run says what came of it. */
  | { readonly kind: "ci-runs-opened" }
  /** The user opened the Routine, whose page says why it can't run, or a newer reason was told. */
  | { readonly kind: "routine-opened"; readonly routineId: string }
  /** The user opened the Experiment, or a newer outcome of it is told. */
  | { readonly kind: "experiment-opened"; readonly experimentId: string }
  /** The user opened Now, where the 5-hour window shows. */
  | { readonly kind: "now-opened" }
  | { readonly kind: "window-reset"; readonly engineId: string }
  /** The engine's used-up usage window reached its reset, or a refusal moved the reset on. */
  | { readonly kind: "used-up-window-reset"; readonly engineId: string }
  /** A turn came back from the engine, which therefore answers again. */
  | { readonly kind: "engine-answered"; readonly engineId: string }
  /** Settings › Engines removed the engine, so nothing about it is left to act on. */
  | { readonly kind: "engine-removed"; readonly engineId: string }
  /** The user opened Settings › Updates, or a newer update's result replaces the last one's. */
  | { readonly kind: "office-update-opened" }
  /** No Stage waits for the choice of a Stand-in Engine any longer: each was switched or left. */
  | { readonly kind: "stand-in-choices-made" }
  /** A call to the Files space's storage succeeded, so it is reachable again. */
  | { readonly kind: "files-space-answered"; readonly filesSpaceId: string }
  /** A write to the Files space succeeded, so its storage has room again. */
  | { readonly kind: "files-space-written"; readonly filesSpaceId: string }
  /** The Files space was removed, so nothing about it is left to act on. */
  | { readonly kind: "files-space-removed"; readonly filesSpaceId: string }
  /** The user opened the Shelf tool, where its record says what happened and what it told. */
  | { readonly kind: "shelf-tool-opened"; readonly toolId: string }
  /** A user wrote in the Thread a Shelf tool started, so what waits there shows in it alone. */
  | { readonly kind: "tool-thread-written-in"; readonly threadId: string }
  /** The tool got a higher daily token limit, or the office day its limit was used on is over. */
  | { readonly kind: "token-limit-raised"; readonly toolId: string }
  | { readonly kind: "token-limits-over"; readonly dayStart: Date }
  /** What a Shelf tool asked first was answered, or can't be answered any more. */
  | { readonly kind: "tool-request-ended"; readonly requestId: string }
  /** The user opened what a tool told them, which may be a file or a site with no page here. */
  | { readonly kind: "tool-message-opened"; readonly notificationId: string }
  /** What a tool told by then has waited long enough to be opened. */
  | { readonly kind: "tool-messages-expired"; readonly raisedBy: Date }
  /** The tool left the shelf, so what it told leads nowhere. */
  | { readonly kind: "shelf-tool-removed"; readonly toolId: string };

export function handles(
  handling: Handling,
  { id, kind, pointsTo, raisedAt }: Notification,
): boolean {
  switch (handling.kind) {
    case "decision-answered":
      return (
        pointsToDecision(pointsTo, handling.decisionId) ||
        (handling.taskId !== undefined &&
          kind === "outcomes.task-failed" &&
          pointsAt(pointsTo, handling.taskId))
      );
    case "decision-closed":
      return pointsToDecision(pointsTo, handling.decisionId);
    case "gate-acted":
      return pointsTo.kind === "gate" && pointsTo.taskId === handling.taskId;
    case "task-resumed":
      return kind === "outcomes.task-paused" && pointsAt(pointsTo, handling.taskId);
    case "task-left-ready":
      return kind === "outcomes.task-not-started" && pointsAt(pointsTo, handling.taskId);
    case "task-opened":
      return (
        (pointsTo.kind === "task" || pointsTo.kind === "ci-run") &&
        pointsTo.taskId === handling.taskId
      );
    case "initiative-opened":
      // A Decision waiting in one of its Threads is handled only by its answer, never by a look.
      return (
        (pointsTo.kind === "initiative" &&
          pointsTo.initiativeId === handling.initiativeId &&
          pointsTo.decisionId === undefined) ||
        (pointsTo.kind === "test-instance" && pointsTo.initiativeId === handling.initiativeId)
      );
    case "test-instances-opened":
      // Only the page the Notification opens handles it: a linked instance's is its Initiative's.
      return (
        pointsTo.kind === "test-instance" &&
        pointsTo.projectId === handling.projectId &&
        pointsTo.initiativeId === undefined
      );
    case "test-instance-moved":
      return pointsTo.kind === "test-instance" && pointsTo.instanceId === handling.instanceId;
    case "action-history-opened":
      return (
        pointsTo.kind === "action-run" &&
        pointsTo.projectId === handling.projectId &&
        pointsTo.actionKey === handling.actionKey
      );
    case "ci-runs-opened":
      return pointsTo.kind === "ci-run";
    case "routine-opened":
      return pointsTo.kind === "routine" && pointsTo.routineId === handling.routineId;
    case "experiment-opened":
      return pointsTo.kind === "experiment" && pointsTo.experimentId === handling.experimentId;
    case "now-opened":
      return levelsOf(kind).includes("office.window");
    case "window-reset":
      return kind === "office.window.nearly-used" && isAbout(pointsTo, handling.engineId);
    case "used-up-window-reset":
      return kind === "office.window.used-up" && isAbout(pointsTo, handling.engineId);
    case "engine-answered":
      return kind === "office.down.engine" && isAbout(pointsTo, handling.engineId);
    case "engine-removed":
      return pointsTo.kind === "office" && pointsTo.engineId === handling.engineId;
    case "office-update-opened":
      return pointsTo.kind === "office-update";
    case "stand-in-choices-made":
      return pointsTo.kind === "stand-in-choice";
    case "files-space-answered":
      return kind === "office.files-space.unreachable" && isFilesSpace(pointsTo, handling);
    case "files-space-written":
      return kind === "office.files-space.full" && isFilesSpace(pointsTo, handling);
    case "files-space-removed":
      return isFilesSpace(pointsTo, handling);
    case "shelf-tool-opened":
      // What it asks first is handled only by the answer, never by a look.
      return (
        (pointsTo.kind === "shelf-tool" &&
          pointsTo.toolId === handling.toolId &&
          pointsTo.requestId === undefined) ||
        isMessageOf(pointsTo, handling.toolId)
      );
    case "tool-thread-written-in":
      return pointsTo.kind === "tool-thread" && pointsTo.threadId === handling.threadId;
    case "token-limit-raised":
      return (
        kind === "office.shelf-tool.token-limit" &&
        pointsTo.kind === "shelf-tool" &&
        pointsTo.toolId === handling.toolId
      );
    case "token-limits-over":
      return (
        kind === "office.shelf-tool.token-limit" && raisedAt.getTime() < handling.dayStart.getTime()
      );
    case "tool-request-ended":
      return pointsTo.kind === "shelf-tool" && pointsTo.requestId === handling.requestId;
    case "tool-message-opened":
      return pointsTo.kind === "tool-message" && id === handling.notificationId;
    case "tool-messages-expired":
      return pointsTo.kind === "tool-message" && raisedAt.getTime() <= handling.raisedBy.getTime();
    case "shelf-tool-removed":
      return isMessageOf(pointsTo, handling.toolId);
  }
}

/**
 * Whether a later Notification would point at what an open one does, so only one is kept. Each
 * thing a tool tells is its own, though two open the same.
 */
export function samePointer(
  one: Pick<Notification, "kind" | "pointsTo">,
  other: Pick<Notification, "kind" | "pointsTo">,
): boolean {
  if (one.pointsTo.kind === "tool-message") return false;
  // Compared field by field: a pointer read back from storage may list its fields in another order.
  const fields = Object.entries(one.pointsTo);
  const otherFields = new Map(Object.entries(other.pointsTo));
  return (
    one.kind === other.kind &&
    fields.length === otherFields.size &&
    fields.every(([field, value]) => otherFields.get(field) === value)
  );
}

function isMessageOf(pointsTo: Pointer, toolId: string): boolean {
  return pointsTo.kind === "tool-message" && pointsTo.tool.id === toolId;
}

function isFilesSpace(
  pointsTo: Pointer,
  { filesSpaceId }: { readonly filesSpaceId: string },
): boolean {
  return pointsTo.kind === "files-space" && pointsTo.filesSpaceId === filesSpaceId;
}

/** An engine's Notification raised before engines were named stands for any engine. */
function isAbout(pointsTo: Pointer, engineId: string): boolean {
  return pointsTo.kind === "office" && (pointsTo.engineId ?? engineId) === engineId;
}

/** On a Task it points to the Decision; on no Task, to the Initiative's or the tool's Thread it waits in. */
function pointsToDecision(pointsTo: Pointer, decisionId: string): boolean {
  return (
    (pointsTo.kind === "decision" ||
      pointsTo.kind === "initiative" ||
      pointsTo.kind === "tool-thread") &&
    pointsTo.decisionId === decisionId
  );
}

function pointsAt(pointsTo: Pointer, taskId: string): boolean {
  return pointsTo.kind === "task" && pointsTo.taskId === taskId;
}
