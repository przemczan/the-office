import { Injectable, type OnModuleInit } from "@nestjs/common";
import {
  CHOOSE_TASK_ENGINE_ACTION,
  SET_TASK_AUTO_MODE_ACTION,
  SET_INITIATIVE_AUTO_MODE_ACTION,
  ONBOARD_PROJECT_ACTION,
  CONFIRM_INITIATIVE_ACTION,
  INITIATIVE_BACK_TO_SHAPING_ACTION,
  PAUSE_INITIATIVE_ACTION,
  PLAN_IDEA_AS_TASK_ACTION,
  RESUME_INITIATIVE_ACTION,
  SET_INITIATIVE_ENGINE_ACTION,
  SOUND_FIRE_ALARM_ACTION,
  SHAPE_IDEA_INTO_INITIATIVE_ACTION,
  SHAPE_IDEA_INTO_TASK_ACTION,
  START_READY_TASKS_ACTION,
  WRITE_INITIATIVE_SHORT_NAME_ACTION,
  CHOOSE_TASK_PIPELINE_ACTION,
  CONFIRM_TASK_DEFINITION_OF_DONE_ACTION,
  CONFIRM_TASK_PLAN_ACTION,
  ADD_DROP_REASON_ACTION,
  DELETE_VIEW_ACTION,
  MAKE_A_PLAN_ACTION,
  MARK_TASK_READY_ACTION,
  MOVE_BACK_TO_BACKLOG_ACTION,
  MOVE_TASK_ACTION,
  MOVE_IN_QUEUE_ACTION,
  MOVE_TO_TOP_OF_QUEUE_ACTION,
  MOVE_UP_IN_QUEUE_ACTION,
  PARK_TASK_ACTION,
  PAUSE_TASK_ACTION,
  UNPARK_TASK_ACTION,
  PLACE_TASK_ACTION,
  PLAN_WITH_ACTION,
  RESOLVE_CONFLICTS_ACTION,
  PUBLISH_BRANCH_ACTION,
  RESUME_TASK_ACTION,
  REMOVE_DROP_REASON_ACTION,
  RENAME_DROP_REASON_ACTION,
  SAVE_VIEW_ACTION,
  START_TASK_ACTION,
  STOP_TASK_ACTION,
  TAKE_OUT_OF_QUEUE_ACTION,
  ADD_DEPENDENCY_ACTION,
  ADD_WAIT_ACTION,
  ADD_TO_ROADMAP_ACTION,
  ARCHIVE_ROADMAP_ACTION,
  CHANGE_ROADMAP_ACTION,
  CREATE_ROADMAP_ACTION,
  RESTORE_ROADMAP_ACTION,
  TAKE_OUT_OF_ROADMAP_ACTION,
  ADD_TASK_ACTION,
  ADD_TO_INITIATIVE_ACTION,
  CHOOSE_PIPELINE_ACTION,
  ATTACH_LINK_ACTION,
  ATTACH_FILES_SPACE_COPIES_TO_IDEA_ACTION,
  ATTACH_FILES_SPACE_COPIES_TO_INITIATIVE_ACTION,
  ATTACH_FILES_SPACE_LINKS_TO_IDEA_ACTION,
  ATTACH_FILES_SPACE_LINKS_TO_INITIATIVE_ACTION,
  WRITE_COMMIT_MESSAGE_ACTION,
  ARCHIVE_INITIATIVE_ACTION,
  ARCHIVE_TASK_ACTION,
  CHANGE_TASK_DEFINITION_OF_DONE_ACTION,
  CHANGE_TASK_DESCRIPTION_ACTION,
  CHANGE_TASK_KIND_ACTION,
  OPEN_BUG_TASK_FROM_STATEMENT_ACTION,
  CHANGE_TASK_PLAN_ACTION,
  CHANGE_TASK_PRIORITY_ACTION,
  CHOOSE_TARGET_BRANCH_ACTION,
  CHANGE_TASK_TITLE_ACTION,
  DROP_IDEA_ACTION,
  DROP_INITIATIVE_ACTION,
  DROP_TASK_ACTION,
  EDIT_IDEA_ACTION,
  REMOVE_DEPENDENCY_ACTION,
  REMOVE_WAIT_ACTION,
  RESTORE_IDEA_ACTION,
  RESTORE_INITIATIVE_ACTION,
  REOPEN_TASK_ACTION,
  RESTORE_TASK_ACTION,
  START_TASK_OVER_ACTION,
  TAKE_OUT_OF_INITIATIVE_ACTION,
  WORK_OFFICE_ACTIONS,
  WRITE_INITIATIVE_OUTCOME_ACTION,
  type OfficeAction,
  type OfficeActionSubject,
  type QueuedTask as QueuedTaskResponse,
} from "@the-office/contracts";
import {
  officeActionDraft,
  officeActionTool,
  OfficeToolRegistry,
  withTimeMarksWordedInUtc,
  type OfficeTool,
} from "../../../engine/index.js";
import { AttachmentService } from "../../application/attachment-service.js";
import {
  FilesSpaceLinkService,
  type FilesSpaceLinking,
} from "../../application/files-space-link-service.js";
import { IdeaService } from "../../application/idea-service.js";
import { FireAlarmService } from "../../application/fire-alarm-service.js";
import { InitiativeMembership } from "../../application/initiative-membership.js";
import {
  InitiativePause,
  type InitiativePauseOutcome,
} from "../../application/initiative-pause.js";
import { InitiativeService } from "../../application/initiative-service.js";
import { InitiativeStart, type ReadyTasksStarted } from "../../application/initiative-start.js";
import { ConflictResolutions } from "../../application/conflict-resolutions.js";
import { BranchPublications } from "../../application/branch-publications.js";
import { OnboardingService } from "../../application/onboarding-service.js";
import { PlanningService } from "../../application/planning-service.js";
import { QueueService, type MovedInQueue } from "../../application/queue-service.js";
import { SavedDropReasonService } from "../../application/saved-drop-reason-service.js";
import { SavedViewService } from "../../application/saved-view-service.js";
import { ParkService } from "../../application/park-service.js";
import { StartService } from "../../application/start-service.js";
import { TargetBranches } from "../../application/target-branches.js";
import { CheckYourselfService } from "../../application/check-yourself-service.js";
import { TaskService } from "../../application/task-service.js";
import { TaskWaysBack } from "../../application/task-ways-back.js";
import { RoadmapService } from "../../application/roadmap-service.js";
import { WaitService } from "../../application/wait-service.js";
import type { RoadmapRead } from "../../domain/roadmap-view.js";
import { roadmapText } from "../../domain/roadmap-words.js";
import type { Attachment } from "../../domain/attachment.js";
import type { Author } from "../../domain/author.js";
import type { FireAlarm, FireAlarmWay } from "../../domain/fire-alarm.js";
import type { Idea } from "../../domain/idea.js";
import type { OffBoardTaskStart } from "../../domain/off-board-task.js";
import type { Initiative } from "../../domain/initiative.js";
import { changeRouteOf } from "../../domain/initiative-changes.js";
import { pipelineIn } from "../../domain/initiative.js";
import type { Task } from "../../domain/task.js";
import { TASK_KIND_NAMES } from "../../domain/task-kind-words.js";
import { confirmationWords } from "../../domain/written-parts.js";
import type { DependencyChanges } from "../../domain/task-dependencies.js";
import { TaskDependencyRemoved } from "../../domain/task-events.js";
import { TASK_STATE_NAMES } from "../../domain/task-states.js";
import type { WaitAdded, WaitRemoved } from "../../domain/wait-events.js";
import type { WaitRecord } from "../../domain/waits-for.js";
import type { WaitSaved } from "../../ports/wait-repository.js";
import { SessionPeople } from "../../ports/session-people.js";
import {
  initiativePauseResponse,
  initiativeResponse,
  readyTasksStartedResponse,
} from "../http/initiative-response.js";
import { toOffBoardTaskStartResponse } from "../http/off-board-task-responses.js";
import { TaskResponses } from "../http/task-responses.js";
import { toRoadmapResponse } from "../http/roadmap-responses.js";
import { toWaitResponse } from "../http/wait-responses.js";
import {
  toAttachmentResponse,
  toFireAlarmResponse,
  toIdeaResponse,
  toMovedInQueueResponse,
  toQueueResponse,
  toSavedDropReasonResponse,
  toSavedViewResponse,
} from "../http/work-responses.js";
import {
  attachedCopyWords,
  attachedWords,
  filesSpaceLinkingWords,
} from "../office-tools/attachment-office-tools.js";
import { SessionTasks } from "../../ports/session-tasks.js";
import { TaskGitStateOfficeActions } from "./task-git-state-office-actions.js";
import { handler, type AnyWorkActionHandler, type WorkCallFrom } from "./work-action-handler.js";
import { WorkSubjectSnapshots } from "./work-subject-snapshots.js";
import { answered, personInSession } from "../office-tools/work-tool-answers.js";

/**
 * Work's Office actions (the Office action convention): the one handler of each action Work
 * declares, which its route (`WorkOfficeActionsController`) and its Office tool, registered here,
 * both call. Throws at start for a declared action with no handler.
 */
@Injectable()
export class WorkOfficeActions implements OnModuleInit {
  private readonly handlers: ReadonlyMap<string, AnyWorkActionHandler>;

  constructor(
    private readonly registry: OfficeToolRegistry,
    private readonly tasks: TaskService,
    private readonly waysBack: TaskWaysBack,
    private readonly planning: PlanningService,
    private readonly ideas: IdeaService,
    private readonly initiatives: InitiativeService,
    private readonly membership: InitiativeMembership,
    private readonly targetBranches: TargetBranches,
    private readonly sessionPeople: SessionPeople,
    private readonly responses: TaskResponses,
    private readonly starting: StartService,
    private readonly parking: ParkService,
    private readonly queue: QueueService,
    private readonly conflictResolutions: ConflictResolutions,
    private readonly branchPublications: BranchPublications,
    private readonly savedViews: SavedViewService,
    private readonly dropReasons: SavedDropReasonService,
    private readonly readyTasks: InitiativeStart,
    private readonly pausing: InitiativePause,
    private readonly attachments: AttachmentService,
    private readonly snapshots: WorkSubjectSnapshots,
    private readonly fireAlarm: FireAlarmService,
    private readonly onboarding: OnboardingService,
    private readonly sessionTasks: SessionTasks,
    private readonly taskGitState: TaskGitStateOfficeActions,
    private readonly filesSpaceLinks: FilesSpaceLinkService,
    private readonly waits: WaitService,
    private readonly roadmaps: RoadmapService,
    private readonly checkYourself: CheckYourselfService,
  ) {
    this.handlers = new Map(
      [
        this.onboardProject(),
        this.addDependency(),
        this.removeDependency(),
        this.addWait(),
        this.removeWait(),
        ...this.roadmapHandlers(),
        this.addToInitiative(),
        this.addTask(),
        this.choosePipeline(),
        this.takeOutOfInitiative(),
        this.changeTaskTitle(),
        this.changeTaskDescription(),
        this.changeTaskKind(),
        this.openBugTaskFromStatement(),
        this.changeTaskPriority(),
        this.chooseTargetBranch(),
        this.changeTaskPlan(),
        this.changeTaskDefinitionOfDone(),
        this.writeCommitMessage(),
        this.attachLink(),
        ...this.attachFromFilesSpaces(),
        this.dropTask(),
        this.archiveTask(),
        this.restoreTask(),
        this.startTaskOver(),
        this.reopenTask(),
        this.markTaskReady(),
        this.confirmTaskPlan(),
        this.confirmTaskDefinitionOfDone(),
        this.chooseTaskPipeline(),
        this.chooseTaskEngine(),
        this.setTaskAutoMode(),
        this.placeTask(),
        this.makeAPlan(),
        this.planWith(),
        this.moveBackToBacklog(),
        this.startTask(),
        this.pauseTask(),
        this.parkTask(),
        this.unparkTask(),
        this.stopTask(),
        this.resumeTask(),
        this.moveTask(),
        this.takeOutOfQueue(),
        this.moveUpInQueue(),
        this.moveToTopOfQueue(),
        this.moveInQueue(),
        this.resolveConflicts(),
        this.publishBranch(),
        this.saveView(),
        this.deleteView(),
        this.addDropReason(),
        this.renameDropReason(),
        this.removeDropReason(),
        this.editIdea(),
        this.dropIdea(),
        this.restoreIdea(),
        this.writeInitiativeOutcome(),
        this.dropInitiative(),
        this.archiveInitiative(),
        this.restoreInitiative(),
        this.shapeIdeaIntoTask(),
        this.shapeIdeaIntoInitiative(),
        this.planIdeaAsTask(),
        this.confirmInitiative(),
        this.initiativeBackToShaping(),
        this.startReadyTasks(),
        this.pauseInitiative(),
        this.resumeInitiative(),
        this.setInitiativeEngine(),
        this.setInitiativeAutoMode(),
        this.writeInitiativeShortName(),
        this.soundFireAlarm(),
        ...this.taskGitState.handlers(),
      ].map((each) => [each.action.name, each]),
    );
    const unhandled = WORK_OFFICE_ACTIONS.filter(({ name }) => !this.handlers.has(name));
    if (unhandled.length > 0) {
      throw new Error(`No handler carries out ${unhandled.map(({ name }) => name).join(", ")}.`);
    }
  }

  onModuleInit(): void {
    for (const each of this.handlers.values()) {
      this.registry.register(
        withOwnRefusals(
          each,
          officeActionTool(
            each.action,
            (input, { sessionId, allowedBy, allowedByConsultant }) =>
              answered(async () => {
                const result = await each.handle(
                  input,
                  await personInSession(this.sessionPeople, sessionId, allowedBy),
                  () => this.callFrom(sessionId, allowedByConsultant),
                );
                return each.words(result, input);
              }),
            {
              draft: async (input) =>
                officeActionDraft(
                  each.action,
                  input,
                  await this.snapshots.of(
                    (await each.ruledAs?.(input))?.subject ?? each.action.subject(input),
                  ),
                ),
              applyFor: (input, { user, proposedBy }) =>
                answered(async () =>
                  each.words(await each.handle(input, { kind: "user", user, proposedBy }), input),
                ),
              ...(each.ruledAs && { ruledAs: each.ruledAs.bind(each) }),
              ...(each.alsoRuledBy && { alsoRuledBy: each.alsoRuledBy }),
            },
          ),
        ),
      );
    }
  }

  /** Where a person's call comes from: its Thread, the Task it is on, and a Consultant's Allow once. */
  private async callFrom(
    sessionId: string,
    allowedByConsultant: string | undefined,
  ): Promise<WorkCallFrom> {
    const [threadId, taskId] = await Promise.all([
      this.sessionTasks.threadInSession(sessionId),
      this.sessionTasks.taskInSession(sessionId),
    ]);
    return {
      ...(threadId !== undefined && { threadId }),
      ...(taskId !== undefined && { taskId }),
      ...(allowedByConsultant !== undefined && { allowedByConsultant }),
    };
  }

  /** The route's answer to the action, carried out for the signed-in user `by`. */
  async answer(action: OfficeAction, input: unknown, by: Author): Promise<unknown> {
    const each = this.handlers.get(action.name);
    if (!each) throw new Error(`Work carries out no Office action ${action.name}.`);
    return await each.response(await each.handle(input as never, by));
  }

  /** Onboard, and Onboard again: started or queued at once, the open one while there is one. */
  private onboardProject(): AnyWorkActionHandler {
    return handler({
      action: ONBOARD_PROJECT_ACTION,
      handle: ({ projectId }, by) => this.onboarding.onboard(projectId, by),
      response: async (start: OffBoardTaskStart) => toOffBoardTaskStartResponse(start),
      words: async (start: OffBoardTaskStart) =>
        start.outcome === "refused"
          ? `Onboarding was refused, with nothing made: ${withTimeMarksWordedInUtc(start.reasons.join(" "))}`
          : `The Onboard Task "${start.offBoardTask.title}" is ${start.outcome === "in-flight" ? "already open" : start.outcome}.`,
    });
  }

  /** As the user's Mark Ready, with their answer to the dialog that names what is missing. */
  private markTaskReady(): AnyWorkActionHandler {
    return handler({
      action: MARK_TASK_READY_ACTION,
      handle: ({ taskId, confirmPlanAndDefinitionOfDone }, by) =>
        this.planning.markReady(taskId, by, { confirmPlanAndDefinitionOfDone }),
      response: (task: Task) => this.responses.task(task),
      words: async (task) => `"${task.title}" is Ready now.`,
    });
  }

  private confirmTaskPlan(): AnyWorkActionHandler {
    return handler({
      action: CONFIRM_TASK_PLAN_ACTION,
      handle: ({ taskId }) => this.planning.confirmPlan(taskId),
      response: (task: Task) => this.responses.task(task),
      words: async (task) => `"${task.title}" has the Plan confirmed, ${stateWords(task)}.`,
    });
  }

  private confirmTaskDefinitionOfDone(): AnyWorkActionHandler {
    return handler({
      action: CONFIRM_TASK_DEFINITION_OF_DONE_ACTION,
      handle: ({ taskId }) => this.planning.confirmDefinitionOfDone(taskId),
      response: (task: Task) => this.responses.task(task),
      words: async (task) =>
        `"${task.title}" has the Definition of Done confirmed, ${stateWords(task)}.`,
    });
  }

  private chooseTaskPipeline(): AnyWorkActionHandler {
    return handler({
      action: CHOOSE_TASK_PIPELINE_ACTION,
      handle: ({ taskId, pipelineId }) => this.planning.confirmPipeline(taskId, pipelineId),
      response: (task: Task) => this.responses.task(task),
      words: async (task) => `"${task.title}" follows the Pipeline as given now.`,
    });
  }

  private chooseTaskEngine(): AnyWorkActionHandler {
    return handler({
      action: CHOOSE_TASK_ENGINE_ACTION,
      handle: ({ taskId, engineId, people }) =>
        this.tasks.setEngine(taskId, engineId, people === undefined ? undefined : (people ?? [])),
      response: (task: Task) => this.responses.task(task),
      words: async (task) => `"${task.title}" has the engine as given now.`,
    });
  }

  private setTaskAutoMode(): AnyWorkActionHandler {
    return handler({
      action: SET_TASK_AUTO_MODE_ACTION,
      handle: ({ taskId, autoMode }, by) => this.tasks.setAutoMode(taskId, autoMode, by),
      response: (task: Task) => this.responses.task(task),
      words: async (task) =>
        task.ownAutoMode === null
          ? `"${task.title}" follows its Initiative's Auto mode now.`
          : `Auto mode is ${task.ownAutoMode ? "on" : "off"} for "${task.title}" now.`,
    });
  }

  private placeTask(): AnyWorkActionHandler {
    return handler({
      action: PLACE_TASK_ACTION,
      handle: ({ taskId, above, below }) =>
        this.tasks.reorder(taskId, { above: above ?? undefined, below: below ?? undefined }),
      response: (task: Task) => this.responses.task(task),
      words: async (task) => `"${task.title}" is placed on the board as given now.`,
    });
  }

  private makeAPlan(): AnyWorkActionHandler {
    return handler({
      action: MAKE_A_PLAN_ACTION,
      handle: ({ taskId, autoMode }, by) => this.planning.makeAPlan(taskId, autoMode, by),
      response: (task: Task) => this.responses.task(task),
      words: async (task) => `"${task.title}" is in Planning, the Planner at work on it.`,
    });
  }

  private planWith(): AnyWorkActionHandler {
    return handler({
      action: PLAN_WITH_ACTION,
      handle: ({ taskId }) => this.planning.plan(taskId),
      response: (task: Task) => this.responses.task(task),
      words: async (task) =>
        task.state === "backlog"
          ? `"${task.title}" has its planning Thread open; it stays in Backlog until the Planner moves it to Planning.`
          : `"${task.title}" is ${stateWords(task)}, its planning Thread open.`,
    });
  }

  private moveBackToBacklog(): AnyWorkActionHandler {
    return handler({
      action: MOVE_BACK_TO_BACKLOG_ACTION,
      handle: ({ taskId }, by) => this.planning.backToBacklog(taskId, by),
      response: (task: Task) => this.responses.task(task),
      words: async (task) =>
        `"${task.title}" is back in Backlog: its Plan and Definition of Done are kept, not confirmed.`,
    });
  }

  /**
   * As the user's Start: In progress, or in the queue when only waits held it. `onUsageCaps` and
   * `onLimits` start it past its usage caps or the limits, so they are part of what
   * the person's call asks to approve.
   */
  private startTask(): AnyWorkActionHandler {
    return handler({
      action: START_TASK_ACTION,
      handle: async (
        { taskId, onOverlap, onUsageCaps, onLimits },
        by,
      ): Promise<StartedOrQueued> => {
        const starting = await this.starting.start(
          taskId,
          { onOverlap, usageCaps: onUsageCaps ?? "wait", limits: onLimits ?? "wait" },
          by,
        );
        if (starting.kind === "started") return { task: starting.change.task, queued: null };
        return { task: await this.tasks.read(taskId), queued: await this.queuedPlace(taskId) };
      },
      response: async ({ task, queued }: StartedOrQueued) => ({
        task: await this.responses.task(task),
        queued,
      }),
      words: async ({ task, queued }: StartedOrQueued) =>
        queued
          ? `"${task.title}" is in the queue, in place ${queued.place}: ${withTimeMarksWordedInUtc(queued.reasons.join(" "))}`
          : `"${task.title}" is started, ${stateWords(task)}.`,
    });
  }

  private parkTask(): AnyWorkActionHandler {
    return handler({
      action: PARK_TASK_ACTION,
      handle: async ({ taskId, waitFor }, by): Promise<StartedOrQueued> => {
        const task = await this.parking.park(taskId, waitFor ?? [], by);
        return { task, queued: await this.queuedPlace(taskId) };
      },
      response: async ({ task, queued }: StartedOrQueued) => ({
        task: await this.responses.task(task),
        queued,
      }),
      words: async ({ task, queued }: StartedOrQueued) =>
        queued
          ? `"${task.title}" is parked; its resume is in the queue, in place ${queued.place}: ${withTimeMarksWordedInUtc(queued.reasons.join(" "))}`
          : `"${task.title}" is parked.`,
    });
  }

  private unparkTask(): AnyWorkActionHandler {
    return handler({
      action: UNPARK_TASK_ACTION,
      handle: async ({ taskId }, by): Promise<StartedOrQueued> => {
        const starting = await this.starting.unpark(taskId, { onOverlap: undefined }, by);
        if (starting.kind === "started") return { task: starting.change.task, queued: null };
        return { task: await this.tasks.read(taskId), queued: await this.queuedPlace(taskId) };
      },
      response: async ({ task, queued }: StartedOrQueued) => ({
        task: await this.responses.task(task),
        queued,
      }),
      words: async ({ task, queued }: StartedOrQueued) =>
        queued
          ? `"${task.title}" is unparked; its resume is in the queue, in place ${queued.place}: ${withTimeMarksWordedInUtc(queued.reasons.join(" "))}`
          : `"${task.title}" is unparked, ${stateWords(task)}.`,
    });
  }

  private pauseTask(): AnyWorkActionHandler {
    return handler({
      action: PAUSE_TASK_ACTION,
      handle: ({ taskId }, by) => this.tasks.pause(taskId, by),
      response: (task: Task) => this.responses.task(task),
      words: async (task) => `"${task.title}" is paused, ${stateWords(task)}.`,
    });
  }

  private stopTask(): AnyWorkActionHandler {
    return handler({
      action: STOP_TASK_ACTION,
      handle: ({ taskId }, by) => this.tasks.stop(taskId, by),
      response: (task: Task) => this.responses.task(task),
      words: async (task) => `"${task.title}" is stopped, ${stateWords(task)}.`,
    });
  }

  private resumeTask(): AnyWorkActionHandler {
    return handler({
      action: RESUME_TASK_ACTION,
      handle: ({ taskId }, by) => this.tasks.resume(taskId, by),
      response: (task: Task) => this.responses.task(task),
      words: async (task) => `"${task.title}" goes on, ${stateWords(task)}.`,
    });
  }

  private moveTask(): AnyWorkActionHandler {
    return handler({
      action: MOVE_TASK_ACTION,
      handle: ({ taskId, projectId }, by) => this.tasks.move(taskId, projectId, by),
      response: (task: Task) => this.responses.task(task),
      words: async (task) => `"${task.title}" is in the other Project now, ${stateWords(task)}.`,
    });
  }

  private takeOutOfQueue(): AnyWorkActionHandler {
    return handler({
      action: TAKE_OUT_OF_QUEUE_ACTION,
      handle: ({ taskId }) => this.queue.takeOut(taskId),
      response: async () => ({}),
      words: async () => "The Task is out of the queue, still Ready.",
    });
  }

  private moveUpInQueue(): AnyWorkActionHandler {
    return handler({
      action: MOVE_UP_IN_QUEUE_ACTION,
      handle: ({ taskId }) => this.queue.moveUp(taskId),
      response: async (moved: MovedInQueue) => toMovedInQueueResponse(moved),
      words: async (moved: MovedInQueue) =>
        movedInQueueWords(moved, "The Task moved up in the queue."),
    });
  }

  private moveToTopOfQueue(): AnyWorkActionHandler {
    return handler({
      action: MOVE_TO_TOP_OF_QUEUE_ACTION,
      handle: ({ taskId }) => this.queue.moveToTop(taskId),
      response: async (moved: MovedInQueue) => toMovedInQueueResponse(moved),
      words: async (moved: MovedInQueue) =>
        movedInQueueWords(moved, "The Task is at the top of the queue."),
    });
  }

  private moveInQueue(): AnyWorkActionHandler {
    return handler({
      action: MOVE_IN_QUEUE_ACTION,
      handle: ({ taskIds, before, after }) =>
        this.queue.move(taskIds, before === undefined ? { after: after! } : { before }),
      response: async (moved: MovedInQueue) => toMovedInQueueResponse(moved),
      words: async (moved: MovedInQueue, { taskIds }) =>
        movedInQueueWords(
          moved,
          taskIds.length === 1 ? "The Task moved in the queue." : "The Tasks moved in the queue.",
        ),
    });
  }

  private resolveConflicts(): AnyWorkActionHandler {
    return handler({
      action: RESOLVE_CONFLICTS_ACTION,
      handle: async ({ taskId }, by): Promise<ResolvedConflicts> => {
        const { task, startRefusal } = await this.conflictResolutions.resolve(taskId, by);
        return {
          task,
          queued: await this.queuedPlace(task.id),
          startRefusal: startRefusal ?? null,
        };
      },
      response: async ({ task, queued, startRefusal }: ResolvedConflicts) => ({
        task: await this.responses.task(task),
        queued,
        startRefusal: startRefusal === null ? null : [...startRefusal],
      }),
      words: async ({ task, startRefusal }: ResolvedConflicts) =>
        startRefusal
          ? `The Conflict resolution Task "${task.title}" is Ready, as Start refused it: ${startRefusal.join(" ")}`
          : `The Conflict resolution Task "${task.title}" is ${stateWords(task)}.`,
    });
  }

  /**
   * Publish a branch: refused before an Agent's call is held when it can't go, and its approval
   * card names the branches, the choices and the Stages left unticked.
   */
  private publishBranch(): AnyWorkActionHandler {
    return handler({
      action: PUBLISH_BRANCH_ACTION,
      handle: async (asked, by): Promise<PublishedBranch> => {
        const { task, startRefusal } = await this.branchPublications.publish(asked, by);
        return {
          task,
          queued: await this.queuedPlace(task.id),
          startRefusal: startRefusal ?? null,
        };
      },
      response: async ({ task, queued, startRefusal }: PublishedBranch) => ({
        task: await this.responses.task(task),
        queued,
        startRefusal: startRefusal === null ? null : [...startRefusal],
      }),
      words: async ({ task, queued, startRefusal }: PublishedBranch) =>
        startRefusal
          ? `The Publish a branch Task "${task.title}" is Ready, as Start refused it: ${withTimeMarksWordedInUtc(startRefusal.join(" "))}`
          : `The Publish a branch Task "${task.title}" is ${queued ? `queued, place ${queued.place}` : stateWords(task)}.`,
      check: async (asked) => {
        const refusals = await this.branchPublications.refusals(asked);
        return refusals.length === 0 ? undefined : refusals.join(" ");
      },
      approvalLines: async (asked) => {
        const skipped = await this.branchPublications.skippedStageNames(asked);
        return [
          `Source branch: ${asked.sourceBranch}`,
          `Target branch: ${asked.targetBranch}`,
          `Action: ${asked.action === "merge" ? "Merge" : "Open pull request"}`,
          `Commits: ${asked.commits === "squash" ? "Squash into one commit" : "Keep the commits"}`,
          ...(asked.commits === "squash" && asked.commitMessage !== undefined
            ? [`Commit message: ${asked.commitMessage.trim().split("\n")[0]}`]
            : []),
          `Stages left unticked: ${skipped.length === 0 ? "none" : skipped.join(", ")}`,
        ];
      },
    });
  }

  private saveView(): AnyWorkActionHandler {
    return handler({
      action: SAVE_VIEW_ACTION,
      handle: (given) => this.savedViews.save(given),
      response: async (view) => toSavedViewResponse(view),
      words: async (view) => `The view "${view.name}" is saved.`,
    });
  }

  private deleteView(): AnyWorkActionHandler {
    return handler({
      action: DELETE_VIEW_ACTION,
      handle: ({ id }) => this.savedViews.remove(id),
      response: async () => ({}),
      words: async () => "The view is deleted.",
    });
  }

  private addDropReason(): AnyWorkActionHandler {
    return handler({
      action: ADD_DROP_REASON_ACTION,
      handle: ({ words }) => this.dropReasons.add(words),
      response: async (reason) => toSavedDropReasonResponse(reason),
      words: async (reason) => `The Drop reason "${reason.words}" is saved.`,
    });
  }

  private renameDropReason(): AnyWorkActionHandler {
    return handler({
      action: RENAME_DROP_REASON_ACTION,
      handle: ({ id, words }) => this.dropReasons.rename(id, words),
      response: async (reason) => toSavedDropReasonResponse(reason),
      words: async (reason) => `The Drop reason is now "${reason.words}".`,
    });
  }

  private removeDropReason(): AnyWorkActionHandler {
    return handler({
      action: REMOVE_DROP_REASON_ACTION,
      handle: ({ id }) => this.dropReasons.remove(id),
      response: async () => ({}),
      words: async () => "The Drop reason is removed.",
    });
  }

  /** The Task's place in the queue, null when it isn't queued. */
  private async queuedPlace(taskId: string): Promise<QueuedTaskResponse | null> {
    const queued = toQueueResponse(await this.queue.list()).find((each) => each.taskId === taskId);
    return queued ?? null;
  }

  private addDependency(): AnyWorkActionHandler {
    return handler({
      action: ADD_DEPENDENCY_ACTION,
      handle: ({ taskId, blockerId }) => this.tasks.addDependency(taskId, blockerId),
      response: (changes: DependencyChanges) => this.responses.task(changes.task),
      words: (changes, { blockerId }) => this.dependencyWords(changes, blockerId),
    });
  }

  /**
   * What an added dependency came to, so the Agent knows: left out as the Task waits for the
   * blocker through another already, or added, with every direct wait it replaced.
   */
  private async dependencyWords(changes: DependencyChanges, blockerId: string): Promise<string> {
    const { task, changed, coveredBy } = changes;
    const blocker = await this.tasks.read(blockerId);
    if (coveredBy) {
      return `"${task.title}" already waits for "${blocker.title}" through "${coveredBy.title}", so no direct wait was added: a Task waits directly only for Tasks it doesn't already wait for through another Task.`;
    }
    if (changed.length === 0) return `"${task.title}" waits for "${blocker.title}" already.`;
    const removed = changed.flatMap((each) =>
      each.events.flatMap((event) =>
        event instanceof TaskDependencyRemoved
          ? [{ waiting: each.task, blockerId: event.blockerId }]
          : [],
      ),
    );
    const titles = new Map(
      (await this.tasks.findAll(removed.map((each) => each.blockerId))).map((each) => [
        each.id,
        each.title,
      ]),
    );
    const replaced = removed.map(
      ({ waiting, blockerId: removedId }) =>
        ` "${waiting.title}" no longer waits directly for "${titles.get(removedId) ?? removedId}": it waits for it through another Task it waits for.`,
    );
    return `"${task.title}" now waits for "${blocker.title}" to be Done.${replaced.join("")}`;
  }

  private removeDependency(): AnyWorkActionHandler {
    return handler({
      action: REMOVE_DEPENDENCY_ACTION,
      handle: ({ taskId, blockerId }) => this.tasks.removeDependency(taskId, blockerId),
      response: (task) => this.responses.task(task),
      words: async (task, { blockerId }) => {
        const blocker = await this.tasks.read(blockerId);
        return `"${task.title}" no longer waits for "${blocker.title}".`;
      },
    });
  }

  /** Ruled by the group of the record that waits (spec 6 › Waits and Roadmaps). */
  private addWait(): AnyWorkActionHandler {
    return handler({
      action: ADD_WAIT_ACTION,
      handle: ({ waitingId, waitsForId }, by) => this.waits.addWait(waitingId, waitsForId, by),
      response: async ({ wait, waiting, waitsFor }: WaitSaved<WaitAdded>) =>
        toWaitResponse(wait, waiting, waitsFor),
      words: async ({ waiting, waitsFor }) =>
        `${recordWords(waiting)} now waits for ${recordWords(waitsFor)}${waitsFor.state === "done" ? ", which is Done already, so it holds nothing back" : ""}.`,
      ruledAs: ({ waitingId }) => this.waitRuledAs(waitingId),
      alsoRuledBy: [IDEAS_GROUP],
    });
  }

  private removeWait(): AnyWorkActionHandler {
    return handler({
      action: REMOVE_WAIT_ACTION,
      handle: ({ waitingId, waitsForId }, by) => this.waits.removeWait(waitingId, waitsForId, by),
      response: async ({ wait, waiting, waitsFor }: WaitSaved<WaitRemoved>) =>
        toWaitResponse(wait, waiting, waitsFor),
      words: async ({ waiting, waitsFor }) =>
        `${recordWords(waiting)} no longer waits for ${recordWords(waitsFor)}.`,
      ruledAs: ({ waitingId }) => this.waitRuledAs(waitingId),
      alsoRuledBy: [IDEAS_GROUP],
    });
  }

  /**
   * A wait of an Idea is ruled by the Ideas group, on the Idea; of anything else by the action's
   * own declaration (Initiatives › Initiative records, on the Initiative).
   */
  private async waitRuledAs(
    waitingId: string,
  ): Promise<{ readonly group: string; readonly subject: OfficeActionSubject } | undefined> {
    const waiting = await this.waits.record(waitingId);
    if (waiting?.kind !== "idea") return undefined;
    return { group: IDEAS_GROUP, subject: { kind: "idea", id: waiting.id } };
  }

  /** Initiatives › Roadmaps (spec 2.1.7, "Office actions on a Roadmap"), each answering the Roadmap. */
  private roadmapHandlers(): AnyWorkActionHandler[] {
    return [
      handler({
        action: CREATE_ROADMAP_ACTION,
        handle: (fields, by) => this.roadmaps.create(fields, by),
        response: roadmapResponse,
        words: async (read) => `Created the Roadmap.\n\n${roadmapText(read)}`,
      }),
      handler({
        action: CHANGE_ROADMAP_ACTION,
        handle: ({ roadmapId, ...fields }) => this.roadmaps.change(roadmapId, fields),
        response: roadmapResponse,
        words: async (read) => `The Roadmap now reads:\n\n${roadmapText(read)}`,
      }),
      handler({
        action: ARCHIVE_ROADMAP_ACTION,
        handle: ({ roadmapId }, by) => this.roadmaps.archive(roadmapId, by),
        response: roadmapResponse,
        words: async (read) =>
          `The Roadmap is archived, keeping its items.\n\n${roadmapText(read)}`,
      }),
      handler({
        action: RESTORE_ROADMAP_ACTION,
        handle: ({ roadmapId }, by) => this.roadmaps.restore(roadmapId, by),
        response: roadmapResponse,
        words: async (read) => `The Roadmap is restored.\n\n${roadmapText(read)}`,
      }),
      handler({
        action: ADD_TO_ROADMAP_ACTION,
        handle: ({ roadmapId, itemId }, by) => this.roadmaps.addItem(roadmapId, itemId, by),
        response: roadmapResponse,
        words: async (read) => `Added to the Roadmap.\n\n${roadmapText(read)}`,
      }),
      handler({
        action: TAKE_OUT_OF_ROADMAP_ACTION,
        handle: ({ itemId }, by) => this.roadmaps.takeOut(itemId, by),
        response: roadmapResponse,
        words: async (read) =>
          `Taken out of the Roadmap; its waits stay as they are.\n\n${roadmapText(read)}`,
      }),
    ];
  }

  private addToInitiative(): AnyWorkActionHandler {
    return handler({
      action: ADD_TO_INITIATIVE_ACTION,
      handle: ({ initiativeId, taskId }, by) => this.membership.add(initiativeId, taskId, by),
      response: (task) => this.responses.task(task),
      words: async (task, { initiativeId }) =>
        `"${task.title}" is in the Initiative "${await this.initiativeName(initiativeId)}" now, ${stateWords(task)}.`,
    });
  }

  private takeOutOfInitiative(): AnyWorkActionHandler {
    return handler({
      action: TAKE_OUT_OF_INITIATIVE_ACTION,
      handle: ({ initiativeId, taskId }, by) => this.membership.takeOut(initiativeId, taskId, by),
      response: (task) => this.responses.task(task),
      words: async (task, { initiativeId }) =>
        `"${task.title}" is out of the Initiative "${await this.initiativeName(initiativeId)}" now, ${stateWords(task)}.`,
    });
  }

  /** The user's new Task, or a person's whose Initiative is shaping or the user applied. */
  private addTask(): AnyWorkActionHandler {
    return handler({
      action: ADD_TASK_ACTION,
      handle: ({ initiativeId, blockedBy, ...given }, by) =>
        this.initiatives.addTask(initiativeId, given, blockedBy, by),
      response: (task: Task) => this.responses.task(task),
      words: async (task) =>
        `Added the Task "${task.title}" (Task ${task.id}) in ${TASK_STATE_NAMES[task.state]} in ${task.projectId}${await this.waitingWords(task)}, on the Initiative's page.`,
    });
  }

  private async waitingWords(task: Task): Promise<string> {
    if (task.blockedBy.length === 0) return "";
    const blockers = await this.tasks.findAll([...task.blockedBy]);
    return `, waiting for ${blockers.map(({ title }) => `"${title}"`).join(" and ")}`;
  }

  private choosePipeline(): AnyWorkActionHandler {
    return handler({
      action: CHOOSE_PIPELINE_ACTION,
      handle: ({ initiativeId, projectId, pipelineId }, by) =>
        this.initiatives.choosePipeline(initiativeId, projectId, pipelineId, changeRouteOf(by)),
      response: (initiative: Initiative) => initiativeResponse(this.initiatives, initiative),
      words: async (initiative, { projectId }) =>
        pipelineIn(initiative, projectId) === undefined
          ? `The Initiative's Pipeline in ${projectId} is None, on its page: each of its Tasks there publishes on its own.`
          : `In ${projectId} the Initiative follows ${pipelineIn(initiative, projectId)} now${initiative.shortName ? `; its Short name is ${initiative.shortName}` : ""}.`,
    });
  }

  private async initiativeName(id: string): Promise<string> {
    return (await this.initiatives.read(id)).name;
  }

  private changeTaskTitle(): AnyWorkActionHandler {
    return handler({
      action: CHANGE_TASK_TITLE_ACTION,
      handle: async ({ taskId, title }, by) => {
        const before = await this.tasks.read(taskId);
        return { before, task: await this.tasks.changeTitle(taskId, title, by) };
      },
      response: ({ task }: TaskBeforeAndAfter) => this.responses.task(task),
      words: async ({ before, task }) =>
        before.title === task.title
          ? `"${task.title}" is titled so already.`
          : `"${before.title}" is titled "${task.title}" now.`,
    });
  }

  private changeTaskDescription(): AnyWorkActionHandler {
    return handler({
      action: CHANGE_TASK_DESCRIPTION_ACTION,
      handle: ({ taskId, description }, by) =>
        this.tasks.changeDescription(taskId, description, by),
      response: (task: Task) => this.responses.task(task),
      words: async (task) => `"${task.title}" has the Description as given now.`,
    });
  }

  private changeTaskKind(): AnyWorkActionHandler {
    return handler({
      action: CHANGE_TASK_KIND_ACTION,
      handle: ({ taskId, kind }, by) => this.tasks.changeKind(taskId, kind, by),
      response: (task: Task) => this.responses.task(task),
      words: async (task) => `"${task.title}" is a ${TASK_KIND_NAMES[task.kind]} now.`,
    });
  }

  private openBugTaskFromStatement(): AnyWorkActionHandler {
    return handler({
      action: OPEN_BUG_TASK_FROM_STATEMENT_ACTION,
      handle: (place, by) => this.checkYourself.openBugTask(place, by),
      response: (bug: Task) => this.responses.task(bug),
      words: async (bug, { number }) =>
        `Opened the Bug Task "${bug.title}" (Task ${bug.id}) in Backlog from statement ${number}.`,
    });
  }

  private changeTaskPriority(): AnyWorkActionHandler {
    return handler({
      action: CHANGE_TASK_PRIORITY_ACTION,
      handle: ({ taskId, priority }, by) => this.tasks.changePriority(taskId, priority, by),
      response: (task: Task) => this.responses.task(task),
      words: async (task) => `"${task.title}" has ${task.priority} priority now.`,
    });
  }

  /** As the user's Change on "Publishes into" (the Target branch), until the Task starts. */
  private chooseTargetBranch(): AnyWorkActionHandler {
    return handler({
      action: CHOOSE_TARGET_BRANCH_ACTION,
      handle: ({ taskId, branch }) => this.targetBranches.choose(taskId, branch),
      response: (task: Task) => this.responses.task(task),
      words: async (task) =>
        `"${task.title}" publishes into ${task.targetBranch ?? "the branch its Project or Initiative decides"} now.`,
    });
  }

  /** As the user's Save on the Plan (PUT /tasks/:id/plan): Not confirmed once changed. */
  private changeTaskPlan(): AnyWorkActionHandler {
    return handler({
      action: CHANGE_TASK_PLAN_ACTION,
      handle: (writing, by) => this.planning.writePlan(writing.taskId, writing, by),
      response: (task: Task) => this.responses.task(task),
      words: async (task) =>
        `"${task.title}" has the Plan as given now, ${confirmationWords(task.planConfirmed)}, ${stateWords(task)}.`,
    });
  }

  /** As the user's Save on the Definition of Done: Not confirmed once changed. */
  private changeTaskDefinitionOfDone(): AnyWorkActionHandler {
    return handler({
      action: CHANGE_TASK_DEFINITION_OF_DONE_ACTION,
      handle: ({ taskId, definitionOfDone }, by) =>
        this.planning.writeDefinitionOfDone(taskId, definitionOfDone, by),
      response: (task: Task) => this.responses.task(task),
      words: async (task) =>
        `"${task.title}" has the Definition of Done as given now, ${confirmationWords(task.definitionOfDoneConfirmed)}, ${stateWords(task)}.`,
    });
  }

  private writeCommitMessage(): AnyWorkActionHandler {
    return handler({
      action: WRITE_COMMIT_MESSAGE_ACTION,
      handle: ({ taskId, message }) => this.tasks.changeCommitMessage(taskId, message),
      response: (task: Task) => this.responses.task(task),
      words: async (task) =>
        task.commitMessage === ""
          ? "Cleared the commit message: Publish takes the default, the Task's title with a short summary below it."
          : "Wrote the commit message onto the Task.",
    });
  }

  private attachLink(): AnyWorkActionHandler {
    return handler({
      action: ATTACH_LINK_ACTION,
      handle: ({ taskId, url, name }, by) =>
        this.attachments.addLink({ kind: "task", taskId }, { url, name: name ?? "" }, by),
      response: async (attachment: Attachment) => toAttachmentResponse(attachment),
      words: async (attachment) => attachedWords(attachment),
    });
  }

  /** Files space links and Attach a copy on an Initiative or an Idea (spec §2.1.2). */
  private attachFromFilesSpaces(): AnyWorkActionHandler[] {
    const linking = {
      response: async ({ added }: FilesSpaceLinking) => added.map(toAttachmentResponse),
      words: async (linked: FilesSpaceLinking) => filesSpaceLinkingWords(linked),
    };
    const copying = {
      response: async (copies: readonly Attachment[]) => copies.map(toAttachmentResponse),
      words: async (copies: readonly Attachment[]) =>
        copies.map((copy) => attachedCopyWords(copy)).join("\n"),
    };
    return [
      handler({
        action: ATTACH_FILES_SPACE_LINKS_TO_INITIATIVE_ACTION,
        handle: ({ initiativeId, entries }, by) =>
          this.filesSpaceLinks.addLinks({ kind: "initiative", initiativeId }, entries, by),
        ...linking,
      }),
      handler({
        action: ATTACH_FILES_SPACE_COPIES_TO_INITIATIVE_ACTION,
        handle: ({ initiativeId, entries }, by) =>
          this.filesSpaceLinks.addCopies({ kind: "initiative", initiativeId }, entries, by),
        ...copying,
      }),
      handler({
        action: ATTACH_FILES_SPACE_LINKS_TO_IDEA_ACTION,
        handle: ({ ideaId, entries }, by) =>
          this.filesSpaceLinks.addLinks({ kind: "idea", ideaId }, entries, by),
        ...linking,
      }),
      handler({
        action: ATTACH_FILES_SPACE_COPIES_TO_IDEA_ACTION,
        handle: ({ ideaId, entries }, by) =>
          this.filesSpaceLinks.addCopies({ kind: "idea", ideaId }, entries, by),
        ...copying,
      }),
    ];
  }

  /** The Task's Drop refuses a person's once it has started, in its own words (`dropTask`). */
  private dropTask(): AnyWorkActionHandler {
    return handler({
      action: DROP_TASK_ACTION,
      handle: ({ taskId, reason }, by) => this.tasks.drop(taskId, by, reason),
      response: (task: Task) => this.responses.task(task),
      words: async (task) => `"${task.title}" is Dropped now.`,
    });
  }

  private archiveTask(): AnyWorkActionHandler {
    return handler({
      action: ARCHIVE_TASK_ACTION,
      handle: ({ taskId }, by) => this.tasks.archive(taskId, by),
      response: (task: Task) => this.responses.task(task),
      words: async (task) =>
        `"${task.title}" is in the Archive now, off the board, ${stateWords(task)}.`,
    });
  }

  private startTaskOver(): AnyWorkActionHandler {
    return handler({
      action: START_TASK_OVER_ACTION,
      handle: ({ taskId, to, resetBranch }, by) =>
        this.waysBack.startOver(taskId, to, resetBranch, by),
      response: (task: Task) => this.responses.task(task),
      words: async (task) => `"${task.title}" is started over, ${stateWords(task)}.`,
    });
  }

  private reopenTask(): AnyWorkActionHandler {
    return handler({
      action: REOPEN_TASK_ACTION,
      handle: ({ taskId, to, resetBranch }, by) =>
        this.waysBack.reopen(taskId, to, resetBranch, by),
      response: (task: Task) => this.responses.task(task),
      words: async (task) => `"${task.title}" is reopened, ${stateWords(task)}.`,
    });
  }

  private restoreTask(): AnyWorkActionHandler {
    return handler({
      action: RESTORE_TASK_ACTION,
      handle: ({ taskId }, by) => this.tasks.restore(taskId, by),
      response: (task: Task) => this.responses.task(task),
      words: async (task) => `"${task.title}" is back on the board now, ${stateWords(task)}.`,
    });
  }

  private editIdea(): AnyWorkActionHandler {
    return handler({
      action: EDIT_IDEA_ACTION,
      handle: ({ ideaId, title, notes, projectId }, by) =>
        this.ideas.edit(ideaId, { title, notes, projectId: projectId ?? undefined }, by),
      response: async (idea: Idea) => toIdeaResponse(idea),
      words: async (idea) => `The Idea "${idea.title}" reads as given now.`,
    });
  }

  private dropIdea(): AnyWorkActionHandler {
    return handler({
      action: DROP_IDEA_ACTION,
      handle: ({ ideaId }, by) => this.ideas.drop(ideaId, by),
      response: async (idea: Idea) => toIdeaResponse(idea),
      words: async (idea) => `The Idea "${idea.title}" is Dropped now.`,
    });
  }

  private restoreIdea(): AnyWorkActionHandler {
    return handler({
      action: RESTORE_IDEA_ACTION,
      handle: ({ ideaId }) => this.ideas.restore(ideaId),
      response: async (idea: Idea) => toIdeaResponse(idea),
      words: async (idea) => `The Idea "${idea.title}" is new again.`,
    });
  }

  /** The user's outcome, written straight: refused once the Initiative is no longer shaping. */
  private writeInitiativeOutcome(): AnyWorkActionHandler {
    return handler({
      action: WRITE_INITIATIVE_OUTCOME_ACTION,
      handle: ({ initiativeId, outcome }, by) =>
        this.initiatives.writeOutcome(initiativeId, outcome, changeRouteOf(by), by),
      response: (initiative: Initiative) => initiativeResponse(this.initiatives, initiative),
      words: async (initiative) =>
        `The Initiative "${initiative.name}" has the outcome as given now.`,
    });
  }

  /** The Initiative's Drop refuses a person's once one of its Tasks has started (`dropInitiative`). */
  private dropInitiative(): AnyWorkActionHandler {
    return handler({
      action: DROP_INITIATIVE_ACTION,
      handle: ({ initiativeId }, by) => this.initiatives.drop(initiativeId, by),
      response: (initiative: Initiative) => initiativeResponse(this.initiatives, initiative),
      words: async (initiative) => `The Initiative "${initiative.name}" is Dropped now.`,
    });
  }

  private archiveInitiative(): AnyWorkActionHandler {
    return handler({
      action: ARCHIVE_INITIATIVE_ACTION,
      handle: ({ initiativeId }, by) => this.initiatives.archive(initiativeId, by),
      response: (initiative: Initiative) => initiativeResponse(this.initiatives, initiative),
      words: async (initiative) =>
        `The Initiative "${initiative.name}" is in the Archive now, off the board, ${initiative.state}.`,
    });
  }

  private restoreInitiative(): AnyWorkActionHandler {
    return handler({
      action: RESTORE_INITIATIVE_ACTION,
      handle: ({ initiativeId }, by) => this.initiatives.restore(initiativeId, by),
      response: (initiative: Initiative) => initiativeResponse(this.initiatives, initiative),
      words: async (initiative) =>
        `The Initiative "${initiative.name}" is back on the board now, ${initiative.state}.`,
    });
  }

  /** A Task shaped from an Idea is in no Initiative. */
  private shapeIdeaIntoTask(): AnyWorkActionHandler {
    return handler({
      action: SHAPE_IDEA_INTO_TASK_ACTION,
      handle: ({ ideaId, projectId, kind, description }, by) =>
        this.ideas.shape(ideaId, projectId, by, {
          ...(kind !== undefined && { kind }),
          ...(description !== undefined && { description }),
        }),
      response: (task: Task) => this.responses.task(task),
      words: async (task) => `The Idea is Shaped: "${task.title}" is in Backlog now.`,
    });
  }

  private shapeIdeaIntoInitiative(): AnyWorkActionHandler {
    return handler({
      action: SHAPE_IDEA_INTO_INITIATIVE_ACTION,
      handle: ({ ideaId }, by) => this.initiatives.shape(ideaId, by),
      response: (initiative: Initiative) => initiativeResponse(this.initiatives, initiative),
      words: async (initiative) =>
        `The Idea is Shaped: the Initiative "${initiative.name}" is being shaped, with no Tasks yet.`,
    });
  }

  /** Opens the Planner's planning Thread on the new Task, as the user's Plan as a Task does. */
  private planIdeaAsTask(): AnyWorkActionHandler {
    return handler({
      action: PLAN_IDEA_AS_TASK_ACTION,
      handle: ({ ideaId, projectId }, by) => this.planning.shapeAndPlan(ideaId, projectId, by),
      response: (task: Task) => this.responses.task(task),
      words: async (task) =>
        `The Idea is Shaped: "${task.title}" is in Planning, its planning Thread open.`,
    });
  }

  private confirmInitiative(): AnyWorkActionHandler {
    return handler({
      action: CONFIRM_INITIATIVE_ACTION,
      handle: ({ initiativeId }, by) => this.initiatives.confirm(initiativeId, by),
      response: (initiative: Initiative) => initiativeResponse(this.initiatives, initiative),
      words: async (initiative) => {
        const { branches } = await initiativeResponse(this.initiatives, initiative);
        const made = branches.length
          ? ` Its branches: ${branches.map(({ projectId, branch }) => `${branch} (${projectId})`).join(", ")}.`
          : "";
        return `The Initiative "${initiative.name}" is confirmed, ${initiative.state}.${made}`;
      },
    });
  }

  private initiativeBackToShaping(): AnyWorkActionHandler {
    return handler({
      action: INITIATIVE_BACK_TO_SHAPING_ACTION,
      handle: ({ initiativeId }, by) => this.initiatives.backToShaping(initiativeId, by),
      response: (initiative: Initiative) => initiativeResponse(this.initiatives, initiative),
      words: async (initiative) => `The Initiative "${initiative.name}" is back to Shaping.`,
    });
  }

  private startReadyTasks(): AnyWorkActionHandler {
    return handler({
      action: START_READY_TASKS_ACTION,
      handle: ({ initiativeId }, by) => this.readyTasks.startReadyTasks(initiativeId, by),
      response: async (result: ReadyTasksStarted) => readyTasksStartedResponse(result),
      words: async ({ started, queued, refused }: ReadyTasksStarted) => {
        return [
          started.length ? `Started: ${titled(started)}.` : "Nothing started.",
          ...queued.map(
            ({ task, place, reasons }) =>
              `"${task.title}" is in the queue, in place ${place}: ${withTimeMarksWordedInUtc(reasons.join(" "))}`,
          ),
          ...refused.map(
            ({ task, reasons }) =>
              `"${task.title}" was refused: ${withTimeMarksWordedInUtc(reasons.join(" "))}`,
          ),
        ].join(" ");
      },
    });
  }

  private pauseInitiative(): AnyWorkActionHandler {
    return handler({
      action: PAUSE_INITIATIVE_ACTION,
      handle: ({ initiativeId }, by) => this.pausing.pause(initiativeId, by),
      response: (outcome: InitiativePauseOutcome) =>
        initiativePauseResponse(this.initiatives, outcome),
      words: async ({ initiative, taskIds }: InitiativePauseOutcome) =>
        `The Initiative "${initiative.name}" is paused, with ${taskIds.length} of its Tasks paused.`,
    });
  }

  private resumeInitiative(): AnyWorkActionHandler {
    return handler({
      action: RESUME_INITIATIVE_ACTION,
      handle: ({ initiativeId }, by) => this.pausing.resume(initiativeId, by),
      response: (outcome: InitiativePauseOutcome) =>
        initiativePauseResponse(this.initiatives, outcome),
      words: async ({ initiative, taskIds }: InitiativePauseOutcome) =>
        `The Initiative "${initiative.name}" goes on, with ${taskIds.length} of its Tasks resumed.`,
    });
  }

  /** Takes no Author: the alarm keeps no History of who sounded it. */
  private soundFireAlarm(): AnyWorkActionHandler {
    return handler({
      action: SOUND_FIRE_ALARM_ACTION,
      handle: ({ way }) => this.fireAlarm.sound(way),
      response: async (alarm: FireAlarm) => toFireAlarmResponse(alarm),
      words: async (alarm: FireAlarm, { way }) =>
        alarm.on
          ? `The fire alarm is on, sounded ${FIRE_ALARM_WAY_WORDS[alarm.way]} since ${alarm.since.toISOString()}.`
          : `The fire alarm sounded ${FIRE_ALARM_WAY_WORDS[way]} is off already.`,
    });
  }

  private setInitiativeAutoMode(): AnyWorkActionHandler {
    return handler({
      action: SET_INITIATIVE_AUTO_MODE_ACTION,
      handle: ({ initiativeId, autoMode }, by) =>
        this.initiatives.setAutoMode(initiativeId, autoMode, by),
      response: (initiative: Initiative) => initiativeResponse(this.initiatives, initiative),
      words: async (initiative) =>
        `Auto mode is ${initiative.autoMode ? "on" : "off"} for the Initiative "${initiative.name}" now.`,
    });
  }

  /** Takes no Author and keeps no History: nothing to record. */
  private setInitiativeEngine(): AnyWorkActionHandler {
    return handler({
      action: SET_INITIATIVE_ENGINE_ACTION,
      handle: ({ initiativeId, engineId }) => this.initiatives.setEngine(initiativeId, engineId),
      response: (initiative: Initiative) => initiativeResponse(this.initiatives, initiative),
      words: async (initiative) =>
        `The Initiative "${initiative.name}" has the engine as given now.`,
    });
  }

  /** Takes no Author and keeps no History: nothing to record. */
  private writeInitiativeShortName(): AnyWorkActionHandler {
    return handler({
      action: WRITE_INITIATIVE_SHORT_NAME_ACTION,
      handle: ({ initiativeId, shortName }) =>
        this.initiatives.writeShortName(initiativeId, shortName),
      response: (initiative: Initiative) => initiativeResponse(this.initiatives, initiative),
      words: async (initiative) =>
        `The Initiative "${initiative.name}" has the Short name as given now.`,
    });
  }
}

const FIRE_ALARM_WAY_WORDS: Readonly<Record<FireAlarmWay, string>> = {
  asap: "ASAP",
  "after-stages": "after the current Stages",
  "after-tasks": "after the current Tasks",
};

/**
 * The tool with the handler's own refusal and approval lines on its authority, each reading the
 * call's input as the action parses it.
 */
function withOwnRefusals(each: AnyWorkActionHandler, tool: OfficeTool): OfficeTool {
  const { check, approvalLines } = each;
  if (!tool.authority || (!check && !approvalLines)) return tool;
  return {
    ...tool,
    authority: {
      ...tool.authority,
      ...(check && { check: (input: unknown) => check(each.action.input.parse(input)) }),
      ...(approvalLines && {
        approvalLines: (input: unknown) => approvalLines(each.action.input.parse(input)),
      }),
    },
  };
}

/** A Roadmap as every Roadmap action answers the web: its items in order. */
async function roadmapResponse(read: RoadmapRead): Promise<ReturnType<typeof toRoadmapResponse>> {
  return toRoadmapResponse(read);
}

/** The Authority group that rules a wait of an Idea, as the Idea actions declare it. */
const IDEAS_GROUP = "ideas";

/** An Idea or an Initiative named in the Agent's words, with its state. */
function recordWords({ kind, name, state }: WaitRecord): string {
  return `The ${kind === "idea" ? "Idea" : "Initiative"} "${name}" (${state})`;
}

/** A Task Start left started or queued, with its place in the queue when it is. */
interface StartedOrQueued {
  readonly task: Task;
  readonly queued: QueuedTaskResponse | null;
}

/** The Conflict resolution Task, and why Start refused it, if it did. */
interface ResolvedConflicts extends StartedOrQueued {
  readonly startRefusal: readonly string[] | null;
}

/** The Publish a branch Task, and why Start refused it, if it did. */
interface PublishedBranch extends StartedOrQueued {
  readonly startRefusal: readonly string[] | null;
}

/** A Task as it was before an action and as the action left it. */
interface TaskBeforeAndAfter {
  readonly before: Task;
  readonly task: Task;
}

/** A move in the queue in the Agent's words, naming every Task tied to those moved. */
function movedInQueueWords(
  { changed, movedAlong, stayedWith }: MovedInQueue,
  done: string,
): string {
  return [
    changed ? done : "The queue's order didn't change.",
    ...movedAlong.map(({ title, as }) =>
      as === "blocker"
        ? `Its blocker "${title}" moved along.`
        : `"${title}", which waits for it, moved along.`,
    ),
    ...stayedWith.map(({ title, as }) =>
      as === "blocker"
        ? `It stays below its blocker "${title}".`
        : `It stays above "${title}", which waits for it.`,
    ),
  ].join(" ");
}

function titled(tasks: readonly Task[]): string {
  return tasks.map(({ title }) => `"${title}"`).join(", ");
}

function stateWords(task: Task): string {
  return `in ${TASK_STATE_NAMES[task.state]}`;
}
