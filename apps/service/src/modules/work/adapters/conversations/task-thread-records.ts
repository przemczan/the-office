import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { readKey, readOnce } from "../../../../platform/database/read-scope.js";
import {
  ANSWER_DECISION_TOOL,
  CLOSED_TASK_CONVERSATION_WORDS,
  CONSULT_TOOL,
  OPEN_DECISION_TOOL,
} from "@the-office/contracts";
import {
  TaskThreadSetups,
  type PlanningThreadElsewhere,
  type TaskThreadRequest,
  type TaskThreadSetup,
  type TaskThreadSource,
  READING_OFFICE_TOOLS,
} from "../../../conversations/index.js";
import { PromptTemplates, type PromptTexts } from "../../../prompt-templates/index.js";
import { AttachmentService } from "../../application/attachment-service.js";
import { InitiativeService } from "../../application/initiative-service.js";
import { TaskRecords } from "../../application/task-records.js";
import { TaskService } from "../../application/task-service.js";
import { askingBrief, askingInstructions } from "../../domain/asking.js";
import { pipelineIn, type Initiative } from "../../domain/initiative.js";
import { PLANS } from "../../domain/duties.js";
import {
  planningBrief,
  isBeforeItsStart,
  planningInstructions,
  plansTheTask,
  type InitiativeBranchStart,
  type PlanningPipeline,
} from "../../domain/planning.js";
import type { Task } from "../../domain/task.js";
import { taskBranchBase } from "../../domain/task-branch-base.js";
import { MOVED_AS_IT_OPENED } from "../../domain/task-move.js";
import {
  ASKING_BRIEF,
  ASKING_INSTRUCTIONS,
  PLANNING_BRIEF,
  PLANNING_INSTRUCTIONS,
} from "../../domain/work-prompt-templates.js";
import { KnownPeople } from "../../ports/known-people.js";
import {
  START_PLANNING,
  WRITE_BUG_DETAILS,
  WRITE_KIND,
} from "../office-tools/planning-office-tools.js";
import { REPORT_CI_FAILURE_NOT_THE_CODES } from "../office-tools/ci-failure-office-tools.js";
import { KnownPipelines } from "../../ports/known-pipelines.js";
import { KnownProjects, type KnownProject } from "../../ports/known-projects.js";
import { ProjectWorktrees, type TaskWorktree } from "../../ports/project-worktrees.js";
import { StageResults } from "../../ports/stage-results.js";
import { TaskCiFailures } from "../../ports/task-ci-failures.js";
import { withCallingRule } from "./calling-rule.js";
import { initiativeBranchReads } from "./initiative-branch-reads.js";

/**
 * The Office tools of a planning session: it reads every record and Attachment, moves its own Task
 * from Backlog to Planning when the user asks it to plan, writes the Plan and the Definition of Done
 * onto it, proposes a Pipeline, sets Tags, the Kind and a Bug's details, opens Decisions and answers
 * one for the user when they ask.
 */
export const PLANNING_OFFICE_TOOLS = [
  ...READING_OFFICE_TOOLS,
  START_PLANNING,
  "write_plan",
  "write_definition_of_done",
  "propose_pipeline",
  "write_tags",
  WRITE_KIND,
  WRITE_BUG_DETAILS,
  "mark_planned",
  OPEN_DECISION_TOOL,
  ANSWER_DECISION_TOOL,
  CONSULT_TOOL,
] as const;

/** The templates a Task's Thread renders its instructions and Brief from. */
const TASK_THREAD_PROMPT_TEMPLATES = [
  PLANNING_INSTRUCTIONS,
  PLANNING_BRIEF,
  ASKING_INSTRUCTIONS,
  ASKING_BRIEF,
];

/**
 * Sets up the sessions of Threads on Tasks for Conversations, from the Task's record: the Thread of
 * whoever holds Plans plans it until the Task starts; every other person's Thread reads its
 * worktree, changing no file. A Stage's session is set up by its Stage, and a Consultation's gets
 * its own tools and instructions from Conversations.
 */
@Injectable()
export class TaskThreadRecords implements TaskThreadSource, OnModuleInit {
  private readonly logger = new Logger(TaskThreadRecords.name);

  constructor(
    private readonly setups: TaskThreadSetups,
    private readonly tasks: TaskService,
    private readonly taskRecords: TaskRecords,
    private readonly attachments: AttachmentService,
    private readonly initiatives: InitiativeService,
    private readonly projects: KnownProjects,
    private readonly pipelines: KnownPipelines,
    private readonly worktrees: ProjectWorktrees,
    private readonly stageResults: StageResults,
    private readonly people: KnownPeople,
    private readonly promptTemplates: PromptTemplates,
    private readonly ciFailures: TaskCiFailures,
  ) {}

  onModuleInit(): void {
    this.setups.provide(this);
  }

  async setUp(request: TaskThreadRequest): Promise<TaskThreadSetup> {
    const task = await this.tasks.read(request.taskId);
    const project = await this.projects.find(task.projectId);
    if (!project) throw new Error(`The Task ${task.id}'s Project ${task.projectId} is gone.`);
    const prompts = await this.promptTemplates.textsOf(TASK_THREAD_PROMPT_TEMPLATES);
    if (request.personsThread && !plansTheTask(task, request.roleKey, await this.planner())) {
      return this.asking(prompts, request, task, project);
    }
    // The same for every Thread on the Task that isn't someone's asking one, so a list of its
    // Threads (one GET) sets it up once, whoever's they are; its callers never change it.
    return readOnce(readKey("TaskThreadRecords.planning", task.id), () =>
      this.planning(prompts, task, project),
    );
  }

  planner(): Promise<string | undefined> {
    return this.people.holderOf(PLANS);
  }

  async readyForPersonsThread(taskId: string): Promise<string | undefined> {
    const task = await this.tasks.read(taskId);
    const closed = CLOSED_TASK_CONVERSATION_WORDS[task.state];
    if (closed !== undefined) return closed;
    if (task.state === "backlog") return NOTHING_TO_ASK_IN_BACKLOG;
    // A Task marked Ready from Backlog, or planned in its Initiative's Thread, has no worktree yet.
    await this.worktrees.open(task.projectId, task.id);
    // A Move landing meanwhile would leave the Thread in a Project where the Task has no worktree.
    if (!(await this.tasks.isInProject(task.id, task.projectId))) return MOVED_AS_IT_OPENED;
    return undefined;
  }

  async planningThreadElsewhere(taskId: string): Promise<PlanningThreadElsewhere | undefined> {
    const task = await this.tasks.read(taskId);
    if (!plannedInItsInitiative(task)) return undefined;
    return { initiativeId: task.initiativeId, threadId: task.initiativePlanningThreadId };
  }

  private async asking(
    prompts: PromptTexts,
    { roleKey, firstSession }: TaskThreadRequest,
    task: Task,
    project: KnownProject,
  ): Promise<TaskThreadSetup> {
    const [worktree, made, pipeline] = await Promise.all([
      this.worktrees.find(task.projectId, task.id),
      this.worktrees.exists(task.projectId, task.id),
      task.pipelineId === undefined ? undefined : this.pipelines.read(task.pipelineId),
    ]);
    const sessionRefusal = CLOSED_TASK_CONVERSATION_WORDS[task.state];
    return {
      projectId: task.projectId,
      initiativeId: task.initiativeId,
      projectName: project.name,
      pipelineName: pipelineNameOf(task, pipeline ? [pipeline] : []),
      folder: made ? worktree.path : undefined,
      environment: worktree.environment,
      useProjectSkills: project.useProjectSkills,
      projectSkillsOff: project.projectSkillsOff,
      instructions: withCallingRule(askingInstructions(prompts)),
      // A person's Thread on a Task adds nothing to the person's own tools, which Conversations
      // gives every Thread the user talks in (spec §6, "A person's Office tools").
      officeTools: [],
      brief: firstSession
        ? await this.record(prompts, roleKey, task, project, made ? worktree : undefined)
        : undefined,
      asking: true,
      sessionRefusal,
    };
  }

  private async record(
    prompts: PromptTexts,
    roleKey: string,
    task: Task,
    project: KnownProject,
    worktree: TaskWorktree | undefined,
  ): Promise<string> {
    const [attachments, { lines, handoverNotes }, diffSummary, { idea }] = await Promise.all([
      this.attachments.listOf({ kind: "task", taskId: task.id }),
      this.stageResults.of(task.id, roleKey),
      this.changesOf(task),
      this.taskRecords.linksOf(task),
    ]);
    return askingBrief(prompts, {
      task,
      idea,
      textEdits: await this.taskRecords.textEditsOf(task, { idea }),
      projectName: project.name,
      worktree,
      attachments,
      stageResults: lines,
      diffSummary,
      handoverNotes,
    });
  }

  /**
   * The diff, which every reading of a Thread with no session yet asks for: one that can't be read,
   * as with no worktree on disk, leaves the Brief without it and the Thread readable.
   */
  private async changesOf(task: Task): Promise<string | undefined> {
    // No session will read this Brief, and the worktree of a Task that ended is gone.
    if (CLOSED_TASK_CONVERSATION_WORDS[task.state] !== undefined) return undefined;
    return this.worktrees.changesSoFar(task.projectId, task.id).catch((error: unknown) => {
      this.logger.warn(`Task ${task.id}'s changes couldn't be read: ${String(error)}`);
      return undefined;
    });
  }

  private async planning(
    prompts: PromptTexts,
    task: Task,
    project: KnownProject,
  ): Promise<TaskThreadSetup> {
    const [
      worktree,
      made,
      links,
      attachments,
      pipelines,
      initiative,
      stateChanges,
      kindPipeline,
      ciFailure,
    ] = await Promise.all([
      this.worktrees.find(task.projectId, task.id),
      this.worktrees.exists(task.projectId, task.id),
      this.taskRecords.linksOf(task),
      this.attachments.listOf({ kind: "task", taskId: task.id }),
      this.pipelines.listFor(task.projectId),
      task.initiativeId === undefined ? undefined : this.initiatives.record(task.initiativeId),
      this.tasks.stateChangesOf(task.id),
      this.projects.defaultPipelineFor(task.projectId, task.kind),
      this.ciFailures.ofTask(task.id),
    ]);
    // Until the Task starts or ends: another Thread, such as a Consultation, is set up here too.
    const failedCiRun = ciFailure !== undefined && isBeforeItsStart(task);
    return {
      projectId: task.projectId,
      initiativeId: task.initiativeId,
      projectName: project.name,
      pipelineName: pipelineNameOf(task, pipelines),
      // A Task planned in its Initiative's Thread has no worktree until it starts, nor one talked
      // through with the Planner in Backlog until start_planning.
      ...(made
        ? { folder: worktree.path }
        : {
            folder: undefined,
            branchReads:
              initiative && initiativeBranchReads(initiative.initiative, initiative.tasks),
          }),
      environment: worktree.environment,
      useProjectSkills: project.useProjectSkills,
      projectSkillsOff: project.projectSkillsOff,
      instructions: withCallingRule(planningInstructions(prompts)),
      officeTools: failedCiRun
        ? [...PLANNING_OFFICE_TOOLS, REPORT_CI_FAILURE_NOT_THE_CODES]
        : PLANNING_OFFICE_TOOLS,
      brief: planningBrief(prompts, {
        task,
        stateChanges,
        // The Brief names the Pipeline the Project gives the Task's Kind as the one to propose.
        project: { ...project, defaultPipeline: kindPipeline ?? project.defaultPipeline },
        worktree: made ? worktree : undefined,
        links,
        textEdits: await this.taskRecords.textEditsOf(task, links),
        attachments,
        pipelines,
        initiative,
        startsFrom: initiativeBranchStart(task, links.initiative, project, pipelines),
        failedCiRun,
      }),
      asking: false,
      sessionRefusal: CLOSED_TASK_CONVERSATION_WORDS[task.state],
    };
  }
}

/**
 * The Initiative's branch the Task starts from, with its Initiative's Pipeline in the Task's
 * Project by name; undefined for the base branch.
 */
function initiativeBranchStart(
  task: Task,
  initiative: Initiative | undefined,
  project: KnownProject,
  pipelines: readonly PlanningPipeline[],
): InitiativeBranchStart | undefined {
  const base = taskBranchBase(task, initiative, project.id, project.name);
  const pipelineId = initiative && pipelineIn(initiative, task.projectId);
  if (base.kind !== "existing-branch" || base.origin !== "initiative" || pipelineId === undefined)
    return undefined;
  const pipeline = pipelines.find(({ id }) => id === pipelineId);
  return {
    branch: base.branch,
    initiativePipeline: pipeline ? `${pipeline.name} (${pipelineId})` : pipelineId,
  };
}

/**
 * The name of the Pipeline the Task follows among `pipelines`, for its sessions' telemetry: its id
 * once the Pipeline is gone, `""` while the Task has none.
 */
function pipelineNameOf(
  { pipelineId }: Task,
  pipelines: readonly Pick<PlanningPipeline, "id" | "name">[],
): string {
  if (pipelineId === undefined) return "";
  return pipelines.find(({ id }) => id === pipelineId)?.name ?? pipelineId;
}

const NOTHING_TO_ASK_IN_BACKLOG =
  "This Task is in Backlog: nothing is written here until Make a plan or Plan with… opens the Planner's Thread.";

/**
 * In Planning in its Initiative's planning Thread (Plan the Initiative): it has no planning Thread
 * of its own, and no worktree, meanwhile.
 */
function plannedInItsInitiative(
  task: Task,
): task is Task & { readonly initiativeId: string; readonly initiativePlanningThreadId: string } {
  return (
    task.state === "planning" &&
    task.initiativeId !== undefined &&
    task.initiativePlanningThreadId !== undefined
  );
}
