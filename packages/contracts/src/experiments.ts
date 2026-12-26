import { z } from "zod";
import { webEventSchema } from "./events.js";
import { officeAction } from "./office-actions.js";
import { routineEngineSchema, routineUsageCapSchema } from "./routines.js";

/** The set-up's bounds (spec §2.21, Defaults). */
export const EXPERIMENT_BOUNDS = {
  runsPerTry: { min: 1, max: 20 },
  timeLimitMinutes: { min: 1, max: 240 },
  /** In %. */
  smallestImprovement: { min: 0, max: 100 },
  /** In %. */
  mayGetWorseBy: { min: 0, max: 100 },
  tries: { min: 1, max: 500 },
  tokens: { min: 50_000 },
  endAfterNothingBetter: { min: 1, max: 500 },
} as const;

/** What a new Experiment starts with, its person being who holds Implements (spec §2.21, Defaults). */
export const NEW_EXPERIMENT_SETUP = {
  goal: "",
  scoreCommand: null,
  commandsBefore: [],
  scoreLabel: "score",
  better: "lower",
  runsPerTry: 1,
  timeLimitMinutes: 30,
  smallestImprovement: 1,
  checks: [],
  filesThatMayChange: [],
  lockedFiles: [],
  tries: 20,
  tokens: null,
  endAfterNothingBetter: 10,
  engineId: null,
  usageCap: { fiveHour: 50, sevenDay: 80, dailyCap: 50 },
} as const;

export const betterScoreSchema = z.enum(["lower", "higher"]);
export type BetterScore = z.infer<typeof betterScoreSchema>;

const commandKeySchema = z.string().min(1);

/** Something a kept try mustn't make worse (spec §2.21, "Checks"). */
export const experimentCheckSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("must-pass"),
    command: commandKeySchema.describe("The key of the Project's command that must exit with 0."),
  }),
  z.object({
    kind: z.literal("must-not-get-worse"),
    command: commandKeySchema
      .nullable()
      .describe(
        "The key of the Project's command that prints the number; null reads it from the score command's output.",
      ),
    label: z.string().describe("The label the number is printed after."),
    better: betterScoreSchema,
    mayGetWorseBy: z
      .number()
      .min(EXPERIMENT_BOUNDS.mayGetWorseBy.min)
      .max(EXPERIMENT_BOUNDS.mayGetWorseBy.max)
      .describe("How much worse than at the start it may get, in %."),
  }),
]);
export type ExperimentCheck = z.infer<typeof experimentCheckSchema>;

/** The part of the set-up everyone reads, Agents included; the final check is never in it. */
export const experimentSetupSchema = z.object({
  title: z.string(),
  goal: z.string().describe("What to make better, in words, as the Agent of the tries reads it."),
  scoreCommand: commandKeySchema
    .nullable()
    .describe("The key of the Project's command that prints the score; null while none is chosen."),
  commandsBefore: z
    .array(commandKeySchema)
    .describe(
      "The keys of the Project's commands that run once before each scoring, in order, such as a build.",
    ),
  scoreLabel: z.string().describe("The label the score is printed after, as `score: 12.5`."),
  better: betterScoreSchema.describe("Whether a lower or a higher score is better."),
  runsPerTry: z
    .int()
    .min(EXPERIMENT_BOUNDS.runsPerTry.min)
    .max(EXPERIMENT_BOUNDS.runsPerTry.max)
    .describe("How many times the score command runs per scoring; the median counts."),
  timeLimitMinutes: z
    .int()
    .min(EXPERIMENT_BOUNDS.timeLimitMinutes.min)
    .max(EXPERIMENT_BOUNDS.timeLimitMinutes.max)
    .describe("How long each run of the score command or a check may take."),
  smallestImprovement: z
    .number()
    .min(EXPERIMENT_BOUNDS.smallestImprovement.min)
    .max(EXPERIMENT_BOUNDS.smallestImprovement.max)
    .describe("By how much a try must beat the best to be kept, in %."),
  checks: z.array(experimentCheckSchema).describe("What a kept try mustn't make worse."),
  filesThatMayChange: z
    .array(z.string())
    .describe("Paths or patterns from the repository's root, such as src/pricing/**."),
  lockedFiles: z
    .array(z.string())
    .describe(
      "Paths or patterns that never change, besides those The Office always locks, such as the benchmark's own code.",
    ),
  tries: z
    .int()
    .min(EXPERIMENT_BOUNDS.tries.min)
    .max(EXPERIMENT_BOUNDS.tries.max)
    .nullable()
    .describe("The budget in tries; null for no limit in tries."),
  tokens: z
    .int()
    .min(EXPERIMENT_BOUNDS.tokens.min)
    .nullable()
    .describe("The budget in tokens; null for no limit in tokens."),
  endAfterNothingBetter: z
    .int()
    .min(EXPERIMENT_BOUNDS.endAfterNothingBetter.min)
    .max(EXPERIMENT_BOUNDS.endAfterNothingBetter.max)
    .nullable()
    .describe("Ends it after this many tries in a row with nothing better; null never does."),
  roleKey: z
    .string()
    .min(1)
    .nullable()
    .describe("The Role whose person makes the tries, by its key; it must edit files."),
  engineId: z
    .string()
    .min(1)
    .nullable()
    .describe("The engine the tries run on, by its id; null for the person's own in the Project."),
  usageCap: routineUsageCapSchema.describe(
    "The use of the engine past which the Experiment is Held.",
  ),
});
export type ExperimentSetup = z.infer<typeof experimentSetupSchema>;

/** Where the set-up shows a problem; the final check's problems are only in its own answers. */
export const experimentFieldSchema = z.enum(
  Object.keys(experimentSetupSchema.shape) as [keyof ExperimentSetup],
);
export type ExperimentField = z.infer<typeof experimentFieldSchema>;

export const experimentProblemSchema = z.object({
  field: experimentFieldSchema,
  reason: z.string(),
});
export type ExperimentProblem = z.infer<typeof experimentProblemSchema>;

export const experimentStateSchema = z.enum(["draft", "running", "held", "paused", "ended"]);
export type ExperimentState = z.infer<typeof experimentStateSchema>;

/** An Experiment as its page, its list and Agents read it: of the final check, only that it has one. */
export const experimentSchema = experimentSetupSchema.extend({
  id: z.uuid(),
  projectId: z.string(),
  state: experimentStateSchema,
  setUpBy: z.object({ name: z.string() }),
  createdAt: z.iso.datetime(),
  changedAt: z.iso.datetime(),
  /** Who makes the tries; null while nobody fills the Role. */
  personName: z.string().nullable(),
  /** The engine the tries would run on, with its use now; null while there is none. */
  engine: routineEngineSchema.nullable(),
  hasFinalCheck: z.boolean(),
  /** What a start would be refused for, read live; empty when nothing in the set-up refuses it. */
  cannotStart: z.array(experimentProblemSchema),
});
export type Experiment = z.infer<typeof experimentSchema>;

/** GET /experiments: every Project's, the one changed last first. */
export const experimentsSchema = z.object({ experiments: z.array(experimentSchema) });
export type Experiments = z.infer<typeof experimentsSchema>;

/**
 * GET /projects/:projectId/experiments/engine?roleKey=…&engineId=…: the engine the tries would run
 * on, for the window's sliders; either is left out for none chosen.
 */
export const experimentEngineSchema = z.object({ engine: routineEngineSchema.nullable() });
export type ExperimentEngine = z.infer<typeof experimentEngineSchema>;

/**
 * GET /projects/:projectId/experiments/matching-files?patterns=<JSON array>: how many files of the
 * base branch each path or pattern matches now, in the order asked.
 */
export const experimentMatchingFilesSchema = z.object({
  counts: z.array(z.object({ pattern: z.string(), files: z.int().nonnegative() })),
});
export type ExperimentMatchingFiles = z.infer<typeof experimentMatchingFilesSchema>;

/** The hidden final command (spec §2.21, "The final check"), the users' alone to read and set. */
export const experimentFinalCheckSchema = z.object({
  commandLine: z.string(),
  better: betterScoreSchema,
  label: z.string(),
  timeLimitMinutes: experimentSetupSchema.shape.timeLimitMinutes,
  /** An absolute path on the workstation; null for none. */
  dataFolder: z.string().nullable(),
});
export type ExperimentFinalCheck = z.infer<typeof experimentFinalCheckSchema>;

/**
 * GET /experiments/:id/final-check, PUT with an `ExperimentFinalCheck`, and DELETE, each the users'
 * alone: null while it has none, with what keeps it from running now.
 */
export const experimentFinalCheckAnswerSchema = z.object({
  finalCheck: experimentFinalCheckSchema.nullable(),
  problems: z.array(z.string()),
});
export type ExperimentFinalCheckAnswer = z.infer<typeof experimentFinalCheckAnswerSchema>;

/** 422 from an Experiment's routes, with every reason; `problems` names the set-up's fields. */
export const experimentRefusalSchema = z.object({
  statusCode: z.literal(422),
  message: z.string(),
  reasons: z.array(z.string()).min(1),
  problems: z.array(experimentProblemSchema),
});
export type ExperimentRefusal = z.infer<typeof experimentRefusalSchema>;

/** An Experiment was set up, changed or removed; it never says that its final check was. */
export const experimentWebEventSchema = webEventSchema.extend({
  type: z.literal("experiment.changed"),
  projectId: z.string(),
  experimentId: z.uuid(),
});
export type ExperimentWebEvent = z.infer<typeof experimentWebEventSchema>;

const experimentIdInput = z.uuid().describe("The Experiment's id, as list_experiments gives it.");

/** The subject of `create_experiment` and `copy_experiment`: the person's own new work (spec 6). */
export const NEW_EXPERIMENT_SUBJECT_ID = "new";

/** Office action: a new Experiment, a Draft; what is left out takes its default. */
export const CREATE_EXPERIMENT_ACTION = officeAction({
  name: "create_experiment",
  title: "Set up an Experiment",
  description:
    "Sets up an Experiment on a Project: an Agent will make one change at a time, and only what improves a score is kept. It is a Draft and runs nothing. A title is enough; the answer says what it still needs before it can start. Left out: the label score, lower is better, 1 run per try of at most 30 minutes, a smallest improvement of 1%, 20 tries with no limit in tokens, ending after 10 tries in a row with nothing better, made by whoever holds Implements, with a usage cap of 50% of the 5-hour window, 80% of the 7-day window and 50% of a Daily cap.",
  input: experimentSetupSchema.partial().extend({
    projectId: z.string().min(1).describe("The Project's id, as list_projects gives it."),
    title: experimentSetupSchema.shape.title,
  }),
  answer: experimentSchema,
  route: { method: "POST", path: "/projects/:projectId/experiments" },
  status: 201,
  area: "work",
  group: "experiments",
  subject: () => ({ kind: "experiment", id: NEW_EXPERIMENT_SUBJECT_ID }),
});

/** Office action: the set-up's fields given, while it is a Draft; what is left out stays. */
export const CHANGE_EXPERIMENT_ACTION = officeAction({
  name: "change_experiment",
  title: "Change an Experiment's set-up",
  description:
    "Changes the set-up of an Experiment that is a Draft; what you leave out stays, and a list you give replaces the whole list. Refused once it has started.",
  input: experimentSetupSchema.partial().extend({ experimentId: experimentIdInput }),
  answer: experimentSchema,
  route: { method: "PUT", path: "/experiments/:experimentId" },
  area: "work",
  group: "experiments",
  subject: ({ experimentId }) => ({ kind: "experiment", id: experimentId }),
});

/** Office action: a new Draft with another's set-up; only a user's copy takes the final check. */
export const COPY_EXPERIMENT_ACTION = officeAction({
  name: "copy_experiment",
  title: "Copy an Experiment's set-up",
  description:
    "Makes a new Draft with the set-up of an Experiment in any state, in the same Project. None of its tries come with it.",
  input: z.object({ experimentId: experimentIdInput }),
  answer: experimentSchema,
  route: { method: "POST", path: "/experiments/:experimentId/copy" },
  status: 201,
  area: "work",
  group: "experiments",
  subject: () => ({ kind: "experiment", id: NEW_EXPERIMENT_SUBJECT_ID }),
});

/** Office action: an Experiment removed; an Agent removes only one that has made no try. */
export const REMOVE_EXPERIMENT_ACTION = officeAction({
  name: "remove_experiment",
  title: "Remove an Experiment",
  description:
    "Removes an Experiment that has made no try. One with tries is only the user's to remove, on its page.",
  input: z.object({ experimentId: experimentIdInput }),
  answer: z.void(),
  route: { method: "DELETE", path: "/experiments/:experimentId" },
  status: 204,
  area: "work",
  group: "experiments",
  subject: ({ experimentId }) => ({ kind: "experiment", id: experimentId }),
});

/** Experiments' Office actions, each declared above. */
export const EXPERIMENTS_OFFICE_ACTIONS = [
  CREATE_EXPERIMENT_ACTION,
  CHANGE_EXPERIMENT_ACTION,
  COPY_EXPERIMENT_ACTION,
  REMOVE_EXPERIMENT_ACTION,
] as const;
