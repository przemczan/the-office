import { Injectable } from "@nestjs/common";
import { PromptTemplates } from "../../prompt-templates/index.js";
import type { DomainEvent } from "../../../platform/events/domain-event.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import { KeyedLocks } from "../../../platform/locks/keyed-locks.js";
import type { Author } from "../domain/author.js";
import { changeTaskAutoMode, taskAutoMode } from "../domain/auto-mode.js";
import { taskPipelineProblems } from "../domain/pipeline-commands.js";
import { pipelineChoiceIn } from "./pipeline-choice.js";
import { NOBODY_PLANS, PLANS } from "../domain/duties.js";
import { makeAPlanOpening, PLANNING_THREAD_TITLE } from "../domain/planning.js";
import { MAKE_A_PLAN_OPENING } from "../domain/work-prompt-templates.js";
import {
  acceptInAutoMode,
  confirmDefinitionOfDone,
  confirmPipeline,
  confirmPlan,
  markingPlannedProblems,
  markPlanned,
  proposePipeline,
  writeDefinitionOfDone,
  writePlan,
} from "../domain/planning-changes.js";
import type { PlanWriting } from "../domain/written-parts.js";
import { PUBLISHING_TASK_NEVER_PLANNED } from "../domain/publishing-task.js";
import { isPublishingTask, type ProposedPipeline, type Task } from "../domain/task.js";
import {
  markTaskReady,
  moveBackToBacklog,
  startPlanningTask,
  undoPlanningMove,
  type MarkReadyChoice,
  type TaskChange,
} from "../domain/task-changes.js";
import { rewriteInInitiative, startPlanningInInitiative } from "../domain/initiative-planning.js";
import {
  TaskMarkedPlanned,
  type TaskStateChanged,
  type TaskDefinitionOfDoneProposed,
  type TaskDefinitionOfDoneSaved,
  type TaskPipelineProposed,
  type TaskPlanProposed,
  type TaskPlanSaved,
} from "../domain/task-events.js";
import { TaskNotFound } from "../domain/task-not-found.js";
import { MOVED_AS_IT_OPENED } from "../domain/task-move.js";
import { TaskRefused } from "../domain/task-refused.js";
import {
  readinessLines,
  readinessLinesOf,
  stateChangeProblems,
  STATES_MARKED_READY_FROM,
  type ReadinessLine,
} from "../domain/task-states.js";
import { InitiativeRepository } from "../ports/initiative-repository.js";
import { KnownPeople } from "../ports/known-people.js";
import type { SessionInitiativeThread } from "../ports/session-initiatives.js";
import { KnownPipelines } from "../ports/known-pipelines.js";
import { KnownProjects } from "../ports/known-projects.js";
import { ProjectWorktrees } from "../ports/project-worktrees.js";
import { TaskRepository, type TaskUpdate } from "../ports/task-repository.js";
import { TaskDecisions } from "../ports/task-decisions.js";
import { TaskThreads } from "../ports/task-threads.js";
import { WorkSettings } from "../ports/work-settings.js";
import { AutoModes } from "./auto-modes.js";
import { IdeaService } from "./idea-service.js";
import { pipelineChoiceProblems, TaskEngineChecks } from "./task-engine-checks.js";
import { TaskLocks } from "./task-locks.js";

/**
 * Planning a Task as a conversation with whoever holds Plans (spec §2.1): its own worktree on the
 * freshly fetched base branch, and a planning Thread. Plan with… only opens the Thread for the
 * user's first message, the Task staying in Backlog until the Planner moves it to Planning
 * (start_planning) when the user asks; Make a plan moves it at once and has the Planner start from
 * the record. The Planner proposes the Plan, the Definition of Done and a Pipeline; the user
 * confirms them and marks the Task Ready. Planning is optional: the user may save and confirm both
 * parts in Backlog and mark the Task Ready from there, and Back to Backlog leaves Planning or Ready.
 */

/**
 * The planning Thread the Planner writes a part from. Writing from one adds that Thread's own
 * rules to the write's: Planning or Ready only, no longer marked planned, and `rewriteFrom`, an
 * Initiative's planning Thread, rewrites an already planned Task from there.
 */
export interface PlanningThread {
  readonly rewriteFrom?: SessionInitiativeThread;
}

/** A part the user saved, or the Planner wrote; either may take a Ready Task out of Ready. */
type Saved = TaskPlanSaved | TaskDefinitionOfDoneSaved;
type Proposed = TaskPlanProposed | TaskDefinitionOfDoneProposed | TaskPipelineProposed;

/**
 * What marking a Task planned did: nothing, as the user confirms; nothing yet, as a Decision on it
 * is open; or, in auto mode, accepted it as Ready.
 */
export type MarkedPlanned =
  | { readonly outcome: "for-the-user" }
  | { readonly outcome: "waiting-for-a-decision"; readonly openDecisions: number }
  | { readonly outcome: "ready"; readonly task: Task };

@Injectable()
export class PlanningService {
  /** Each Task's planning Thread being opened, so two Plan with… open one Thread. */
  private readonly threadOpenings = new KeyedLocks();

  constructor(
    private readonly tasks: TaskRepository,
    private readonly initiatives: InitiativeRepository,
    private readonly ideas: IdeaService,
    private readonly people: KnownPeople,
    private readonly pipelines: KnownPipelines,
    private readonly projects: KnownProjects,
    private readonly worktrees: ProjectWorktrees,
    private readonly threads: TaskThreads,
    private readonly decisions: TaskDecisions,
    private readonly settings: WorkSettings,
    private readonly events: EventBus,
    private readonly promptTemplates: PromptTemplates,
    private readonly engineChecks: TaskEngineChecks,
    private readonly autoModes: AutoModes,
    private readonly taskLocks: TaskLocks,
  ) {}

  /**
   * Plan with…: the Planner's planning Thread opens on the Task, waiting for the user's first
   * message, with no worktree made; the Task stays where it is, a Backlog one in Backlog until the
   * Planner moves it to Planning (`startPlanningInThread`). Nothing changes once the Thread is open,
   * nor for a Task in Planning. Refused for a Publishing Task, from any state but Backlog and
   * Planning, and while nobody holds Plans.
   */
  async plan(taskId: string): Promise<Task> {
    // Holding the Task's lock, so a git-state operation on its worktree ends first.
    await this.taskLocks.run(taskId, async () => {
      const task = await this.planningCandidate(taskId);
      if (task.state === "planning") return;
      const planner = await this.planner();
      await this.threadOpenings.run(taskId, async () => {
        if ((await this.threads.personsThreadIdOn(taskId, planner)) !== undefined) return;
        await this.threads
          .openOnTask({ taskId, roleKey: planner, title: PLANNING_THREAD_TITLE })
          .catch((error: unknown) => {
            throw new TaskRefused([`The planning Thread couldn't be opened: ${reasonOf(error)}`]);
          });
      });
    });
    return this.read(taskId);
  }

  /**
   * Make a plan: Backlog → Planning, and the Planner starts at once from the title and
   * Description, in the planning Thread already open (Plan with…, or kept by Back to Backlog) or a
   * new one, in the Auto mode the user chose, which becomes the Task's own switch (`chooseAutoMode`)
   * and the remembered default. A Task in Planning already stays as it is.
   */
  async makeAPlan(taskId: string, autoMode: boolean, by: Author): Promise<Task> {
    // Judged and moved holding the Task's lock, so a git-state operation on its worktree ends
    // first; the events go out, and the Planner starts, once it is let go.
    const judged = await this.taskLocks.run(taskId, async () => {
      const task = await this.planningCandidate(taskId);
      if (task.state === "planning") return { task, planning: undefined };
      const planner = await this.planner();
      return { task, planner, planning: await this.moveToPlanning(task, by, autoMode) };
    });
    const { task, planner, planning } = judged;
    if (planning === undefined || planner === undefined) return task;
    if (planning.autoModeEvent) await this.events.publish(planning.autoModeEvent);
    await this.settings.changeAutoMode(autoMode);
    return this.startPlannerOnceMoved(task, planner, planning);
  }

  /**
   * Make a plan as The Office does it by itself, for a failed CI run's Task (spec §2.1.1): in the
   * Auto mode the Task has, the remembered default neither read nor changed. A Task in Planning
   * whose Planner a restart kept from starting has them start now.
   */
  async planInItsAutoMode(taskId: string, by: Author): Promise<Task> {
    const { task, planner, planning } = await this.taskLocks.run(taskId, async () => {
      const candidate = await this.planningCandidate(taskId);
      const holder = await this.planner();
      return {
        task: candidate,
        planner: holder,
        planning:
          candidate.state === "planning" ? undefined : await this.moveToPlanning(candidate, by),
      };
    });
    if (planning) return this.startPlannerOnceMoved(task, planner, planning);
    if ((await this.threads.personsThreadIdOn(taskId, planner)) === undefined) {
      await this.startPlanner(task, planner, (await this.autoModes.ofTask(taskId)).on);
    }
    return task;
  }

  /** Tells of the move to Planning and starts the Planner; nothing when another call moved it first. */
  private async startPlannerOnceMoved(
    task: Task,
    planner: string,
    moved: TaskUpdate<TaskStateChanged> & { readonly inAutoMode: boolean },
  ): Promise<Task> {
    if (!moved.event) return moved.task;
    await this.events.publish(moved.event);
    await this.startPlanner(task, planner, moved.inAutoMode);
    return moved.task;
  }

  /**
   * start_planning in the Task's own planning Thread: Backlog → Planning, moved `by` the Planner
   * when the user asks them to plan, in the Task's Auto mode, the worktree made first. A Task in
   * Planning stays as it is; refused with the reason from any other state.
   */
  async startPlanningInThread(taskId: string, by: Author): Promise<Task> {
    const { task: planning, event } = await this.taskLocks.run(taskId, async () => {
      const task = await this.planningCandidate(taskId);
      if (task.state === "planning") return { task, event: undefined };
      return this.moveToPlanning(task, by);
    });
    // No Auto mode is chosen here, so the move is its one event.
    if (event) await this.events.publish(event);
    return planning;
  }

  /**
   * Back to Backlog: Planning or Ready → Backlog `by` the user or a person, keeping the Plan, the
   * Definition of Done, the Pipeline proposal and the Thread, both parts Not confirmed
   * (`moveBackToBacklog`). The worktree stays, and a queued Task leaves the queue (`QueueService`).
   */
  async backToBacklog(taskId: string, by: Author): Promise<Task> {
    return this.update(taskId, (task) => moveBackToBacklog(task, by));
  }

  /**
   * Makes the Task's Auto mode `autoMode` by its own switch, left as it is when the Task is in that
   * Auto mode already: in an Initiative, following it when it has that value and set otherwise; in
   * no Initiative, set. Kept in History, by `by`.
   */
  private async chooseAutoMode(
    task: Task,
    autoMode: boolean,
    by: Author,
  ): Promise<DomainEvent | undefined> {
    const initiative =
      task.initiativeId === undefined ? undefined : await this.initiatives.find(task.initiativeId);
    if (taskAutoMode(task, initiative).on === autoMode) return undefined;
    const own = initiative?.autoMode === autoMode ? null : autoMode;
    const { event } = await this.tasks.update(task.id, (latest) =>
      changeTaskAutoMode(latest, own, by),
    );
    return event;
  }

  /** The remembered default: the Auto mode of the user's last Make a plan or Plan the Initiative, Off until first made; it presets Make a plan's switch and decides nothing else. */
  async autoMode(): Promise<boolean> {
    return this.settings.autoMode();
  }

  /**
   * The Planner says the Task is planned (mark_planned), refused with the reasons outside Planning
   * or before the Plan and the Definition of Done are written. While a Decision on it is open it
   * isn't marked planned, so the Tasks waiting for it aren't planned either: the Planner marks it
   * planned again once the answer comes. While the Task is not in Auto mode it is marked planned and
   * the user confirms; while it is, The Office accepts it and marks it Ready (`acceptInAutoMode`).
   * A Task marked planned before Auto mode reached it is accepted as it does (`AutoAcceptance`).
   */
  async markPlanned(taskId: string): Promise<MarkedPlanned> {
    const task = await this.tasks.find(taskId);
    if (!task) throw new TaskNotFound(taskId);
    refuseWith(markingPlannedProblems(task));
    // One put to a person in Auto mode holds it too: its answer may change the Plan.
    const openDecisions = await this.decisions.awaitingTheUsersAnswerOn(taskId);
    if (openDecisions > 0) return { outcome: "waiting-for-a-decision", openDecisions };
    if (!(await this.autoModes.ofTask(taskId)).on) {
      await this.update(taskId, markPlanned);
      return { outcome: "for-the-user" };
    }
    return { outcome: "ready", task: await this.acceptInAutoMode(task) };
  }

  /**
   * Auto mode accepts the Task, in Planning with no Decision open on it, as `mark_planned` in Auto
   * mode does: it marks it planned, confirms the parts not confirmed yet and the proposed Pipeline,
   * and marks it Ready, made by auto mode. Refused with the reasons when its proposed Pipeline is
   * one it can't follow, or when it is no longer in Planning or in Auto mode as it is saved.
   */
  async acceptInAutoMode(task: Task): Promise<Task> {
    if (task.proposedPipeline) {
      await this.refusePipelineFor(task, task.proposedPipeline.pipelineId);
    }
    const { on: inAutoMode } = await this.autoModes.ofTask(task.id);
    const { task: ready, event } = await this.tasks.update(task.id, (latest) =>
      acceptInAutoMode(latest, 0, inAutoMode),
    );
    if (event) {
      if (!task.markedPlanned) await this.events.publish(new TaskMarkedPlanned(task.id));
      for (const confirmation of event.confirmations) await this.events.publish(confirmation);
      await this.events.publish(event.stateChanged);
    }
    return ready;
  }

  /**
   * start_planning in an Initiative's planning Thread: Backlog → Planning for one of its Tasks, in
   * its Auto mode, the Task then planned in that Thread, moved `by` its person. No
   * worktree is made, as the Thread reads each Project's checkout, at its base branch or at the
   * Initiative's branch once it has one: Start makes it, as for a Task marked Ready from Backlog.
   * Refused with the reasons of `startPlanningInInitiative`.
   */
  async startPlanningInInitiative(
    thread: SessionInitiativeThread,
    taskId: string,
    by: Author,
  ): Promise<Task> {
    const { task, event } = await this.taskLocks.run(taskId, () =>
      this.initiatives.changeTask(thread.initiativeId, taskId, (initiative, latest, tasks) =>
        startPlanningInInitiative(initiative, latest, tasks, thread.threadId, by),
      ),
    );
    if (event) await this.events.publish(event);
    return task;
  }

  /**
   * The Task, when Plan with…, Make a plan or start_planning may plan it: refused for a Publishing
   * Task and from any state but Backlog and Planning.
   */
  private async planningCandidate(taskId: string): Promise<Task> {
    const task = await this.read(taskId);
    if (isPublishingTask(task)) throw new TaskRefused([PUBLISHING_TASK_NEVER_PLANNED]);
    refuseWith(stateChangeProblems(task, "planning"));
    return task;
  }

  /**
   * Backlog → Planning in the Task's own planning Thread, stamped with its Auto mode, made
   * `chosenAutoMode` first when given: its branch and worktree first, so a Task whose worktree
   * couldn't be made stays in Backlog. No event when another call moved it first. Run holding the
   * Task's lock, its events left for the caller to publish once it lets go, the Auto mode's first.
   */
  private async moveToPlanning(
    task: Task,
    by: Author,
    chosenAutoMode?: boolean,
  ): Promise<
    TaskUpdate<TaskStateChanged> & {
      readonly inAutoMode: boolean;
      readonly autoModeEvent?: DomainEvent;
    }
  > {
    await this.worktrees.open(task.projectId, task.id).catch((error: unknown) => {
      throw new TaskRefused([`The Task's worktree couldn't be made: ${reasonOf(error)}`]);
    });
    const autoModeEvent =
      chosenAutoMode === undefined
        ? undefined
        : await this.chooseAutoMode(task, chosenAutoMode, by);
    const { on: inAutoMode } = await this.autoModes.ofTask(task.id);
    const moved = await this.tasks.update(task.id, (latest) => {
      // A Move landed as the worktree was made: it is in the old Project, not the Task's.
      if (latest.projectId !== task.projectId) throw new TaskRefused([MOVED_AS_IT_OPENED]);
      return startPlanningTask(latest, inAutoMode, { kind: "own", by });
    });
    return { ...moved, inAutoMode, ...(autoModeEvent && { autoModeEvent }) };
  }

  /**
   * Has `planner`, who holds Plans, start on Make a plan's opening in the Task's planning Thread:
   * the one open already, or a new one. When they can't, the move to Planning is undone and refused
   * with the reason, so a Task never sits in Planning with nobody planning it.
   */
  private async startPlanner(task: Task, planner: string, autoMode: boolean): Promise<void> {
    const prompts = await this.promptTemplates.textsOf([MAKE_A_PLAN_OPENING]);
    const opening = makeAPlanOpening(prompts, autoMode);
    try {
      await this.threadOpenings.run(task.id, async () => {
        const open = await this.threads.personsThreadIdOn(task.id, planner);
        if (open !== undefined) return this.threads.askAgain(open, opening);
        return this.threads.startOnTask({
          taskId: task.id,
          roleKey: planner,
          title: PLANNING_THREAD_TITLE,
          opening,
        });
      });
    } catch (error) {
      const { event } = await this.tasks.update(task.id, (latest) =>
        undoPlanningMove(latest, task.hasPlanningThread),
      );
      if (event) await this.events.publish(event);
      throw new TaskRefused([`The Planner couldn't start: ${reasonOf(error)}`]);
    }
  }

  /** Shapes the Idea into a Task in the Project and plans it at once. */
  async shapeAndPlan(ideaId: string, projectId: string, shapedBy: Author): Promise<Task> {
    await this.planner();
    const task = await this.ideas.shape(ideaId, projectId, shapedBy);
    return this.plan(task.id);
  }

  /**
   * A write of the Plan, by the user's save or the Planner's tool, with the same refusals: unconfirmed
   * once changed, and a Ready Task goes back to Planning, or to Backlog when it has no planning
   * Thread. `from`, the planning Thread the Planner writes from, adds only that Thread's own rules
   * (`writePart`, `rewriteInInitiative`).
   */
  async writePlan(
    taskId: string,
    writing: PlanWriting,
    by: Author,
    from?: PlanningThread,
  ): Promise<Task> {
    return this.write(taskId, by, from, (task) => writePlan(task, writing, by, from !== undefined));
  }

  /** The Plan, confirmed as it reads. */
  async confirmPlan(taskId: string): Promise<Task> {
    return this.update(taskId, confirmPlan);
  }

  /** A write of the Definition of Done, under the Plan's rules (`writePlan`). */
  async writeDefinitionOfDone(
    taskId: string,
    statements: readonly string[],
    by: Author,
    from?: PlanningThread,
  ): Promise<Task> {
    return this.write(taskId, by, from, (task) =>
      writeDefinitionOfDone(task, statements, by, from !== undefined),
    );
  }

  /** The Definition of Done, confirmed as it reads. */
  async confirmDefinitionOfDone(taskId: string): Promise<Task> {
    return this.update(taskId, confirmDefinitionOfDone);
  }

  /** The Planner's Pipeline proposal, from a planning Thread; refused as the user's choice is. */
  async proposePipeline(
    taskId: string,
    proposal: ProposedPipeline,
    by: Author,
    from: PlanningThread = {},
  ): Promise<Task> {
    await this.refusePipelineFor(await this.read(taskId), proposal.pipelineId);
    return this.write(taskId, by, from, (task) => proposePipeline(task, proposal, by));
  }

  /**
   * The user's Pipeline for the Task: the proposed one, or another from the library. The Task names
   * it by id only; Pipelines keeps a Task's own Stages, made when it starts or is edited for
   * itself.
   */
  async confirmPipeline(taskId: string, pipelineId: string): Promise<Task> {
    const task = await this.read(taskId);
    // Keeping the Pipeline it follows declines a proposal of another, even when it has since become
    // Broken: Start refuses it until it is fixed, but the user must still be able to answer.
    const keeps =
      pipelineId === task.pipelineId && task.proposedPipeline?.pipelineId !== pipelineId;
    if (!keeps) await this.refusePipelineFor(task, pipelineId);
    return this.update(taskId, (latest) => confirmPipeline(latest, pipelineId));
  }

  /**
   * Mark Ready, from Backlog or Planning: refused with the reasons until the Plan and Definition of
   * Done are confirmed, the Pipeline proposal is answered and no Decision on the Task is open. With
   * `confirmPlanAndDefinitionOfDone`, the user confirms the Plan and the Definition of Done as they
   * stand, even empty, in the same save (spec §2.1); the Pipeline and the Decisions still hold.
   */
  async markReady(
    taskId: string,
    by: Author,
    { confirmPlanAndDefinitionOfDone = false }: Partial<MarkReadyChoice> = {},
  ): Promise<Task> {
    const openDecisions = await this.decisions.openOn(taskId);
    const { task, event } = await this.tasks.update(taskId, (latest) =>
      markTaskReady(latest, openDecisions, by, { confirmPlanAndDefinitionOfDone }),
    );
    if (event) {
      for (const confirmation of event.confirmations) await this.events.publish(confirmation);
      await this.events.publish(event.stateChanged);
    }
    return task;
  }

  /** The conditions of Mark Ready and which are met, for the checklist beside the button. */
  async readiness(taskId: string): Promise<ReadinessLine[]> {
    const task = await this.tasks.find(taskId);
    if (!task) throw new TaskNotFound(taskId);
    return readinessLines(task, await this.decisions.openOn(taskId));
  }

  /**
   * `readiness` of every Task on the board Mark Ready is offered on, by the Task's id, in the same
   * number of reads however many they are.
   */
  async readinessOnTheBoard(): Promise<ReadonlyMap<string, readonly ReadinessLine[]>> {
    const parts = await this.tasks.readinessPartsIn(STATES_MARKED_READY_FROM);
    const openDecisions = await this.decisions.openOnEach([...parts.keys()]);
    return new Map(
      [...parts].map(([id, ofTask]) => [id, readinessLinesOf(ofTask, openDecisions.get(id) ?? 0)]),
    );
  }

  private async update<Event extends DomainEvent>(
    taskId: string,
    change: (task: Task) => TaskChange<Event> | undefined,
  ): Promise<Task> {
    const { task, event } = await this.tasks.update(taskId, change);
    if (event) await this.events.publish(event);
    return task;
  }

  /**
   * A write of a part: onto the Task as `save` does, or, from an Initiative's planning Thread,
   * rewriting an already planned one in the same save, then publishing the part's event and the
   * moves it made, so the queue lets go of a Task that left Ready.
   */
  private async write<Event extends Saved | Proposed>(
    taskId: string,
    by: Author,
    from: PlanningThread | undefined,
    change: (task: Task) => TaskChange<Event> | undefined,
  ): Promise<Task> {
    const rewriteFrom = from?.rewriteFrom;
    if (!rewriteFrom) return this.save(taskId, change);
    const { task, event } = await this.initiatives.changeTask(
      rewriteFrom.initiativeId,
      taskId,
      (initiative, latest) =>
        rewriteInInitiative(initiative, latest, rewriteFrom.threadId, by, change),
    );
    if (event) {
      await this.events.publish(event.written);
      for (const move of event.moves) await this.events.publish(move);
    }
    return task;
  }

  /** As `update`, then the move out of Ready a changed part made on a Ready Task. */
  private async save<Event extends Saved | Proposed>(
    taskId: string,
    change: (task: Task) => TaskChange<Event> | undefined,
  ): Promise<Task> {
    const { task, event } = await this.tasks.update(taskId, change);
    if (event) await this.events.publish(event);
    if (event?.leftReady) await this.events.publish(event.leftReady);
    return task;
  }

  /**
   * Refuses a Pipeline the Task can't follow (`taskPipelineProblems`): one neither the library nor
   * its Project has, another Project's, a Broken one, or one running a command the Task's Project
   * lacks, whose Stage would fail, so it is refused here rather than skipped (spec §2.3); and, while
   * the Task or its Initiative has an engine override, one whose Agent Stages name a Role that
   * engine can't run them on (spec 5.4.5).
   */
  private async refusePipelineFor(task: Task, pipelineId: string): Promise<void> {
    const [choice, project] = await Promise.all([
      pipelineChoiceIn(task.projectId, pipelineId, this.pipelines, this.projects),
      this.projects.find(task.projectId),
    ]);
    if (!project && !choice.pipeline) {
      throw new TaskRefused([`There is no Pipeline "${pipelineId}".`]);
    }
    const problems = project ? taskPipelineProblems(choice, project) : [];
    if (problems.length > 0) throw new TaskRefused(problems);
    const engineProblems = await pipelineChoiceProblems(
      this.engineChecks,
      this.initiatives,
      task,
      pipelineId,
    );
    if (engineProblems.length > 0) throw new TaskRefused([...engineProblems]);
  }

  private async read(taskId: string): Promise<Task> {
    const task = await this.tasks.find(taskId);
    if (!task) throw new TaskNotFound(taskId);
    return task;
  }

  /** The key of whoever holds Plans; refused while nobody does, as planning is with them. */
  private async planner(): Promise<string> {
    const planner = await this.people.holderOf(PLANS);
    if (planner === undefined) throw new TaskRefused([NOBODY_PLANS]);
    return planner;
  }
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function refuseWith(problems: readonly string[]): void {
  if (problems.length > 0) throw new TaskRefused(problems);
}
