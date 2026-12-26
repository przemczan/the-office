import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseFilters,
} from "@nestjs/common";
import {
  routineConfirmationSchema,
  routineScheduleSchema,
  type ProjectRoutines,
  type Routine as RoutineResponse,
  type RoutineConfirmation,
  type RoutineDueTimes,
  type RoutineEngines,
  type RoutineRuns as RoutineRunsResponse,
  type TaskRoutineFinding,
} from "@the-office/contracts";
import { z } from "zod";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { SignedIn, userOf } from "../../../../platform/http/signed-in-requests.js";
import { RoutineFindings } from "../../application/routine-findings.js";
import { RoutineRuns } from "../../application/routine-runs.js";
import { Routines } from "../../application/routines.js";
import { officeTimeZone } from "../office-time-zone.js";
import { RoutineRefusalsFilter } from "./routine-refusals.filter.js";
import {
  routineEngineResponse,
  routineResponse,
  routineRunResponse,
  taskRoutineFindingResponse,
} from "./routine-responses.js";

const enginesQuerySchema = z.object({ pipelineId: z.string().min(1) });

const dueTimesQuerySchema = z.object({
  schedule: z
    .string()
    .transform((text, context): unknown => {
      try {
        return JSON.parse(text);
      } catch {
        context.addIssue({ code: "custom", message: "The schedule is JSON." });
        return z.NEVER;
      }
    })
    .pipe(routineScheduleSchema),
  routineId: z.uuid().optional(),
});
type DueTimesQuery = z.output<typeof dueTimesQuerySchema>;

/**
 * A Project's Routines (spec §2.20) as its page reads them, and Confirm, the users' alone. Adding,
 * changing, switching, running and removing one are Office actions (`RoutineOfficeActionsController`).
 */
@Controller()
@UseFilters(RoutineRefusalsFilter)
export class RoutinesController {
  constructor(
    private readonly routines: Routines,
    private readonly runs: RoutineRuns,
    private readonly findings: RoutineFindings,
  ) {}

  @Get("projects/:projectId/routines")
  async list(@Param("projectId") projectId: string): Promise<ProjectRoutines> {
    const read = await this.routines.listOf(projectId);
    return { routines: read.map(routineResponse), timeZone: officeTimeZone() };
  }

  @Get("routines/:id")
  async one(@Param("id", ParseUUIDPipe) id: string): Promise<RoutineResponse> {
    return routineResponse(await this.routines.read(id));
  }

  @Get("routines/:id/runs")
  async runsOf(@Param("id", ParseUUIDPipe) id: string): Promise<RoutineRunsResponse> {
    const { runs, nextLooksFrom = null, commitUrls } = await this.runs.listForPage(id);
    return {
      runs: runs.map(routineRunResponse),
      nextLooksFrom,
      commitUrls: Object.fromEntries(commitUrls),
    };
  }

  @Get("tasks/:id/routine-finding")
  async findingOf(@Param("id", ParseUUIDPipe) id: string): Promise<TaskRoutineFinding> {
    return taskRoutineFindingResponse(await this.findings.originOf(id));
  }

  @Get("projects/:projectId/routines/engines")
  async engines(
    @Param("projectId") projectId: string,
    @Query(new ContractPipe(enginesQuerySchema))
    { pipelineId }: z.output<typeof enginesQuerySchema>,
  ): Promise<RoutineEngines> {
    const engines = await this.routines.enginesOf(projectId, pipelineId);
    return { engines: engines.map(routineEngineResponse) };
  }

  @Get("projects/:projectId/routines/due-times")
  async dueTimes(
    @Query(new ContractPipe(dueTimesQuerySchema)) { schedule, routineId }: DueTimesQuery,
  ): Promise<RoutineDueTimes> {
    const dueTimes = await this.routines.dueTimes(schedule, routineId);
    return { dueTimes: dueTimes.map((due) => due.toISOString()), timeZone: officeTimeZone() };
  }

  @Post("routines/:id/confirmation")
  @HttpCode(200)
  async confirm(
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ContractPipe(routineConfirmationSchema))
    { confirmablePartsSavedAt, switchOn }: RoutineConfirmation,
    @SignedIn() signedIn: SignedIn,
  ): Promise<RoutineResponse> {
    return routineResponse(
      await this.routines.confirm(id, userOf(signedIn), new Date(confirmablePartsSavedAt), {
        switchOn,
      }),
    );
  }
}
