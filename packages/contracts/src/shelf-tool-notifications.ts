import { z } from "zod";

// What a Shelf tool tells every user with `office.notify`, and the records it opens for the one who
// presses (spec 2.19.1, "Notifications" and "Opening records").

export const SHELF_TOOL_NOTIFICATION_MAX_LENGTH = 200;
/** How many one tool sends in an office day. */
export const SHELF_TOOL_NOTIFICATIONS_A_DAY = 20;
/** The longest address a tool may have The Office open. */
export const SHELF_TOOL_ADDRESS_MAX_LENGTH = 2_000;

/** A record a tool opens, by its id. */
export const shelfToolOpenedRecordSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("task"), id: z.uuid() }),
  z.strictObject({ kind: z.literal("idea"), id: z.uuid() }),
  z.strictObject({ kind: z.literal("initiative"), id: z.uuid() }),
]);
export type ShelfToolOpenedRecord = z.infer<typeof shelfToolOpenedRecordSchema>;

/** What pressing a tool's Notification opens. */
export const shelfToolNotificationOpensSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("tool") }),
  /** A file in the tool's own folder, by its path below it. */
  z.strictObject({ kind: z.literal("file"), path: z.string().min(1) }),
  ...shelfToolOpenedRecordSchema.options,
  /** A site; The Office asks first when the tool didn't name it. */
  z.strictObject({ kind: z.literal("address"), address: z.string() }),
]);
export type ShelfToolNotificationOpens = z.infer<typeof shelfToolNotificationOpensSchema>;

/** The calls; `shelfToolCallSchema` takes them beside the others. */
export const shelfToolTellingCallSchemas = [
  z.strictObject({
    call: z.literal("notify"),
    text: z.string(),
    opens: shelfToolNotificationOpensSchema.default({ kind: "tool" }),
  }),
  /**
   * Sent by The Office's own page as the user presses, which then opens the record itself. It says
   * whether the tool may, and nothing of the record, not even whether it is there.
   */
  z.strictObject({ call: z.literal("open-record"), record: shelfToolOpenedRecordSchema }),
] as const;

export interface ShelfToolTellingAnswers {
  readonly notify: null;
  readonly "open-record": null;
}

/** One Notification in a tool's record. */
export const shelfToolRecordNotificationSchema = z.object({
  kind: z.literal("notification"),
  id: z.uuid(),
  text: z.string(),
  opens: shelfToolNotificationOpensSchema,
  version: z.int().positive(),
  /** Who had the tool open; null for one sent in the background. */
  openedBy: z.string().nullable(),
  at: z.iso.datetime(),
});
export type ShelfToolRecordNotification = z.infer<typeof shelfToolRecordNotificationSchema>;
