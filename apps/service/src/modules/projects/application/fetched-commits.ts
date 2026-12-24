import { Injectable } from "@nestjs/common";
import type { Project } from "../domain/project.js";
import { Git } from "../ports/git.js";
import { ProjectCommandRunner } from "./project-command-runner.js";

/** Commits the code host names, brought into the Project's repository when it lacks them. */
@Injectable()
export class FetchedCommits {
  constructor(
    private readonly git: Git,
    private readonly commands: ProjectCommandRunner,
  ) {}

  /**
   * Whether the repository has the commit, once fetched from the base branch's remote when it
   * didn't. Throws when the fetch fails, so a network fault is never read as "no such commit".
   */
  async has(project: Project, commit: string): Promise<boolean> {
    if (await this.isKnown(project, commit)) return true;
    const upstream = await this.git.upstreamOf(project.path, project.baseBranch);
    if (upstream === undefined) return false;
    await this.git.fetchRemote(
      project.path,
      upstream.remote,
      this.commands.variablesFor(project.environment),
    );
    return this.isKnown(project, commit);
  }

  private async isKnown(project: Project, commit: string): Promise<boolean> {
    return (await this.git.findCommit(project.path, commit)) !== undefined;
  }
}
