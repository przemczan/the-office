import { z } from "zod";
import { webEventSchema } from "./events.js";
import { officeAction } from "./office-actions.js";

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
const shelfToolFaceSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  whatItDoes: z.string(),
  icon: shelfToolIconSchema,
  colour: shelfToolColourSchema,
});

/** A Shelf tool as its tile shows it. */
export const shelfToolSummarySchema = shelfToolFaceSchema.extend({
  state: z.enum(["on", "switched-off"]),
  versionInUse: z.int().positive(),
});
export type ShelfToolSummary = z.infer<typeof shelfToolSummarySchema>;

/** GET /shelf-tools: every tool on the shelf, by name, and how many are under Removed tools. */
export const shelfToolListSchema = z.object({
  tools: z.array(shelfToolSummarySchema),
  removedCount: z.int().nonnegative(),
});
export type ShelfToolList = z.infer<typeof shelfToolListSchema>;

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
});
export type ShelfToolVersion = z.infer<typeof shelfToolVersionSchema>;

/**
 * The access list (spec 2.19, "The access list"): what a tool may ask for in its declaration, and a
 * user alone allows.
 */
export const SHELF_TOOL_ACCESS = ["reach-home-network"] as const;
export const shelfToolAccessKeySchema = z.enum(SHELF_TOOL_ACCESS);
export type ShelfToolAccessKey = z.infer<typeof shelfToolAccessKeySchema>;
export const shelfToolAccessSettingSchema = z.enum(["off", "allowed"]);
export type ShelfToolAccessSetting = z.infer<typeof shelfToolAccessSettingSchema>;

/** One access the version in use asks for: the tool's own reason, and what the users set. */
export const shelfToolAccessSchema = z.object({
  key: shelfToolAccessKeySchema,
  reason: z.string(),
  setting: shelfToolAccessSettingSchema,
});
export type ShelfToolAccess = z.infer<typeof shelfToolAccessSchema>;

/** PUT /shelf-tools/:id/access, its body: one access set, counting from the tool's next call. */
export const setShelfToolAccessSchema = z.object({
  /** The version whose reason the user read: what they allow is never another version's. */
  version: z.int().positive(),
  key: shelfToolAccessKeySchema,
  setting: shelfToolAccessSettingSchema,
});
export type SetShelfToolAccess = z.infer<typeof setShelfToolAccessSchema>;

/** GET /shelf-tools/:id: an open tool with its kept versions, newest first. */
export const shelfToolSchema = shelfToolSummarySchema.extend({
  /** Who switched it off and when, while it is switched off. */
  switchedOff: z.object({ by: z.string(), at: z.iso.datetime() }).nullable(),
  /** What the version in use asks for, each with what the users set. */
  access: z.array(shelfToolAccessSchema),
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
 * POST /shelf-tools/:id/versions/:version/use-with-data, its body: which data an earlier version
 * that reads an older shape starts with, a copy or, with null, the data as it is now. Either way
 * the data of before is kept as a copy.
 */
export const useShelfToolVersionWithDataSchema = z.object({ copyId: z.uuid().nullable() });
export type UseShelfToolVersionWithData = z.infer<typeof useShelfToolVersionWithDataSchema>;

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
  subject: ({ toolId }) => ({ kind: "shelf-tool", id: toolId }),
});

/** Office action: another kept version opens from now on (spec 2.19, "Going back"). */
export const USE_SHELF_TOOL_VERSION_ACTION = officeAction({
  name: "use_shelf_tool_version",
  title: "Use another version of a tool",
  description:
    "Puts another version of a tool on the Tool shelf in use, such as an earlier one after a change that went wrong. Nothing is deleted: the later versions stay in the list, and the next change is made from the one in use and takes the next number. The tool's saved data stays as it is. A version that asks for the home network has it only once the user allows it on the tool's Access tab. A version that reads an older shape of the saved data is refused, as only the user chooses which data it starts with.",
  input: z.object({
    toolId: toolIdInput,
    version: z.int().positive().describe("The number of the version to use."),
  }),
  answer: shelfToolSchema,
  route: { method: "PUT", path: "/shelf-tools/:toolId/version-in-use" },
  area: "toolShelf",
  group: "makeAndChangeTools",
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
  subject: ({ toolId }) => ({ kind: "shelf-tool", id: toolId }),
});

/** Office action: a removed tool returns to the shelf. */
export const RESTORE_SHELF_TOOL_ACTION = officeAction({
  name: "restore_shelf_tool",
  title: "Restore a removed tool",
  description:
    "Brings a removed tool back to the Tool shelf with its versions and its saved data, while it is still kept under Removed tools. It has no access until the user allows it again.",
  input: z.object({ toolId: toolIdInput }),
  answer: shelfToolSchema,
  route: { method: "POST", path: "/removed-shelf-tools/:toolId/restore" },
  area: "toolShelf",
  group: "switchOffAndRemoveTools",
  subject: ({ toolId }) => ({ kind: "shelf-tool", id: toolId }),
});

export const SHELF_TOOL_OFFICE_ACTIONS = [
  RENAME_SHELF_TOOL_ACTION,
  USE_SHELF_TOOL_VERSION_ACTION,
  SWITCH_OFF_SHELF_TOOL_ACTION,
  REMOVE_SHELF_TOOL_ACTION,
  RESTORE_SHELF_TOOL_ACTION,
] as const;
