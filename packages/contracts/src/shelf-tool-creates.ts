import { z } from "zod";
import { webEventSchema } from "./events.js";
import { shelfToolFileCountsSchema, shelfToolRecordRunSchema } from "./shelf-tool-background.js";
import { shelfToolRecordNotificationSchema } from "./shelf-tool-notifications.js";
import { prioritySchema, taskKindSchema } from "./work.js";

// The Ideas and Tasks a Shelf tool creates with `office.create`, as far as a user allowed (spec
// 2.19, "Creating Ideas and Tasks"): the calls, what the user is asked first, and the tool's record.

/** Ideas and Tasks together that one tool creates an hour, those asked first included. */
export const SHELF_TOOL_CREATES_AN_HOUR = 20;

const projectIdSchema = z.string().min(1);

/** Each creating call; `shelfToolCallSchema` takes them beside the others. */
export const shelfToolCreateCallSchemas = [
  z.strictObject({
    call: z.literal("create.idea"),
    title: z.string(),
    notes: z.string().default(""),
    /** Null for an Office-wide Idea. */
    project: projectIdSchema.nullable(),
  }),
  z.strictObject({
    call: z.literal("create.task"),
    title: z.string(),
    description: z.string().default(""),
    project: projectIdSchema,
    priority: prioritySchema.default("normal"),
    kind: taskKindSchema.default("feature"),
    tags: z.array(z.string()).default([]),
  }),
] as const;

/** What each creating call answers: the new record's id. */
export interface ShelfToolCreateAnswers {
  readonly "create.idea": { readonly id: string };
  readonly "create.task": { readonly id: string };
}

/** An Idea or a Task as it would be made, whole. */
export const shelfToolCreateContentSchema = z.discriminatedUnion("record", [
  z.object({
    record: z.literal("idea"),
    title: z.string(),
    notes: z.string(),
    projectId: z.string().nullable(),
  }),
  z.object({
    record: z.literal("task"),
    title: z.string(),
    description: z.string(),
    projectId: z.string(),
    priority: prioritySchema,
    kind: taskKindSchema,
    tags: z.array(z.string()),
  }),
]);
export type ShelfToolCreateContent = z.infer<typeof shelfToolCreateContentSchema>;

/** A create the user answers first, which The Office's page shows over the tool, never the tool itself. */
export const shelfToolCreateRequestSchema = z.object({
  id: z.uuid(),
  content: shelfToolCreateContentSchema,
});
export type ShelfToolCreateRequest = z.infer<typeof shelfToolCreateRequestSchema>;

/**
 * POST /shelf-tools/:id/creates/:createId/answer, its body: true for Create, false for Don't create
 * it. It answers the tool's waiting call, as POST /shelf-tools/:id/calls would.
 */
export const answerShelfToolCreateSchema = z.object({ create: z.boolean() });
export type AnswerShelfToolCreate = z.infer<typeof answerShelfToolCreateSchema>;

/** GET /shelf-tools/:id/requests: the creates asked first in the background that still wait for a user. */
export const shelfToolRequestListSchema = z.object({
  requests: z.array(
    shelfToolCreateRequestSchema.extend({
      askedAt: z.iso.datetime(),
      /** Past it, it can't be answered any more. */
      answerableUntil: z.iso.datetime(),
    }),
  ),
});
export type ShelfToolRequestList = z.infer<typeof shelfToolRequestListSchema>;

/**
 * One create in a tool's record. `asked` is one no user answered; `refused` one The Office refused,
 * with `times` how often it did so for the same reason since `firstAt`, and the title of the last.
 */
export const shelfToolRecordCreateSchema = z.object({
  kind: z.literal("create"),
  id: z.uuid(),
  record: z.enum(["idea", "task"]),
  title: z.string(),
  state: z.enum(["asked", "created", "declined", "refused"]),
  /** The Idea or Task it made; null for one that made none. */
  recordId: z.uuid().nullable(),
  version: z.int().positive(),
  /** Who had the tool open; null for one that ran in the background. */
  openedBy: z.string().nullable(),
  /** When the tool asked for it, the last time for a refusal. */
  at: z.iso.datetime(),
  firstAt: z.iso.datetime(),
  times: z.int().positive(),
  /** Who answered it, when it was asked first. */
  answered: z.object({ by: z.string(), at: z.iso.datetime() }).nullable(),
  /** Why it was refused, in words for the user. */
  refusal: z.string().nullable(),
});
export type ShelfToolRecordCreate = z.infer<typeof shelfToolRecordCreateSchema>;

/**
 * An open tool's requests to one site it didn't name, refused before they were sent, each within an
 * hour of the last. A background run's are among its own `requests`.
 */
export const shelfToolRecordRefusedSiteSchema = z.object({
  kind: z.literal("refused-site"),
  id: z.uuid(),
  /** Its name, or `SHELF_TOOL_OTHER_SITES` for those past the most listed an hour. */
  site: z.string(),
  version: z.int().positive(),
  openedBy: z.string(),
  /** The last time. */
  at: z.iso.datetime(),
  firstAt: z.iso.datetime(),
  times: z.int().positive(),
});
export type ShelfToolRecordRefusedSite = z.infer<typeof shelfToolRecordRefusedSiteSchema>;

/**
 * An open tool's requests that went out with one secret, each within an hour of the last. A
 * background run's are its own `secrets`.
 */
export const shelfToolRecordSecretSchema = z.object({
  kind: z.literal("secret"),
  id: z.uuid(),
  name: z.string(),
  site: z.string(),
  version: z.int().positive(),
  openedBy: z.string(),
  /** The last time. */
  at: z.iso.datetime(),
  firstAt: z.iso.datetime(),
  times: z.int().positive(),
});
export type ShelfToolRecordSecret = z.infer<typeof shelfToolRecordSecretSchema>;

/**
 * What an open tool changed in its own folder, each change within an hour of the last. A background
 * run's are its own `files`.
 */
export const shelfToolRecordFilesSchema = z.object({
  kind: z.literal("files"),
  id: z.uuid(),
  version: z.int().positive(),
  openedBy: z.string(),
  /** The last time. */
  at: z.iso.datetime(),
  firstAt: z.iso.datetime(),
  files: shelfToolFileCountsSchema,
});
export type ShelfToolRecordFiles = z.infer<typeof shelfToolRecordFilesSchema>;

export const shelfToolRecordEntrySchema = z.discriminatedUnion("kind", [
  shelfToolRecordCreateSchema,
  shelfToolRecordFilesSchema,
  shelfToolRecordNotificationSchema,
  shelfToolRecordRefusedSiteSchema,
  shelfToolRecordRunSchema,
  shelfToolRecordSecretSchema,
]);
export type ShelfToolRecordEntry = z.infer<typeof shelfToolRecordEntrySchema>;

/** `?after=` of GET /shelf-tools/:id/record: the `next` of the page before. */
export const shelfToolRecordQuerySchema = z.object({ after: z.string().min(1).optional() });
export type ShelfToolRecordQuery = z.infer<typeof shelfToolRecordQuerySchema>;

/** GET /shelf-tools/:id/record: a page of the tool's record, newest first (spec 2.19, "The record"). */
export const shelfToolRecordSchema = z.object({
  entries: z.array(shelfToolRecordEntrySchema),
  /** What asks for the next page; null on the last. */
  next: z.string().nullable(),
});
export type ShelfToolRecord = z.infer<typeof shelfToolRecordSchema>;

/** The web's event: a tool's record has a new entry, or one of its entries changed. */
export const shelfToolRecordWebEventSchema = webEventSchema.extend({
  type: z.literal("shelf-tool.record-changed"),
  toolId: z.uuid(),
});
export type ShelfToolRecordWebEvent = z.infer<typeof shelfToolRecordWebEventSchema>;
