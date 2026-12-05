import { Controller, Get, Param, UseFilters } from "@nestjs/common";
import type {
  WorkstationCommandRun as WorkstationCommandRunResponse,
  WorkstationCommandRuns,
} from "@the-office/contracts";
import { WorkstationCommands } from "../../application/workstation-commands.js";
import type { WorkstationCommandRunRecord } from "../../domain/workstation-command-run.js";
import { ProjectRefusalsFilter } from "./project-refusals.filter.js";

@Controller("projects/:id/workstation-commands")
@UseFilters(ProjectRefusalsFilter)
export class WorkstationCommandsController {
  constructor(private readonly workstationCommands: WorkstationCommands) {}

  /** The Project's newest Workstation commands, newest first. */
  @Get()
  async newest(@Param("id") id: string): Promise<WorkstationCommandRuns> {
    return { runs: (await this.workstationCommands.newest(id)).map(toResponse) };
  }
}

function toResponse(run: WorkstationCommandRunRecord): WorkstationCommandRunResponse {
  return {
    id: run.id,
    projectId: run.projectId,
    commandLine: run.commandLine,
    why: run.why,
    askedBy: run.askedBy,
    ...(run.approvedBy !== undefined && { approvedBy: run.approvedBy }),
    threadId: run.threadId,
    ...(run.taskId !== undefined && { taskId: run.taskId }),
    startedAt: run.startedAt.toISOString(),
    durationMs: run.durationMs,
    outcome: run.outcome,
    ...(run.exitCode !== undefined && { exitCode: run.exitCode }),
    output: run.output,
  };
}
