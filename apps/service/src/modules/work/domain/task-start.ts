import { DUTIES } from "../../people/index.domain.js";
import type { UsageAtStart } from "./cap-waits.js";
import {
  onStandIns,
  type StandInsAtStart,
  type UsageCapsChoice,
  type UsageOnStandIns,
} from "./stand-ins-at-start.js";
import { hasPipeline, NO_PIPELINE_YET, type Task, type TaskSummary } from "./task.js";
import type { StateChangeCause } from "./state-change.js";
import { withStateChange, type TaskChange } from "./task-changes.js";
import { blockedProblems } from "./task-dependencies.js";
import { TaskResumed, TaskStarted } from "./task-events.js";
import { FIRE_ALARM_ON } from "./fire-alarm.js";
import { INITIATIVE_PAUSED } from "./initiative-pause.js";
import { TaskRefused } from "./task-refused.js";
import { initiativeBranchGoneRefusal, targetBranchGoneRefusal } from "./task-branch-base.js";
import { brokenPipelineWords } from "./pipeline-commands.js";
import { DESK_STATES, TASK_STATE_NAMES } from "./task-states.js";
import { reasonsOf, type Wait } from "./wait.js";

/**
 * A Stage of the Task's Pipeline as Start sees it: an Agent Stage names the Role that works it, or
 * a duty, whose holder's Role `role` is then; none while nobody holds it.
 */
export interface StartingStage {
  readonly name: string;
  readonly role?: string;
  /** The key of the duty the Stage names, such as implements. */
  readonly duty?: string;
}

type AgentStartingStage = StartingStage & ({ readonly role: string } | { readonly duty: string });

/** The Office-wide limit on started Tasks until the user changes it in Settings (spec §9). */
export const DEFAULT_OFFICE_WIDE_LIMIT = 3;

/**
 * Whether Start waits for the Office-wide limit and the Project limit, or starts anyway past them
 * (spec §2.1, "Start past the limit").
 */
export type LimitsChoice = "wait" | "start-anyway";

/** How many Tasks a person may work at once; "none" means they only talk (spec §2.2). */
export type TaskLimit = number | "none";

/** The person filling a Role, as far as their Task limit goes. */
export interface StartingPerson {
  readonly name: string;
  readonly taskLimit: TaskLimit;
}

/** The Task's Project, as far as its Project limit goes. */
export interface StartingProject {
  readonly name: string;
  readonly projectLimit: number;
}

/**
 * Why the Task can't start from its Initiative's branch or its Target branch: the branch is gone from its Project, or
 * was never made there.
 */
export type InitiativeBranchProblem =
  | { readonly kind: "gone"; readonly branch: string; readonly origin: "initiative" | "chosen" }
  | { readonly kind: "not-made"; readonly reason: string };

/** What Start weighs besides the Tasks already started, gathered from the other modules. */
export interface StartConditions {
  /** The Stages of the Task's Pipeline, or undefined when the library has no such Pipeline. */
  readonly stages: readonly StartingStage[] | undefined;
  /** Who fills the Role of the first Agent Stage; undefined when nobody does or there is none. */
  readonly person: StartingPerson | undefined;
  /** The Office setting: how many Tasks may be started at once across The Office. */
  readonly officeWideLimit: number;
  /** The Task's Project; undefined when the Projects module no longer knows it. */
  readonly project: StartingProject | undefined;
  /** What the Task is expected to use, against the caps of the engines it spends on. */
  readonly usage: UsageAtStart;
  /** The Stand-in Engines that may run the Task in place of a cascade's engine with no room. */
  readonly standIns: StandInsAtStart;
  /**
   * Why a scheduled Office update or restart holds every Start, in the UI's words; undefined when
   * none is.
   */
  readonly scheduledExitWait: { readonly reason: string; readonly short: string } | undefined;
  /** Undefined when the Task starts from the base branch, or from its Initiative's branch there. */
  readonly initiativeBranch?: InitiativeBranchProblem;
  /**
   * The Task's Pipeline when it is a Project Pipeline Broken before The Office updated and its
   * Stages weren't edited for it.
   */
  readonly brokenPipeline?: BrokenPipelineAtStart;
}

/** A Project Pipeline Broken before The Office updated the Task would start on, with each reason. */
export interface BrokenPipelineAtStart {
  readonly name: string;
  readonly reasons: readonly string[];
}

/**
 * What Start reads in the same hold as the Task, so a second Start or a new blocker can't slip in
 * between the check and the save: every started Task (In progress, Waiting on you or Paused) and
 * the Tasks it waits for.
 */
export interface HeldAtStart {
  readonly startedTasks: readonly TaskSummary[];
  readonly blockers: readonly TaskSummary[];
  /** Whether the fire alarm is on, which holds every Start until the all clear (spec §2.8). */
  readonly fireAlarmOn: boolean;
  /** Whether the Task's Initiative is paused, which holds its Start until it is resumed. */
  readonly initiativePaused: boolean;
  /**
   * What the Task's Initiative waits for that isn't Done yet, which holds its Start, never refuses
   * it (spec §2.1.5, "A waiting Initiative's Tasks are held"); none for a Task in no Initiative.
   */
  readonly initiativeWaits: readonly Wait[];
}

/**
 * Why the Task can't start now, sorted as Start treats them (spec §2.1, "A queue for Start"): a
 * refusal (not Ready, a Broken Pipeline, a vacant Role, a person who only talks, its Initiative's
 * branch gone) stops Start; a wait (a Task it waits for not yet Done or Dropped, an Idea or an
 * Initiative its Initiative waits for, the fire alarm, its
 * Initiative's Pause, a scheduled Office update, the Office-wide limit, its Project limit, its
 * person's Task limit, a cap it would pass) only holds the Task until its blockers end, the all
 * clear, its Initiative's Resume, a desk, its Project and its person are free, and the cap allows
 * it. Both are empty when it can start.
 */
export interface StartReasons {
  readonly refusals: readonly string[];
  readonly waits: readonly Wait[];
}

/** The Agent Stage whose Role's person the Task counts against, as the click-through counts. */
export function firstAgentStage(stages: readonly StartingStage[]): AgentStartingStage | undefined {
  return stages.find(
    (stage): stage is AgentStartingStage => stage.role !== undefined || stage.duty !== undefined,
  );
}

/**
 * Every reason the Task can't start now, the refusals apart from the waits; past the usage caps,
 * of its usage only a used-up window with no Stand-in Engine free holds it.
 */
export function startReasons(
  task: Task,
  conditions: StartConditions,
  held: HeldAtStart,
  usageCaps: UsageCapsChoice = "wait",
  limits: LimitsChoice = "wait",
): StartReasons {
  const { refusals, waits } = reasonsBesideUsage(task, conditions, held, limits);
  if (!hasPipeline(task) || !isStartable(task)) return { refusals, waits };
  return { refusals, waits: [...waits, ...usageOnStandIns(conditions, usageCaps).waits] };
}

/**
 * Every reason the Task can't start now but what it is expected to use: the refusals, and the
 * waits that aren't usage waits (spec §2.1, "Start past usage caps").
 */
export function reasonsBesideUsage(
  task: Task,
  conditions: StartConditions,
  { startedTasks, blockers, fireAlarmOn, initiativePaused, initiativeWaits }: HeldAtStart,
  limits: LimitsChoice = "wait",
): StartReasons {
  if (!isStartable(task)) {
    return refusedFor(
      `Only a Ready Task can start; this one is in ${TASK_STATE_NAMES[task.state]}.`,
    );
  }
  if (!hasPipeline(task)) return refusedFor(NO_PIPELINE_YET);
  const others = startedTasks.filter(
    (other) => other.id !== task.id && DESK_STATES.includes(other.state),
  );
  const stage = conditions.stages && firstAgentStage(conditions.stages);
  return {
    refusals: [
      ...brokenPipelineRefusals(conditions),
      ...(conditions.stages
        ? personRefusals(stage, conditions.person)
        : [`There is no Pipeline "${task.pipelineId}" this Task's Project can follow.`]),
      ...initiativeBranchRefusals(task, conditions),
      ...uncappedRoutineRefusals(task, conditions),
    ],
    waits: [
      ...blockedProblems(blockers).map((reason) => ({
        reason,
        short: "Blocked",
        otherWork: true as const,
      })),
      ...initiativeWaits,
      ...(fireAlarmOn ? [{ reason: FIRE_ALARM_ON, short: "Fire alarm on" }] : []),
      ...(initiativePaused
        ? [{ reason: INITIATIVE_PAUSED, short: "Initiative paused", otherWork: true as const }]
        : []),
      ...(conditions.scheduledExitWait ? [conditions.scheduledExitWait] : []),
      ...(limits === "wait" ? officeWideLimitWaits(conditions.officeWideLimit, others) : []),
      ...(limits === "wait" ? projectLimitWaits(task, conditions.project, others) : []),
      ...taskLimitWaits(stage, conditions.person, others),
    ],
  };
}

/**
 * Whether Start weighs the Task: a Ready Task starts, and a Parked Task's resume is queued and
 * started by the same waits (spec §2.4.5, "Park and Unpark").
 */
export function isStartable({ state }: Pick<Task, "state">): boolean {
  return state === "ready" || state === "parked";
}

function routineRunStarted({ routineRun }: Task, usageCaps: UsageCapsChoice): Task["routineRun"] {
  if (!routineRun) return undefined;
  const { parkedByCap: _over, ...run } = routineRun;
  return usageCaps === "start-anyway" ? { ...run, usageCapLifted: true } : run;
}

/**
 * Ready → In progress, counted against the first Agent Stage's person: by the user's Start, or by
 * the queue as the Task's turn comes. Refuses with every reason. Past the usage caps, it runs on
 * the engines `usageOnStandIns` chooses past them, and a Routine's Task has its Routine's cap lifted
 * for the rest of the run (spec §2.20, "Parked by the cap").
 */
export function startTask(
  task: Task,
  conditions: StartConditions,
  held: HeldAtStart,
  by: StateChangeCause,
  usageCaps: UsageCapsChoice = "wait",
  limits: LimitsChoice = "wait",
): TaskChange<TaskStarted | TaskResumed> {
  const { refusals, waits } = startReasons(task, conditions, held, usageCaps, limits);
  if (refusals.length > 0 || waits.length > 0) {
    throw new TaskRefused([...refusals, ...reasonsOf(waits)]);
  }
  if (!hasPipeline(task)) throw new TaskRefused([NO_PIPELINE_YET]);
  const personRole = conditions.stages && firstAgentStage(conditions.stages)?.role;
  const { standIns: engineStandIns } = usageOnStandIns(conditions, usageCaps);
  const routineRun = routineRunStarted(task, usageCaps);
  return withStateChange(
    {
      task: { ...task, state: "in-progress", personRole, engineStandIns, routineRun },
      // A Parked Task's held Stage goes on where it was; a Ready Task's Stages start.
      event:
        task.state === "parked"
          ? new TaskResumed(task.id)
          : new TaskStarted(task.id, task.pipelineId),
    },
    task,
    by,
  );
}

/**
 * What the Task's Start weighs once each cascade's engine with no room is handed to a Stand-in
 * Engine: the usage it counts, the stand-ins chosen and the waits of its caps.
 */
export function usageOnStandIns(
  { usage, standIns }: StartConditions,
  usageCaps: UsageCapsChoice = "wait",
): UsageOnStandIns {
  return onStandIns(usage, standIns, usageCaps);
}

/** The duty's label, such as Implements. */
function dutyLabel(duty: string): string {
  return DUTIES.find(({ key }) => key === duty)?.label ?? duty;
}

function refusedFor(reason: string): StartReasons {
  return { refusals: [reason], waits: [] };
}

function personRefusals(
  stage: AgentStartingStage | undefined,
  person: StartingPerson | undefined,
): string[] {
  if (!stage) return [];
  if (stage.role === undefined && stage.duty !== undefined) {
    return [
      `Nobody holds ${dutyLabel(stage.duty)}, which ${stage.name} needs: choose who holds it in Settings › Duties first.`,
    ];
  }
  if (!person) {
    return [`Nobody fills the Role ${stage.name} needs: hire a person for it on People first.`];
  }
  return person.taskLimit === "none"
    ? [`${person.name} only talks (Task limit none), so can't work ${stage.name}.`]
    : [];
}

/** A Routine's Task never starts on an engine nothing caps it on (spec §2.20, "When it can't run"). */
function uncappedRoutineRefusals({ state }: Task, { usage }: StartConditions): string[] {
  if (state !== "ready") return [];
  return (usage.routineCap?.uncappedEngines ?? []).map(
    (engineId) =>
      `${usage.engineNames.get(engineId) ?? engineId} has no usage windows and no Daily cap, so nothing would cap this Routine.`,
  );
}

function brokenPipelineRefusals({ brokenPipeline, project }: StartConditions): string[] {
  if (!brokenPipeline) return [];
  const { name, reasons } = brokenPipeline;
  return [brokenPipelineWords(name, reasons, project?.name ?? "its Project")];
}

function initiativeBranchRefusals(task: Task, conditions: StartConditions): string[] {
  const problem = conditions.initiativeBranch;
  if (!problem) return [];
  if (problem.kind === "not-made") return [problem.reason];
  const projectName = conditions.project?.name ?? task.projectId;
  return [
    problem.origin === "chosen"
      ? targetBranchGoneRefusal(problem.branch, projectName)
      : initiativeBranchGoneRefusal(problem.branch, projectName),
  ];
}

/**
 * The Office-wide and Project limit waits that hold the Task now, which Start past the limit
 * passes.
 */
export function limitWaits(
  task: Task,
  conditions: StartConditions,
  { startedTasks }: HeldAtStart,
): Wait[] {
  const others = startedTasks.filter(
    (other) => other.id !== task.id && DESK_STATES.includes(other.state),
  );
  return [
    ...officeWideLimitWaits(conditions.officeWideLimit, others),
    ...projectLimitWaits(task, conditions.project, others),
  ];
}

const OFFICE_WIDE_LIMIT_REACHED = "Office-wide limit reached";

/** Whether a queued Task waited for a desk at its last turn, whatever else held it. */
export function waitsForADesk({
  shortReasons,
}: {
  readonly shortReasons: readonly string[];
}): boolean {
  return shortReasons.some((short) => short.startsWith(OFFICE_WIDE_LIMIT_REACHED));
}

function officeWideLimitWaits(limit: number, others: readonly TaskSummary[]): Wait[] {
  if (others.length < limit) return [];
  const desks = limit === 1 ? "the only desk is" : `all ${limit} desks are`;
  return [
    {
      reason: `The Office-wide limit is reached: ${desks} in use.`,
      short: `${OFFICE_WIDE_LIMIT_REACHED} (${limit})`,
    },
  ];
}

/** Only the Project's own started Tasks count, so a full Project never holds another's Task. */
function projectLimitWaits(
  task: Task,
  project: StartingProject | undefined,
  others: readonly TaskSummary[],
): Wait[] {
  if (!project) return [];
  const started = others.filter((other) => other.projectId === task.projectId).length;
  if (started < project.projectLimit) return [];
  const verb = started === 1 ? "is" : "are";
  return [
    {
      reason: `The Project limit is reached: ${started} of ${project.name}'s Tasks ${verb} started.`,
      short: `Project limit reached (${project.projectLimit})`,
    },
  ];
}

function taskLimitWaits(
  stage: AgentStartingStage | undefined,
  person: StartingPerson | undefined,
  others: readonly TaskSummary[],
): Wait[] {
  if (stage?.role === undefined || !person || person.taskLimit === "none") return [];
  const theirs = others.filter((other) => other.personRole === stage.role).length;
  if (theirs < person.taskLimit) return [];
  return [
    {
      reason: `${person.name} is at the Task limit (${person.taskLimit}).`,
      short: `${person.name}'s Task limit reached (${person.taskLimit})`,
    },
  ];
}
