import { Controller, Get, UseFilters } from "@nestjs/common";
import type { Waits } from "@the-office/contracts";
import { WaitService } from "../../application/wait-service.js";
import { toWaitsResponse } from "./wait-responses.js";
import { WorkRefusalsFilter } from "./work-refusals.filter.js";

/**
 * The waits between Ideas and Initiatives, read (spec 2.1.4, "Waits for"); adding and removing one
 * are the Office actions `add_wait` and `remove_wait` (`WorkOfficeActionsController`).
 */
@Controller("waits")
@UseFilters(WorkRefusalsFilter)
export class WaitsController {
  constructor(private readonly waits: WaitService) {}

  /** Every wait, across Projects, the oldest added first, each with whether it still holds. */
  @Get()
  async list(): Promise<Waits> {
    return toWaitsResponse(await this.waits.waits());
  }
}
