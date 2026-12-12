import { Controller, Get } from "@nestjs/common";
import type {
  InUse,
  RunEnvironmentOfficeLimits as RunEnvironmentOfficeLimitsResponse,
} from "@the-office/contracts";
import { RunEnvironmentOfficeLimits } from "../../application/run-environment-office-limits.js";
import { RunEnvironmentSlots } from "../../application/run-environment-slots.js";
import { toResponse } from "./run-environment-office-limits-responses.js";

/**
 * Settings › Office limits' Run environments card, read here with how many run environments hold a
 * slot now; its change is an Office action (`SET_RUN_ENVIRONMENT_LIMITS_ACTION`, routed by
 * `RunEnvironmentOfficeActionsController`).
 */
@Controller()
export class RunEnvironmentOfficeLimitsController {
  constructor(
    private readonly officeLimits: RunEnvironmentOfficeLimits,
    private readonly slots: RunEnvironmentSlots,
  ) {}

  @Get("settings/run-environments")
  async read(): Promise<RunEnvironmentOfficeLimitsResponse> {
    return toResponse(await this.officeLimits.read());
  }

  @Get("run-environments/in-use")
  inUse(): InUse {
    return { inUse: this.slots.inUse() };
  }
}
