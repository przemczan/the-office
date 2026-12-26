import { z } from "zod";
import { projectSchema } from "./projects.js";
import { roadmapItemKindSchema, roadmapItemStateSchema } from "./roadmaps.js";
import {
  fullStatsRangeSchema,
  fullStatsSplitSchema,
  statsDaySchema,
  statsSpendSchema,
  statsUsageBucketSchema,
} from "./stats.js";
import { ideaStateSchema, taskKindSchema, taskSchema } from "./work.js";
import { initiativeStateSchema, taskStateSchema } from "./work-states.js";

// What a Shelf tool reads of The Office with `office.read`, once a user allowed it (spec 2.19, "The
// access list"): the calls, and answers that hold the fields that list names and no others.

/** How many Tasks `read.tasks` answers at a time. */
export const SHELF_TOOL_TASKS_PAGE_SIZE = 100;

const recordIdSchema = z.uuid();
const projectIdSchema = z.string().min(1);

/** Each reading call; `shelfToolCallSchema` takes them beside the others. */
export const shelfToolReadCallSchemas = [
  z.strictObject({ call: z.literal("read.projects") }),
  z.strictObject({
    call: z.literal("read.tasks"),
    project: projectIdSchema.optional(),
    initiative: recordIdSchema.optional(),
    state: taskStateSchema.optional(),
    /** The `next` of the page before. */
    after: z.string().min(1).optional(),
  }),
  z.strictObject({ call: z.literal("read.task"), id: recordIdSchema }),
  z.strictObject({ call: z.literal("read.initiatives") }),
  z.strictObject({ call: z.literal("read.roadmaps") }),
  z.strictObject({ call: z.literal("read.ideas") }),
  z.strictObject({ call: z.literal("read.stats") }),
  z.strictObject({
    call: z.literal("read.stats-over-time"),
    range: fullStatsRangeSchema.default("7d"),
    split: fullStatsSplitSchema.default("model"),
  }),
] as const;

const projectReadSchema = z.object({
  id: projectIdSchema,
  name: z.string(),
  mark: projectSchema.shape.mark,
  /** Where the repository was cloned from, with no sign-in in it; null when The Office doesn't know. */
  repositoryAddress: z.string().nullable(),
});

const taskReadSchema = z.object({
  id: recordIdSchema,
  title: z.string(),
  kind: taskKindSchema,
  state: taskStateSchema,
  priority: taskSchema.shape.priority,
  tags: z.array(z.string()),
  projectId: projectIdSchema,
  initiativeId: recordIdSchema.nullable(),
  createdAt: z.iso.datetime(),
  /** When it was Done or Dropped. */
  endedAt: z.iso.datetime().nullable(),
});

const wholeTaskReadSchema = taskReadSchema.extend({
  description: z.string(),
  plan: z.string(),
  definitionOfDone: z.array(z.string()),
});

const initiativeReadSchema = z.object({
  id: recordIdSchema,
  name: z.string(),
  state: initiativeStateSchema,
  outcome: z.string(),
  projectIds: z.array(projectIdSchema),
  taskIds: z.array(recordIdSchema),
});

const roadmapReadSchema = z.object({
  id: recordIdSchema,
  name: z.string(),
  /** An archived Roadmap is off the list its page shows first. */
  state: z.enum(["open", "archived"]),
  goal: z.string(),
  projectIds: z.array(projectIdSchema),
  items: z.array(
    z.object({ kind: roadmapItemKindSchema, id: recordIdSchema, state: roadmapItemStateSchema }),
  ),
});

const ideaReadSchema = z.object({
  id: recordIdSchema,
  title: z.string(),
  notes: z.string(),
  state: ideaStateSchema,
  /** Null for an Office-wide one. */
  projectId: projectIdSchema.nullable(),
});

/** The Stats page's figures of this week. A record is named by its id alone. */
const statsReadSchema = z.object({
  weekStartsAt: z.iso.datetime(),
  tasksDone: z.int().nonnegative(),
  stageRetries: z.int().nonnegative(),
  topTasks: z.array(
    z.object({ taskId: recordIdSchema, projectId: projectIdSchema, tokens: z.int().nonnegative() }),
  ),
  /** The whole Office's tokens a day; null for a tool that reads chosen Projects only. */
  days: z.array(statsDaySchema).nullable(),
});

/** The Stats page's figures over a range, which The Office reads from Grafana. */
const statsOverTimeReadSchema = z.discriminatedUnion("state", [
  z.object({
    state: z.literal("read"),
    from: z.iso.datetime(),
    to: z.iso.datetime(),
    usage: z.array(statsUsageBucketSchema),
    costliestTasks: z.array(
      statsSpendSchema.extend({ taskId: recordIdSchema, projectId: projectIdSchema }),
    ),
    costliestInitiatives: z.array(statsSpendSchema.extend({ initiativeId: recordIdSchema })),
  }),
  /** Grafana isn't on, or didn't answer. */
  z.object({ state: z.literal("not-available") }),
]);

/** What each reading call answers, by its name. */
export const shelfToolReadAnswerSchemas = {
  "read.projects": z.object({ projects: z.array(projectReadSchema) }),
  /** The newest first, without the long texts, which `read.task` answers. */
  "read.tasks": z.object({ tasks: z.array(taskReadSchema), next: z.string().nullable() }),
  /** Null when there is no such Task for this tool. */
  "read.task": z.object({ task: wholeTaskReadSchema.nullable() }),
  "read.initiatives": z.object({ initiatives: z.array(initiativeReadSchema) }),
  "read.roadmaps": z.object({ roadmaps: z.array(roadmapReadSchema) }),
  "read.ideas": z.object({ ideas: z.array(ideaReadSchema) }),
  "read.stats": z.object({ stats: statsReadSchema }),
  "read.stats-over-time": z.object({ stats: statsOverTimeReadSchema }),
} as const;

export type ShelfToolReadName = keyof typeof shelfToolReadAnswerSchemas;
export type ShelfToolReadAnswers = {
  readonly [Name in ShelfToolReadName]: z.infer<(typeof shelfToolReadAnswerSchemas)[Name]>;
};
