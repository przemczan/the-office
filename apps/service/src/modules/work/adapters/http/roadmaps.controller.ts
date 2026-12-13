import { Controller, Get, Param, UseFilters } from "@nestjs/common";
import type { Roadmap, RoadmapList } from "@the-office/contracts";
import { RoadmapService } from "../../application/roadmap-service.js";
import { toRoadmapListResponse, toRoadmapResponse } from "./roadmap-responses.js";
import { WorkRefusalsFilter } from "./work-refusals.filter.js";

/**
 * Roadmaps, read (spec 2.1.7); making, changing, archiving and restoring one, and adding and taking
 * out its items, are the Office actions of Initiatives › Roadmaps (`WorkOfficeActionsController`).
 */
@Controller("roadmaps")
@UseFilters(WorkRefusalsFilter)
export class RoadmapsController {
  constructor(private readonly roadmaps: RoadmapService) {}

  /** Every Roadmap, archived ones too, the one made last first. */
  @Get()
  async list(): Promise<RoadmapList> {
    return toRoadmapListResponse(await this.roadmaps.list());
  }

  /** The Roadmap with its items in dependency order, each with its state and waits. */
  @Get(":roadmapId")
  async read(@Param("roadmapId") roadmapId: string): Promise<Roadmap> {
    return toRoadmapResponse(await this.roadmaps.read(roadmapId));
  }
}
