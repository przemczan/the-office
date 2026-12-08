import { Controller, Get, Param, ParseUUIDPipe, Query, UseFilters } from "@nestjs/common";
import {
  gitStateQuerySchema,
  initiativeGitStateSchema,
  projectGitStateSchema,
  taskGitStateSchema,
  type GitStateQuery,
  type InitiativeGitState,
  type ProjectGitState,
  type TaskGitState,
} from "@the-office/contracts";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { GitStateReading } from "../../application/git-state-reading.js";
import { WorkRefusalsFilter } from "./work-refusals.filter.js";

/**
 * A Task's, an Initiative's or a Project's git state (spec §5.5, "Git state by Office tools"), as
 * `read_git_state` answers it; `?fetch=true` fetches the base branch's remote first. An unknown id
 * answers 404.
 */
@Controller()
@UseFilters(WorkRefusalsFilter)
export class GitStateController {
  constructor(private readonly reading: GitStateReading) {}

  @Get("tasks/:id/git-state")
  async ofTask(
    @Param("id", ParseUUIDPipe) id: string,
    @Query(new ContractPipe(gitStateQuerySchema)) { fetch }: GitStateQuery,
  ): Promise<TaskGitState> {
    return taskGitStateSchema.parse(await this.reading.ofTask(id, { fetch }));
  }

  @Get("initiatives/:id/git-state")
  async ofInitiative(
    @Param("id", ParseUUIDPipe) id: string,
    @Query(new ContractPipe(gitStateQuerySchema)) { fetch }: GitStateQuery,
  ): Promise<InitiativeGitState> {
    return initiativeGitStateSchema.parse(await this.reading.ofInitiative(id, { fetch }));
  }

  /** Project ids aren't all UUIDs (a Project's id is any string The Office gave it). */
  @Get("projects/:id/git-state")
  async ofProject(
    @Param("id") id: string,
    @Query(new ContractPipe(gitStateQuerySchema)) { fetch }: GitStateQuery,
  ): Promise<ProjectGitState> {
    return projectGitStateSchema.parse(await this.reading.ofProject(id, { fetch }));
  }
}
