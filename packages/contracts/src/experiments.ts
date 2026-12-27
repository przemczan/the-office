import { z } from "zod";
import { webEventSchema } from "./events.js";
import { officeAction } from "./office-actions.js";
import { routineEngineSchema, routineUsageCapSchema } from "./routines.js";
import { taskStateSchema } from "./work-states.js";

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

/** What the runs of one number say together: their median, and how much they differed. */
export const experimentMeasuredSchema = z.object({
  value: z.number(),
  /** What stood straight after the number, such as `s`; empty for none. */
  unit: z.string(),
  /** The highest run less the lowest, in % of the median; null on a median of 0 they differ from. */
  spread: z.number().nullable(),
  /** Whether the runs differed: a varying score, or else a steady one. */
  varying: z.boolean(),
});
export type ExperimentMeasured = z.infer<typeof experimentMeasuredSchema>;

/** One command run of the start's scoring, those to come included. */
export const experimentStartRunSchema = z.object({
  /** Set once it has begun; its output is read by it. */
  id: z.uuid().nullable(),
  kind: z.enum(["before", "score", "check"]),
  /** The place of its check in the start's `checks`; null for the other kinds. */
  check: z.int().nonnegative().nullable(),
  commandName: z.string(),
  commandLine: z.string(),
  /** Which run of the command it is, from 1, and of how many. */
  run: z.int().positive(),
  runs: z.int().positive(),
  state: z.enum(["to-come", "running", "done", "failed"]),
  startedAt: z.iso.datetime().nullable(),
  endedAt: z.iso.datetime().nullable(),
  exitCode: z.int().nullable(),
  /** The numbers it printed: the score's `check` is null, a check's its place in `checks`. */
  readings: z.array(
    z.object({ check: z.int().nonnegative().nullable(), value: z.number(), unit: z.string() }),
  ),
});
export type ExperimentStartRun = z.infer<typeof experimentStartRunSchema>;

/** The scoring of the code as it is, before any change (spec §2.21, "The start"). */
export const experimentStartSchema = z.object({
  startedAt: z.iso.datetime(),
  /** The base branch's commit it scores; null until its scoring has fetched it. */
  commit: z.string().nullable(),
  /** When the starting score was known; null until then. */
  scoredAt: z.iso.datetime().nullable(),
  /** Every run in order, as planned when it was started. */
  runs: z.array(experimentStartRunSchema),
  /** The starting score, of the runs so far; null while there is none. */
  score: experimentMeasuredSchema.nullable(),
  /** The set-up's checks in their order, each with its result so far. */
  checks: z.array(
    z.object({
      check: experimentCheckSchema,
      /** The name of the command it runs; null when its number is read from the score's output. */
      commandName: z.string().nullable(),
      state: z.enum(["to-come", "passed", "failed"]),
      /** Its number at the start; null for a check that must pass, or while there is none. */
      number: experimentMeasuredSchema.nullable(),
    }),
  ),
  /** Why it couldn't start, once its start failed; it is a Draft again then. */
  failure: z
    .object({
      reason: z.string(),
      /** The run that failed; null when it failed before any. */
      runId: z.uuid().nullable(),
      /** The label no line of that run's output had; null when something else went wrong. */
      labelNotFound: z.string().nullable(),
    })
    .nullable(),
});
export type ExperimentStart = z.infer<typeof experimentStartSchema>;

/** What came of a finished try (spec §2.21, "A try's result"). */
export const experimentTryResultSchema = z.enum(["kept", "undone", "no-score"]);
export type ExperimentTryResult = z.infer<typeof experimentTryResultSchema>;

/** How an Experiment ended (spec §2.21, "States"). */
export const experimentResultSchema = z.enum([
  "better-found",
  "nothing-better",
  "stopped",
  "failed",
]);
export type ExperimentResult = z.infer<typeof experimentResultSchema>;

/** How far the tries are; every score here is as it stands beside the start's, in its unit. */
export const experimentProgressSchema = z.object({
  /** The Thread of the Agent that makes them; null before the first try. */
  threadId: z.uuid().nullable(),
  /** The finished tries, as they came. */
  finished: z.array(
    z.object({
      number: z.int().positive(),
      result: experimentTryResultSchema,
      /** Null for one with no score, or undone before it was compared. */
      standing: z.number().nullable(),
    }),
  ),
  /** The try being made or scored; null between two, and once ended. */
  running: z
    .object({
      number: z.int().positive(),
      state: z.enum(["making", "scoring"]),
      startedAt: z.iso.datetime(),
    })
    .nullable(),
  /** The last try kept; null while the start is still the best. */
  best: z
    .object({ number: z.int().positive(), change: z.string(), standing: z.number() })
    .nullable(),
  nothingBetterInARow: z.int().nonnegative(),
  /** Whether runs of the same code differ, and by how much in %; null when that can't be told. */
  varying: z.boolean(),
  spread: z.number().nullable(),
  /** By how much a try must beat the best to be kept, in %. */
  improvementNeeded: z.number(),
  /** Cache reads left out. */
  tokensSpent: z.int().nonnegative(),
  /** Whether it stops once the running try is finished. */
  stopAfterTry: z.boolean(),
  /** Whether its tries have ended and only its final check is left, running or Held. */
  inFinalCheck: z.boolean(),
  /** Null until it has ended. */
  end: z
    .object({
      at: z.iso.datetime(),
      result: experimentResultSchema,
      /** Goes on from "Ended after 16 tries: ". */
      reason: z.string(),
      /** Why the Agent had no idea left, in its words; null when it ended otherwise. */
      agentsWords: z.string().nullable(),
    })
    .nullable(),
});
export type ExperimentProgress = z.infer<typeof experimentProgressSchema>;

/** GET /experiments/:id/runs/:runId/output: the end of what a run printed, secrets masked. */
export const experimentRunOutputSchema = z.object({
  output: z.string(),
  /** Whether it was kept long enough and is gone, rather than empty. */
  removed: z.boolean(),
});
export type ExperimentRunOutput = z.infer<typeof experimentRunOutputSchema>;

/** An Experiment as its page, its list and Agents read it: of the final check, only that it has one and has run. */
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
  /** Whether it ran once the tries had ended, never how it went. */
  finalCheckHasRun: z.boolean(),
  /** What a start would be refused for, read live; empty when nothing in the set-up refuses it. */
  cannotStart: z.array(experimentProblemSchema),
  /** What a Held one waits for, such as another Experiment; null while it isn't Held. */
  heldBy: z.string().nullable(),
  /** When what holds it is over, when that is known; null otherwise. */
  heldUntil: z.iso.datetime().nullable(),
  /** Whether it gave way to normal work or a usage cap holds it; null for anything else. */
  heldFor: z.enum(["gave-way", "usage-cap"]).nullable(),
  /** How often it was stopped to give way since it was started. */
  gaveWay: z.int().nonnegative(),
  /** Its start, going on, done or failed; null while it was never started. */
  start: experimentStartSchema.nullable(),
  /** Its tries; null until its start is scored. */
  progress: experimentProgressSchema.nullable(),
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

/** The final check on one version; what it printed is read by its id, as `ExperimentRunOutput`. */
export const experimentFinalCheckRunSchema = z.object({
  id: z.uuid(),
  /** Null for the start. */
  tryNumber: z.int().positive().nullable(),
  state: z.enum(["to-come", "running", "done", "failed"]),
  startedAt: z.iso.datetime().nullable(),
  endedAt: z.iso.datetime().nullable(),
  score: z.object({ value: z.number(), unit: z.string() }).nullable(),
  /** Whether its score is better than the start's beside it; null for the start, or with no score. */
  holdsUp: z.boolean().nullable(),
  failure: z
    .object({
      reason: z.string(),
      /** The command that failed; null when it failed outside of any. */
      commandLine: z.string().nullable(),
      /** The label no line of its output had; null when something else went wrong. */
      labelNotFound: z.string().nullable(),
    })
    .nullable(),
});
export type ExperimentFinalCheckRun = z.infer<typeof experimentFinalCheckRunSchema>;

/**
 * GET /experiments/:id/final-check, PUT with an `ExperimentFinalCheck`, DELETE, and POST
 * /experiments/:id/final-check/run and /stop for an ended Experiment, each the users' alone.
 */
export const experimentFinalCheckAnswerSchema = z.object({
  /** Null while it has none. */
  finalCheck: experimentFinalCheckSchema.nullable(),
  /** What keeps it from running now. */
  problems: z.array(z.string()),
  /** Its run on the start as the Experiment started; null before, or with none. */
  atStart: experimentFinalCheckRunSchema.nullable(),
  /** Once the tries have ended: the start again, then the last kept tries; null while not run. */
  atEnd: z.array(experimentFinalCheckRunSchema).nullable(),
  /** Whether a user asked for it on the ended Experiment, and it waits or runs. */
  isAskedFor: z.boolean(),
  /** Whether a user can run it now, correcting it first when they want. */
  canRun: z.boolean(),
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

/** An Experiment was set up, changed, moved on or removed; it never says that its final check was. */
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
  offLimitsToTools: false,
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
  offLimitsToTools: false,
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
  offLimitsToTools: false,
  subject: () => ({ kind: "experiment", id: NEW_EXPERIMENT_SUBJECT_ID }),
});

/** Office action: an Experiment removed; an Agent removes only one that has made no try. */
export const REMOVE_EXPERIMENT_ACTION = officeAction({
  name: "remove_experiment",
  title: "Remove an Experiment",
  description:
    "Removes an Experiment that has made no try, stopping it first when it has started. One with tries is only the user's to remove, on its page.",
  input: z.object({ experimentId: experimentIdInput }),
  answer: z.void(),
  route: { method: "DELETE", path: "/experiments/:experimentId" },
  status: 204,
  area: "work",
  group: "experiments",
  offLimitsToTools: false,
  subject: ({ experimentId }) => ({ kind: "experiment", id: experimentId }),
});

/** Office action: a Draft started; the code as it is is scored first, before any change. */
export const START_EXPERIMENT_ACTION = officeAction({
  name: "start_experiment",
  title: "Start an Experiment",
  description:
    "Starts an Experiment that is a Draft: The Office first scores the base branch as it is, and runs every check on it. It goes back to Draft, saying why, when a command fails, prints no score or runs out of time, or when a check fails. One is scored at a time, so it may wait for another. Refused, with every reason, while its set-up can't start or the fire alarm is on.",
  input: z.object({ experimentId: experimentIdInput }),
  answer: experimentSchema,
  route: { method: "POST", path: "/experiments/:experimentId/start" },
  area: "work",
  group: "movingWork",
  offLimitsToTools: false,
  subject: ({ experimentId }) => ({ kind: "experiment", id: experimentId }),
});

/** Stop's two ways (spec §2.21, "Pause and Stop"). */
export const experimentStopWaySchema = z.enum(["after-try", "now"]);
export type ExperimentStopWay = z.infer<typeof experimentStopWaySchema>;

/** Office action: a started Experiment stopped; with no try made, it is a Draft again. */
export const STOP_EXPERIMENT_ACTION = officeAction({
  name: "stop_experiment",
  title: "Stop an Experiment",
  description:
    "Stops a started Experiment: after its running try, which is finished and scored first, or now, which cuts that try off. Its finished tries stay, and it can't be started again. With no try made yet it goes back to Draft either way, and its starting score is dropped.",
  input: z.object({
    experimentId: experimentIdInput,
    way: experimentStopWaySchema
      .default("after-try")
      .describe("after-try finishes and scores the running try first; now cuts it off."),
  }),
  answer: experimentSchema,
  route: { method: "POST", path: "/experiments/:experimentId/stop" },
  area: "work",
  group: "movingWork",
  offLimitsToTools: false,
  subject: ({ experimentId }) => ({ kind: "experiment", id: experimentId }),
});

/** The Task made from a try, as the try names it. */
export const experimentTryTaskSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  state: taskStateSchema,
});
export type ExperimentTryTask = z.infer<typeof experimentTryTaskSchema>;

/** Office action: a Task made from a try, its branch starting with the try's change. */
export const CREATE_TASK_FROM_TRY_ACTION = officeAction({
  name: "create_task_from_try",
  title: "Make a Task from a try",
  description:
    "Makes a Task in Backlog of the Experiment's Project from a try with a score, kept or undone. Its branch starts with the try's change, everything kept before it included, and it is planned, reviewed and published as any Task. The Title and the Description are filled in unless you give them. Refused while the try has a Task that isn't Dropped.",
  input: z.object({
    experimentId: experimentIdInput,
    number: z.coerce
      .number()
      .int()
      .positive()
      .describe("The try's number, as read_experiment gives it."),
    title: z.string().optional().describe("The Task's title; left out, the try's change."),
    description: z
      .string()
      .optional()
      .describe(
        "The Task's Description, in Markdown; left out, the goal, the scores, the change and its reason.",
      ),
  }),
  answer: experimentTryTaskSchema,
  route: { method: "POST", path: "/experiments/:experimentId/tries/:number/task" },
  status: 201,
  area: "work",
  group: "taskRecords",
  offLimitsToTools: false,
  subject: ({ experimentId }) => ({ kind: "experiment", id: experimentId }),
});

/** Experiments' Office actions, each declared above. */
export const EXPERIMENTS_OFFICE_ACTIONS = [
  CREATE_EXPERIMENT_ACTION,
  CHANGE_EXPERIMENT_ACTION,
  COPY_EXPERIMENT_ACTION,
  REMOVE_EXPERIMENT_ACTION,
  START_EXPERIMENT_ACTION,
  STOP_EXPERIMENT_ACTION,
  CREATE_TASK_FROM_TRY_ACTION,
] as const;
