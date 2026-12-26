import type { LeftToCheck } from "../domain/definition-of-done-reports.js";
import type { GateDropReason } from "../domain/stage-run.js";

/**
 * The person who restarts a Task by its Office tool: the Role they fill, the user who asked them
 * and, for a call held for approval, the user who allowed it.
 */
export interface RestartingPerson {
  readonly kind: "person";
  readonly roleKey: string;
  readonly askedBy?: { readonly userId: string; readonly name: string };
  readonly allowedBy?: { readonly userId: string; readonly name: string };
}

/** The states the walk reads a Task in and moves it between. */
export type WalkTaskState = "in-progress" | "waiting-on-you" | "done" | "dropped";

/** What the walk reads of a Task. */
export interface StartedTask {
  readonly id: string;
  readonly state: string;
  readonly projectId: string;
  /**
   * The library Pipeline the Task's own Stages are copied from; undefined until one is chosen,
   * which it is before the Task can be Ready, so a started Task always has one.
   */
  readonly pipelineId: string | undefined;
  /**
   * What holds it Paused apart from the user's own Pause: `alarm` for the fire alarm, `initiative`
   * for its Initiative's Pause, `usage-window` for its engine's usage window used up; undefined for
   * none.
   */
  readonly pausedBy: string | undefined;
  /** What The Office made it for, such as `publishing` for a Publishing Task; undefined for most. */
  readonly madeFor?: string | undefined;
  /**
   * A Publish a branch Task's choices the walk reads: the Stages left unticked when it was made,
   * which end Skipped as it starts (spec 2.3.1); undefined for any other Task.
   */
  readonly publishBranch?: { readonly skippedStageKeys: readonly string[] } | undefined;
  /**
   * What a Routine's Task keeps of its run (spec 2.20): its own copy of the publishing choice, and
   * `parkedByCap` while its Routine's cap holds it Parked; undefined for any other.
   */
  readonly routineRun?:
    | {
        readonly publishing: "waits-for-you" | "on-its-own";
        readonly parkedByCap?: string;
      }
    | undefined;
}

/**
 * A Stage's turn its engine refused because a usage window of its account is used up: the engine,
 * its name, the window by the engine module's name for it, and its reset, when the Task resumes.
 */
export interface UsageWindowRefusal {
  readonly engineId: string;
  readonly engineName: string;
  readonly window: string;
  readonly resetsAt: Date;
  /**
   * Set when the Stage waits for the user's choice of a Stand-in Engine (spec 5.4), which The
   * Office's own Decision asks, so no separate Task paused Notification is raised.
   */
  readonly awaitsStandInChoice?: true;
}

/**
 * A Stand-in Engine a running Stage went on on in place of the cascade's engine `engineId` (spec
 * 5.4), each by its id and its name, with why in full and in short.
 */
export interface StandInTakingOver {
  readonly engineId: string;
  readonly engineName: string;
  readonly standInId: string;
  readonly standInName: string;
  readonly reason: string;
  readonly short: string;
}

/** A Task another waits for, as the walk names it. */
export interface TaskBlocker {
  readonly id: string;
  readonly title: string;
}

/**
 * Who a Resume or a Drop is recorded by, as Work's records keep them: the user who answered the
 * Decision that asked for it (`user` null when the answer doesn't say which user gave it), or the
 * Consultant who answered it, by their Role's key.
 */
export type ResumedOrDroppedBy =
  | {
      readonly kind: "user";
      readonly user: { readonly userId: string; readonly name: string } | null;
    }
  | { readonly kind: "person"; readonly roleKey: string };

/**
 * The started Tasks the Stage interpreter moves along, in Work. Bound to Work's TaskService, which
 * refuses to move a Task that hasn't started: only Start does that.
 */
export abstract class StartedTasks {
  abstract read(taskId: string): Promise<StartedTask>;

  /** The Task, archived ones too, or undefined when The Office has none of that id. */
  abstract find(taskId: string): Promise<StartedTask | undefined>;

  /** The Task's Definition of Done, its statements in order. */
  abstract definitionOfDoneOf(taskId: string): Promise<readonly string[]>;

  /**
   * The Tasks In progress, Waiting on you or Paused: as The Office starts, it looks for runs left
   * running among them.
   */
  abstract started(): Promise<readonly StartedTask[]>;

  /** The Tasks neither Done nor Dropped, started or not. */
  abstract open(): Promise<readonly StartedTask[]>;

  /** The Tasks Done or Dropped: as The Office starts, it removes the worktrees left of them. */
  abstract ended(): Promise<readonly StartedTask[]>;

  /** The Tasks a usage window holds Paused, whatever its engine. */
  abstract pausedByUsageWindow(): Promise<readonly StartedTask[]>;

  /** The Tasks on one of these Pipelines, library or Project Pipelines, whatever their state. */
  abstract onPipelines(pipelineIds: readonly string[]): Promise<readonly StartedTask[]>;

  /**
   * The Task as it is after the move. A Paused Task stays Paused: the user holds it, and only
   * Resume moves it on. Done is `complete`'s.
   */
  abstract changeState(
    taskId: string,
    state: Exclude<WalkTaskState, "done">,
    dropReason?: GateDropReason,
  ): Promise<StartedTask>;

  /**
   * Moves the Task to Done, its Pipeline over, keeping what the user is left to check as its Check
   * yourself list in the same transaction. A Paused Task stays Paused and keeps no list.
   */
  abstract complete(taskId: string, leftToCheck: readonly LeftToCheck[]): Promise<StartedTask>;

  /**
   * As `complete`, for a Routine's Task that published nothing and leaves nothing to check (spec
   * 2.20, "A quiet end"): Done and archived at once, the user not told.
   */
  abstract completeQuietly(taskId: string): Promise<StartedTask>;

  /**
   * Holds the Task Paused as the user's Pause does, for a reason the walk can't go on with; its
   * record names The Office and the reason.
   */
  abstract hold(taskId: string, reason: string): Promise<StartedTask>;

  /**
   * Pauses a Task In progress or Waiting on you as the fire alarm does, if the alarm holds Tasks at
   * their Stage boundary (sounded ASAP or after the current Stages): as the walk reaches one, and as
   * The Office starts again after stopping during a sounding. Whether it paused the Task.
   */
  abstract holdForFireAlarm(taskId: string): Promise<boolean>;

  /**
   * Pauses the Task by the usage window until its reset, when it resumes by itself (spec 2.1, "A
   * pause by the usage window"); one paused by it already has its resume moved on. Its running
   * Stage isn't asked to pause: the Stage runner ends the run held itself.
   */
  abstract pauseForUsageWindow(taskId: string, refusal: UsageWindowRefusal): Promise<StartedTask>;

  /**
   * A running Stage of the Task went on on a Stand-in Engine: the Task's Stand-in Engines name it for
   * the cascade's engine from now on, so the run's later Stages open on it; the next Start chooses
   * them afresh.
   */
  abstract wentOnOnStandIn(taskId: string, standIn: StandInTakingOver): Promise<unknown>;

  /** Resumes a Paused Task, as the user's Resume does. */
  abstract resume(taskId: string, by: ResumedOrDroppedBy): Promise<StartedTask>;

  /**
   * Why the user can't Restart from… the Task now (spec 2.4.5): it isn't Paused by their own Pause
   * or Stop, or the fire alarm, a usage window or its paused Initiative holds it. Empty when they
   * can.
   */
  abstract restartProblems(taskId: string): Promise<readonly string[]>;

  /**
   * The user's Restart from… `stageName`: the Paused Task goes on In progress as a Resume does
   * (`TaskResumed`), its History naming the Stage and the user, or the person who restarted it at
   * the user's request; refused as `restartProblems` says.
   */
  abstract restart(
    taskId: string,
    restart: {
      readonly stageName: string;
      readonly by: { readonly userId: string; readonly name: string };
      readonly person?: RestartingPerson | undefined;
    },
  ): Promise<StartedTask>;

  /**
   * Drops the Task as the answer to the Decision, started or not: a Consultant's answer too, as The
   * Office put the Decision to them on the user's behalf.
   */
  abstract dropAsAnswered(
    taskId: string,
    answer: { readonly decisionId: string; readonly by: ResumedOrDroppedBy },
  ): Promise<StartedTask>;

  /**
   * The Tasks still holding the Task back, neither Done nor Dropped: a started Publishing Task waits
   * for them before its next Stage (spec 2.1, "Publishing Tasks").
   */
  abstract waitingFor(taskId: string): Promise<readonly TaskBlocker[]>;

  /**
   * Publish landed the Task's commit message, as one commit or a pull request: from now on it no
   * longer changes (spec §2.3, "The Task's commit message").
   */
  abstract markCommitMessagePublished(taskId: string): Promise<unknown>;

  /**
   * Publish merged the Task in Auto mode (spec §2.3.4, "Publish in Auto mode"): its History keeps
   * the merge as made by Auto mode.
   */
  abstract recordAutoModeMerge(taskId: string, merge: AutoModeMerge): Promise<unknown>;
}

/** What an Auto mode merge records: where the Task landed, the commit, and what it merged instead. */
export interface AutoModeMerge {
  readonly into: { readonly remote: string; readonly branch: string };
  readonly commit: string;
  readonly subject?: string | undefined;
  /** Whether the Project publishes by pull request, which the merge took the place of. */
  readonly overrodePullRequest: boolean;
}
