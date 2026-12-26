import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseFilters,
} from "@nestjs/common";
import {
  experimentFinalCheckSchema,
  experimentTryChangesOfSchema,
  type Experiment,
  type ExperimentEngine,
  type ExperimentFinalCheck,
  type ExperimentFinalCheckAnswer,
  type ExperimentMatchingFiles,
  type ExperimentRunOutput,
  type ExperimentTries,
  type ExperimentTryChanges,
  type ExperimentTryDetail,
  type ExperimentTryTaskDraft,
  type Experiments as ExperimentsResponse,
} from "@the-office/contracts";
import { z } from "zod";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { RunOutputs } from "../../application/run-outputs.js";
import { RunningExperiments } from "../../application/running-experiments.js";
import { Experiments } from "../../application/experiments.js";
import { FinalChecks } from "../../application/final-checks.js";
import { TryReads } from "../../application/try-reads.js";
import { TryTasks } from "../../application/try-tasks.js";
import { ExperimentRefusalsFilter } from "./experiment-refusals.filter.js";
import {
  experimentEngineResponse,
  experimentResponse,
  finalCheckResponse,
} from "./experiment-responses.js";
import {
  experimentTryChangesResponse,
  experimentTryDetailResponse,
  experimentTryResponse,
  experimentTryTaskDraftResponse,
} from "./experiment-try-responses.js";

const engineQuerySchema = z.object({
  roleKey: z.string().min(1).optional(),
  engineId: z.string().min(1).optional(),
});

const tryChangesQuerySchema = z.object({ of: experimentTryChangesOfSchema.default("try") });

const matchingFilesQuerySchema = z.object({
  patterns: z
    .string()
    .transform((text, context): unknown => {
      try {
        return JSON.parse(text);
      } catch {
        context.addIssue({ code: "custom", message: "The patterns are JSON." });
        return z.NEVER;
      }
    })
    .pipe(z.array(z.string())),
});

/**
 * The Experiments (spec §2.21) as their pages read them, and the users' alone: the final check
 * and going on past the usage cap.
 * Setting one up, changing, copying, starting, stopping and removing it, and making a Task from a
 * try, are Office actions (`ExperimentOfficeActionsController`).
 */
@Controller()
@UseFilters(ExperimentRefusalsFilter)
export class ExperimentsController {
  constructor(
    private readonly experiments: Experiments,
    private readonly running: RunningExperiments,
    private readonly outputs: RunOutputs,
    private readonly finalChecks: FinalChecks,
    private readonly tryReads: TryReads,
    private readonly tryTasks: TryTasks,
  ) {}

  @Get("experiments")
  async list(): Promise<ExperimentsResponse> {
    return { experiments: (await this.experiments.list()).map(experimentResponse) };
  }

  @Get("experiments/:id")
  async one(@Param("id", ParseUUIDPipe) id: string): Promise<Experiment> {
    return experimentResponse(await this.experiments.read(id));
  }

  @Get("experiments/:id/tries")
  async tries(@Param("id", ParseUUIDPipe) id: string): Promise<ExperimentTries> {
    return { tries: (await this.tryReads.all(id)).map(experimentTryResponse) };
  }

  @Get("experiments/:id/tries/:number")
  async oneTry(
    @Param("id", ParseUUIDPipe) id: string,
    @Param("number", ParseIntPipe) number: number,
  ): Promise<ExperimentTryDetail> {
    return experimentTryDetailResponse(await this.tryReads.one(id, number));
  }

  @Get("experiments/:id/tries/:number/changes")
  async tryChanges(
    @Param("id", ParseUUIDPipe) id: string,
    @Param("number", ParseIntPipe) number: number,
    @Query(new ContractPipe(tryChangesQuerySchema)) { of }: z.output<typeof tryChangesQuerySchema>,
  ): Promise<ExperimentTryChanges> {
    return experimentTryChangesResponse(await this.tryReads.changes(id, number, of));
  }

  @Get("experiments/:id/tries/:number/task-draft")
  async tryTaskDraft(
    @Param("id", ParseUUIDPipe) id: string,
    @Param("number", ParseIntPipe) number: number,
  ): Promise<ExperimentTryTaskDraft> {
    return experimentTryTaskDraftResponse(await this.tryTasks.draft(id, number));
  }

  @Get("experiments/:id/runs/:runId/output")
  async runOutput(
    @Param("id", ParseUUIDPipe) id: string,
    @Param("runId", ParseUUIDPipe) runId: string,
  ): Promise<ExperimentRunOutput> {
    const output = await this.outputs.ofRun(id, runId);
    if (output === undefined) throw new NotFoundException("The Experiment has no such run.");
    return output;
  }

  @Get("projects/:projectId/experiments/engine")
  async engine(
    @Param("projectId") projectId: string,
    @Query(new ContractPipe(engineQuerySchema))
    { roleKey, engineId }: z.output<typeof engineQuerySchema>,
  ): Promise<ExperimentEngine> {
    const engine = await this.experiments.engineFor(projectId, {
      roleKey: roleKey ?? null,
      engineId: engineId ?? null,
    });
    return { engine: experimentEngineResponse(engine) };
  }

  @Get("projects/:projectId/experiments/matching-files")
  async matchingFiles(
    @Param("projectId") projectId: string,
    @Query(new ContractPipe(matchingFilesQuerySchema))
    { patterns }: z.output<typeof matchingFilesQuerySchema>,
  ): Promise<ExperimentMatchingFiles> {
    return { counts: await this.experiments.matchingFiles(projectId, patterns) };
  }

  @Post("experiments/:id/past-usage-cap")
  @HttpCode(200)
  async goOnPastUsageCap(@Param("id", ParseUUIDPipe) id: string): Promise<Experiment> {
    return experimentResponse(await this.running.goOnPastUsageCap(id));
  }

  @Get("experiments/:id/final-check")
  async finalCheck(@Param("id", ParseUUIDPipe) id: string): Promise<ExperimentFinalCheckAnswer> {
    return finalCheckResponse(await this.finalChecks.read(id));
  }

  @Put("experiments/:id/final-check")
  async saveFinalCheck(
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ContractPipe(experimentFinalCheckSchema)) finalCheck: ExperimentFinalCheck,
  ): Promise<ExperimentFinalCheckAnswer> {
    return finalCheckResponse(await this.finalChecks.save(id, finalCheck));
  }

  @Delete("experiments/:id/final-check")
  @HttpCode(204)
  removeFinalCheck(@Param("id", ParseUUIDPipe) id: string): Promise<void> {
    return this.finalChecks.remove(id);
  }

  @Post("experiments/:id/final-check/run")
  @HttpCode(200)
  async runFinalCheck(@Param("id", ParseUUIDPipe) id: string): Promise<ExperimentFinalCheckAnswer> {
    await this.running.runFinalCheck(id);
    return finalCheckResponse(await this.finalChecks.read(id));
  }

  @Post("experiments/:id/final-check/stop")
  @HttpCode(200)
  async stopFinalCheck(
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<ExperimentFinalCheckAnswer> {
    await this.running.stopFinalCheck(id);
    return finalCheckResponse(await this.finalChecks.read(id));
  }

  @Get("experiments/:id/final-check/runs/:runId/output")
  async finalCheckOutput(
    @Param("id", ParseUUIDPipe) id: string,
    @Param("runId", ParseUUIDPipe) runId: string,
  ): Promise<ExperimentRunOutput> {
    const output = await this.outputs.ofFinalCheckRun(id, runId);
    if (output === undefined) throw new NotFoundException("The final check has no such run.");
    return output;
  }
}
