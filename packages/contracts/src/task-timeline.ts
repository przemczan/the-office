import { z } from "zod";

/**
 * A Task's Timeline (spec §2.1.8), as `GET /tasks/:id/timeline` answers it: where the hours of each
 * of its starts went.
 */

/** What a stretch of a Task's time was, by the first that counts when two held. */
export const timelineKindSchema = z.enum([
  "working",
  "retrying",
  "paused",
  "waiting-on-you",
  "with-consultant",
  "queued",
  "no-record",
]);
export type TimelineKind = z.infer<typeof timelineKindSchema>;

const period = { from: z.iso.datetime(), to: z.iso.datetime() };

/** What a stretch's button opens on the Task page. */
export const timelineTargetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("run"), runId: z.uuid(), stageKey: z.string() }),
  z.object({ kind: z.literal("decision"), threadId: z.uuid(), decisionId: z.uuid() }),
  /** The Consultation's own Thread. */
  z.object({ kind: z.literal("consultation"), threadId: z.uuid(), decisionId: z.uuid() }),
]);
export type TimelineTarget = z.infer<typeof timelineTargetSchema>;

export const timelineStretchSchema = z.object({
  kind: timelineKindSchema,
  ...period,
  /** The Stage it was at; null in the queue for Start. */
  stageKey: z.string().nullable(),
  /** The Stage's round then, from 1; null in the queue for Start. */
  round: z.int().positive().nullable(),
  /** What happened, in sentences; its times are time marks. */
  what: z.string(),
  /** The other reasons that held during it, a minute or longer, each with when within it. */
  also: z.array(z.object({ kind: timelineKindSchema, ...period, what: z.string() })),
  opens: timelineTargetSchema.nullable(),
});
export type TimelineStretch = z.infer<typeof timelineStretchSchema>;

export const timelineStartSchema = z.object({
  /** Its place among the Task's starts, from 1. */
  number: z.int().positive(),
  ...period,
  /** Whether it goes on: `to` is then when the Timeline was read. */
  running: z.boolean(),
  /** Who started the Task over into this start, and when; null for the first start. */
  startedOver: z.object({ by: z.string(), at: z.iso.datetime() }).nullable(),
  /** When it was being planned before this start, in order; none when it wasn't planned. */
  planning: z.array(z.object(period)),
  /** In order and without gaps: they add up to the time from `from` to `to`. */
  stretches: z.array(timelineStretchSchema),
  /** Whether it ran before The Office kept all the Timeline needs, so part of it isn't told. */
  partlyKept: z.boolean(),
});
export type TimelineStart = z.infer<typeof timelineStartSchema>;

export const taskTimelineSchema = z.object({
  /** The Stages its stretches name, those no longer in the Pipeline too. */
  stages: z.array(
    z.object({
      key: z.string(),
      name: z.string(),
      kind: z.enum(["agent", "script", "gate", "publish"]),
    }),
  ),
  /** Its starts, the first one first; none for a Task that hasn't started. */
  starts: z.array(timelineStartSchema),
});
export type TaskTimeline = z.infer<typeof taskTimelineSchema>;
