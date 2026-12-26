import { Injectable } from "@nestjs/common";
import { EngineModels } from "../../engine/index.js";
import { PromptTemplates } from "../../prompt-templates/index.js";
import { attachmentLines } from "../domain/attachment.js";
import { linkedRecordsSection, type TaskLinks } from "../domain/linked-records.js";
import { taskRecordText } from "../domain/record-words.js";
import type { Task } from "../domain/task.js";
import { taskBranchBase } from "../domain/task-branch-base.js";
import { commitMessageOf } from "../domain/task-commit-message.js";
import { descriptionSection } from "../domain/task-description.js";
import {
  NO_TEXT_EDITS,
  toolBehindTask,
  toolThatWrote,
  type TextEdits,
} from "../domain/tool-written.js";
import { taskWhoAskedSection } from "../domain/who-asked.js";
import { TASK_WHO_ASKED } from "../domain/work-prompt-templates.js";
import { CheckYourselfRepository } from "../ports/check-yourself-repository.js";
import { KnownProjects, type KnownProject } from "../ports/known-projects.js";
import { ProjectWorktrees, type TaskWorktree } from "../ports/project-worktrees.js";
import { StageResults } from "../ports/stage-results.js";
import { AutoModes } from "./auto-modes.js";
import { TaskCiFailures } from "../ports/task-ci-failures.js";
import { TaskDecisions } from "../ports/task-decisions.js";
import { FilesSpaceLinkService } from "./files-space-link-service.js";
import { IdeaService } from "./idea-service.js";
import { InitiativeService } from "./initiative-service.js";
import { connectedDeviceLine, TaskConnectedDevices } from "./task-connected-devices.js";
import { TaskService } from "./task-service.js";

/** A Task's record, as a session working on the Task reads it. */
export interface TaskRecord extends Pick<
  Task,
  "title" | "plan" | "definitionOfDone" | "initiativeId" | "engineStandIns"
> {
  /** The commit message Publish lands it as: the one written, or the default. */
  readonly commitMessage: { readonly text: string; readonly written: boolean };
  /** The Description, as the section of a Brief the Planner's has too. */
  readonly descriptionSection: string;
  /** Each of its Attachments, as a line of a Brief; none when it has none. */
  readonly attachmentLines: readonly string[];
  readonly attachmentIds: readonly string[];
  /**
   * The records it is linked to, as a section of a Brief, the same as the Planner's; none when it is
   * linked to none.
   */
  readonly linkedRecordsSection: string | undefined;
  /** Who created it and who started it, or queued it to start, as a section of a Brief. */
  readonly whoAskedSection: string;
  /** The Task's Connected devices that are connected now, one line each; none when it has none. */
  readonly connectedDeviceLines: readonly string[];
  /** Whether it is in Auto mode now (spec 2.1.5). */
  readonly autoMode: boolean;
  readonly project: Pick<
    KnownProject,
    | "id"
    | "name"
    | "baseBranch"
    | "installCommand"
    | "commands"
    | "useProjectSkills"
    | "projectSkillsOff"
    | "publishingMode"
    | "askWhenNotReportedMet"
  >;
  readonly worktree: TaskWorktree;
  /**
   * The Initiative's branch the Task starts from and publishes into, its Initiative having a
   * Pipeline (spec 5.5), or, for a Publishing Task, the one its worktree holds itself; undefined
   * for a Task of the base branch.
   */
  readonly initiativeBranch: string | undefined;
  /** The Target branch the user picked, which it starts from and publishes into; else undefined. */
  readonly targetBranch: string | undefined;
  /** Whether it is its Initiative's Publishing Task, which publishes that branch into the base. */
  readonly publishingTask: boolean;
}

/**
 * The Tasks' records: for the modules that brief sessions working on them, such as Pipelines, and as
 * an Agent reads one.
 */
@Injectable()
export class TaskRecords {
  constructor(
    private readonly tasks: TaskService,
    private readonly ideas: IdeaService,
    private readonly initiatives: InitiativeService,
    private readonly attachments: FilesSpaceLinkService,
    private readonly stageResults: StageResults,
    private readonly projects: KnownProjects,
    private readonly worktrees: ProjectWorktrees,
    private readonly decisions: TaskDecisions,
    private readonly promptTemplates: PromptTemplates,
    private readonly connectedDevices: TaskConnectedDevices,
    private readonly engineModels: EngineModels,
    private readonly autoModes: AutoModes,
    private readonly checkYourself: CheckYourselfRepository,
    private readonly ciFailures: TaskCiFailures,
  ) {}

  /**
   * Throws TaskNotFound when there is no such Task, and TaskRefused when its Initiative has a
   * Pipeline but no branch in its Project.
   */
  async read(taskId: string): Promise<TaskRecord> {
    const task = await this.tasks.read(taskId);
    const project = await this.projects.find(task.projectId);
    if (!project) throw new Error(`The Task ${task.id}'s Project ${task.projectId} is gone.`);
    const [attachments, links, worktree, stateChanges, prompts, devices, autoMode] =
      await Promise.all([
        this.attachments.listOf({ kind: "task", taskId }),
        this.linksOf(task),
        this.worktrees.find(task.projectId, taskId),
        this.tasks.stateChangesOf(taskId),
        this.promptTemplates.textsOf([TASK_WHO_ASKED]),
        this.connectedDevices.of(taskId),
        this.autoModes.ofTask(taskId),
      ]);
    const base = taskBranchBase(task, links.initiative, project.id, project.name);
    const textEdits = await this.textEditsOf(task, links);
    return {
      title: task.title,
      descriptionSection: descriptionSection(
        task.description,
        toolBehindTask(task, links.idea),
        textEdits,
      ),
      plan: task.plan,
      definitionOfDone: task.definitionOfDone,
      initiativeId: task.initiativeId,
      engineStandIns: task.engineStandIns,
      commitMessage: { text: commitMessageOf(task), written: task.commitMessage !== "" },
      attachmentLines: attachments.length === 0 ? [] : attachmentLines(attachments),
      attachmentIds: attachments.map(({ id }) => id),
      linkedRecordsSection: linkedRecordsSection(links),
      whoAskedSection: taskWhoAskedSection(prompts, task, stateChanges),
      connectedDeviceLines: devices.filter(({ connected }) => connected).map(connectedDeviceLine),
      autoMode: autoMode.on,
      project: {
        id: project.id,
        name: project.name,
        baseBranch: project.baseBranch,
        installCommand: project.installCommand,
        commands: project.commands,
        useProjectSkills: project.useProjectSkills,
        projectSkillsOff: project.projectSkillsOff,
        publishingMode: project.publishingMode,
        askWhenNotReportedMet: project.askWhenNotReportedMet,
      },
      worktree,
      initiativeBranch:
        (base.kind === "existing-branch" && base.origin === "initiative") ||
        base.kind === "publishing-task"
          ? base.branch
          : undefined,
      targetBranch:
        base.kind === "existing-branch" && base.origin === "chosen" ? base.branch : undefined,
      publishingTask: base.kind === "publishing-task",
    };
  }

  /**
   * The Task's record as an Agent reads it, through `read_task` or mentioned in a chat. Throws
   * TaskNotFound when there is no such Task.
   */
  async recordText(taskId: string): Promise<string> {
    const task = await this.tasks.read(taskId);
    const [
      attachments,
      links,
      stageResults,
      stateChanges,
      edits,
      autoModeChanges,
      autoModeDecisions,
      autoModeActions,
      gitStateOperations,
      filesSpaceChanges,
      decisionsWaiting,
      connectedDeviceLines,
      project,
      checkYourself,
      ciFailure,
    ] = await Promise.all([
      this.attachments.listOf({ kind: "task", taskId }),
      this.linksOf(task),
      this.stageResults.ofTask(taskId),
      this.tasks.stateChangesOf(taskId),
      this.tasks.editsOf(taskId),
      this.tasks.autoModeChangesOf(taskId),
      this.decisions.autoModeRecordsOn(taskId),
      this.tasks.autoModeActionsOf(taskId),
      this.tasks.gitStateOperationsOf(taskId),
      this.tasks.filesSpaceChangesOf(taskId),
      this.decisions.waitingOnTheUserOn(taskId),
      this.connectedDevices.linesOf(taskId),
      this.projects.find(task.projectId),
      this.checkYourself.of(taskId),
      this.ciFailures.ofTask(taskId),
    ]);
    const namesEngine = task.engineOverride !== null || links.initiative?.engineOverride;
    return taskRecordText(task, {
      attachments,
      links,
      stageResults,
      stateChanges,
      edits,
      textEdits: await this.textEditsOf(task, links),
      autoModeChanges,
      autoModeDecisions,
      autoModeActions,
      gitStateOperations,
      filesSpaceChanges,
      decisionsWaiting,
      connectedDeviceLines,
      project,
      checkYourself,
      ciFailure,
      engineNames: namesEngine ? await engineNamesOf(this.engineModels) : new Map(),
    });
  }

  /** The records the Task is linked to, archived and dropped ones too. */
  async linksOf(task: Task): Promise<TaskLinks> {
    const [dependencies, idea, initiative] = await Promise.all([
      this.tasks.dependenciesOf(task),
      task.originIdeaId === undefined ? undefined : this.ideas.read(task.originIdeaId),
      task.initiativeId === undefined ? undefined : this.initiatives.read(task.initiativeId),
    ]);
    return { ...dependencies, idea, initiative, fromTry: task.fromTry };
  }

  /** Who changed what a tool wrote in the Task and its Idea; nothing is read when no tool did. */
  async textEditsOf(task: Task, { idea }: Pick<TaskLinks, "idea">): Promise<TextEdits> {
    if (!toolBehindTask(task, idea)) return NO_TEXT_EDITS;
    const [ofTask, ofIdea] = await Promise.all([
      this.tasks.editsOf(task.id),
      idea && toolThatWrote(idea.capturedBy) ? this.ideas.editsOf(idea.id) : [],
    ]);
    return { task: ofTask, idea: ofIdea };
  }
}

/** The engines listed, their names by id, which a record names an engine by. */
async function engineNamesOf(engineModels: EngineModels): Promise<Map<string, string>> {
  return new Map((await engineModels.engines()).map(({ id, name }) => [id, name] as const));
}
