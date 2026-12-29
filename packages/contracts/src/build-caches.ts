import { z } from "zod";

/**
 * A Project's build cache volume (spec 5.5, "The build cache volume"), as its page shows it
 * (GET /projects/:id/build-cache); POST /projects/:id/build-cache/clear answers it once cleared.
 */
export const projectBuildCacheSchema = z.object({
  /** Whether there is one: a Build to install build in the run environment makes it. */
  exists: z.boolean(),
  /** Null with no volume, and while The Office has no image of the Project's to read it with. */
  sizeBytes: z.int().min(0).nullable(),
});
export type ProjectBuildCache = z.infer<typeof projectBuildCacheSchema>;
