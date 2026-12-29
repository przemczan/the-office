import { Controller, Get, Param, UseFilters } from "@nestjs/common";
import type { ProjectSharedCache } from "@the-office/contracts";
import { SharedCacheFills } from "../../application/shared-cache-fills.js";
import { toProjectSharedCacheResponse } from "./project-shared-cache-response.js";
import { RunEnvironmentRefusalsFilter } from "./run-environment-refusals.filter.js";

/** A Project's Shared cache, for its page; what the user does with it are Office actions. */
@Controller("projects/:id/shared-cache")
@UseFilters(RunEnvironmentRefusalsFilter)
export class ProjectSharedCacheController {
  constructor(private readonly fills: SharedCacheFills) {}

  @Get()
  async read(@Param("id") id: string): Promise<ProjectSharedCache> {
    return toProjectSharedCacheResponse(await this.fills.read(id));
  }
}
