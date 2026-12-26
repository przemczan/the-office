import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { Injectable } from "@nestjs/common";
import { OFFICE_ENV_FILE } from "../../../platform/config/office-env-file.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";
import { currentOperatingSystem } from "../../../platform/os/current-operating-system.js";
import { RefusedFolders } from "../../engine/index.js";
import { OutputMask } from "../domain/output-mask.js";
import { UNCHANGED_ENVIRONMENT } from "../domain/project-environment.js";
import { ProjectRefused } from "../domain/project-refused.js";
import { WorkstationCommandFinished } from "../domain/workstation-command-events.js";
import type { WorkstationCommandRunRecord } from "../domain/workstation-command-run.js";
import {
  workstationCommandProblems,
  type WorkstationCommandContext,
} from "../domain/workstation-command-rules.js";
import { CommandRunner } from "../ports/command-runner.js";
import { WorkstationCommandRunRepository } from "../ports/workstation-command-run-repository.js";
import { commandEnvironment } from "./command-environment.js";
import { commandRunOf } from "./project-command-runner.js";
import { ProjectService } from "./project-service.js";

/** How many runs `newest` lists; held twice with contracts' `WORKSTATION_COMMAND_RUNS_LISTED`, kept equal by a test. */
export const RUNS_LISTED = 20;

/** How long a Workstation command may run before it is ended. */
const TIMEOUT_MS = 30 * 60_000;

/** A Workstation command to run, with who asked for it and who approved it. */
export interface WorkstationCommandRequest {
  readonly projectId: string;
  readonly commandLine: string;
  readonly why: string;
  readonly askedBy: { readonly roleKey: string; readonly name: string };
  /** By name; absent when the call was Allowed. */
  readonly approvedBy?: string;
  readonly threadId: string;
  readonly taskId?: string;
  readonly signal?: AbortSignal;
}

/**
 * Workstation commands (spec §5.5): one shell command an Agent runs on the workstation to repair a
 * Project's environment, such as installing a tool. It runs on the host as The Office's user, in the
 * home folder, in the stripped environment (none of The Office's own variables, none of the
 * Project's), with the Project's Secret values hidden in the output kept.
 */
@Injectable()
export class WorkstationCommands {
  private readonly operatingSystem = currentOperatingSystem();

  constructor(
    private readonly projects: ProjectService,
    private readonly runner: CommandRunner,
    private readonly runs: WorkstationCommandRunRepository,
    private readonly events: EventBus,
    private readonly officeData: OfficeDataDirectory,
    private readonly refusedFolders: RefusedFolders,
  ) {}

  /**
   * Every reason the command line is refused for this Project; none means it may be asked for.
   * Throws `ProjectNotFound` for a Project The Office doesn't know.
   */
  async problemsOf(projectId: string, commandLine: string): Promise<string[]> {
    await this.projects.read(projectId);
    const projectFolders = (await this.projects.list()).map((project) => project.path);
    return workstationCommandProblems(commandLine, this.contextOf(projectFolders));
  }

  /**
   * Runs it, saves the run and announces it. Refuses with the reasons, running nothing, when
   * `problemsOf` finds any: the tool asks first, and this holds the line again.
   */
  async run(request: WorkstationCommandRequest): Promise<WorkstationCommandRunRecord> {
    const project = await this.projects.read(request.projectId);
    const problems = await this.problemsOf(request.projectId, request.commandLine);
    if (problems.length > 0) throw new ProjectRefused(problems);
    const startedAt = new Date();
    const mask = OutputMask.of(project.environment);
    const finished = await this.runner.run({
      commandLine: request.commandLine,
      folder: homedir(),
      environment: commandEnvironment(process.env, UNCHANGED_ENVIRONMENT, this.operatingSystem),
      timeoutMs: TIMEOUT_MS,
      signal: request.signal,
      mask,
      inAgentBash: true,
    });
    const run = commandRunOf(request.commandLine, finished, mask);
    const record: WorkstationCommandRunRecord = {
      id: randomUUID(),
      projectId: request.projectId,
      commandLine: request.commandLine,
      why: request.why,
      askedBy: request.askedBy,
      approvedBy: request.approvedBy,
      threadId: request.threadId,
      taskId: request.taskId,
      startedAt,
      durationMs: run.durationMs,
      outcome: run.outcome,
      exitCode: run.exitCode,
      output: run.wholeOutput,
    };
    await this.runs.save(record);
    await this.events.publish(
      new WorkstationCommandFinished(record.projectId, record.id, new Date()),
    );
    return record;
  }

  /** The Project's newest runs, newest first. */
  async newest(projectId: string): Promise<WorkstationCommandRunRecord[]> {
    await this.projects.read(projectId);
    return [...(await this.runs.newest(projectId, RUNS_LISTED))];
  }

  private contextOf(projectFolders: readonly string[]): WorkstationCommandContext {
    return {
      homeFolder: homedir(),
      // The user's secrets, a final check's data folder among them, and The Office's: the engines'
      // account folders, the identity's ssh key, the keys that sign in to Servers.
      secretPaths: [
        ...this.operatingSystem.secretPaths,
        ...this.refusedFolders.secretFolders(),
        this.officeData.folder("engines"),
        this.officeData.folder("identity"),
        this.officeData.folder("server-keys"),
      ],
      officeDataFolder: this.officeData.path,
      officeEnvFile: OFFICE_ENV_FILE,
      projectFolders,
      paths: this.operatingSystem.paths,
    };
  }
}
