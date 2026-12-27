import { z } from "zod";
import { webEventSchema } from "./events.js";
import { officeAction } from "./office-actions.js";
import {
  SHELF_TOOL_ACCESS_KEYS,
  SHELF_TOOL_FILES_SETTINGS,
  SHELF_TOOL_MAKER_LACK_KEYS,
  shelfToolAccessEntry,
  type ShelfToolAccessKey,
} from "./shelf-tool-access-list.js";
import { shelfToolBackgroundSchema, shelfToolEventKindSchema } from "./shelf-tool-background.js";
import { shelfToolTokenLimitSchema } from "./shelf-tool-questions.js";
import { shelfToolScheduleSchema, shelfToolScheduleStateSchema } from "./shelf-tool-schedule.js";

/** How long a Shelf tool's name and its What it does may be. */
export const SHELF_TOOL_NAME_MAX_LENGTH = 60;
export const SHELF_TOOL_WHAT_IT_DOES_MAX_LENGTH = 160;
/** How long the line saying what a version changed may be. */
export const SHELF_TOOL_CHANGE_LINE_MAX_LENGTH = 200;

/** The path below which a Shelf tool's page is served, outside `/api` (spec 2.19, "How it is served"). */
export const TOOL_PAGES_PATH = "/tool-pages";

/** The icons a Shelf tool's mark may have, by their names in the design system. */
export const SHELF_TOOL_ICONS = [
  "wrench",
  "radar",
  "bell",
  "calendar",
  "clock",
  "timer",
  "list-checks",
  "list-todo",
  "notebook-pen",
  "bookmark",
  "book-open",
  "calculator",
  "ruler",
  "gauge",
  "thermometer",
  "chart-line",
  "chart-pie",
  "wallet",
  "receipt",
  "piggy-bank",
  "shopping-cart",
  "utensils",
  "coffee",
  "house",
  "lightbulb",
  "plug",
  "zap",
  "sun",
  "cloud",
  "trash-2",
  "car",
  "bike",
  "train-front",
  "plane",
  "map-pin",
  "globe",
  "languages",
  "palette",
  "image",
  "music",
  "film",
  "gamepad-2",
  "dice-5",
  "puzzle",
  "trophy",
  "dumbbell",
  "heart-pulse",
  "users",
  "star",
  "flag",
  "package",
  "rocket",
  "code",
  "terminal",
  "git-branch",
  "search",
] as const;
export const shelfToolIconSchema = z.enum(SHELF_TOOL_ICONS);
export type ShelfToolIcon = z.infer<typeof shelfToolIconSchema>;

/** The eight colours of a Shelf tool's mark. */
export const shelfToolColourSchema = z.enum([
  "blue",
  "green",
  "amber",
  "grey",
  "violet",
  "red",
  "pink",
  "teal",
]);
export type ShelfToolColour = z.infer<typeof shelfToolColourSchema>;

/** What the shelf shows a tool by: its name, its mark and its one line, which no version holds. */
export const shelfToolFaceSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  whatItDoes: z.string(),
  icon: shelfToolIconSchema,
  colour: shelfToolColourSchema,
});

/** A Shelf tool as its tile shows it. */
export const shelfToolSummarySchema = shelfToolFaceSchema.extend({
  state: z.enum(["on", "switched-off"]),
  /** Null while the first version still waits for the user. */
  versionInUse: z.int().positive().nullable(),
  /** The version that waits for the user's review, one at most (spec 2.19, "A version that waits for you"). */
  waitingVersion: z.int().positive().nullable(),
  /** Whether it runs in the background, on events or on a schedule; `stopped` by The Office, until a user starts it again. */
  backgroundState: z.enum(["off", "on", "stopped"]),
});
export type ShelfToolSummary = z.infer<typeof shelfToolSummarySchema>;

/** An example tool that comes with The Office, by its key (spec 2.19, "Examples"). */
export const exampleShelfToolSchema = shelfToolFaceSchema
  .omit({ id: true })
  .extend({ key: z.string() });
export type ExampleShelfTool = z.infer<typeof exampleShelfToolSchema>;

/**
 * GET /shelf-tools: every tool on the shelf, by name, the examples not on it, and how many are under
 * Removed tools.
 */
export const shelfToolListSchema = z.object({
  tools: z.array(shelfToolSummarySchema),
  examples: z.array(exampleShelfToolSchema),
  removedCount: z.int().nonnegative(),
});
export type ShelfToolList = z.infer<typeof shelfToolListSchema>;

export const shelfToolAccessKeySchema = z.enum(SHELF_TOOL_ACCESS_KEYS);
/**
 * `asked`, Asked first, is for a create, a change or a start of work, and a question: the user answers
 * each one before it is made.
 * Files has `read-only` and `read-and-write` in place of `allowed`.
 */
export const shelfToolAccessSettingSchema = z.enum([
  "off",
  "asked",
  "allowed",
  ...SHELF_TOOL_FILES_SETTINGS,
]);
export type ShelfToolAccessSetting = z.infer<typeof shelfToolAccessSettingSchema>;

function takesSetting(key: ShelfToolAccessKey, setting: ShelfToolAccessSetting | undefined) {
  return setting === undefined || shelfToolAccessEntry(key).settings.includes(setting);
}

const NOT_ITS_SETTING =
  "Only creating, changing and starting work and asking people can be set to Asked first, and only Files to Read only or Read and write.";

/** One access a version asks for, with the tool's own reason. */
export const shelfToolAskedAccessSchema = z.object({
  key: shelfToolAccessKeySchema,
  reason: z.string(),
  /** The most it asks for, which only Files says. */
  asks: z.enum(SHELF_TOOL_FILES_SETTINGS).optional(),
});
export type ShelfToolAskedAccess = z.infer<typeof shelfToolAskedAccessSchema>;

/** An internet site a version names, with the tool's own reason (spec 2.19.1, "Named sites"). */
export const shelfToolNamedSiteSchema = z.object({
  /** Its host name as a request sends it, `xn--…` for other letters, with a port that isn't 443. */
  site: z.string(),
  reason: z.string(),
});
export type ShelfToolNamedSite = z.infer<typeof shelfToolNamedSiteSchema>;

/** A secret a version names, which a user types and the tool never sees (spec 2.19.1, "Secrets"). */
export const shelfToolNamedSecretSchema = z.object({
  name: z.string(),
  /** The one site it is sent to: a named site, or a device of the home network by its `http` or `https` address. */
  site: z.string(),
  reason: z.string(),
  /** Whether it goes without encryption, as it does to a device over `http`. */
  sentInTheOpen: z.boolean(),
});
export type ShelfToolNamedSecret = z.infer<typeof shelfToolNamedSecretSchema>;

export const shelfToolVersionSecretSchema = shelfToolNamedSecretSchema.extend({
  /** Whether a value is set that this version may use; false for one it makes the user type again. */
  set: z.boolean(),
});
export type ShelfToolVersionSecret = z.infer<typeof shelfToolVersionSecretSchema>;

/** What a version's maker may not do themselves, though the version could (spec 2.19, "Authority and tools"). */
export const shelfToolMakerLackSchema = z.enum(["web", "secrets", ...SHELF_TOOL_MAKER_LACK_KEYS]);
export type ShelfToolMakerLack = z.infer<typeof shelfToolMakerLackSchema>;

/**
 * Why a version isn't used before a user reviewed it, beside asking for more than is allowed, which
 * the tool's access tells as it is now. `by` is who made the version or went back to it.
 */
export const shelfToolWaitReasonSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("maker-lacks"), lacks: z.array(shelfToolMakerLackSchema).min(1) }),
  z.object({ kind: z.literal("older-data"), by: z.string() }),
  z.object({ kind: z.literal("made-from-waiting"), version: z.int().positive() }),
]);
export type ShelfToolWaitReason = z.infer<typeof shelfToolWaitReasonSchema>;

/**
 * One Tool version in its tool's list: `changed` the line saying what changed, `filesChanged` how
 * many files the change wrote, edited or deleted, `madeBy` worded as a record words it after "by",
 * and `thread` the Thread it was made in, null once there is none to open.
 */
export const shelfToolVersionSchema = z.object({
  number: z.int().positive(),
  changed: z.string(),
  filesChanged: z.int().nonnegative(),
  madeBy: z.string(),
  madeAt: z.iso.datetime(),
  madeFrom: z.int().positive().nullable(),
  thread: z.object({ roleKey: z.string(), threadId: z.uuid() }).nullable(),
  files: z.int().positive(),
  bytes: z.int().nonnegative(),
  /** The shape its saved data has: a version reads no data of a higher one. */
  dataFormat: z.int().positive(),
  /** What it asks for, in the access list's order. */
  asksFor: z.array(shelfToolAskedAccessSchema),
  /** The sites it names, which hold a tool to them; null for one that names none, `[]` for no site. */
  sites: z.array(shelfToolNamedSiteSchema).nullable(),
  /** The secrets it names; empty for none. */
  secrets: z.array(shelfToolVersionSecretSchema),
  /** The events that set its background part off; empty for none. */
  backgroundEvents: z.array(shelfToolEventKindSchema),
  /** The times it suggests its background part runs at; null for none. */
  suggestedSchedule: shelfToolScheduleSchema.nullable(),
  /** Why a user reviews it before it is used; empty once one did, and for one that never waited. */
  waitsFor: z.array(shelfToolWaitReasonSchema),
  /**
   * What the tool is allowed now by a person whose work this version is, which doesn't count as
   * allowed for it until a user reviews it (spec 2.19, "A person who gives access").
   */
  givenByItsMakers: z.object({
    access: z.array(shelfToolAccessKeySchema),
    sites: z.array(z.string()),
  }),
});
export type ShelfToolVersion = z.infer<typeof shelfToolVersionSchema>;

/** What a user picked for one access row (spec 2.19, "In which Projects"): it starts with nothing. */
export const shelfToolRowProjectsSchema = z.object({
  /** The Projects' ids; Every Project, later ones too, with null. */
  projects: z.array(z.string().min(1)).nullable(),
  /** Whether it reaches what is in no Project; it counts only on a row that has the tick. */
  officeWide: z.boolean(),
});
export type ShelfToolRowProjects = z.infer<typeof shelfToolRowProjectsSchema>;

/** The Installed apps a user picked for one access row, by their ids: none at first, and never "every app". */
export const shelfToolRowInstalledAppsSchema = z.array(z.uuid());

/** The people a user picked for one access row, by the keys of their Roles: none at first, and never "everyone". */
export const shelfToolRowPeopleSchema = z.array(z.string().min(1));

/** Who gave a tool an access, or widened it last (spec 2.19, "A person who gives access"). */
export const shelfToolGiverSchema = z.object({
  /** The person's Role; null when a user gave it. */
  roleKey: z.string().nullable(),
  /** The user's name: the one who gave it, or who asked the person to. */
  user: z.string().nullable(),
});
export type ShelfToolGiver = z.infer<typeof shelfToolGiverSchema>;

/** One access the version in use asks for: the tool's own reason, and what the users set. */
export const shelfToolAccessSchema = shelfToolAskedAccessSchema.extend({
  setting: shelfToolAccessSettingSchema,
  /** Null for a row that is about no Project; nothing is picked while it is Off. */
  projects: shelfToolRowProjectsSchema.nullable(),
  /** Null for a row that is about no Installed app; nothing is picked while it is Off. */
  installedApps: shelfToolRowInstalledAppsSchema.nullable(),
  /** Null for a row that is about no person; nobody is picked while it is Off. */
  people: shelfToolRowPeopleSchema.nullable(),
  /** Who gave or widened it last; null while it is Off, and for one given before The Office kept who. */
  givenBy: shelfToolGiverSchema.extend({ at: z.iso.datetime() }).nullable(),
});
export type ShelfToolAccess = z.infer<typeof shelfToolAccessSchema>;

/**
 * A site of a tool held to named sites: those the version in use names, and those it goes on with
 * from the version before, which have no reason any more.
 */
export const shelfToolSiteSchema = z.object({
  site: z.string(),
  reason: z.string().nullable(),
  allowed: z.boolean(),
});
export type ShelfToolSite = z.infer<typeof shelfToolSiteSchema>;

/** The sites a user allows; the whole internet with null, for a version that names none. */
const allowedSitesSchema = z.array(z.string().min(1)).nullable();

/**
 * PUT /shelf-tools/:id/access, its body: one access given, counting from the tool's next call.
 * `take_back_shelf_tool_access` takes one back.
 */
export const giveShelfToolAccessSchema = z
  .object({
    /** The version whose reason the user read: what they allow is never another version's. */
    version: z.int().positive(),
    key: shelfToolAccessKeySchema,
    setting: shelfToolAccessSettingSchema.exclude(["off"]),
    /** For an access that uses tokens, which is refused while the tool has no limit and none is given. */
    tokenLimit: shelfToolTokenLimitSchema.optional(),
  })
  .refine(({ key, setting }) => takesSetting(key, setting), NOT_ITS_SETTING);
export type GiveShelfToolAccess = z.infer<typeof giveShelfToolAccessSchema>;

/** PUT /shelf-tools/:id/projects, its body: the same picked for each of these rows, none of them Off. */
export const setShelfToolProjectsSchema = shelfToolRowProjectsSchema.extend({
  keys: z.array(shelfToolAccessKeySchema).min(1),
});
export type SetShelfToolProjects = z.infer<typeof setShelfToolProjectsSchema>;

/** PUT /shelf-tools/:id/installed-apps, its body: the apps picked for this row, which isn't Off. */
export const setShelfToolInstalledAppsSchema = z.object({
  key: shelfToolAccessKeySchema,
  installedApps: shelfToolRowInstalledAppsSchema,
});
export type SetShelfToolInstalledApps = z.infer<typeof setShelfToolInstalledAppsSchema>;

/** PUT /shelf-tools/:id/people, its body: the people picked for this row, which isn't Off. */
export const setShelfToolPeopleSchema = z.object({
  key: shelfToolAccessKeySchema,
  people: shelfToolRowPeopleSchema,
});
export type SetShelfToolPeople = z.infer<typeof setShelfToolPeopleSchema>;

/**
 * GET /installed-apps/:id/shelf-tools: the tools on the shelf that may read this Installed app, by
 * name, those switched off among them, as they may again once switched on.
 */
export const shelfToolsReadingAppSchema = z.object({
  tools: z.array(
    shelfToolFaceSchema.extend({
      state: z.enum(["on", "switched-off"]),
      status: z.boolean(),
      logs: z.boolean(),
    }),
  ),
});
export type ShelfToolsReadingApp = z.infer<typeof shelfToolsReadingAppSchema>;

/**
 * PUT /shelf-tools/:id/sites, its body: one site, allowed or not from the tool's next request on, the
 * others as they are then; or, with `sites` null, the whole internet, for a version that names none.
 * `version` is the one whose sites the user read, which must be the one in use.
 */
export const setShelfToolSitesSchema = z.union([
  z.object({ version: z.int().positive(), site: z.string().min(1), allowed: z.boolean() }),
  z.object({ version: z.int().positive(), sites: z.null() }),
]);
export type SetShelfToolSites = z.infer<typeof setShelfToolSitesSchema>;

/** A secret the version in use names, with who typed it and when; its value never leaves the service. */
export const shelfToolSecretSchema = shelfToolNamedSecretSchema.extend({
  /** Null while nobody typed one. */
  set: z.object({ by: z.string(), at: z.iso.datetime() }).nullable(),
});
export type ShelfToolSecret = z.infer<typeof shelfToolSecretSchema>;

/** PUT /shelf-tools/:id/secrets, its body: a secret's value, in place of the one set before. */
export const setShelfToolSecretSchema = z.object({
  /** The version whose site and reason the user read, which must be the one in use. */
  version: z.int().positive(),
  name: z.string().min(1),
  value: z.string(),
});
export type SetShelfToolSecret = z.infer<typeof setShelfToolSecretSchema>;

/** `?name=` of DELETE /shelf-tools/:id/secrets, which removes a secret's value. */
export const shelfToolSecretQuerySchema = z.object({ name: z.string().min(1) });
export type ShelfToolSecretQuery = z.infer<typeof shelfToolSecretQuerySchema>;

/**
 * GET /shelf-tools/:id/refused-sites: the sites the tool was refused in the last 7 days as it didn't
 * name them, the most refused first, by its page and in the background together.
 */
export const shelfToolRefusedSitesSchema = z.object({
  sites: z.array(z.object({ site: z.string(), times: z.int().positive() })),
});
export type ShelfToolRefusedSites = z.infer<typeof shelfToolRefusedSitesSchema>;

/** GET /shelf-tools/:id: an open tool with its kept versions, newest first. */
export const shelfToolSchema = shelfToolSummarySchema.extend({
  /** Who switched it off and when, while it is switched off. */
  switchedOff: z.object({ by: z.string(), at: z.iso.datetime() }).nullable(),
  /** What the version in use asks for, each with what the users set. */
  access: z.array(shelfToolAccessSchema),
  /** The sites it is held to; null for a tool that reaches any address on the internet. */
  sites: z.array(shelfToolSiteSchema).nullable(),
  /** The secrets the version in use names, each with whether it is set. */
  secrets: z.array(shelfToolSecretSchema),
  /** The tokens it may use on an office day; null while no access that uses any was ever allowed. */
  tokenLimit: shelfToolTokenLimitSchema.nullable(),
  /** The background part of the version in use; null for one without. */
  background: shelfToolBackgroundSchema.nullable(),
  /** Null when the version in use suggests no times. */
  schedule: shelfToolScheduleStateSchema.nullable(),
  versions: z.array(shelfToolVersionSchema),
});
export type ShelfTool = z.infer<typeof shelfToolSchema>;

/** What a copy of the saved data was taken before (spec 2.19, "Copies of the data"). */
export const shelfToolDataCopyBeforeSchema = z.discriminatedUnion("kind", [
  /** A version that keeps its data in another shape was put in use. */
  z.object({ kind: z.literal("version"), version: z.int().positive() }),
  /** An earlier version that reads an older shape was gone back to. */
  z.object({ kind: z.literal("going-back"), version: z.int().positive() }),
  z.object({ kind: z.literal("bring-back") }),
  z.object({ kind: z.literal("clear") }),
]);
export type ShelfToolDataCopyBefore = z.infer<typeof shelfToolDataCopyBeforeSchema>;

export const shelfToolDataCopySchema = z.object({
  id: z.uuid(),
  before: shelfToolDataCopyBeforeSchema,
  takenAt: z.iso.datetime(),
  keptUntil: z.iso.datetime(),
  /** The shape its values have: a version reads it when its own `dataFormat` is no lower. */
  dataFormat: z.int().positive(),
  values: z.int().nonnegative(),
  bytes: z.int().nonnegative(),
});
export type ShelfToolDataCopy = z.infer<typeof shelfToolDataCopySchema>;

/**
 * GET /shelf-tools/:id/data: how much a tool saved, never the values, which a user downloads from
 * GET /shelf-tools/:id/data/values and GET /shelf-tools/:id/data/copies/:copyId/values, each one
 * JSON object of the values by name.
 */
export const shelfToolDataSchema = z.object({
  /** The shape the values have now. */
  dataFormat: z.int().positive(),
  values: z.int().nonnegative(),
  bytes: z.int().nonnegative(),
  changedAt: z.iso.datetime().nullable(),
  /** The copies kept, newest first. */
  copies: z.array(shelfToolDataCopySchema),
});
export type ShelfToolData = z.infer<typeof shelfToolDataSchema>;

/**
 * POST /shelf-tools/:id/versions/:version/use-reviewed, its body: what the user chose as they
 * reviewed the version, which puts it in use.
 */
export const useReviewedShelfToolVersionSchema = z.object({
  /** Each access they set; one the version asks for and this leaves out stays as it is now. */
  access: z
    .partialRecord(shelfToolAccessKeySchema, shelfToolAccessSettingSchema)
    .refine(
      (access) => shelfToolAccessKeySchema.options.every((key) => takesSetting(key, access[key])),
      NOT_ITS_SETTING,
    )
    .default({}),
  /** What they picked for each row that isn't Off then; one left out stays as it is now. */
  projects: z.partialRecord(shelfToolAccessKeySchema, shelfToolRowProjectsSchema).default({}),
  /** The Installed apps they picked for each row that takes them; one left out stays as it is now. */
  installedApps: z
    .partialRecord(shelfToolAccessKeySchema, shelfToolRowInstalledAppsSchema)
    .default({}),
  /** The people they picked for each row that takes them; one left out stays as it is now. */
  people: z.partialRecord(shelfToolAccessKeySchema, shelfToolRowPeopleSchema).default({}),
  /** The daily token limit; left out, the tool's own, which an access that uses tokens needs. */
  tokenLimit: shelfToolTokenLimitSchema.optional(),
  /**
   * The sites they allow, each one the version names; left out, those of today it still names, or
   * every one it names when it is the first to name any.
   */
  sites: allowedSitesSchema.optional(),
  /** The times it runs at; left out, the tool's own of today, else those the version suggests. */
  schedule: shelfToolScheduleSchema.optional(),
  /**
   * Which data a version that reads an older shape starts with, and only such a one: a copy or,
   * with null, the data as it is now. Either way the data of before is kept as a copy.
   */
  data: z.object({ copyId: z.uuid().nullable() }).optional(),
});
export type UseReviewedShelfToolVersion = z.input<typeof useReviewedShelfToolVersionSchema>;

/** A tool under Removed tools. */
export const removedShelfToolSchema = shelfToolFaceSchema.extend({
  removedBy: z.string(),
  removedAt: z.iso.datetime(),
  deletedForGoodAt: z.iso.datetime(),
});
export type RemovedShelfTool = z.infer<typeof removedShelfToolSchema>;

/** GET /removed-shelf-tools: the one removed last first. */
export const removedShelfToolListSchema = z.object({ tools: z.array(removedShelfToolSchema) });
export type RemovedShelfToolList = z.infer<typeof removedShelfToolListSchema>;

/** GET /shelf-tools/:id/versions/:version/files: a version's files, by path. */
export const shelfToolFileListSchema = z.object({
  files: z.array(z.object({ path: z.string(), bytes: z.int().nonnegative() })),
});
export type ShelfToolFileList = z.infer<typeof shelfToolFileListSchema>;

/** `?path=` of GET /shelf-tools/:id/versions/:version/file. */
export const shelfToolFileQuerySchema = z.object({ path: z.string().min(1) });
export type ShelfToolFileQuery = z.infer<typeof shelfToolFileQuerySchema>;

/** GET /shelf-tools/:id/versions/:version/file: one file of a version, to read only. */
export const shelfToolFileSchema = z.object({ path: z.string(), text: z.string() });
export type ShelfToolFile = z.infer<typeof shelfToolFileSchema>;

/** The colours `office.css` gives a tool, by their names as The Office's own design tokens. */
export const SHELF_TOOL_LOOK_COLOURS = [
  "bg",
  "surface",
  "surface-raised",
  "surface-sunken",
  "surface-hover",
  "fg-1",
  "fg-2",
  "fg-3",
  "fg-disabled",
  "fg-on-accent",
  "border",
  "border-strong",
  "border-focus",
  "accent",
  "accent-hover",
  "accent-press",
  "accent-subtle",
  "accent-subtle-fg",
  "primary",
  "primary-hover",
  "primary-press",
  "primary-fg",
  "control-hover",
  "control-press",
  "success",
  "success-subtle",
  "success-fg",
  "warning",
  "warning-subtle",
  "warning-fg",
  "danger",
  "danger-hover",
  "danger-press",
  "danger-subtle",
  "danger-fg",
  "info",
  "info-subtle",
  "info-fg",
] as const;
export const shelfToolLookColourSchema = z.enum(SHELF_TOOL_LOOK_COLOURS);
export type ShelfToolLookColour = z.infer<typeof shelfToolLookColourSchema>;

/**
 * A colour as a browser computes one: hex, or one colour function of plain numbers. Nothing else
 * passes, as the service writes it into `office.css`.
 */
const COMPUTED_COLOUR =
  /^(?:#[0-9a-f]{3,8}|(?:rgba?|hsla?|lab|lch|oklab|oklch|color)\([a-z0-9 .,%/+-]{1,80}\))$/i;

/**
 * POST /shelf-tools/:id/page-passes, its body: the look the tool opens in, the colours of the
 * user's Palette as their browser computes them, which `office.css` hands to the tool.
 */
export const shelfToolLookSchema = z.object({
  base: z.enum(["light", "dark"]),
  colours: z.record(shelfToolLookColourSchema, z.string().regex(COMPUTED_COLOUR)),
});
export type ShelfToolLook = z.infer<typeof shelfToolLookSchema>;

/**
 * What POST /shelf-tools/:id/page-passes answers: the pass, which DELETE
 * /shelf-tools/:id/page-passes/:pass ends as the tool closes, the address the tool's frame opens,
 * below `TOOL_PAGES_PATH`, and the version it opens, the one in use as the pass was given.
 */
export const shelfToolPagePassSchema = z.object({
  pass: z.string(),
  address: z.string(),
  version: z.int().positive(),
});
export type ShelfToolPagePass = z.infer<typeof shelfToolPagePassSchema>;

/** What a refused change to a Shelf tool answers: every reason, also joined into `message`. */
export const shelfToolRefusalSchema = z.object({
  statusCode: z.literal(422),
  message: z.string(),
  reasons: z.array(z.string()).min(1),
});
export type ShelfToolRefusal = z.infer<typeof shelfToolRefusalSchema>;

/** The web's event: a tool was made, changed, switched, removed, restored or deleted for good. */
export const shelfToolWebEventSchema = webEventSchema.extend({
  type: z.literal("shelf-tool.changed"),
  toolId: z.uuid(),
});
export type ShelfToolWebEvent = z.infer<typeof shelfToolWebEventSchema>;

/**
 * The web's event: a tool's saved data changed. `page` is the opening of the tool that changed it,
 * null for a change made on the Data tab or with a version; `names` are the values changed, null
 * when any may have.
 */
export const shelfToolDataWebEventSchema = webEventSchema.extend({
  type: z.literal("shelf-tool.data-changed"),
  toolId: z.uuid(),
  page: z.uuid().nullable(),
  names: z.array(z.string()).nullable(),
});
export type ShelfToolDataWebEvent = z.infer<typeof shelfToolDataWebEventSchema>;

const toolIdInput = z.uuid().describe("The tool's id, as list_shelf_tools gives it.");

/** What a tool shows itself by, as making one and Name and icon take it. */
export const shelfToolDetailsSchema = z.object({
  name: z.string().describe(`The tool's name, at most ${SHELF_TOOL_NAME_MAX_LENGTH} characters.`),
  whatItDoes: z
    .string()
    .describe(
      `What it does, one line of at most ${SHELF_TOOL_WHAT_IT_DOES_MAX_LENGTH} characters, shown on its tile.`,
    ),
  icon: shelfToolIconSchema.describe("The icon of its mark."),
  colour: shelfToolColourSchema.describe("The colour of its mark."),
});
export type ShelfToolDetails = z.infer<typeof shelfToolDetailsSchema>;

/** Office action: an example becomes a tool of the user's own (spec 2.19, "Examples"). */
export const ADD_EXAMPLE_SHELF_TOOL_ACTION = officeAction({
  name: "add_example_shelf_tool",
  title: "Add an example tool to the shelf",
  description:
    "Adds one of the example tools that come with The Office to the Tool shelf, as a tool of the users' own: its version 1, which waits for the user to allow what it asks for. list_shelf_tools gives the examples not on the shelf.",
  input: z.object({
    example: z.string().describe("The example's key, as list_shelf_tools gives it."),
  }),
  answer: shelfToolSchema,
  route: { method: "POST", path: "/example-shelf-tools/:example/add" },
  area: "toolShelf",
  group: "makeAndChangeTools",
  offLimitsToTools: true,
  subject: () => ({ kind: "shelf-tool", id: "" }),
});

/** Office action: a tool's name, What it does, icon or colour (spec 2.19, "Making and changing a tool"). */
export const RENAME_SHELF_TOOL_ACTION = officeAction({
  name: "rename_shelf_tool",
  title: "Change a tool's name and icon",
  description:
    "Changes what a tool on the Tool shelf shows itself by: its name, its one line What it does, its icon or its colour, any of them, the others staying as they are. It makes no version.",
  input: shelfToolDetailsSchema.partial().extend({ toolId: toolIdInput }),
  answer: shelfToolSchema,
  route: { method: "PUT", path: "/shelf-tools/:toolId/details" },
  area: "toolShelf",
  group: "makeAndChangeTools",
  offLimitsToTools: true,
  subject: ({ toolId }) => ({ kind: "shelf-tool", id: toolId }),
});

/** Office action: another kept version opens from now on (spec 2.19, "Going back"). */
export const USE_SHELF_TOOL_VERSION_ACTION = officeAction({
  name: "use_shelf_tool_version",
  title: "Use another version of a tool",
  description:
    "Puts another version of a tool on the Tool shelf in use, such as an earlier one after a change that went wrong. Nothing is deleted: the later versions stay in the list, and the next change is made from the one in use and takes the next number. The tool's saved data stays as it is. A version that asks for more access than the tool is allowed now, that a user hasn't reviewed yet, or that reads an older shape of the saved data waits for the user's review instead, and the version in use goes on meanwhile.",
  input: z.object({
    toolId: toolIdInput,
    version: z.int().positive().describe("The number of the version to use."),
  }),
  answer: shelfToolSchema,
  route: { method: "PUT", path: "/shelf-tools/:toolId/version-in-use" },
  area: "toolShelf",
  group: "makeAndChangeTools",
  offLimitsToTools: true,
  subject: ({ toolId }) => ({ kind: "shelf-tool", id: toolId }),
});

/** Office action: a tool's page no longer opens; only a user switches it on again. */
export const SWITCH_OFF_SHELF_TOOL_ACTION = officeAction({
  name: "switch_off_shelf_tool",
  title: "Switch off a tool",
  description:
    "Switches a tool on the Tool shelf off: its page no longer opens, for anyone, and its files, versions, saved data and access stay as they are. Only the user switches it on again.",
  input: z.object({ toolId: toolIdInput }),
  answer: shelfToolSchema,
  route: { method: "POST", path: "/shelf-tools/:toolId/switch-off" },
  area: "toolShelf",
  group: "switchOffAndRemoveTools",
  offLimitsToTools: true,
  subject: ({ toolId }) => ({ kind: "shelf-tool", id: toolId }),
});

/** Office action: a tool loses one access, given again as any access is (spec 2.19, "Who gives access"). */
export const TAKE_BACK_SHELF_TOOL_ACCESS_ACTION = officeAction({
  name: "take_back_shelf_tool_access",
  title: "Take back a tool's access",
  description:
    "Takes back one access a tool on the Tool shelf was allowed, such as reading Tasks: the tool's next call for it is refused. The user allows it again, or a person they let give tools access.",
  input: z.object({
    toolId: toolIdInput,
    key: shelfToolAccessKeySchema.describe("The access to take back."),
  }),
  answer: shelfToolSchema,
  route: { method: "DELETE", path: "/shelf-tools/:toolId/access/:key" },
  area: "toolShelf",
  group: "switchOffAndRemoveTools",
  offLimitsToTools: true,
  subject: ({ toolId }) => ({ kind: "shelf-tool", id: toolId }),
});

/** Office action: a tool leaves the shelf for Removed tools (spec 2.19, "Removing a tool"). */
export const REMOVE_SHELF_TOOL_ACTION = officeAction({
  name: "remove_shelf_tool",
  title: "Remove a tool from the shelf",
  description:
    "Removes a tool from the Tool shelf for everyone. It is kept with its versions and its saved data for 30 days under Removed tools, where restore_shelf_tool brings it back, and is then deleted for good.",
  input: z.object({ toolId: toolIdInput }),
  answer: z.void(),
  route: { method: "DELETE", path: "/shelf-tools/:toolId" },
  status: 204,
  area: "toolShelf",
  group: "switchOffAndRemoveTools",
  offLimitsToTools: true,
  subject: ({ toolId }) => ({ kind: "shelf-tool", id: toolId }),
});

/** Office action: a removed tool returns to the shelf. */
export const RESTORE_SHELF_TOOL_ACTION = officeAction({
  name: "restore_shelf_tool",
  title: "Restore a removed tool",
  description:
    "Brings a removed tool back to the Tool shelf with its versions and its saved data, while it is still kept under Removed tools. It has no access until it is allowed again.",
  input: z.object({ toolId: toolIdInput }),
  answer: shelfToolSchema,
  route: { method: "POST", path: "/removed-shelf-tools/:toolId/restore" },
  area: "toolShelf",
  group: "switchOffAndRemoveTools",
  offLimitsToTools: true,
  subject: ({ toolId }) => ({ kind: "shelf-tool", id: toolId }),
});

export const SHELF_TOOL_OFFICE_ACTIONS = [
  ADD_EXAMPLE_SHELF_TOOL_ACTION,
  RENAME_SHELF_TOOL_ACTION,
  USE_SHELF_TOOL_VERSION_ACTION,
  SWITCH_OFF_SHELF_TOOL_ACTION,
  TAKE_BACK_SHELF_TOOL_ACCESS_ACTION,
  REMOVE_SHELF_TOOL_ACTION,
  RESTORE_SHELF_TOOL_ACTION,
] as const;
