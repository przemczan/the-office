import { isAbsolute, relative, sep } from "node:path";
import { Injectable, Logger, type OnApplicationBootstrap } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import {
  ExternalCalls,
  type ProjectHint,
} from "../../../platform/external-calls/external-calls.js";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";
import type { Project } from "../domain/project.js";
import { ProjectAdded, ProjectRenamed } from "../domain/project-events.js";
import type { RepositoryOnHost } from "../ports/code-host.js";
import { ProjectRepository } from "../ports/project-repository.js";
import { CodeHosts } from "./code-hosts.js";
import { ProjectIssueHosts } from "./project-issue-hosts.js";

interface KnownProject {
  readonly name: string;
  readonly path: string;
  /** Its repository on its code host, as `owner/name`; null for none, undefined until it is read. */
  readonly repository: string | null | undefined;
}

/**
 * Names the Project an external call is for (spec §5.3) from memory alone: a lookup runs on every
 * call, so it starts no query and no git. The Projects are read once as The Office starts, in the
 * background, and kept current by their events and by what `ProjectIssueHosts` reads of their
 * remotes.
 */
@Injectable()
export class ExternalCallProjects implements OnApplicationBootstrap {
  private readonly logger = new Logger(ExternalCallProjects.name);
  private readonly known = new Map<string, KnownProject>();

  constructor(
    private readonly externalCalls: ExternalCalls,
    private readonly projects: ProjectRepository,
    private readonly issueHosts: ProjectIssueHosts,
    private readonly codeHosts: CodeHosts,
    private readonly events: EventBus,
    private readonly officeData: OfficeDataDirectory,
  ) {}

  onApplicationBootstrap(): void {
    this.externalCalls.findProjectsWith((hint) => this.nameOf(hint));
    this.issueHosts.onRemoteRead((project, remoteUrl) => this.remoteRead(project, remoteUrl));
    this.events.subscribe(ProjectAdded, ({ project }) => {
      this.add(project);
      void this.readRepository(project).catch((error: unknown) => this.warn(error));
    });
    this.events.subscribe(ProjectRenamed, ({ projectId, name }) =>
      this.change(projectId, { name }),
    );
    void this.fill().catch((error: unknown) => this.warn(error));
  }

  /** Reads every Project, then the repository of each from its git config. */
  async fill(): Promise<void> {
    const projects = await this.projects.list();
    for (const project of projects) this.add(project);
    for (const project of projects) await this.readRepository(project);
  }

  /** Undefined when no Project fits, or more than one does. */
  nameOf(hint: ProjectHint): string | undefined {
    if ("projectId" in hint) return this.known.get(hint.projectId)?.name;
    if ("folder" in hint) return this.ofFolder(hint.folder)?.name;
    return this.ofRepository(hint.repository)?.name;
  }

  private ofFolder(folder: string): KnownProject | undefined {
    const [worktreeOf] = insideOf(this.officeData.folder("worktrees"), folder) ?? [];
    if (worktreeOf !== undefined) return this.known.get(worktreeOf);
    const around = [...this.known.values()].filter(({ path }) => insideOf(path, folder));
    // A Project's folder may lie inside another's: the nearest one is the folder's.
    const nearest = Math.max(...around.map(({ path }) => path.length));
    return onlyOneOf(around.filter(({ path }) => path.length === nearest));
  }

  private ofRepository(repository: RepositoryOnHost): KnownProject | undefined {
    const all = [...this.known.values()];
    // A Project not read yet may share the repository.
    if (all.some((project) => project.repository === undefined)) return undefined;
    const wanted = fullNameOf(repository);
    return onlyOneOf(all.filter((project) => project.repository === wanted));
  }

  private warn(error: unknown): void {
    this.logger.warn(
      `The Projects external calls are for couldn't be read: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  private add({ id, name, path }: Project): void {
    this.known.set(id, { name, path, repository: this.known.get(id)?.repository });
  }

  private async readRepository(project: Project): Promise<void> {
    const onHost = await this.issueHosts.of(project).catch(() => undefined);
    this.remoteRead(project, onHost?.remoteUrl);
  }

  private remoteRead(project: Project, remoteUrl: string | undefined): void {
    const repository =
      remoteUrl === undefined ? undefined : this.codeHosts.of(remoteUrl)?.repositoryOf(remoteUrl);
    this.change(project.id, { repository: repository ? fullNameOf(repository) : null });
  }

  private change(projectId: string, changed: Partial<KnownProject>): void {
    const project = this.known.get(projectId);
    if (project) this.known.set(projectId, { ...project, ...changed });
  }
}

/** The path from `outer` to `folder` by its parts, empty for `outer` itself; undefined outside it. */
function insideOf(outer: string, folder: string): readonly string[] | undefined {
  const path = relative(outer, folder);
  if (path === "") return [];
  const parts = path.split(sep);
  return parts[0] === ".." || isAbsolute(path) ? undefined : parts;
}

function onlyOneOf(projects: readonly KnownProject[]): KnownProject | undefined {
  return projects.length === 1 ? projects[0] : undefined;
}

/** Without case, as a code host's names have none. */
function fullNameOf({ owner, name }: RepositoryOnHost): string {
  return `${owner}/${name}`.toLowerCase();
}
