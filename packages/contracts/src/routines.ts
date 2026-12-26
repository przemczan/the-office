import { z } from "zod";
import { webEventSchema } from "./events.js";
import { officeAction } from "./office-actions.js";
import { userRefSchema } from "./users.js";
import { prioritySchema, taskKindSchema } from "./work.js";

const timeOfDaySchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "The time is an hour and minutes, as 06:00.")
  .describe("The time of day on the office's clock, as HH:MM.");

/** How often each form of a schedule may be due (spec §2.20, "Schedule"). */
export const ROUTINE_EVERY_WEEKS = [1, 2, 3, 4] as const;
export const ROUTINE_EVERY_MONTHS = [1, 2, 3, 6, 12] as const;

/** When a Routine is due: once a day at most, on the office's clock. */
export const routineScheduleSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("days-of-the-week"),
    /** From 1 for Monday to 7 for Sunday. */
    weekdays: z
      .array(z.literal([1, 2, 3, 4, 5, 6, 7]))
      .min(1, "Choose at least one day of the week.")
      .describe("From 1 for Monday to 7 for Sunday."),
    everyWeeks: z.literal([...ROUTINE_EVERY_WEEKS]),
    time: timeOfDaySchema,
  }),
  z.object({
    kind: z.literal("day-of-the-month"),
    day: z
      .union([z.int().min(1).max(31), z.literal("last")])
      .describe('From 1 to 31, or "last"; a month without that day is due on its last.'),
    everyMonths: z.literal([...ROUTINE_EVERY_MONTHS]),
    time: timeOfDaySchema,
  }),
]);
export type RoutineSchedule = z.infer<typeof routineScheduleSchema>;

/** A usage cap's bounds, in % (spec §2.20, Defaults). */
export const ROUTINE_CAP = { min: 5, max: 100, step: 5 } as const;

const capSchema = z.int().min(ROUTINE_CAP.min).max(ROUTINE_CAP.max).multipleOf(ROUTINE_CAP.step);

/** The use of an engine past which a Routine's Task waits, by the measure the engine has. */
export const routineUsageCapSchema = z.object({
  fiveHour: capSchema.describe("% of the 5-hour window, on an engine with usage windows."),
  sevenDay: capSchema.describe("% of the 7-day window, on an engine with usage windows."),
  dailyCap: capSchema.describe("% of the engine's Daily cap, on an engine with no usage windows."),
});
export type RoutineUsageCap = z.infer<typeof routineUsageCapSchema>;

export const routinePublishingSchema = z.enum(["waits-for-you", "on-its-own"]);
export type RoutinePublishing = z.infer<typeof routinePublishingSchema>;

/** What the editor saves, each part whole. */
export const routineFieldsSchema = z.object({
  title: z.string().describe("Unique among the Project's Routines."),
  description: z.string().describe("What its Tasks are to do, in Markdown."),
  kind: taskKindSchema,
  priority: prioritySchema,
  plan: z.string().describe("The whole Plan its Tasks follow, in Markdown."),
  filesToChange: z
    .array(z.string())
    .describe("The files the Plan expects to change, by their paths in the repository."),
  definitionOfDone: z
    .array(z.string())
    .describe("Every statement, in order; a run that finds nothing must meet them too."),
  pipelineId: z.string().min(1).describe("The Pipeline its Tasks follow, by its id."),
  schedule: routineScheduleSchema,
  usageCap: routineUsageCapSchema,
  publishing: routinePublishingSchema.describe(
    "waits-for-you: the user lets each run's changes be published; on-its-own: the Pipeline publishes them.",
  ),
  autoMode: z.boolean().describe("Whether its Tasks have Auto mode on."),
});
export type RoutineFields = z.infer<typeof routineFieldsSchema>;

/** Why a Routine can't run or be switched on, and where that is settled. */
export const routineProblemSchema = z.object({
  reason: z.string(),
  settledIn: z.enum(["routine", "project-commands", "pipeline", "office-limits", "people"]),
});
export type RoutineProblem = z.infer<typeof routineProblemSchema>;

const dailyMeasureSchema = z.object({ cap: z.number(), used: z.number() });

/** An engine a Routine's Stages run on, by the measure that caps it, with its use now. */
export const routineEngineSchema = z.object({
  engineId: z.string(),
  name: z.string(),
  measure: z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("usage-windows"),
      /** The use now in %; null while it isn't read yet. */
      fiveHour: z.number().nullable(),
      sevenDay: z.number().nullable(),
    }),
    z.object({
      kind: z.literal("daily-cap"),
      /** The Daily caps set, null for none; with neither, nothing caps the Routine. */
      tokens: dailyMeasureSchema.nullable(),
      dollars: dailyMeasureSchema.nullable(),
    }),
  ]),
});
export type RoutineEngine = z.infer<typeof routineEngineSchema>;

export const routineSchema = routineFieldsSchema.extend({
  id: z.uuid(),
  projectId: z.string(),
  pipelineName: z.string().nullable(),
  on: z.boolean(),
  /** Who confirmed its Plan, Definition of Done and Pipeline as they are; null when Not confirmed. */
  confirmed: z.object({ by: userRefSchema, at: z.iso.datetime() }).nullable(),
  /** When what Confirm covers was last saved, which Confirm sends back. */
  confirmablePartsSavedAt: z.iso.datetime(),
  /** The next three due times; none while it is Off. */
  nextDue: z.array(z.iso.datetime()),
  /** Why it can't be switched on; empty when it can. */
  switchOnProblems: z.array(routineProblemSchema),
  /** What a due run would fail to start for, read live. */
  cannotRun: z.array(routineProblemSchema),
  engines: z.array(routineEngineSchema),
});
export type Routine = z.infer<typeof routineSchema>;

/** GET /projects/:projectId/routines: the Project's Routines by title, and the office's time zone. */
export const projectRoutinesSchema = z.object({
  routines: z.array(routineSchema),
  timeZone: z.string(),
});
export type ProjectRoutines = z.infer<typeof projectRoutinesSchema>;

/** GET /projects/:projectId/routines/engines?pipelineId=…: for the editor's Usage cap. */
export const routineEnginesSchema = z.object({ engines: z.array(routineEngineSchema) });
export type RoutineEngines = z.infer<typeof routineEnginesSchema>;

/**
 * GET /projects/:projectId/routines/due-times?schedule=<JSON>&routineId=…: the next three due times
 * of a schedule as it is chosen; `routineId` counts an unchanged schedule from its own last save.
 */
export const routineDueTimesSchema = z.object({
  dueTimes: z.array(z.iso.datetime()),
  timeZone: z.string(),
});
export type RoutineDueTimes = z.infer<typeof routineDueTimesSchema>;

/**
 * POST /routines/:id/confirmation, the users' alone (spec §2.20, "Confirming"). Refused when the
 * parts were saved again since `confirmablePartsSavedAt`, so nobody confirms what they didn't read.
 */
export const routineConfirmationSchema = z.object({
  confirmablePartsSavedAt: z.iso.datetime(),
  switchOn: z.boolean(),
});
export type RoutineConfirmation = z.infer<typeof routineConfirmationSchema>;

/** 422 from a Routine's routes, with every reason. */
export const routineRefusalSchema = z.object({
  statusCode: z.literal(422),
  message: z.string(),
  reasons: z.array(z.string()).min(1),
});
export type RoutineRefusal = z.infer<typeof routineRefusalSchema>;

/** A Project's Routine was added, changed, confirmed, switched or removed. */
export const routineWebEventSchema = webEventSchema.extend({
  type: z.literal("routine.changed"),
  projectId: z.string(),
  routineId: z.uuid(),
});
export type RoutineWebEvent = z.infer<typeof routineWebEventSchema>;

const routineIdInput = z.uuid().describe("The Routine's id, as list_routines gives it.");

/** Office action: a new Routine, Off and Not confirmed; what is left out takes its default. */
export const CREATE_ROUTINE_ACTION = officeAction({
  name: "create_routine",
  title: "Add a Routine",
  description:
    "Adds a Routine to a Project: a Task template with a schedule. It is Off and Not confirmed until the user confirms its Plan, Definition of Done and Pipeline on its page. Left out: a Chore of Normal priority on the Project's default Pipeline for its Kind, every Monday at 06:00, 50% of the 5-hour window, 80% of the 7-day window and 50% of a Daily cap, waiting for the user before publishing, with Auto mode on.",
  input: routineFieldsSchema.partial().extend({
    projectId: z.string().min(1).describe("The Project's id, as list_projects gives it."),
    title: routineFieldsSchema.shape.title,
  }),
  answer: routineSchema,
  route: { method: "POST", path: "/projects/:projectId/routines" },
  status: 201,
  area: "projectsAndSettings",
  group: "routines",
  subject: ({ projectId }) => ({ kind: "project", id: projectId }),
});

/** Office action: the Routine's fields given; what is left out stays. */
export const CHANGE_ROUTINE_ACTION = officeAction({
  name: "change_routine",
  title: "Change a Routine",
  description:
    "Changes a Routine from its next run on; what you leave out stays. Any change you make leaves it Not confirmed and Off until the user confirms it on its page.",
  input: routineFieldsSchema.partial().extend({ routineId: routineIdInput }),
  answer: routineSchema,
  route: { method: "PUT", path: "/routines/:routineId" },
  area: "projectsAndSettings",
  group: "routines",
  subject: ({ routineId }) => ({ kind: "routine", id: routineId }),
});

/** Office action: a Routine's On and Off switch. */
export const SWITCH_ROUTINE_ACTION = officeAction({
  name: "switch_routine",
  title: "Switch a Routine on or off",
  description:
    "Switches a Routine On or Off. On is refused, with every reason, while the user hasn't confirmed it, something it needs is missing or nothing caps its use. Off stops new runs only: its open Task goes on.",
  input: z.object({ routineId: routineIdInput, on: z.boolean() }),
  answer: routineSchema,
  route: { method: "PUT", path: "/routines/:routineId/on" },
  area: "projectsAndSettings",
  group: "routines",
  subject: ({ routineId }) => ({ kind: "routine", id: routineId }),
});

/** Office action: a Routine removed with its runs. */
export const REMOVE_ROUTINE_ACTION = officeAction({
  name: "remove_routine",
  title: "Remove a Routine",
  description:
    "Removes a Routine and its list of runs. Its open Task and the Tasks of its findings stay.",
  input: z.object({ routineId: routineIdInput }),
  answer: z.void(),
  route: { method: "DELETE", path: "/routines/:routineId" },
  status: 204,
  area: "projectsAndSettings",
  group: "routines",
  subject: ({ routineId }) => ({ kind: "routine", id: routineId }),
});

/** Routines' Office actions, each declared above. */
export const ROUTINES_OFFICE_ACTIONS = [
  CREATE_ROUTINE_ACTION,
  CHANGE_ROUTINE_ACTION,
  SWITCH_ROUTINE_ACTION,
  REMOVE_ROUTINE_ACTION,
] as const;
