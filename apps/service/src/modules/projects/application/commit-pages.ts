import { Injectable } from "@nestjs/common";
import { ProjectRepository } from "../ports/project-repository.js";
import { ProjectIssueHosts } from "./project-issue-hosts.js";

/** Where a Project's commits are shown on its code host. */
@Injectable()
export class CommitPages {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly hosts: ProjectIssueHosts,
  ) {}

  /**
   * The page of each commit on the Project's code host, by the commit, without asking the host;
   * empty when no host The Office knows holds the Project's repository.
   */
  async urlsOf(
    projectId: string,
    commits: readonly string[],
  ): Promise<ReadonlyMap<string, string>> {
    const project = commits.length === 0 ? undefined : await this.projects.find(projectId);
    const onHost = project && (await this.hosts.of(project));
    if (!onHost) return new Map();
    return new Map(
      commits.flatMap((commit) => {
        const url = onHost.host.commitUrl(onHost.remoteUrl, commit);
        return url === undefined ? [] : [[commit, url] as const];
      }),
    );
  }
}
