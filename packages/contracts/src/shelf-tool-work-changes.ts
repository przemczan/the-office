import { z } from "zod";
import { prioritySchema } from "./work.js";

// What a Shelf tool changes, drops and starts of The Office's work, as far as a user allowed (spec
// 2.19.1, "Changing work" and "Starting work"): the calls, what the user is asked first, and the
// tool's record.

/** Changes and drops together that one tool makes an hour, those asked first included. */
export const SHELF_TOOL_CHANGES_AN_HOUR = 60;
/** Tasks one tool starts an hour, those asked first included. */
export const SHELF_TOOL_STARTS_AN_HOUR = 20;

/** A field as the tool read it, and as it would be. */
function changed<Value extends z.ZodType>(value: Value) {
  return z.strictObject({ from: value, to: value });
}

const taskChangeSchema = z.strictObject({
  title: changed(z.string()).optional(),
  description: changed(z.string()).optional(),
  priority: changed(prioritySchema).optional(),
  tags: changed(z.array(z.string())).optional(),
});
const ideaChangeSchema = z.strictObject({
  title: changed(z.string()).optional(),
  notes: changed(z.string()).optional(),
});

const recordIdSchema = z.string().min(1);

/** Each such call; `shelfToolCallSchema` takes them beside the others. */
export const shelfToolWorkChangeCallSchemas = [
  z.strictObject({
    call: z.literal("change.task"),
    id: recordIdSchema,
    change: taskChangeSchema,
  }),
  z.strictObject({
    call: z.literal("change.idea"),
    id: recordIdSchema,
    change: ideaChangeSchema,
  }),
  z.strictObject({ call: z.literal("drop.task"), id: recordIdSchema }),
  z.strictObject({ call: z.literal("drop.idea"), id: recordIdSchema }),
  z.strictObject({ call: z.literal("start.task"), id: recordIdSchema }),
] as const;

/** What each answers: the id of the record it changed, dropped or started. */
export interface ShelfToolWorkChangeAnswers {
  readonly "change.task": { readonly id: string };
  readonly "change.idea": { readonly id: string };
  readonly "drop.task": { readonly id: string };
  readonly "drop.idea": { readonly id: string };
  readonly "start.task": { readonly id: string };
}

/** The fields a change is of, a Task's and an Idea's together. */
export const shelfToolChangedFieldsSchema = taskChangeSchema.extend(ideaChangeSchema.shape);
export type ShelfToolChangedFields = z.infer<typeof shelfToolChangedFieldsSchema>;

/** The Task or Idea it is about, as the tool's call found it. */
const aboutRecord = {
  of: z.enum(["task", "idea"]),
  id: z.uuid(),
  title: z.string(),
  /** Null for an Office-wide Idea. */
  projectId: z.string().nullable(),
};

/** What the tool asks to do, whole. */
export const shelfToolWorkChangeContentSchema = z.discriminatedUnion("record", [
  z.object({
    record: z.literal("change"),
    ...aboutRecord,
    change: shelfToolChangedFieldsSchema,
  }),
  z.object({ record: z.literal("drop"), ...aboutRecord }),
  z.object({ record: z.literal("start"), ...aboutRecord }),
]);
export type ShelfToolWorkChangeContent = z.infer<typeof shelfToolWorkChangeContentSchema>;

/**
 * POST /shelf-tools/:id/work-changes/:changeId/answer, its body: true for Change it, Drop it or Start
 * it, false for don't. It answers the tool's waiting call, as POST /shelf-tools/:id/calls would.
 */
export const answerShelfToolWorkChangeSchema = z.object({ allow: z.boolean() });
export type AnswerShelfToolWorkChange = z.infer<typeof answerShelfToolWorkChangeSchema>;

/**
 * One change, drop or start in a tool's record. `asked` is one no user answered; `refused` one The
 * Office refused, with `times` how often it did so for the same reason since `firstAt`.
 */
export const shelfToolRecordWorkChangeSchema = z.object({
  kind: z.literal("work-change"),
  id: z.uuid(),
  record: z.enum(["change", "drop", "start"]),
  of: z.enum(["task", "idea"]),
  /** The Task's or Idea's id; for a refused one, whatever the tool gave. */
  recordId: z.string(),
  /** Its title then; null for one The Office didn't find. */
  title: z.string().nullable(),
  /** What it changed, before and after; null for a drop, a start and one refused at once. */
  change: shelfToolChangedFieldsSchema.nullable(),
  state: z.enum(["asked", "made", "declined", "refused"]),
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
export type ShelfToolRecordWorkChange = z.infer<typeof shelfToolRecordWorkChangeSchema>;
