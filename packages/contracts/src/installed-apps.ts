import { z } from "zod";
import { webEventSchema } from "./events.js";
import { pageQuerySchema, pageSchemaOf } from "./paging.js";
import { serverStateSchema } from "./servers.js";

export const INSTALLED_APP_NAME_LIMIT = 100;
export const COMMAND_LINE_LIMIT = 2000;
export const NOTES_LIMIT = 50_000;
export const TEXT_TO_HIDE_MIN_LENGTH = 6;
/** Each command's own time limit, in seconds (spec §2.18, "Operation time limits"). */
export const COMMAND_TIME_LIMIT_SECONDS = { min: 10, max: 4 * 60 * 60 } as const;

/** Production, the default, or Test. */
export const installedAppMarkSchema = z.enum(["production", "test"]);
export type InstalledAppMark = z.infer<typeof installedAppMarkSchema>;

/** The five operations (spec §2.18, "Operations and commands"), in the page's order. */
export const installedAppOperationSchema = z.enum([
  "status",
  "logs",
  "restart",
  "back-up",
  "update",
]);
export type InstalledAppOperation = z.infer<typeof installedAppOperationSchema>;

/** What runs on an Installed app's Server: an operation, or any command with Full access. */
export const runKindSchema = z.enum([...installedAppOperationSchema.options, "any-command"]);
export type RunKind = z.infer<typeof runKindSchema>;

/** The time limit of a command with Full access, as its call asks, in seconds. */
export const ANY_COMMAND_TIME_LIMIT_SECONDS = { max: 60 * 60, first: 10 * 60 } as const;

/** What Agents may do with one operation, or with any command (spec §2.18, "Permissions"). */
export const agentPermissionSchema = z.enum(["off", "asked-first", "allowed"]);
export type AgentPermission = z.infer<typeof agentPermissionSchema>;

/** An app's permissions: a setting per operation and one for any command, never the level. */
export const installedAppPermissionsSchema = z.record(runKindSchema, agentPermissionSchema);
export type InstalledAppPermissions = z.infer<typeof installedAppPermissionsSchema>;

/** The operations that look and change nothing. */
export const lookOperationSchema = installedAppOperationSchema.extract(["status", "logs"]);
export type LookOperation = z.infer<typeof lookOperationSchema>;

/** The operations that change the app, one at a time. */
export const changeOperationSchema = installedAppOperationSchema.exclude(["status", "logs"]);
export type ChangeOperation = z.infer<typeof changeOperationSchema>;

/** Each operation's time limit until its command sets its own, in seconds. */
export const DEFAULT_TIME_LIMIT_SECONDS: Readonly<Record<InstalledAppOperation, number>> = {
  status: 30,
  logs: 30,
  restart: 10 * 60,
  "back-up": 60 * 60,
  update: 60 * 60,
};

const runAsSchema = z.enum(["account", "root"]);
export type RunAs = z.infer<typeof runAsSchema>;

/** One line of bash: no line break and no character that hides or reorders what it shows. */
const ONE_VISIBLE_LINE = /^[^\p{Cc}\p{Cf}\u2028\u2029]*$/u;

export const operationCommandSchema = z.object({
  line: z
    .string()
    .trim()
    .min(1)
    .max(COMMAND_LINE_LIMIT, `A command is at most ${COMMAND_LINE_LIMIT} characters.`)
    .regex(ONE_VISIBLE_LINE, "A command is one line, without tabs or invisible characters."),
  /** The app's own account on the Server, or root. */
  runAs: runAsSchema.default("account"),
  timeLimitSeconds: z
    .number()
    .int()
    .min(COMMAND_TIME_LIMIT_SECONDS.min)
    .max(COMMAND_TIME_LIMIT_SECONDS.max),
});
export type OperationCommand = z.infer<typeof operationCommandSchema>;

const readTextSchema = z.string().trim().min(1).max(200);

/** What version and health are read by from the status output: plain texts, never patterns. */
export const statusFieldsSchema = z.object({
  versionFollows: z.string().trim().max(200),
  healthyTexts: z.array(readTextSchema).max(20),
  unhealthyTexts: z.array(readTextSchema).max(20),
});
export type StatusFields = z.infer<typeof statusFieldsSchema>;

export const installedAppHealthSchema = z.enum(["healthy", "unhealthy", "not-known"]);
export type InstalledAppHealth = z.infer<typeof installedAppHealthSchema>;

/** Version and health, with the lines of the output they were read from, counted from 0. */
export const statusReadingSchema = z.object({
  version: z.string().min(1).nullable(),
  versionLine: z.number().int().nonnegative().nullable(),
  health: installedAppHealthSchema,
  healthLine: z.number().int().nonnegative().nullable(),
  /** Why the health is what it is, in plain words. */
  healthReason: z.string().min(1),
});
export type StatusReading = z.infer<typeof statusReadingSchema>;

/** The state of the setup on the Server (spec §2.18, "The setup check"). */
export const installedAppSetupSchema = z.object({
  state: z.enum(["not-set-up", "set-up", "out-of-date", "not-known"]),
  /** The operations whose command the Server doesn't have as it is now. */
  outOfDate: z.array(installedAppOperationSchema),
  /** Whether the setup there is an earlier version of The Office's. */
  earlierVersion: z.boolean(),
  /** When the Server last answered for it; null before the first check. */
  checkedAt: z.iso.datetime().nullable(),
});
export type InstalledAppSetup = z.infer<typeof installedAppSetupSchema>;

const userMentionSchema = z.object({ userId: z.string().min(1), name: z.string().min(1) });

const serverOfAppSchema = z.object({
  id: z.uuid(),
  name: z.string().min(1),
  state: serverStateSchema,
  unreachableReason: z.string().min(1).nullable(),
});

/** Who did what an entry says: a user, a person (their Agent), a Shelf tool, or The Office's own reading. */
export const recordAuthorSchema = z.discriminatedUnion("kind", [
  userMentionSchema.extend({ kind: z.literal("user") }),
  z.object({
    kind: z.literal("person"),
    roleKey: z.string().min(1),
    name: z.string().min(1),
    threadId: z.string().min(1).nullable(),
    taskId: z.string().min(1).nullable(),
    askedBy: userMentionSchema.nullable(),
  }),
  z.object({ kind: z.literal("tool"), toolId: z.uuid(), name: z.string().min(1) }),
  z.object({ kind: z.literal("office") }),
]);
export type RecordAuthor = z.infer<typeof recordAuthorSchema>;

/** The Restart, Back up or Update running now (spec §2.18, "Changing an app"). */
export const runningChangeSchema = z.object({
  /** Its entry in the record. */
  runId: z.uuid(),
  operation: changeOperationSchema,
  by: recordAuthorSchema,
  startedAt: z.iso.datetime(),
  /** When The Office stops following it. */
  followedUntil: z.iso.datetime(),
  /** Since when The Office can't follow it, and when it last tried; null while it can. */
  connectionLost: z.object({ since: z.iso.datetime(), triedAt: z.iso.datetime() }).nullable(),
  /** The update that starts once this backup succeeded; null for any other run. */
  updateRunId: z.uuid().nullable(),
});
export type RunningChange = z.infer<typeof runningChangeSchema>;

/**
 * Full access (spec §2.18, "Full access"): off in The Office, on there and waiting for the Server's
 * second setup command, or on in both places.
 */
export const fullAccessStateSchema = z.enum(["off", "waiting-for-the-server", "on"]);
export type FullAccessState = z.infer<typeof fullAccessStateSchema>;

/** Another Installed app on the same Server whose Full access is on in both places. */
export const fullAccessNeighbourSchema = z.object({
  id: z.uuid(),
  projectId: z.string().min(1),
  projectName: z.string().min(1),
  name: z.string().min(1),
});
export type FullAccessNeighbour = z.infer<typeof fullAccessNeighbourSchema>;

/** One Project's app on one Server (spec §2.18, "Installed app"), as a list shows it. */
export const installedAppSummarySchema = z.object({
  id: z.uuid(),
  projectId: z.string().min(1),
  name: z.string().min(1),
  mark: installedAppMarkSchema,
  server: serverOfAppSchema,
  setup: installedAppSetupSchema,
  /** The last status that ran; null before the first. */
  status: statusReadingSchema.extend({ readAt: z.iso.datetime() }).nullable(),
  /** Why the newest status didn't run, once it is newer than `status`. */
  statusFailure: z.object({ at: z.iso.datetime(), reason: z.string().min(1) }).nullable(),
  /** The operations that have a command; the others are off. */
  operationsWithCommand: z.array(installedAppOperationSchema),
  permissions: installedAppPermissionsSchema,
  fullAccess: fullAccessStateSchema,
  /** The other apps whose Agents reach this one too, whatever its own permissions say. */
  reachedWithFullAccessBy: z.array(fullAccessNeighbourSchema),
  runningChange: runningChangeSchema.nullable(),
});
export type InstalledAppSummary = z.infer<typeof installedAppSummarySchema>;

export const installedAppSchema = installedAppSummarySchema.extend({
  addedAt: z.iso.datetime(),
  addedBy: userMentionSchema,
  /** Null for an operation that has none. */
  commands: z.record(installedAppOperationSchema, operationCommandSchema.nullable()),
  statusFields: statusFieldsSchema,
  /** Markdown, empty at first. */
  notes: z.object({
    text: z.string(),
    changedAt: z.iso.datetime().nullable(),
    changedBy: userMentionSchema.nullable(),
  }),
  /** The Texts to hide, by name alone. */
  textsToHide: z.array(z.object({ id: z.uuid(), name: z.string().min(1) })),
  /** Its restricted account on the Server. */
  account: z.string().min(1),
  key: z.object({
    fingerprint: z.string().min(1),
    madeAt: z.iso.datetime(),
    madeBy: userMentionSchema,
  }),
  /** What the user pastes on the Server to set the app up there, and to clear it away. */
  setupCommand: z.string().min(1),
  removalCommand: z.string().min(1),
  /** Full access as it was turned on in The Office; null while it is off there. */
  fullAccessTurnedOn: z
    .object({
      at: z.iso.datetime(),
      by: userMentionSchema,
      /** When the Server last answered for it; null before the first check. */
      checkedAt: z.iso.datetime().nullable(),
      /** What the user pastes on the Server to turn it on there too. */
      setupCommand: z.string().min(1),
    })
    .nullable(),
  /** Takes Full access's own account off the Server; null when it was never turned on. */
  fullAccessRemovalCommand: z.string().min(1).nullable(),
});
export type InstalledApp = z.infer<typeof installedAppSchema>;

export const removedInstalledAppSchema = z.object({
  id: z.uuid(),
  name: z.string().min(1),
  serverName: z.string().min(1),
  removedAt: z.iso.datetime(),
  removedBy: userMentionSchema,
  removalCommand: z.string().min(1),
  /** Takes Full access's own account off the Server; null when it was never turned on. */
  fullAccessRemovalCommand: z.string().min(1).nullable(),
});
export type RemovedInstalledApp = z.infer<typeof removedInstalledAppSchema>;

/** `GET /projects/:projectId/installed-apps`: its apps in the order added, and those removed. */
export const projectInstalledAppsSchema = z.object({
  apps: z.array(installedAppSummarySchema),
  removed: z.array(removedInstalledAppSchema),
});
export type ProjectInstalledApps = z.infer<typeof projectInstalledAppsSchema>;

/** `GET /installed-apps`: every app of every Project, for the Servers list. */
export const serverInstalledAppSchema = installedAppSummarySchema.extend({
  projectName: z.string().min(1),
});
export type ServerInstalledApp = z.infer<typeof serverInstalledAppSchema>;
export const serverInstalledAppListSchema = z.array(serverInstalledAppSchema);

export const installedAppIdSchema = z.object({ id: z.uuid() });
export type InstalledAppId = z.infer<typeof installedAppIdSchema>;
export const installedAppProjectSchema = z.object({ projectId: z.string().min(1) });
export type InstalledAppProject = z.infer<typeof installedAppProjectSchema>;

/** `PUT /installed-apps/:id`: its name, and Production or Test. */
export const installedAppChangeSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(INSTALLED_APP_NAME_LIMIT)
    .regex(ONE_VISIBLE_LINE, "A name is one line, without invisible characters."),
  mark: installedAppMarkSchema,
});
export type InstalledAppChange = z.infer<typeof installedAppChangeSchema>;

/** `POST /projects/:projectId/installed-apps`: adds a Server to a Project. */
export const newInstalledAppSchema = installedAppChangeSchema.extend({
  serverId: z.uuid(),
  mark: installedAppMarkSchema.default("production"),
});
export type NewInstalledApp = z.infer<typeof newInstalledAppSchema>;

export const installedAppOperationOfSchema = installedAppIdSchema.extend({
  operation: installedAppOperationSchema,
});
export type InstalledAppOperationOf = z.infer<typeof installedAppOperationOfSchema>;

/** `PUT /installed-apps/:id/commands/:operation`: null turns the operation off. */
export const installedAppCommandChangeSchema = z.object({
  command: operationCommandSchema.nullable(),
  /** Status alone; left out, they stay as they are. */
  statusFields: statusFieldsSchema.optional(),
});
export type InstalledAppCommandChange = z.infer<typeof installedAppCommandChangeSchema>;

/**
 * `PUT /installed-apps/:id/permissions`. Any command leaving Off turns Full access on, which takes
 * the user's confirmation, and the Server's name typed while a Production app is on that Server.
 */
export const installedAppPermissionsChangeSchema = z.object({
  permissions: installedAppPermissionsSchema,
  fullAccessConfirmation: z.object({ serverName: z.string().trim().optional() }).optional(),
});
export type InstalledAppPermissionsChange = z.infer<typeof installedAppPermissionsChangeSchema>;

/** `PUT /installed-apps/:id/notes`. */
export const notesChangeSchema = z.object({
  text: z.string().max(NOTES_LIMIT),
  /** Saves Notes that hold what looks like a secret all the same. */
  evenWithSecret: z.boolean().default(false),
});
export type NotesChange = z.infer<typeof notesChangeSchema>;

/** Saved, or held once because a line, counted from 1, looks like a secret. */
export const notesChangeAnswerSchema = z.discriminatedUnion("saved", [
  z.object({ saved: z.literal(true), app: installedAppSchema }),
  z.object({ saved: z.literal(false), secretOnLine: z.number().int().positive() }),
]);
export type NotesChangeAnswer = z.infer<typeof notesChangeAnswerSchema>;

/** `POST /installed-apps/:id/texts-to-hide`: the value is never sent back. */
export const newTextToHideSchema = z.object({
  name: z.string().trim().min(1).max(100).regex(ONE_VISIBLE_LINE),
  /** Trimmed, as a line break pasted after it would keep it from ever matching. */
  value: z.string().trim().min(TEXT_TO_HIDE_MIN_LENGTH).max(10_000),
});
export type NewTextToHide = z.infer<typeof newTextToHideSchema>;
export const textToHideOfSchema = installedAppIdSchema.extend({ textId: z.uuid() });
export type TextToHideOf = z.infer<typeof textToHideOfSchema>;

/** `POST …/readings/:operation`: `onlyIfOld` reads only when the last one is older than 5 minutes. */
export const readingRequestSchema = z.object({ onlyIfOld: z.boolean().default(false) });
export type ReadingRequest = z.infer<typeof readingRequestSchema>;
export const lookOperationOfSchema = installedAppIdSchema.extend({
  operation: lookOperationSchema,
});
export type LookOperationOf = z.infer<typeof lookOperationOfSchema>;

export const changeOperationOfSchema = installedAppIdSchema.extend({
  operation: changeOperationSchema,
});
export type ChangeOperationOf = z.infer<typeof changeOperationOfSchema>;

/**
 * `POST …/changes/:operation`: runs Restart, Back up or Update. The rest is for Update alone: on
 * Production it backs up first unless `skipBackup`, on Test only with `backUpFirst`.
 */
export const changeRequestSchema = z.object({
  skipBackup: z.boolean().default(false),
  backUpFirst: z.boolean().default(false),
});
export type ChangeRequest = z.infer<typeof changeRequestSchema>;

/** Who approved an Agent's call: a user, or a person of The Office. */
export const approverSchema = z.discriminatedUnion("kind", [
  userMentionSchema.extend({ kind: z.literal("user") }),
  z.object({ kind: z.literal("person"), roleKey: z.string().min(1), name: z.string().min(1) }),
]);
export type Approver = z.infer<typeof approverSchema>;

/** How a run ended (spec §2.18, "Changing an app"); a look cut off did not finish. */
export const runEndingSchema = z.enum([
  "succeeded",
  "failed",
  "did-not-start",
  "did-not-finish",
  "not-known",
  "refused",
]);
export type RunEnding = z.infer<typeof runEndingSchema>;

const recordEntryBase = z.object({
  id: z.uuid(),
  at: z.iso.datetime(),
  by: recordAuthorSchema,
});

export const operationEntrySchema = recordEntryBase.extend({
  kind: z.literal("operation"),
  operation: runKindSchema,
  /** Why the Agent ran any command, in its own words; null for an operation. */
  why: z.string().min(1).nullable(),
  commandLine: z.string().min(1),
  runAs: runAsSchema,
  /** Null while it runs, as `ending` is. */
  endedAt: z.iso.datetime().nullable(),
  ending: runEndingSchema.nullable(),
  /** Why it didn't start, didn't finish or was refused; a hint for a failure that has one. */
  reason: z.string().min(1).nullable(),
  exitCode: z.number().int().nullable(),
  /** Who approved it, when it was asked first: the user, or the person their Role card names. */
  approvedBy: approverSchema.nullable(),
  backupSkippedBy: userMentionSchema.nullable(),
  versionBefore: z.string().min(1).nullable(),
  versionAfter: z.string().min(1).nullable(),
  /** An update's backup before it, and a backup's update after it; the update comes as it ends. */
  backupRunId: z.uuid().nullable(),
  updateRunId: z.uuid().nullable(),
  /** Whether its output is still kept. */
  hasOutput: z.boolean(),
});
export type OperationEntry = z.infer<typeof operationEntrySchema>;

export const settingEntrySchema = recordEntryBase.extend({
  kind: z.literal("setting"),
  /** What was changed, in the page's words: "Status · Command". */
  what: z.string().min(1),
  from: z.string().nullable(),
  to: z.string().nullable(),
  /** The person whose Proposal the user applied. */
  proposedBy: z.string().min(1).nullable(),
});
export type SettingEntry = z.infer<typeof settingEntrySchema>;

/** An entry of an Installed app's record (spec §2.18, "The record"). */
export const recordEntrySchema = z.discriminatedUnion("kind", [
  operationEntrySchema,
  settingEntrySchema,
]);
export type RecordEntry = z.infer<typeof recordEntrySchema>;

export const recordShowsSchema = z.enum([
  "all",
  "changes",
  "any-command",
  "status-and-logs",
  "settings",
]);
export type RecordShows = z.infer<typeof recordShowsSchema>;

/** `GET /installed-apps/:id/record?show=&after=`: newest first. */
export const recordQuerySchema = pageQuerySchema.extend({
  show: recordShowsSchema.default("all"),
});
export type RecordQuery = z.infer<typeof recordQuerySchema>;
export const recordPageSchema = pageSchemaOf(recordEntrySchema);
export type RecordPage = z.infer<typeof recordPageSchema>;

export const recordEntryOfSchema = installedAppIdSchema.extend({ entryId: z.uuid() });
export type RecordEntryOf = z.infer<typeof recordEntryOfSchema>;

/** A run with its masked output; `cutBytes` is how much of its start was left out. */
export const runWithOutputSchema = operationEntrySchema.extend({
  output: z.string().nullable(),
  cutBytes: z.number().int().nonnegative(),
});
export type RunWithOutput = z.infer<typeof runWithOutputSchema>;

/**
 * `GET` and `POST /installed-apps/:id/readings/:operation`: the newest that ran to its end, null
 * before the first, and why the one asked for after it didn't start or finish, null when none was.
 */
export const newestReadingSchema = z.object({
  run: runWithOutputSchema.nullable(),
  failure: z.object({ at: z.iso.datetime(), reason: z.string().min(1) }).nullable(),
});
export type NewestReading = z.infer<typeof newestReadingSchema>;

/** `POST /installed-apps/:id/status-field-trials`: null while no status output is kept. */
export const statusFieldTrialSchema = z.object({ reading: statusReadingSchema.nullable() });
export type StatusFieldTrial = z.infer<typeof statusFieldTrialSchema>;

/** `POST /installed-apps/:id/commands-chat`: the chat opened, and the message to review there. */
export const commandsChatSchema = z.object({
  roleKey: z.string().min(1),
  threadId: z.string().min(1),
  draft: z.string().min(1),
});
export type CommandsChat = z.infer<typeof commandsChatSchema>;

/** An Installed app was added, changed, read or removed: an open page reads it again. */
export const installedAppWebEventSchema = webEventSchema.extend({
  type: z.literal("installed-app.changed"),
  installedAppId: z.uuid(),
  projectId: z.string().min(1),
});
export type InstalledAppWebEvent = z.infer<typeof installedAppWebEventSchema>;
