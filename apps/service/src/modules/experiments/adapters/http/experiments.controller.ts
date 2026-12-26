import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
  UseFilters,
} from "@nestjs/common";
import {
  experimentFinalCheckSchema,
  type Experiment,
  type ExperimentEngine,
  type ExperimentFinalCheck,
  type ExperimentFinalCheckAnswer,
  type ExperimentMatchingFiles,
  type ExperimentRunOutput,
  type Experiments as ExperimentsResponse,
} from "@the-office/contracts";
import { z } from "zod";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { ExperimentStarts } from "../../application/experiment-starts.js";
import { Experiments } from "../../application/experiments.js";
import { FinalChecks } from "../../application/final-checks.js";
import { ExperimentRefusalsFilter } from "./experiment-refusals.filter.js";
import {
  experimentEngineResponse,
  experimentResponse,
  finalCheckResponse,
} from "./experiment-responses.js";

const engineQuerySchema = z.object({
  roleKey: z.string().min(1).optional(),
  engineId: z.string().min(1).optional(),
});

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
 * The Experiments (spec §2.21) as their pages read them, and the final check, the users' alone.
 * Setting one up, changing, copying, starting, stopping and removing it are Office actions
 * (`ExperimentOfficeActionsController`).
 */
@Controller()
@UseFilters(ExperimentRefusalsFilter)
export class ExperimentsController {
  constructor(
    private readonly experiments: Experiments,
    private readonly starts: ExperimentStarts,
    private readonly finalChecks: FinalChecks,
  ) {}

  @Get("experiments")
  async list(): Promise<ExperimentsResponse> {
    return { experiments: (await this.experiments.list()).map(experimentResponse) };
  }

  @Get("experiments/:id")
  async one(@Param("id", ParseUUIDPipe) id: string): Promise<Experiment> {
    return experimentResponse(await this.experiments.read(id));
  }

  @Get("experiments/:id/runs/:runId/output")
  async runOutput(
    @Param("id", ParseUUIDPipe) id: string,
    @Param("runId", ParseUUIDPipe) runId: string,
  ): Promise<ExperimentRunOutput> {
    const output = await this.starts.outputOf(id, runId);
    if (output === undefined) throw new NotFoundException("The Experiment has no such run.");
    return { output };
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
}
