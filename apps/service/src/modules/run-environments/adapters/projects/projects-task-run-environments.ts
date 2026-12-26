import { Injectable, type OnModuleInit } from "@nestjs/common";
import { mkdir, mkdtemp, open, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  STAGE_RUNS_FILE_VARIABLE,
  TaskRunEnvironments,
  type FinishedCommand,
  type TaskInRunEnvironment,
  type TaskRunEnvironmentCommand,
  type TaskRunEnvironmentRunner,
} from "../../../projects/index.js";
import { RunEnvironmentFolders } from "../../application/run-environment-folders.js";
import { RunEnvironments, type CommandEnd } from "../../application/run-environments.js";
import { RunEnvironmentRefused } from "../../domain/run-environment-refused.js";
import type { TaskInWorktree } from "../../domain/run-environment.js";
import { KnownTasks } from "../../ports/known-tasks.js";
import { SetUpTasks } from "../../ports/set-up-tasks.js";

/** The end of a command's output kept, as the host's shell runner keeps it. */
const OUTPUT_LIMIT_BYTES = 16 * 1024 * 1024;

/**
 * Gives Projects the Tasks' run environments, for a Project whose Run environment setting is On, and
 * for its "Set up the run environment" Task whatever the setting:
 * its Script Stages' install and commands run here, their output read back as the host's are.
 */
@Injectable()
export class ProjectsTaskRunEnvironments implements TaskRunEnvironmentRunner, OnModuleInit {
  constructor(
    private readonly registry: TaskRunEnvironments,
    private readonly environments: RunEnvironments,
    private readonly knownTasks: KnownTasks,
    private readonly folders: RunEnvironmentFolders,
    private readonly setUpTasks: SetUpTasks,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async imageOf(task: TaskInRunEnvironment): Promise<string> {
    return this.environments.imageOf(await this.taskInWorktree(task));
  }

  async run(
    task: TaskInRunEnvironment,
    {
      commandLine,
      environment,
      mask,
      timeoutMs,
      signal,
      wait,
      stageRunsFile,
      appendOutput,
      ...given
    }: TaskRunEnvironmentCommand,
  ): Promise<FinishedCommand> {
    const inWorktree = await this.taskInWorktree(task);
    await mkdir(this.folders.commandOutputs, { recursive: true });
    const folder = await mkdtemp(join(this.folders.commandOutputs, `${task.taskId}-`));
    const outputFile = given.outputFile ?? join(folder, "command.log");
    // The runtime appends, so a file left by an earlier run is replaced first, unless the output
    // goes on after what the file holds: then only what is written from here on is the command's.
    let startsAt = 0;
    if (given.outputFile !== undefined) {
      await mkdir(dirname(outputFile), { recursive: true });
      if (appendOutput === true)
        startsAt = (await stat(outputFile).catch(() => undefined))?.size ?? 0;
      else await writeFile(outputFile, "");
    }
    try {
      const end = await this.environments.run(inWorktree, {
        commandLine,
        environment,
        mask,
        timeoutMs,
        outputFile,
        startOutputFile: join(folder, "start.log"),
        signal,
        onWaiting: wait?.started,
        onWaitOver: wait?.ended,
        ...(stageRunsFile !== undefined && {
          stageRunsFile: { variable: STAGE_RUNS_FILE_VARIABLE, file: stageRunsFile },
        }),
      });
      return { ...endOf(end), ...(await outputEndOf(outputFile, startsAt)) };
    } catch (error) {
      if (error instanceof RunEnvironmentRefused)
        return await refusedRun(error, error.outputFile === outputFile ? startsAt : 0);
      // A stop while waiting for a slot: nothing ran.
      if (signal?.aborted) return { ...NOTHING_RAN, outcome: "stopped" };
      throw error;
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  async start(task: TaskInRunEnvironment): Promise<readonly string[]> {
    const inWorktree = await this.taskInWorktree(task);
    await mkdir(this.folders.commandOutputs, { recursive: true });
    const folder = await mkdtemp(join(this.folders.commandOutputs, `${task.taskId}-`));
    try {
      await this.environments.prepare(inWorktree, join(folder, "start.log"));
      return [];
    } catch (error) {
      if (error instanceof RunEnvironmentRefused) return error.reasons;
      throw error;
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  /** Whether the Task is its Project's "Set up the run environment" Task. */
  async setsUpRunEnvironment(taskId: string): Promise<boolean> {
    return (await this.setUpTasks.setUpTaskOf(taskId)) !== undefined;
  }

  /** Stops the Task's run environment, keeping its data; nothing when none runs. */
  stop(taskId: string): Promise<void> {
    return this.environments.stop(taskId);
  }

  remove(id: string): Promise<void> {
    return this.environments.remove(id);
  }

  private async taskInWorktree(task: TaskInRunEnvironment): Promise<TaskInWorktree> {
    const title = task.experimentTitle ?? (await this.knownTasks.read(task.taskId)).title;
    return {
      taskId: task.taskId,
      taskTitle: title,
      isExperiment: task.experimentTitle !== undefined,
      projectId: task.projectId,
      worktree: task.worktree,
      repositoryGitFolder: task.repositoryGitFolder,
      worktreeGitFolder: task.worktreeGitFolder,
      autocrlf: task.autocrlf,
      stageRunsFolder: task.stageRunsFolder,
      ...(task.readOnlyFolder !== undefined && { readOnlyFolder: task.readOnlyFolder }),
      installCommand: task.installCommand.trim() === "" ? undefined : task.installCommand,
      installInputs: task.installInputs,
      installVariables: task.installVariables,
    };
  }
}

const NOTHING_RAN = { exitCode: undefined, durationMs: 0, output: "", droppedOutputBytes: 0 };

function endOf({
  exitCode,
  endedBy,
  durationMs,
}: CommandEnd): Omit<FinishedCommand, "output" | "droppedOutputBytes"> {
  if (endedBy === "timeout") return { outcome: "timed-out", exitCode: undefined, durationMs };
  if (endedBy === "stop") return { outcome: "stopped", exitCode: undefined, durationMs };
  return { outcome: exitCode === 0 ? "passed" : "failed", exitCode, durationMs };
}

/**
 * A run environment that couldn't be made or started: the command couldn't run, with what the
 * runtime printed and why last, where a Stage's failure reads it. Never run on the host instead.
 */
async function refusedRun(
  refused: RunEnvironmentRefused,
  startsAt: number,
): Promise<FinishedCommand> {
  const printed =
    refused.outputFile === undefined ? undefined : await outputEndOf(refused.outputFile, startsAt);
  return {
    ...NOTHING_RAN,
    outcome: "could-not-run",
    output: [printed?.output.trimEnd(), ...refused.reasons].filter(Boolean).join("\n"),
    droppedOutputBytes: printed?.droppedOutputBytes ?? 0,
  };
}

/**
 * The last OUTPUT_LIMIT_BYTES of the file from byte `from` on, and how much of its start is left
 * out.
 */
async function outputEndOf(
  file: string,
  from: number,
): Promise<Pick<FinishedCommand, "output" | "droppedOutputBytes">> {
  const handle = await open(file, "r").catch(() => undefined);
  if (handle === undefined) return { output: "", droppedOutputBytes: 0 };
  try {
    const { size } = await handle.stat();
    const start = Math.max(from, size - OUTPUT_LIMIT_BYTES);
    const buffer = Buffer.alloc(size - start);
    await handle.read(buffer, 0, buffer.length, start);
    return { output: buffer.toString("utf8"), droppedOutputBytes: start - from };
  } finally {
    await handle.close();
  }
}
