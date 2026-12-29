import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseFilters,
} from "@nestjs/common";
import {
  stagesCheckRequestSchema,
  type StageRunCommandOutputs,
  type StageRunLiveOutput,
  type StagesCheck,
  type StagesCheckRequest,
  type TaskStages as TaskStagesResponse,
  type TaskTimeline as TaskTimelineResponse,
} from "@the-office/contracts";
import { z } from "zod";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { withGivenLimits } from "../../domain/flow.js";
import { TaskStagesService } from "../../application/task-stages-service.js";
import { TaskTimelines } from "../../application/task-timelines.js";
import { toStageProblemResponse, toTaskStagesResponse } from "./pipeline-responses.js";
import { StagesEditRefusalsFilter } from "./stages-edit-refusals.filter.js";
import { toTaskTimelineResponse } from "./task-timeline-responses.js";

const liveOutputQuerySchema = z.object({ from: z.coerce.number().int().min(0).default(0) });
type LiveOutputQuery = z.infer<typeof liveOutputQuerySchema>;

/** A Task's own Stages with their runs, for the Task page's Stages block and its editor. */
@Controller("tasks")
export class TaskStagesController {
  constructor(
    private readonly taskStages: TaskStagesService,
    private readonly timelines: TaskTimelines,
  ) {}

  @Get(":id/stages")
  async read(@Param("id", ParseUUIDPipe) id: string): Promise<TaskStagesResponse> {
    return toTaskStagesResponse(await this.taskStages.progress(id));
  }

  /** Where the hours of each of the Task's starts went (spec §2.1.8). */
  @Get(":id/timeline")
  async timeline(@Param("id", ParseUUIDPipe) id: string): Promise<TaskTimelineResponse> {
    const timeline = await this.timelines.of(id);
    if (!timeline) throw new NotFoundException(`There is no Task "${id}".`);
    return toTaskTimelineResponse(timeline);
  }

  /** What a run's commands printed, for the Stage history; apart from the Stages, read often. */
  @Get(":id/stage-runs/:runId/command-outputs")
  async commandOutputs(
    @Param("id", ParseUUIDPipe) id: string,
    @Param("runId", ParseUUIDPipe) runId: string,
  ): Promise<StageRunCommandOutputs> {
    const outputs = await this.taskStages.commandOutputs(id, runId);
    if (!outputs) throw new NotFoundException(`The Task has no Stage run "${runId}".`);
    return { outputs: [...outputs] };
  }

  /** What a running Script Stage's commands print, from byte `from` on, for the run details to follow. */
  @Get(":id/stage-runs/:runId/live-output")
  async liveOutput(
    @Param("id", ParseUUIDPipe) id: string,
    @Param("runId", ParseUUIDPipe) runId: string,
    @Query(new ContractPipe(liveOutputQuerySchema)) { from }: LiveOutputQuery,
  ): Promise<StageRunLiveOutput> {
    const output = await this.taskStages.liveOutput(id, runId, from);
    if (!output) throw new NotFoundException(`The Task has no Script Stage run "${runId}".`);
    return output;
  }

  /**
   * What saving the edited Stages would be refused for, as if the Task followed `pipelineId` when it
   * is given; it saves nothing.
   */
  @Post(":id/stages/check")
  @HttpCode(HttpStatus.OK)
  @UseFilters(StagesEditRefusalsFilter)
  async check(
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ContractPipe(stagesCheckRequestSchema)) { stages, pipelineId }: StagesCheckRequest,
  ): Promise<StagesCheck> {
    const problems = await this.taskStages.check(id, withGivenLimits(stages), pipelineId);
    return { problems: problems.map(toStageProblemResponse) };
  }
}
