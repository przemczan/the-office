import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { KeyedLocks } from "../../../platform/locks/keyed-locks.js";
import type { Author } from "../domain/author.js";
import { taskIdOfBranch } from "../domain/branch-deletion.js";
import {
  createBranchPublicationTask,
  isOpenBranchPublication,
  PUBLISH_A_BRANCH_PIPELINE,
  sourceRefusalsOfWork,
  WRITE_A_COMMIT_MESSAGE,
  type TaskOnABranch,
} from "../domain/branch-publication.js";
import { orderAfter } from "../domain/manual-order.js";
import {
  brokenPipelineWords,
  missingCommands,
  missingCommandsWords,
  type PipelineCommands,
} from "../domain/pipeline-commands.js";
import { initiativeBranchOf } from "../domain/short-name.js";
import { isPublishingTask, type Task } from "../domain/task.js";
import { TaskRefused } from "../domain/task-refused.js";
import { InitiativeRepository } from "../ports/initiative-repository.js";
import { KnownPipelines } from "../ports/known-pipelines.js";
import { KnownProjects, type KnownProject } from "../ports/known-projects.js";
import {
  ProjectBranchPublications,
  type BranchKind,
} from "../ports/project-branch-publications.js";
import { ProjectWorktrees } from "../ports/project-worktrees.js";
import { TaskRepository } from "../ports/task-repository.js";
import { StartService } from "./start-service.js";
import { TaskService } from "./task-service.js";

type PublishAction = "merge" | "open-pull-request";

/** What the user or an Agent asks Publish a branch to do (spec 2.1.3). */
export interface BranchPublicationAsked {
  readonly projectId: string;
  readonly sourceBranch: string;
  readonly targetBranch: string;
  readonly action: PublishAction;
  readonly commits: "squash" | "keep";
  /** The one commit's message; required for a squash. */
  readonly commitMessage?: string | undefined;
  /** The keys of the Stages to run; left out, the Project's ticks apply. Publish Stages always run. */
  readonly stagesToRun?: readonly string[] | undefined;
}

/** What Publish a branch did: its Task, and why its Start was refused, if it was. */
export interface BranchPublishing {
  readonly task: Task;
  /** Every reason Start refused it, the Task left Ready; undefined when it started or queued. */
  readonly startRefusal: readonly string[] | undefined;
}

/** One Stage of the Pipeline for publishing a branch, with its tick. */
export interface PublishingStage {
  readonly key: string;
  readonly name: string;
  readonly kind: string;
  readonly ticked: boolean;
  /** A Publish Stage always runs, so its tick can't be taken off. */
  readonly alwaysRuns: boolean;
}

/** The Project's Pipeline for publishing a branch, or why it can't be followed. */
export type PublishingPipeline =
  | {
      readonly kind: "pipeline";
      readonly id: string;
      readonly name: string;
      readonly stages: readonly PublishingStage[];
      /** What the window weighs it by: its commands and Stages. */
      readonly commands: PipelineCommands;
    }
  | { readonly kind: "problem"; readonly problem: string };

/** What the Publish a branch window offers, Work's refusals merged into the repository's. */
export interface BranchPublicationOffer {
  readonly baseBranch: string;
  readonly branches: readonly {
    readonly name: string;
    readonly kind: BranchKind;
    readonly refusal: string | undefined;
  }[];
  readonly fetchProblem: string | undefined;
  readonly pipeline: PublishingPipeline;
  readonly pullRequestRefusal: string | undefined;
  readonly pair:
    | {
        readonly sourceRefusal: string | undefined;
        readonly targetRefusal: string | undefined;
        readonly suggestedCommitMessage: string;
        readonly commitCount: number;
        readonly targetMovedSinceFork: boolean;
      }
    | undefined;
}

/** The states in which a Task holds a branch Work weighs for a source. */
const WEIGHED_STATES = ["ready", "in-progress", "waiting-on-you"] as const;

/**
 * Publish a branch (spec 2.1.3, "Publish a branch Tasks"): a Publish a branch Task made for one
 * branch of a Project, on the Project's Pipeline for publishing a branch, working on the source
 * branch itself, and started at once. At most one is open per source branch.
 */
@Injectable()
export class BranchPublications {
  /** By Project and source branch, so two presses at once can't both make a Task. */
  private readonly locks = new KeyedLocks();

  constructor(
    private readonly tasks: TaskService,
    private readonly repository: TaskRepository,
    private readonly initiatives: InitiativeRepository,
    private readonly projects: KnownProjects,
    private readonly pipelines: KnownPipelines,
    private readonly publications: ProjectBranchPublications,
    private readonly worktrees: ProjectWorktrees,
    private readonly starting: StartService,
    private readonly events: EventBus,
  ) {}

  /**
   * What the window offers for the Project, the remote fetched first: its branches, each with why
   * it can't be the source, the Pipeline with its ticks, and the chosen pair's figures.
   */
  async choices(
    projectId: string,
    chosen: {
      readonly source: string | undefined;
      readonly target: string | undefined;
      readonly action: PublishAction;
    },
  ): Promise<BranchPublicationOffer> {
    const project = await this.projectOf(projectId);
    const [offer, onBranches, pipeline] = await Promise.all([
      this.publications.listChoices(projectId, chosen),
      this.tasksOnBranches(projectId),
      this.pipelineFor(project),
    ]);
    const workRefusal = (branch: string) => sourceRefusalsOfWork(branch, onBranches);
    return {
      baseBranch: offer.baseBranch,
      branches: offer.branches.map((branch) => ({
        ...branch,
        refusal: joined([...workRefusal(branch.name), ...listed(branch.refusal)]),
      })),
      fetchProblem: offer.fetchProblem,
      pipeline,
      pullRequestRefusal: offer.pullRequestRefusal,
      pair: offer.pair && {
        ...offer.pair,
        sourceRefusal:
          chosen.source === undefined
            ? offer.pair.sourceRefusal
            : joined([...workRefusal(chosen.source), ...listed(offer.pair.sourceRefusal)]),
      },
    };
  }

  /**
   * Every reason Publish a branch refuses the request now, Work's and the repository's alike;
   * empty when it can go. Makes nothing.
   */
  async refusals(asked: BranchPublicationAsked): Promise<readonly string[]> {
    const project = await this.projects.find(asked.projectId);
    if (!project) return [`There is no Project "${asked.projectId}".`];
    return (await this.weigh(asked, project)).refusals;
  }

  /** The names of the Stages the request leaves unticked, in the Pipeline's order. */
  async skippedStageNames(asked: BranchPublicationAsked): Promise<readonly string[]> {
    const project = await this.projects.find(asked.projectId);
    if (!project) return [];
    const pipeline = await this.pipelineFor(project);
    if (pipeline.kind !== "pipeline") return [];
    const skipped = skippedOf(pipeline, asked);
    return pipeline.stages.filter(({ key }) => skipped.includes(key)).map(({ name }) => name);
  }

  /**
   * Publish a branch: refused with every reason (TaskRefused) before anything is made; else the
   * Task is made Ready, its worktree on the source branch opened, and Start asked, which may queue
   * it. A refused Start leaves it Ready, with the reasons.
   */
  async publish(asked: BranchPublicationAsked, by: Author): Promise<BranchPublishing> {
    const project = await this.projectOf(asked.projectId);
    const made = await this.locks.run(`${asked.projectId}\n${asked.sourceBranch}`, async () => {
      const { refusals, pipeline, skippedStageKeys } = await this.weigh(asked, project);
      if (refusals.length > 0 || pipeline.kind !== "pipeline") throw new TaskRefused(refusals);
      const { task, event } = await this.repository.create((takenOrders) =>
        createBranchPublicationTask(
          randomUUID(),
          {
            projectId: project.id,
            sourceBranch: asked.sourceBranch,
            targetBranch: asked.targetBranch,
            choices: { action: asked.action, commits: asked.commits, skippedStageKeys },
            pipelineId: pipeline.id,
            skippedStageNames: pipeline.stages
              .filter(({ key }) => skippedStageKeys.includes(key))
              .map(({ name }) => name),
            commitMessage: asked.commits === "squash" ? asked.commitMessage : undefined,
          },
          { order: orderAfter(takenOrders), createdBy: by },
          new Date(),
        ),
      );
      await this.events.publish(event);
      return task;
    });
    // Made once the Task is kept, as Projects reads which branch it holds from it.
    try {
      await this.worktrees.open(made.projectId, made.id);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return {
        task: made,
        startRefusal: [`The Publish a branch Task's worktree couldn't be made: ${reason}`],
      };
    }
    try {
      const starting = await this.starting.start(made.id, { onOverlap: undefined }, by);
      return {
        task: starting.kind === "started" ? starting.change.task : await this.tasks.read(made.id),
        startRefusal: undefined,
      };
    } catch (error) {
      if (!(error instanceof TaskRefused)) throw error;
      return { task: await this.tasks.read(made.id), startRefusal: error.reasons };
    }
  }

  /** Every refusal of the request, with the Pipeline and the Stages that end Skipped. */
  private async weigh(
    asked: BranchPublicationAsked,
    project: KnownProject,
  ): Promise<{
    readonly refusals: readonly string[];
    readonly pipeline: PublishingPipeline;
    readonly skippedStageKeys: readonly string[];
  }> {
    const [pipeline, onBranches, heldTaskId] = await Promise.all([
      this.pipelineFor(project),
      this.tasksOnBranches(project.id),
      this.heldTaskOf(asked.sourceBranch, project.id),
    ]);
    const repositoryRefusals = await this.publications.check({
      projectId: project.id,
      sourceBranch: asked.sourceBranch,
      targetBranch: asked.targetBranch,
      action: asked.action,
      commits: asked.commits,
      heldTaskId,
    });
    const skippedStageKeys = pipeline.kind === "pipeline" ? skippedOf(pipeline, asked) : [];
    return {
      refusals: [
        ...(asked.commits === "squash" && (asked.commitMessage ?? "").trim() === ""
          ? [WRITE_A_COMMIT_MESSAGE]
          : []),
        ...(pipeline.kind === "problem"
          ? [pipeline.problem]
          : stageRefusals(pipeline, asked, skippedStageKeys, project)),
        ...sourceRefusalsOfWork(asked.sourceBranch, onBranches),
        ...repositoryRefusals,
      ],
      pipeline,
      skippedStageKeys,
    };
  }

  /** The Project's Pipeline for publishing a branch with its ticks, or why it can't be followed. */
  private async pipelineFor(project: KnownProject): Promise<PublishingPipeline> {
    const setting = project.pipelineForPublishingABranch;
    const id = setting?.pipelineId ?? PUBLISH_A_BRANCH_PIPELINE;
    const commands = await this.pipelines.commandsNamedBy(id);
    if (!commands) {
      return {
        kind: "problem",
        problem:
          id === PUBLISH_A_BRANCH_PIPELINE
            ? "The library has no Publish a branch Pipeline: choose a Pipeline for publishing a branch."
            : `There is no Pipeline "${id}": choose a Pipeline for publishing a branch.`,
      };
    }
    if (commands.projectId !== undefined && commands.projectId !== project.id) {
      const owner = (await this.projects.find(commands.projectId))?.name ?? commands.projectId;
      return {
        kind: "problem",
        problem: `${commands.name} is a Project Pipeline of ${owner}: only ${owner} can publish a branch by it.`,
      };
    }
    if (commands.broken.length > 0) {
      return {
        kind: "problem",
        problem: brokenPipelineWords(commands.name, commands.broken, project.name),
      };
    }
    const stages = commands.stages ?? [];
    if (!stages.some(({ kind }) => kind === "publish")) {
      return {
        kind: "problem",
        problem: `${commands.name} has no Publish Stage: nothing would be published.`,
      };
    }
    const unticked = setting?.untickedStages ?? [];
    return {
      kind: "pipeline",
      id,
      name: commands.name,
      commands,
      stages: stages.map(({ key, name, kind }) => {
        const alwaysRuns = kind === "publish";
        return { key, name, kind, alwaysRuns, ticked: alwaysRuns || !unticked.includes(key) };
      }),
    };
  }

  /** The Project's Tasks Work weighs a source against, each with the branch it works on. */
  private async tasksOnBranches(projectId: string): Promise<readonly TaskOnABranch[]> {
    const [weighed, publishing] = await Promise.all([
      this.repository.inStates(WEIGHED_STATES),
      this.repository.madeFor("publish-branch", projectId),
    ]);
    const byId = new Map<string, Task>();
    for (const task of [...weighed, ...publishing.filter(isOpenBranchPublication)]) {
      if (task.projectId === projectId) byId.set(task.id, task);
    }
    return Promise.all(
      [...byId.values()].map(async (task) => ({
        task,
        workingBranch: await this.workingBranchOf(task),
      })),
    );
  }

  /** The branch a started Task works on; undefined when The Office can't name it. */
  private async workingBranchOf(task: Task): Promise<string | undefined> {
    if (task.madeFor === "publish-branch") return task.sourceBranch;
    if (task.madeFor === "resolve-conflicts") {
      if (task.resolvesTaskId === undefined) return undefined;
      const resolved = await this.repository.find(task.resolvesTaskId);
      return resolved && (await this.workingBranchOf(resolved));
    }
    if (isPublishingTask(task)) {
      if (task.initiativeId === undefined) return undefined;
      const shortName = (await this.initiatives.find(task.initiativeId))?.shortName;
      return shortName === undefined ? undefined : initiativeBranchOf(shortName);
    }
    return `office/${task.id}`;
  }

  /** The held (Paused or Parked) Task of the Project whose own branch the source is; else undefined. */
  private async heldTaskOf(source: string, projectId: string): Promise<string | undefined> {
    const taskId = taskIdOfBranch(source);
    if (taskId === undefined) return undefined;
    const task = await this.repository.find(taskId);
    const held = task?.state === "paused" || task?.state === "parked";
    return held && task.projectId === projectId ? task.id : undefined;
  }

  private async projectOf(projectId: string): Promise<KnownProject> {
    const project = await this.projects.find(projectId);
    if (!project) throw new TaskRefused([`There is no Project "${projectId}".`]);
    return project;
  }
}

/** The Stages left unticked: by `stagesToRun` when given, else by the Project's ticks. */
function skippedOf(
  pipeline: Extract<PublishingPipeline, { kind: "pipeline" }>,
  { stagesToRun }: BranchPublicationAsked,
): readonly string[] {
  return pipeline.stages
    .filter(({ key, ticked, alwaysRuns }) =>
      alwaysRuns ? false : stagesToRun === undefined ? !ticked : !stagesToRun.includes(key),
    )
    .map(({ key }) => key);
}

/** A Stage asked for that the Pipeline lacks, and a ticked Stage that runs a command the Project lacks. */
function stageRefusals(
  pipeline: Extract<PublishingPipeline, { kind: "pipeline" }>,
  { stagesToRun = [] }: BranchPublicationAsked,
  skippedStageKeys: readonly string[],
  project: KnownProject,
): string[] {
  const unknown = stagesToRun
    .filter((key) => !pipeline.stages.some((stage) => stage.key === key))
    .map((key) => `${pipeline.name} has no Stage "${key}".`);
  const setCommands = project.commands.filter(({ commandLine }) => commandLine.trim() !== "");
  const missing = missingCommands(pipeline.commands, { commands: setCommands }, skippedStageKeys);
  return [
    ...unknown,
    ...(missing.length > 0 ? [missingCommandsWords(pipeline.name, missing, project.name)] : []),
  ];
}

function listed(refusal: string | undefined): string[] {
  return refusal === undefined ? [] : [refusal];
}

function joined(refusals: readonly string[]): string | undefined {
  return refusals.length === 0 ? undefined : refusals.join(" ");
}
