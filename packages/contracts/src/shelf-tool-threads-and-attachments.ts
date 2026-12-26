import { z } from "zod";

// What a Shelf tool reads of the Threads on Tasks and Initiatives with `office.threads`, and of the
// Attachments of Tasks, Ideas and Initiatives with `office.attachments`, once a user allowed each
// (spec 2.19.1, "Threads and Attachments"): the calls, and answers that hold these fields alone.

/** How many messages `threads.messages` answers at a time. */
export const SHELF_TOOL_MESSAGES_PAGE_SIZE = 100;
/** How many characters `attachments.text` answers at a time. */
export const SHELF_TOOL_ATTACHMENT_TEXT_LENGTH = 200_000;
/** How much a file may hold for `attachments.file` to answer its bytes. */
export const SHELF_TOOL_ATTACHMENT_FILE_MAX_BYTES = 10 * 1024 * 1024;

const recordIdSchema = z.uuid();
/** The `next` of the page before. */
const afterSchema = z.string().min(1).optional();
const threadHomeSchema = z.strictObject({
  kind: z.enum(["task", "initiative"]),
  id: recordIdSchema,
});
const attachmentOwnerSchema = z.strictObject({
  kind: z.enum(["task", "idea", "initiative"]),
  id: recordIdSchema,
});

/** Each call that reads either; `shelfToolCallSchema` takes them beside the others. */
export const shelfToolThreadAndAttachmentCallSchemas = [
  z.strictObject({ call: z.literal("threads.list"), of: threadHomeSchema }),
  z.strictObject({
    call: z.literal("threads.messages"),
    thread: recordIdSchema,
    after: afterSchema,
  }),
  z.strictObject({ call: z.literal("attachments.list"), of: attachmentOwnerSchema }),
  z.strictObject({ call: z.literal("attachments.zip-files"), id: recordIdSchema }),
  z.strictObject({
    call: z.literal("attachments.text"),
    id: recordIdSchema,
    /** The path of one file in a zip, to read that one. */
    zipFile: z.string().min(1).optional(),
    after: afterSchema,
  }),
  z.strictObject({ call: z.literal("attachments.file"), id: recordIdSchema }),
] as const;

const threadSchema = z.object({
  id: recordIdSchema,
  kind: z.enum(["person", "stage", "consultation"]),
  /** Null before its first message. */
  title: z.string().nullable(),
  /** Who it is with, by name and Role. */
  person: z.string(),
  startedAt: z.iso.datetime(),
});

const messageSchema = z.object({
  id: recordIdSchema,
  at: z.iso.datetime(),
  /** As "the user Ann", "Jim, the Developer" or "The Office". */
  writtenBy: z.string(),
  text: z.string(),
});

const attachmentSchema = z.object({
  id: recordIdSchema,
  kind: z.enum(["document", "image", "file", "link", "files-space-link"]),
  name: z.string(),
  /** Null for a link of either kind, as its size. */
  mediaType: z.string().nullable(),
  size: z.int().nonnegative().nullable(),
  /** Where a link leads; null for anything else. */
  address: z.string().nullable(),
  addedAt: z.iso.datetime(),
});

/** Null on the last page. */
const nextSchema = z.string().nullable();

/** What each call answers, by its name; null for a record that isn't there for this tool. */
export const shelfToolThreadAndAttachmentAnswerSchemas = {
  "threads.list": z.object({ threads: z.array(threadSchema).readonly().nullable() }),
  "threads.messages": z.object({
    messages: z.array(messageSchema).readonly().nullable(),
    next: nextSchema,
  }),
  "attachments.list": z.object({ attachments: z.array(attachmentSchema).readonly().nullable() }),
  /** Null for a file that is no zip too. */
  "attachments.zip-files": z.object({
    files: z
      .array(z.object({ path: z.string(), size: z.int().nonnegative() }))
      .readonly()
      .nullable(),
  }),
  /** Null for a file with no text to read too, such as an image. */
  "attachments.text": z.object({ text: z.string().nullable(), next: nextSchema }),
  "attachments.file": z.object({
    /** In base64. */
    file: z.object({ bytes: z.base64(), size: z.int().nonnegative() }).nullable(),
  }),
} as const;

export type ShelfToolThreadAndAttachmentReadName =
  keyof typeof shelfToolThreadAndAttachmentAnswerSchemas;
export type ShelfToolThreadAndAttachmentAnswers = {
  readonly [Name in ShelfToolThreadAndAttachmentReadName]: z.infer<
    (typeof shelfToolThreadAndAttachmentAnswerSchemas)[Name]
  >;
};
