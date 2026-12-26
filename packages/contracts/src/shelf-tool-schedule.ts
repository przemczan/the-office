import { z } from "zod";

// When a Shelf tool's background part is started by the clock (spec 2.19.1, "Schedule").

/** The least time between two due times of one tool. */
export const SHELF_TOOL_SCHEDULE_MINUTES_APART = 15;
/** How often a tool may run every so often, in minutes counted from midnight. */
export const SHELF_TOOL_SCHEDULE_EVERY_MINUTES = [
  15, 30, 60, 120, 180, 240, 360, 480, 720,
] as const;

/** A tool's times, on the office's clock. The service judges whether they can be kept, in words. */
export const shelfToolScheduleSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("times-of-day"),
    /** Each "HH:MM". */
    times: z.array(z.string()),
    /** From 1 for Monday to 7 for Sunday. */
    weekdays: z.array(z.literal([1, 2, 3, 4, 5, 6, 7])),
  }),
  z.object({ kind: z.literal("every"), minutes: z.int() }),
]);
export type ShelfToolSchedule = z.infer<typeof shelfToolScheduleSchema>;

/** The schedule of a tool whose version in use suggests one. */
export const shelfToolScheduleStateSchema = z.object({
  /** The times it runs at, or would once it is allowed to: the users' own, else the suggested ones. */
  times: shelfToolScheduleSchema,
  /** What the version in use suggests. */
  suggested: shelfToolScheduleSchema,
  /** Null while it doesn't run on a schedule: Off, stopped, or the tool switched off. */
  nextDueAt: z.iso.datetime().nullable(),
  /** The office's clock, an IANA time zone. */
  timeZone: z.string(),
});
export type ShelfToolScheduleState = z.infer<typeof shelfToolScheduleStateSchema>;

/** PUT /shelf-tools/:id/schedule, its body: the times it runs at from now on. */
export const setShelfToolScheduleSchema = z.object({ schedule: shelfToolScheduleSchema });
export type SetShelfToolSchedule = z.infer<typeof setShelfToolScheduleSchema>;
