import { Controller, Get, Param, Post, UseFilters } from "@nestjs/common";
import type { ProjectBuildCache as ProjectBuildCacheResponse } from "@the-office/contracts";
import { BuildCaches, type ProjectBuildCache } from "../../application/build-caches.js";
import { RunEnvironmentRefusalsFilter } from "./run-environment-refusals.filter.js";

/**
 * A Project's build cache volume, for its page. Clear is the user's alone, as it loses the Android
 * debug signing key (spec §6, "The user's alone"), so it is no Office action.
 */
@Controller("projects/:id/build-cache")
@UseFilters(RunEnvironmentRefusalsFilter)
export class ProjectBuildCacheController {
  constructor(private readonly buildCaches: BuildCaches) {}

  @Get()
  async read(@Param("id") id: string): Promise<ProjectBuildCacheResponse> {
    return toResponse(await this.buildCaches.read(id));
  }

  @Post("clear")
  async clear(@Param("id") id: string): Promise<ProjectBuildCacheResponse> {
    return toResponse(await this.buildCaches.clear(id));
  }
}

function toResponse({ exists, sizeBytes }: ProjectBuildCache): ProjectBuildCacheResponse {
  return { exists, sizeBytes: sizeBytes ?? null };
}
