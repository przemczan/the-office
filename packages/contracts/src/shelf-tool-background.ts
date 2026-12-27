import { z } from "zod";
import { webEventSchema } from "./events.js";
import { SHELF_TOOL_EVENT_KINDS } from "./shelf-tool-access-list.js";
import { shelfToolQuestionOutcomeSchema } from "./shelf-tool-questions.js";

// What a Shelf tool is told of, and its background part, which The Office runs on the server while
// the tool is closed (spec 2.19, "Events" and "Background running").

export const shelfToolEventKindSchema = z.enum(SHELF_TOOL_EVENT_KINDS);
export type ShelfToolEventKind = z.infer<typeof shelfToolEventKindSchema>;

/** What happened to which record, never what the record holds. */
export const shelfToolEventSchema = z.object({
  /** The same each time the tool is given it. */
  id: z.uuid(),
  kind: shelfToolEventKindSchema,
  /**
   * The record's id; for `request.answered` and `question.answered` that of the tool's own request
   * or question, for `schedule.due` the tool's.
   */
  record: z.string(),
  at: z.iso.datetime(),
  /** The state before and after, for a change of state. */
  from: z.string().optional(),
  to: z.string().optional(),
  /** What the tool's request was for, a drop being a change; for `request.answered` alone. */
  request: z.enum(["create", "change", "start"]).optional(),
  /** The Idea or Task the user's answer made, null for none; for a create's `request.answered` alone. */
  created: z.string().nullable().optional(),
  /** The Idea or Task it changed, dropped or started, null for none; for a change's and a start's alone. */
  about: z.string().nullable().optional(),
  /** How the question ended, for `question.answered` alone, and the person's message when they answered. */
  outcome: shelfToolQuestionOutcomeSchema.optional(),
  answer: z.string().optional(),
  /** How many due times it stands for, `at` being the last; for `schedule.due` alone. */
  dueTimes: z.int().positive().optional(),
});
export type ShelfToolEvent = z.infer<typeof shelfToolEventSchema>;

/** The web's event: something an open tool declared happened, for The Office's page to hand it. */
export const shelfToolEventWebEventSchema = webEventSchema.extend({
  type: z.literal("shelf-tool.event"),
  toolId: z.uuid(),
  event: shelfToolEventSchema,
});
export type ShelfToolEventWebEvent = z.infer<typeof shelfToolEventWebEventSchema>;

/** Why The Office stopped a background part: 5 runs failed in a row, or 100 ran within an hour. */
export const shelfToolBackgroundStopSchema = z.enum(["failing", "too-often"]);
export type ShelfToolBackgroundStop = z.infer<typeof shelfToolBackgroundStopSchema>;

export const shelfToolBackgroundSchema = z.object({
  /** What sets it off beside its schedule. */
  events: z.array(shelfToolEventKindSchema),
  /** Until a user starts it again. */
  stopped: z.object({ why: shelfToolBackgroundStopSchema, at: z.iso.datetime() }).nullable(),
  /** Why its runs wait though it may run, such as Docker not answering; null when they don't. */
  waitsWhy: z.string().nullable(),
});
export type ShelfToolBackground = z.infer<typeof shelfToolBackgroundSchema>;

/** How a background run stands: `cut` by a restart of The Office, `switched-off` with its tool or access. */
export const shelfToolRunStateSchema = z.enum([
  "running",
  "done",
  "failed",
  "stopped-by-alarm",
  "switched-off",
  "cut",
]);
export type ShelfToolRunState = z.infer<typeof shelfToolRunStateSchema>;

/** What a tool may read of The Office, as a run counts it. */
export const shelfToolReadKindSchema = z.enum([
  "projects",
  "tasks",
  "initiatives",
  "roadmaps",
  "ideas",
  "threads",
  "attachments",
  "stats",
]);
export type ShelfToolReadKind = z.infer<typeof shelfToolReadKindSchema>;

const countSchema = z.int().nonnegative();

/** How many files a tool wrote, moved and deleted in its own folder. */
export const shelfToolFileCountsSchema = z.object({
  written: countSchema,
  moved: countSchema,
  deleted: countSchema,
});
export type ShelfToolFileCounts = z.infer<typeof shelfToolFileCountsSchema>;

/** An event as a run was given it; `tries` counts the runs given it so far, this one included. */
export const shelfToolRunEventSchema = shelfToolEventSchema.extend({ tries: z.int().positive() });
export type ShelfToolRunEvent = z.infer<typeof shelfToolRunEventSchema>;

/** The most events a run has in the record's list; GET /shelf-tools/:id/runs/:runId has them all. */
export const SHELF_TOOL_RUN_LISTED_EVENTS = 20;

/** What stands for the sites past the most a record lists by name; no host name has a space. */
export const SHELF_TOOL_OTHER_SITES = "other sites";

/** One background run in a tool's record. */
export const shelfToolRecordRunSchema = z.object({
  kind: z.literal("run"),
  id: z.uuid(),
  version: z.int().positive(),
  state: shelfToolRunStateSchema,
  /** When it started. */
  at: z.iso.datetime(),
  endedAt: z.iso.datetime().nullable(),
  /** The first of them, in the order given. */
  events: z.array(shelfToolRunEventSchema),
  eventCount: countSchema,
  /** What it failed on, with the tool's file and line where the error names one. */
  error: z
    .object({ message: z.string(), file: z.string().nullable(), line: z.int().nullable() })
    .nullable(),
  /** How many records it read, by kind; a kind it didn't read isn't there. */
  read: z.partialRecord(shelfToolReadKindSchema, countSchema),
  /** How often it read each repository on GitHub, by its `owner/name`. */
  repositories: z.array(z.object({ name: z.string(), reads: z.int().positive() })),
  /** How often it read each Installed app, its status and its logs together; `project` is a name. */
  installedApps: z.array(
    z.object({ name: z.string(), project: z.string(), reads: z.int().positive() }),
  ),
  /** How many of its requests went out with each secret, by its name and the one site it is for. */
  secrets: z.array(z.object({ name: z.string(), site: z.string(), requests: z.int().positive() })),
  /** Its requests, by the site or the device of the home network they went to. */
  requests: z.array(
    z.object({
      /** Its name, or `SHELF_TOOL_OTHER_SITES` for those past the most a run lists. */
      site: z.string(),
      requests: countSchema,
      /** Sent and received together. */
      bytes: countSchema,
      failed: countSchema,
      /** Those of the failed ones refused as the tool didn't name the site. */
      refused: countSchema,
    }),
  ),
  /** What it changed in its own folder. */
  files: shelfToolFileCountsSchema,
  /** The lines kept of what it logged, and those past the limit, which aren't. */
  logLines: countSchema,
  logLinesLeftOut: countSchema,
  /** Its events that are never given again, as it was their second failed run. */
  eventsSkipped: countSchema,
  /** The events before it that were dropped, as too many waited. */
  eventsDropped: countSchema,
  /** The events before it the tool wasn't told of, as it caused them itself. */
  eventsLeftOut: countSchema,
});
export type ShelfToolRecordRun = z.infer<typeof shelfToolRecordRunSchema>;

/** GET /shelf-tools/:id/runs/:runId: the run whole, with all its events and what it logged. */
export const shelfToolRunSchema = shelfToolRecordRunSchema.extend({ log: z.array(z.string()) });
export type ShelfToolRun = z.infer<typeof shelfToolRunSchema>;
