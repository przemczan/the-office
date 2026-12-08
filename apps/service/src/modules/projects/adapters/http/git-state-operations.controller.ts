import { Controller, Get, Param, UseFilters } from "@nestjs/common";
import { GIT_STATE_OPERATIONS_SHOWN, type GitStateOperations } from "@the-office/contracts";
import { GitStateOperations as ProjectGitStateOperations } from "../../application/git-state-operations.js";
import { toNamedGitStateOperationResponse } from "./git-state-operation-response.js";
import { ProjectRefusalsFilter } from "./project-refusals.filter.js";

@Controller("projects/:id/git-state-operations")
@UseFilters(ProjectRefusalsFilter)
export class GitStateOperationsController {
  constructor(private readonly operations: ProjectGitStateOperations) {}

  /** The Project's newest git-state operations, newest first, with their users named. */
  @Get()
  async newest(@Param("id") id: string): Promise<GitStateOperations> {
    const operations = await this.operations.newestOf(id, GIT_STATE_OPERATIONS_SHOWN);
    return { operations: operations.map(toNamedGitStateOperationResponse) };
  }
}
