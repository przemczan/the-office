import { z } from "zod";
import { webEventSchema } from "./events.js";
import { officeAction } from "./office-actions.js";

/**
 * How a Project's Shared cache is filled (spec 5.5, "The Shared cache"): which of its commands
 * fills it, and the files whose change on the base branch starts a fill.
 */
export const sharedCacheSettingSchema = z.object({
  /** The key of the Project's command that fills it; null while none is chosen. */
  commandKey: z.string().min(1).nullable(),
  /** The keys of the commands run before it, in order, `install` for the install command. */
  commandsBefore: z.array(z.string().min(1)),
  /** Files and folders inside the repository, as paths from its root; none: filled only when asked. */
  files: z.array(z.string().min(1)),
});
export type SharedCacheSetting = z.infer<typeof sharedCacheSettingSchema>;

/** What a Project's Shared cache holds now. */
export const sharedCacheContentsSchema = z.object({
  filledAt: z.iso.datetime(),
  /** The base branch's commit it was filled from. */
  commit: z.string(),
  sizeBytes: z.int().min(0),
  /** The names of its volumes, as the compose file has them. */
  volumes: z.array(z.string()),
});
export type SharedCacheContents = z.infer<typeof sharedCacheContentsSchema>;

/** Where the Project's fill is: `waiting` until no Stage needs the run environment. */
export const sharedCacheFillSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("none") }),
  z.object({ state: z.literal("waiting") }),
  z.object({ state: z.literal("running"), startedAt: z.iso.datetime() }),
]);
export type SharedCacheFill = z.infer<typeof sharedCacheFillSchema>;

/** A Project's Shared cache, as its page shows it (GET /projects/:id/shared-cache). */
export const projectSharedCacheSchema = z.object({
  setting: sharedCacheSettingSchema,
  /** Null while it was never filled, or since it was cleared. */
  contents: sharedCacheContentsSchema.nullable(),
  fill: sharedCacheFillSchema,
  /** Why the last fill failed, with the end of its output, masked; null once one passed. */
  lastFailure: z
    .object({ failedAt: z.iso.datetime(), because: z.string(), output: z.string() })
    .nullable(),
});
export type ProjectSharedCache = z.infer<typeof projectSharedCacheSchema>;

const projectIdInput = z.string().min(1).describe("The id of the Project.");

const sharedCacheAction = {
  area: "projectsAndSettings",
  group: "projectSettings",
  offLimitsToTools: true,
  subject: ({ projectId }: { projectId: string }) => ({ kind: "project" as const, id: projectId }),
} as const;

/** Office action: how a Project's Shared cache is filled; Projects carries it out. */
export const CHANGE_SHARED_CACHE_ACTION = officeAction({
  name: "change_shared_cache",
  title: "Change how a Project's Shared cache is filled",
  description:
    "Sets whole how the Project's Shared cache is filled from its base branch: the Project's command that fills it (null for none, so it is never filled), the commands run before it, and the files whose change on the base branch starts a fill (none: it is filled only when asked).",
  input: z.object({
    projectId: projectIdInput,
    commandKey: sharedCacheSettingSchema.shape.commandKey.describe(
      "The key of the Project's command that fills it; null for none.",
    ),
    commandsBefore: sharedCacheSettingSchema.shape.commandsBefore.describe(
      "The keys of the commands run before it, in order; install for the install command.",
    ),
    files: sharedCacheSettingSchema.shape.files.describe(
      "Files and folders whose change on the base branch starts a fill, as paths from the repository's root. .devcontainer/ always counts with them.",
    ),
  }),
  answer: sharedCacheSettingSchema,
  route: { method: "PUT", path: "/projects/:projectId/shared-cache" },
  ...sharedCacheAction,
});

/** Office action: Fill now. */
export const FILL_SHARED_CACHE_ACTION = officeAction({
  name: "fill_shared_cache",
  title: "Fill a Project's Shared cache now",
  description:
    "Asks for a fill of the Project's Shared cache from its base branch, which starts as soon as no Stage needs the run environment; the one it has is used until the fill has passed. Answers the Shared cache as it is now.",
  input: z.object({ projectId: projectIdInput }),
  answer: projectSharedCacheSchema,
  route: { method: "POST", path: "/projects/:projectId/shared-cache/fill" },
  status: 201,
  ...sharedCacheAction,
});

/** Office action: Clear. */
export const CLEAR_SHARED_CACHE_ACTION = officeAction({
  name: "clear_shared_cache",
  title: "Clear a Project's Shared cache",
  description:
    "Removes what the Project's Shared cache holds, never a Task's own copy of it: new Tasks start with empty caches until the next fill. Answers the Shared cache as it is now.",
  input: z.object({ projectId: projectIdInput }),
  answer: projectSharedCacheSchema,
  route: { method: "POST", path: "/projects/:projectId/shared-cache/clear" },
  status: 201,
  ...sharedCacheAction,
});

/** A Project's Shared cache, its fill or its setting changed, so its page reads it again. */
export const sharedCacheWebEventSchema = z.discriminatedUnion("type", [
  webEventSchema.extend({ type: z.literal("shared-cache.changed"), projectId: z.string() }),
]);
export type SharedCacheWebEvent = z.infer<typeof sharedCacheWebEventSchema>;
