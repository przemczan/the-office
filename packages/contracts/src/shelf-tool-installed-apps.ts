import { z } from "zod";
import {
  installedAppHealthSchema,
  installedAppMarkSchema,
  runEndingSchema,
} from "./installed-apps.js";

// What a Shelf tool reads of the Installed apps a user picked for it, with `office.installedApps`
// (spec 2.19.1, "Installed apps"): the calls, and answers that hold these fields and no others.
// Nothing of an app's Server is among them.

const appSchema = z.uuid();

/** Each call that reads Installed apps; `shelfToolCallSchema` takes them beside the others. */
export const shelfToolInstalledAppCallSchemas = [
  z.strictObject({ call: z.literal("installed-apps.list") }),
  z.strictObject({ call: z.literal("installed-apps.status"), app: appSchema }),
  z.strictObject({ call: z.literal("installed-apps.logs"), app: appSchema }),
] as const;

/** An app picked for the tool's status or its logs, or for both. */
const pickedAppSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  projectId: z.string(),
  projectName: z.string(),
  mark: installedAppMarkSchema,
  /** Whether the tool may read its status, and its logs. */
  status: z.boolean(),
  logs: z.boolean(),
});

const readingSchema = z.object({
  /** When it was read, up to 5 minutes ago. */
  readAt: z.iso.datetime(),
  /** How the app's command ended; null when that isn't known. */
  ending: runEndingSchema.nullable(),
  /** Why it didn't start or finish. */
  reason: z.string().nullable(),
  /** What the command printed, masked; null when it never ran. */
  output: z.string().nullable(),
});

/** What each call answers, by its name. */
export const shelfToolInstalledAppAnswerSchemas = {
  "installed-apps.list": z.object({ apps: z.array(pickedAppSchema).readonly() }),
  "installed-apps.status": readingSchema.extend({
    version: z.string().nullable(),
    health: installedAppHealthSchema,
  }),
  "installed-apps.logs": readingSchema,
} as const;

export type ShelfToolInstalledAppReadName = keyof typeof shelfToolInstalledAppAnswerSchemas;
export type ShelfToolInstalledAppAnswers = {
  readonly [Name in ShelfToolInstalledAppReadName]: z.infer<
    (typeof shelfToolInstalledAppAnswerSchemas)[Name]
  >;
};
