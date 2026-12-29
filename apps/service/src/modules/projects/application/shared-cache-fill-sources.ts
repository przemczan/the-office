import { createHash } from "node:crypto";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { Injectable } from "@nestjs/common";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";
import { OutputMask } from "../domain/output-mask.js";
import type { ProjectEnvironment } from "../domain/project-environment.js";
import { ProjectNotFound } from "../domain/project-not-found.js";
import type { Project } from "../domain/project.js";
import type { SharedCacheSetting } from "../domain/shared-cache-setting.js";
import { Git } from "../ports/git.js";
import { ProjectRepository } from "../ports/project-repository.js";
import type { ActionRunCommandLine } from "./action-run-checkouts.js";
import { DetachedCheckouts } from "./detached-checkouts.js";
import { ProjectCommandRunner } from "./project-command-runner.js";
import { TaskBases } from "./task-bases.js";
import { runEnvironmentInstallOf, type RunEnvironmentInstall } from "./task-run-environments.js";
import { runnableCommandsOf } from "./test-targets.js";

/** Always counts with the files that start a fill: its user and mounts decide what a cache is. */
const DEFINITION_FOLDER = ".devcontainer";

/** What a fill of a Project's Shared cache runs with, as the Project is now. */
export interface SharedCacheFillSource {
  readonly projectId: string;
  readonly projectName: string;
  readonly runEnvironmentOn: boolean;
  readonly setting: SharedCacheSetting;
  /** The commands before it, then the command itself last; none while no command is chosen. */
  readonly commands: readonly ActionRunCommandLine[];
  /** The keys the setting names that the Project no longer has, or has blank. */
  readonly missingCommands: readonly string[];
  readonly environment: ProjectEnvironment;
  /** Hides each of the Project's Secret variables as `[secret NAME]`. */
  readonly mask: OutputMask;
  readonly install: RunEnvironmentInstall;
}

/**
 * What Run environments reads of a Project to fill its Shared cache (spec §5.5, "The Shared
 * cache"): its setting and commands, what the files that start a fill are at a commit, and the
 * fill's own checkout of the base branch, `<office-data>/shared-cache-fills/<fill id>/`, with its
 * log beside it.
 */
@Injectable()
export class SharedCacheFillSources {
  private readonly checkouts: DetachedCheckouts;
  private readonly parent: string;

  constructor(
    private readonly projects: ProjectRepository,
    taskBases: TaskBases,
    private readonly git: Git,
    commands: ProjectCommandRunner,
    officeData: OfficeDataDirectory,
  ) {
    this.parent = officeData.folder("shared-cache-fills");
    this.checkouts = new DetachedCheckouts(
      taskBases,
      git,
      commands,
      this.parent,
      "a Shared cache fill's",
    );
  }

  async all(): Promise<readonly SharedCacheFillSource[]> {
    return (await this.projects.list()).map(sourceOf);
  }

  /** Undefined when there is no such Project. */
  async find(projectId: string): Promise<SharedCacheFillSource | undefined> {
    const project = await this.projects.find(projectId);
    return project && sourceOf(project);
  }

  /**
   * What the files that start a fill are at `commit`, with `.devcontainer/`: another once one of
   * them changed, or the list did. Undefined with no files listed, as only the user starts a fill
   * then.
   */
  async digestAt(projectId: string, commit: string): Promise<string | undefined> {
    const project = await this.projectOf(projectId);
    const { files } = project.sharedCache;
    if (files.length === 0) return undefined;
    const roots = [DEFINITION_FOLDER, ...files];
    const tree = this.git.commitTree(project.path, commit);
    const paths = (await tree.filePaths())
      .filter((path) => roots.some((root) => path === root || path.startsWith(`${root}/`)))
      .toSorted();
    const digest = createHash("sha256").update(JSON.stringify(files.toSorted()));
    for (const path of paths) {
      const contents = createHash("sha256").update(await tree.bytesOf(path));
      digest.update(JSON.stringify([path, contents.digest("hex")]));
    }
    return digest.digest("hex");
  }

  /** The base branch's tip, fetched first. Refused (ProjectRefused) when git fails. */
  async freshBase(projectId: string): Promise<string> {
    const project = await this.projectOf(projectId);
    return this.checkouts.freshTip(project, project.baseBranch);
  }

  /** Writes the files of `commit`, a base branch's tip, into the fill's own checkout; answers it. */
  async checkOut(projectId: string, fillId: string, commit: string): Promise<string> {
    const project = await this.projectOf(projectId);
    const folder = join(this.parent, fillId);
    await mkdir(this.parent, { recursive: true });
    await this.checkouts.exportInto(project, project.baseBranch, commit, folder);
    return folder;
  }

  logFileOf(fillId: string): string {
    return join(this.parent, `${fillId}.log`);
  }

  /** Removes the fill's checkout and log; ones already gone are no failure. */
  async remove(fillId: string): Promise<void> {
    await this.checkouts.remove(join(this.parent, fillId));
    await rm(this.logFileOf(fillId), { force: true });
  }

  /** As The Office starts, before any fill: removes what the fills its stop cut off left. */
  async sweep(): Promise<void> {
    await rm(this.parent, { recursive: true, force: true });
  }

  private async projectOf(projectId: string): Promise<Project> {
    const project = await this.projects.find(projectId);
    if (project === undefined) throw new ProjectNotFound(projectId);
    return project;
  }
}

function sourceOf(project: Project): SharedCacheFillSource {
  const { commandKey, commandsBefore } = project.sharedCache;
  const runnable = runnableCommandsOf(project).filter(({ commandLine }) => commandLine.trim());
  const keys = commandKey === null ? [] : [...commandsBefore, commandKey];
  return {
    projectId: project.id,
    projectName: project.name,
    runEnvironmentOn: project.runEnvironment === "on",
    setting: project.sharedCache,
    commands: keys.flatMap((key) =>
      runnable
        .filter((each) => each.key === key)
        .map(({ name, commandLine }) => ({ name, commandLine })),
    ),
    missingCommands: keys.filter((key) => !runnable.some((each) => each.key === key)),
    environment: project.environment,
    mask: OutputMask.of(project.environment),
    install: runEnvironmentInstallOf(project),
  };
}
