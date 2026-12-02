import { Injectable } from "@nestjs/common";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";
import type { CommandRun } from "../domain/command-run.js";
import { OutputMask } from "../domain/output-mask.js";
import type { Project } from "../domain/project.js";
import type { ProjectEnvironment } from "../domain/project-environment.js";
import { Git } from "../ports/git.js";
import { noteInLiveLog } from "./live-log.js";
import { commandRunOf, ProjectCommandRunner } from "./project-command-runner.js";
import {
  runEnvironmentInstallOf,
  STAGE_RUNS_FILE_VARIABLE,
  TaskRunEnvironments,
  type CommandWait,
  type TaskInRunEnvironment,
} from "./task-run-environments.js";

const RUN_ENVIRONMENT_NOT_USED = "The Task's commands don't run in a run environment.";

/**
 * Where a Task's commands run: on the host, or in its run environment's image. What was installed
 * in one place is never used in another.
 */
export type CommandPlace =
  { readonly kind: "host" } | { readonly kind: "run-environment"; readonly image: string };

/** A Project command to run in a Task's worktree, with the Project's environment. */
export interface TaskCommand {
  readonly commandLine: string;
  /** Counted from when the command starts, never from a wait for a run environment before it. */
  readonly timeoutMs: number;
  /** Stops the command, with everything it started, or its wait, with nothing run. */
  readonly signal?: AbortSignal;
  /** Told when the command waits for a free run environment, and when it no longer does. */
  readonly wait?: CommandWait;
  /** Where its whole output is written too, as it comes. */
  readonly outputFile?: string;
  /**
   * A log shared by the commands of one Stage run, which this command appends to, after a note line
   * naming it, as it comes: read while the Stage runs. Used instead of `outputFile`.
   */
  readonly liveLogFile?: string;
  /**
   * A line an Agent wrote: on the host it runs in the Bash Agents have, which its Office rules
   * judged it as; a run environment runs every command in its own sh.
   */
  readonly writtenByAgent?: boolean;
  /** Set over the Project's own variables, such as what a Publish shipped. */
  readonly variables?: Readonly<Record<string, string>>;
  /**
   * A condition command's Task's Stage runs' file, a host path, which STAGE_RUNS_FILE_VARIABLE
   * names where the command runs: a run environment running without its folder mounted refuses
   * it, with nothing run.
   */
  readonly stageRunsFile?: string;
}

/**
 * Runs a Task's Project commands where the Project's Run environment setting says (spec §5.5): in
 * the Task's run environment, built from the definition on the Task's own branch, when it is On;
 * on the host when it is Off, but for the Project's own "Set up the run environment" Task.
 */
@Injectable()
export class TaskCommandRunner {
  constructor(
    private readonly host: ProjectCommandRunner,
    private readonly runEnvironments: TaskRunEnvironments,
    private readonly git: Git,
    private readonly officeData: OfficeDataDirectory,
  ) {}

  /**
   * Whether the Task's commands run in its run environment; decided only here. On always, Off
   * never, but for the Project's "Set up the run environment" Task, which runs in the one it sets
   * up even while Off, so its checks prove the definition it writes.
   */
  async usesRunEnvironment(project: Project, taskId: string): Promise<boolean> {
    if (project.runEnvironment === "on") return true;
    return this.runEnvironments.setsUpRunEnvironment(taskId);
  }

  async placeOf(project: Project, taskId: string, worktree: string): Promise<CommandPlace> {
    if (!(await this.usesRunEnvironment(project, taskId))) return { kind: "host" };
    return {
      kind: "run-environment",
      image: await this.runEnvironments.imageOf(
        await this.taskInRunEnvironment(project, taskId, worktree),
      ),
    };
  }

  async run(
    project: Project,
    taskId: string,
    worktree: string,
    {
      commandLine,
      timeoutMs,
      signal,
      wait,
      outputFile,
      liveLogFile,
      writtenByAgent,
      variables,
      stageRunsFile,
    }: TaskCommand,
  ): Promise<CommandRun> {
    const environment = withVariables(project.environment, variables);
    const appendOutput = liveLogFile !== undefined;
    if (liveLogFile !== undefined) {
      await noteInLiveLog(liveLogFile, `Running ${commandLine}`, OutputMask.of(environment));
    }
    if (!(await this.usesRunEnvironment(project, taskId))) {
      return this.host.run({
        commandLine,
        folder: worktree,
        environment: withVariables(
          environment,
          stageRunsFile === undefined ? undefined : { [STAGE_RUNS_FILE_VARIABLE]: stageRunsFile },
        ),
        timeoutMs,
        signal,
        outputFile: liveLogFile ?? outputFile,
        appendOutput,
        inAgentBash: writtenByAgent,
      });
    }
    const mask = OutputMask.of(environment);
    const finished = await this.runEnvironments.run(
      await this.taskInRunEnvironment(project, taskId, worktree),
      {
        commandLine,
        environment,
        mask,
        timeoutMs,
        signal,
        wait,
        outputFile: liveLogFile ?? outputFile,
        appendOutput,
        ...(stageRunsFile !== undefined && { stageRunsFile }),
      },
    );
    return commandRunOf(commandLine, finished, mask);
  }

  /**
   * Starts the Task's run environment with no command, when its commands run there
   * (`usesRunEnvironment`); every reason it couldn't, none once it runs.
   */
  async startRunEnvironment(
    project: Project,
    taskId: string,
    worktree: string,
  ): Promise<readonly string[]> {
    if (!(await this.usesRunEnvironment(project, taskId))) return [RUN_ENVIRONMENT_NOT_USED];
    return this.runEnvironments.start(await this.taskInRunEnvironment(project, taskId, worktree));
  }

  /**
   * The git folders are asked of git on the host, never read from the worktree's `.git` file,
   * which an Agent could point at any other folder of the host.
   */
  private async taskInRunEnvironment(
    project: Project,
    taskId: string,
    worktree: string,
  ): Promise<TaskInRunEnvironment> {
    return {
      taskId,
      projectId: project.id,
      worktree,
      ...(await this.git.worktreeGitOf(worktree)),
      stageRunsFolder: this.officeData.stageRunsFolder(taskId),
      ...runEnvironmentInstallOf(project),
    };
  }
}

/** The Project's environment with `variables` set after its own, so they win over one of the same name. */
function withVariables(
  environment: ProjectEnvironment,
  variables: Readonly<Record<string, string>> | undefined,
): ProjectEnvironment {
  if (variables === undefined) return environment;
  const added = Object.entries(variables).map(([name, value]) => ({ name, value, secret: false }));
  return { ...environment, set: [...environment.set, ...added] };
}
