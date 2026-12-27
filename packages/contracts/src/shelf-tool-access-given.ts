import { z } from "zod";
import {
  shelfToolAccessKeySchema,
  shelfToolAccessSettingSchema,
  shelfToolGiverSchema,
  shelfToolRowInstalledAppsSchema,
  shelfToolRowPeopleSchema,
  shelfToolRowProjectsSchema,
} from "./shelf-tools.js";

/**
 * What someone gave a tool at once, in its record (spec 2.19, "The record"). Taking access back gives
 * nothing, so it has none.
 */
export const shelfToolRecordAccessSchema = z.object({
  kind: z.literal("access"),
  id: z.uuid(),
  at: z.iso.datetime(),
  givenBy: shelfToolGiverSchema,
  /** The version it was given to. */
  version: z.int().positive(),
  /** Whether they allowed a version that waited, which this put in use. */
  allowedVersion: z.boolean(),
  /** Each row given or widened, as it was then; none for a version allowed with nothing more. */
  rows: z.array(
    z.object({
      key: shelfToolAccessKeySchema,
      setting: shelfToolAccessSettingSchema.exclude(["off"]),
      /** Null for a row that takes none, or had none picked; the same for the two below. */
      projects: shelfToolRowProjectsSchema.nullable(),
      installedApps: shelfToolRowInstalledAppsSchema.nullable(),
      people: shelfToolRowPeopleSchema.nullable(),
    }),
  ),
  /** The sites allowed with it. */
  sites: z.union([z.array(z.string()), z.literal("whole-internet")]),
});
export type ShelfToolRecordAccess = z.infer<typeof shelfToolRecordAccessSchema>;
