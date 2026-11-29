import { Controller, Get, UseFilters } from "@nestjs/common";
import type { SavedDropReason as SavedDropReasonResponse } from "@the-office/contracts";
import { SavedDropReasonService } from "../../application/saved-drop-reason-service.js";
import { toSavedDropReasonResponse } from "./work-responses.js";
import { WorkRefusalsFilter } from "./work-refusals.filter.js";

/** Settings › Drop reasons: the Office-wide list offered under Reason at every Drop. */
@Controller("drop-reasons")
@UseFilters(WorkRefusalsFilter)
export class SavedDropReasonsController {
  constructor(private readonly dropReasons: SavedDropReasonService) {}

  /** Every Saved Drop reason, the last used first, those not used yet by when added. */
  @Get()
  async list(): Promise<SavedDropReasonResponse[]> {
    return (await this.dropReasons.list()).map(toSavedDropReasonResponse);
  }
}
