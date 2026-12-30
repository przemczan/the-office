import { isDeepStrictEqual } from "node:util";
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { readEach } from "../../../platform/database/fan-out.js";
import { inReadScope } from "../../../platform/database/read-scope.js";
import type { DomainEventClass } from "../../../platform/events/domain-event.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import {
  DecisionAnswered,
  DecisionClosed,
  DecisionOpened,
  DecisionReopened,
  MessagesLogged,
  ProposalApplied,
  ProposalDeclined,
  ProposalDrafted,
  TokensCounted,
  TurnEnded,
} from "../../conversations/index.js";
import { UsageWindowsChanged } from "../../engine/index.js";
import {
  OfficeRestartScheduled,
  OfficeUpdateChecked,
  OfficeUpdateScheduled,
  ScheduledExitCancelled,
} from "../../office-updates/index.js";
import { DutyHolderChanged, RoleHired, RoleHiredBack, RoleLetGo } from "../../people/index.js";
import {
  DefinitionOfDoneNotMet,
  GateContinued,
  GateDropped,
  GateReached,
  NoRetriesLeft,
  RouteLimitReached,
  SentBackFromGate,
  StageRunEnded,
  StageRunStarted,
  StandInChoicesChanged,
  TaskStagesEdited,
} from "../../pipelines/index.js";
import {
  PullRequestClosed,
  PullRequestMerged,
  PullRequestOpened,
  PullRequestReopened,
  PullRequestsChecked,
} from "../../projects/index.js";
import {
  SkillRemoved,
  SkillUpdated,
  SkillUpdateFound,
  SkillUpdateGone,
} from "../../skills/index.js";
import { ShelfToolChanged } from "../../shelf-tools/index.js";
import {
  AlarmSounded,
  AllClearGiven,
  IdeaCaptured,
  IdeaDropped,
  IdeaEdited,
  IdeaRestored,
  IdeaShaped,
  IdeaShapedIntoInitiative,
  InitiativeCreated,
  InitiativeStateChanged,
  OfficeWideLimitChanged,
  TaskAddedToInitiative,
  TaskCreated,
  TaskDiscarded,
  TaskLeftQueue,
  QueueOrderChanged,
  TaskPaused,
  TaskQueued,
  TaskQueueReasonsChanged,
  TaskResumed,
  TaskStarted,
  TaskStateChanged,
  TaskStopped,
  TaskMovedToProject,
  TaskTakenOutOfInitiative,
  WaitAdded,
  WaitRemoved,
  WaitsChangedOnShaping,
} from "../../work/index.js";
import {
  NEVER_LEFT,
  nowOf,
  sinceYouLeftOf,
  type Now,
  type OffBoardTaskOnNow,
  type OfficeTask,
  type OpenDecision,
  type SinceYouLeft,
  type StartedTask,
  type TaskResume,
} from "../domain/now.js";
import { RoutingChanged } from "../domain/notification-events.js";
import { channelsOf } from "../domain/notification-kinds.js";
import {
  ExperimentOutcomeKept,
  NowChanged,
  ToolMessagesChanged,
  ToolRequestsChanged,
} from "../domain/now-events.js";
import { officeDayOf } from "../../../platform/office-day.js";
import { addTokenKinds } from "../domain/office-day.js";
import type { TaskOutcomeKind } from "../domain/task-outcome.js";
import { recordActivity, type UserActivity } from "../domain/user-activity.js";
import { AccountUsage } from "../ports/account-usage.js";
import { DeskLimit } from "../ports/desk-limit.js";
import { KnownPeople } from "../ports/known-people.js";
import { NotificationRepository } from "../ports/notification-repository.js";
import { NotificationRoutingRepository } from "../ports/notification-routing-repository.js";
import { OfficeDayFigures } from "../ports/office-day-figures.js";
import { OfficeFireAlarm } from "../ports/office-fire-alarm.js";
import { OfficeInitiatives } from "../ports/office-initiatives.js";
import { OfficeOffBoardTasks } from "../ports/office-off-board-tasks.js";
import { OfficeTasks } from "../ports/office-tasks.js";
import { OfficeUpdateAvailable } from "../ports/office-update-available.js";
import { PullRequestsWaiting } from "../ports/pull-requests-waiting.js";
import { ReadyAfterWaits } from "../ports/ready-after-waits.js";
import { ResumePlans } from "../ports/resume-plans.js";
import { SkillUpdatesFound } from "../ports/skill-updates-found.js";
import { StandInChoicesWaiting } from "../ports/stand-in-choices-waiting.js";
import { StartQueue } from "../ports/start-queue.js";
import { TaskOutcomeRepository } from "../ports/task-outcome-repository.js";
import { TaskStageProgress } from "../ports/task-stage-progress.js";
import { ToolRequestsWaiting } from "../ports/tool-requests-waiting.js";
import { ToolVersionsWaiting } from "../ports/tool-versions-waiting.js";
import { UserActivityRepository } from "../ports/user-activity-repository.js";
import { WaitingInConversations } from "../ports/waiting-in-conversations.js";

/** The duty whose holder shapes each Initiative, by People's key. */
const SHAPES_INITIATIVES = "shapes-initiatives";

/** Events that change what Now shows without anything for Now to keep. */
const NOW_CHANGES: readonly DomainEventClass[] = [
  TaskStarted,
  TaskResumed,
  StageRunStarted,
  StageRunEnded,
  GateReached,
  GateContinued,
  SentBackFromGate,
  GateDropped,
  TaskStagesEdited,
  StandInChoicesChanged,
  ShelfToolChanged,
  ToolRequestsChanged,
  DecisionOpened,
  DecisionAnswered,
  DecisionClosed,
  DecisionReopened,
  UsageWindowsChanged,
  OfficeWideLimitChanged,
  TaskQueued,
  TaskQueueReasonsChanged,
  TaskLeftQueue,
  QueueOrderChanged,
  AlarmSounded,
  AllClearGiven,
  // Shaping: an Initiative made (shaped from an Idea or created), confirmed or dropped, its Tasks
  // so far and their Projects, and who holds Shapes Initiatives.
  InitiativeCreated,
  InitiativeStateChanged,
  TaskCreated,
  TaskDiscarded,
  TaskAddedToInitiative,
  TaskTakenOutOfInitiative,
  TaskMovedToProject,
  DutyHolderChanged,
  RoleHired,
  RoleHiredBack,
  RoleLetGo,
  // Waiting for you: Proposals, pull requests, Skill updates and the Office update. A shaper's
  // answer ends its turn, which `TurnEnded` announces; the user's reply is `MessagesLogged`'s.
  ProposalDrafted,
  ProposalApplied,
  ProposalDeclined,
  PullRequestOpened,
  PullRequestsChecked,
  PullRequestMerged,
  PullRequestClosed,
  PullRequestReopened,
  SkillUpdateFound,
  SkillUpdateGone,
  SkillUpdated,
  SkillRemoved,
  OfficeUpdateChecked,
  OfficeUpdateScheduled,
  OfficeRestartScheduled,
  ScheduledExitCancelled,
  // Ready to shape and ready to start: a wait added or removed, an Idea's waits carried over as it
  // is shaped, and the Ideas themselves; an Initiative Done or Dropped and a Task started are above.
  WaitAdded,
  WaitRemoved,
  WaitsChangedOnShaping,
  IdeaCaptured,
  IdeaEdited,
  IdeaShaped,
  IdeaShapedIntoInitiative,
  IdeaDropped,
  IdeaRestored,
];

/** What an event can have changed of Now: all of it, or only today's tokens. */
type NowRead = "whole" | "tokens today";

/**
 * Now and the status strip, read from the modules that own each part and kept fresh from their
 * domain events (spec §5.3): what only events tell, the outcomes, the day's figures and each user's
 * activity, is kept here. Each change is announced as `NowChanged` once the reads settle. Now is
 * shared; Since you left is each user's own (`sinceYouLeft`), read again on each `NowChanged`, which
 * is announced as well on a new outcome, on what tools tell and when a user's Since you left moves.
 */
@Injectable()
export class NowService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NowService.name);
  private announcing: Promise<void> | undefined;
  /** What the next read reads; undefined while no event asks for one. */
  private nextRead: NowRead | undefined;
  /** Announces the next read even when Now is as announced: Since you left changed. */
  private announceAnyway = false;
  private announced: Now | undefined;

  constructor(
    private readonly notifications: NotificationRepository,
    private readonly tasks: OfficeTasks,
    private readonly initiatives: OfficeInitiatives,
    private readonly people: KnownPeople,
    private readonly stages: TaskStageProgress,
    private readonly deskLimit: DeskLimit,
    private readonly queue: StartQueue,
    private readonly usage: AccountUsage,
    private readonly outcomes: TaskOutcomeRepository,
    private readonly activity: UserActivityRepository,
    private readonly figures: OfficeDayFigures,
    private readonly fireAlarm: OfficeFireAlarm,
    private readonly resumePlans: ResumePlans,
    private readonly standInChoices: StandInChoicesWaiting,
    private readonly toolVersions: ToolVersionsWaiting,
    private readonly toolRequests: ToolRequestsWaiting,
    private readonly pullRequests: PullRequestsWaiting,
    private readonly skillUpdates: SkillUpdatesFound,
    private readonly officeUpdate: OfficeUpdateAvailable,
    private readonly conversations: WaitingInConversations,
    private readonly offBoardTasks: OfficeOffBoardTasks,
    private readonly ready: ReadyAfterWaits,
    private readonly routing: NotificationRoutingRepository,
    private readonly schedule: Schedule,
    private readonly events: EventBus,
  ) {}

  onModuleInit(): void {
    for (const eventClass of NOW_CHANGES) {
      this.events.subscribe(eventClass, () => this.announceInBackground());
    }
    this.subscribeToOutcomes();
    this.subscribeToFigures();
    this.subscribeToShapingReplies();
    // Only a user's Since you left moves, which isn't in Now.
    for (const eventClass of [ToolMessagesChanged, RoutingChanged]) {
      this.events.subscribe(eventClass, () => this.announceInBackground(true));
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.announcing;
  }

  async now(): Promise<Now> {
    const at = new Date();
    const day = officeDayOf(at);
    const waitingOnTasks = Promise.all([
      this.conversations.openDecisions(),
      this.queue.list(),
      this.conversations.openProposals(),
    ]);
    const initiativesNow = this.initiatives.list();
    const tasksNow = waitingOnTasks.then(([decisions, queue, proposals]) =>
      this.tasks.findAll([
        ...new Set([
          ...decisions.flatMap(({ taskId }) => taskId ?? []),
          ...queue.map(({ taskId }) => taskId),
          ...proposals.flatMap(({ home }) => (home.kind === "task" ? home.taskId : [])),
        ]),
      ]),
    );
    const [
      started,
      [openDecisions, queued, openProposals],
      tasks,
      offBoardTasks,
      tokensToday,
      officeWideLimit,
      fireAlarm,
      initiatives,
      initiativeTaskCounts,
      shaper,
      standInChoices,
      toolVersions,
      toolRequests,
      pullRequests,
      skillUpdates,
      officeUpdate,
      shapingReplies,
      readyToShape,
      readyToStart,
    ] = await Promise.all([
      this.startedTasks(),
      waitingOnTasks,
      tasksNow,
      Promise.all([waitingOnTasks, tasksNow]).then(([[decisions], all]) =>
        this.offBoardTasksWaiting(decisions, all),
      ),
      this.figures.tokensOn(day),
      this.deskLimit.officeWideLimit(),
      this.fireAlarm.read(),
      initiativesNow,
      this.initiatives.taskCountsByInitiative(),
      this.people.holderOf(SHAPES_INITIATIVES),
      this.standInChoices.waiting(),
      this.toolVersions.waitingVersions(),
      this.toolRequests.waitingRequests(),
      this.pullRequests.needingAttention(),
      this.skillUpdates.withUpdate(),
      this.officeUpdate.available(),
      initiativesNow.then((all) =>
        this.conversations.initiativeReplies(
          all.filter(({ state }) => state === "shaping").map(({ id }) => id),
        ),
      ),
      this.ready.readyToShape(),
      this.ready.readyToStart(),
    ]);
    return nowOf({
      started,
      openDecisions,
      queued,
      tasks,
      offBoardTasks,
      initiatives,
      initiativeTaskCounts,
      shaper,
      tokensToday,
      officeWideLimit,
      usageWindows: [...this.usage.readingsByEngine].map(([engineId, { fiveHour, sevenDay }]) => ({
        engineId,
        fiveHour,
        sevenDay,
      })),
      fireAlarm,
      resumes: fireAlarm.on ? await this.resumesOf(started) : new Map(),
      standInChoices,
      toolVersions,
      toolRequests,
      openProposals,
      pullRequests,
      skillUpdates,
      officeUpdate,
      shapingReplies,
      readyToShape,
      readyToStart,
    });
  }

  /**
   * The Off-board Tasks waiting on the user with a Decision open, which may be a Stage's out of
   * tries: Work tells which Task is one, and which of its Decisions is that one.
   */
  private async offBoardTasksWaiting(
    decisions: readonly OpenDecision[],
    tasks: readonly OfficeTask[],
  ): Promise<OffBoardTaskOnNow[]> {
    const deciding = new Set(decisions.flatMap(({ taskId }) => taskId ?? []));
    const candidates = tasks.filter(
      ({ id, state, madeFor }) =>
        madeFor !== undefined && state === "waiting-on-you" && deciding.has(id),
    );
    const read = await readEach(candidates, ({ id }) => this.offBoardTasks.ofTask(id));
    return read.flatMap((offBoardTask) => offBoardTask ?? []);
  }

  /**
   * How each Task the alarm paused would resume, read afresh each time: a cache cools with no
   * event to tell.
   */
  private async resumesOf(
    started: readonly StartedTask[],
  ): Promise<ReadonlyMap<string, TaskResume | undefined>> {
    const paused = started.filter(({ task }) => task.pausedBy === "alarm");
    return new Map(
      await readEach(
        paused,
        async ({ task }) => [task.id, await this.resumePlans.of(task.id)] as const,
      ),
    );
  }

  /** The user's Since you left: from the start of their own last absence, with the outcomes since. */
  async sinceYouLeft(userId: string): Promise<SinceYouLeft> {
    const activity = await this.activity.find(userId);
    if (!activity) return NEVER_LEFT;
    const [outcomes, experiments, received, routing] = await Promise.all([
      this.outcomes.since(activity.leftAt),
      this.notifications.raisedSince("outcomes.experiment", activity.leftAt),
      this.notifications.listReceived(userId),
      this.routing.read(userId),
    ]);
    const tasks = await this.tasks.findAll([...new Set(outcomes.map(({ taskId }) => taskId))]);
    // By their routing now as well, so a tool leaves as they mute it.
    const reaching = received.filter(
      ({ kind, channels }) => channels.length > 0 && channelsOf(kind, routing).length > 0,
    );
    return sinceYouLeftOf(activity.leftAt, outcomes, tasks, experiments, reaching);
  }

  /**
   * The user was active just now; their coming back after an absence moves where their Since you
   * left begins, which `NowChanged` tells every web to read again.
   */
  async recordActivity(userId: string, timeZone?: string): Promise<UserActivity> {
    const { before, after } = await this.activity.update(userId, (known) =>
      recordActivity(known, this.schedule.now(), timeZone),
    );
    if (before?.leftAt.getTime() !== after.leftAt.getTime()) this.announceInBackground(true);
    return after;
  }

  private subscribeToOutcomes(): void {
    this.events.subscribe(ExperimentOutcomeKept, () => this.announceInBackground(true));
    this.events.subscribe(TaskStateChanged, ({ taskId, to, occurredAt, quiet }) =>
      to === "done" && !quiet
        ? this.keepOutcome(taskId, "done", occurredAt)
        : this.announceInBackground(),
    );
    // What the fire alarm or an Initiative's Pause holds is no Outcome: Now shows it with the
    // alarm, and the Initiative that it is paused. A refusal for a used-up usage window is, unless
    // its Stage waits for the user's choice of a Stand-in Engine, which Needs you shows instead.
    this.events.subscribe(TaskPaused, ({ taskId, occurredAt, by, from, usageWindow }) =>
      by === "user" ||
      (by === "usage-window" &&
        usageWindow !== undefined &&
        usageWindow.awaitsStandInChoice !== true &&
        from !== "paused")
        ? this.keepOutcome(taskId, "paused", occurredAt)
        : this.announceInBackground(),
    );
    this.events.subscribe(TaskStopped, ({ taskId, occurredAt }) =>
      this.keepOutcome(taskId, "paused", occurredAt),
    );
    // A failure put to a Consultant first isn't the user's outcome unless they pass it on.
    this.events.subscribe(NoRetriesLeft, ({ taskId, stageKey, occurredAt, putTo }) =>
      putTo === undefined ? this.keepFailure(taskId, stageKey, occurredAt) : undefined,
    );
    this.events.subscribe(RouteLimitReached, ({ taskId, stageKey, occurredAt, putTo }) =>
      putTo === undefined ? this.keepFailure(taskId, stageKey, occurredAt) : undefined,
    );
    this.events.subscribe(DefinitionOfDoneNotMet, ({ taskId, occurredAt }) =>
      this.keepOutcome(taskId, "failed", occurredAt),
    );
  }

  private subscribeToFigures(): void {
    for (const eventClass of [TokensCounted, TurnEnded]) {
      this.events.subscribe(eventClass, async (event) => {
        const { thread, occurredAt } = event;
        await this.figures.countThreadTokens(
          thread.id,
          {
            endedTurns: thread.tokens,
            soFar: addTokenKinds(thread.tokens, thread.runningTurnTokens),
          },
          officeDayOf(occurredAt),
        );
        // Tokens are counted many times a turn and change only the day's tokens; a turn's end may
        // change more.
        this.announceInBackground(false, event instanceof TokensCounted ? "tokens today" : "whole");
      });
    }
  }

  /**
   * The user's reply in an Initiative's Thread ends the shaper's wait on it; the shaper's own
   * answer is announced on its turn's end.
   */
  private subscribeToShapingReplies(): void {
    this.events.subscribe(MessagesLogged, ({ thread, messages }) => {
      // A user's words also take what waits in a Thread a tool started out of Needs you.
      const isListed = thread.home.kind === "initiative" || thread.startedByTool !== undefined;
      if (isListed && messages.some(({ kind }) => kind === "user")) this.announceInBackground();
    });
  }

  private async keepOutcome(
    taskId: string,
    outcome: TaskOutcomeKind,
    occurredAt: Date,
    stageName?: string,
  ): Promise<void> {
    await this.outcomes.add({ taskId, outcome, occurredAt, ...(stageName && { stageName }) });
    this.announceInBackground(true);
  }

  /** A failed Stage's outcome, which names the Stage for Days (the Stage's key when it is gone). */
  private async keepFailure(taskId: string, stageKey: string, occurredAt: Date): Promise<void> {
    const stages = (await this.stages.progress(taskId))?.stages ?? [];
    const stage = stages.find(({ stage: { key } }) => key === stageKey)?.stage;
    await this.keepOutcome(taskId, "failed", occurredAt, stage?.name ?? stageKey);
  }

  private async startedTasks(): Promise<StartedTask[]> {
    const started = await this.tasks.started();
    return readEach(started, async (task) => ({
      task,
      stages: (await this.stages.progress(task.id))?.stages,
    }));
  }

  /**
   * Reads Now and announces it when it differs from what was last announced, returning at once
   * (`EventBus.publish` waits for its handlers). A burst of events while a read goes on makes one
   * more read after it, not one each. `anyway` announces it even when Now is unchanged, for Since
   * you left, which each web reads again on it. `read` is what the event can have changed: the
   * whole of Now, or only today's tokens, which are read alone on what was last announced.
   */
  private announceInBackground(anyway = false, read: NowRead = "whole"): void {
    if (anyway) this.announceAnyway = true;
    this.nextRead = this.nextRead === "whole" ? "whole" : read;
    if (this.announcing) return;
    this.announcing = this.announceUntilSettled()
      .catch((error: unknown) => {
        this.logger.error("Now could not be read", stackOf(error));
      })
      .finally(() => {
        this.announcing = undefined;
        // An event that came as the last read ended still wants its read.
        if (this.nextRead !== undefined) this.announceInBackground(false, this.nextRead);
      });
  }

  private async announceUntilSettled(): Promise<void> {
    while (this.nextRead !== undefined) {
      const read = this.nextRead;
      this.nextRead = undefined;
      const anyway = this.announceAnyway;
      this.announceAnyway = false;
      const now =
        read === "tokens today" && this.announced
          ? await this.withTokensToday(this.announced)
          : // A scope of its own: what each started Task's Stages read in common is read once.
            await inReadScope(() => this.now());
      if (!anyway && isDeepStrictEqual(now, this.announced)) continue;
      this.announced = now;
      await this.events.publish(new NowChanged(now));
    }
  }

  private async withTokensToday(announced: Now): Promise<Now> {
    return { ...announced, tokensToday: await this.figures.tokensOn(officeDayOf(new Date())) };
  }
}

function stackOf(reason: unknown): string {
  return reason instanceof Error ? (reason.stack ?? reason.message) : String(reason);
}
