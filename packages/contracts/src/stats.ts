import { z } from "zod";
import { tokenTotalsSchema } from "./conversations.js";
import { engineIdSchema } from "./engines.js";
import { filesSpaceUnreachableSchema } from "./files-space-links.js";
import { filesSpaceStorageKindSchema } from "./files-spaces.js";
import { officeAction } from "./office-actions.js";
import { usageWindowSchema } from "./notifications.js";
import { projectFilterParamSchema } from "./project-filter.js";
import { saveTelemetrySchema, telemetrySettingsSchema } from "./telemetry.js";

/** How many office days the basic stats' tokens per day covers, ending today (spec 2.11). */
export const BASIC_STATS_DAYS = 30;

/** How many Tasks the basic stats' top Tasks lists at most (spec 2.11). */
export const BASIC_STATS_TOP_TASKS = 10;

/**
 * The query of GET /stats/basic: the Projects the Project filter shows as one `project` each,
 * every Project when none is named. It narrows only what belongs to a Task.
 */
export const basicStatsQuerySchema = z.object({ project: projectFilterParamSchema() });
export type BasicStatsQuery = z.infer<typeof basicStatsQuerySchema>;

/** One office day's tokens, Office-wide, each kind apart; `day` is its office day, YYYY-MM-DD. */
export const statsDaySchema = z.object({
  day: z.iso.date(),
  tokens: tokenTotalsSchema,
});
export type StatsDay = z.infer<typeof statsDaySchema>;

/** A Task among those with the most tokens from Stage runs started this week, counted tokens. */
export const statsTopTaskSchema = z.object({
  taskId: z.uuid(),
  title: z.string(),
  projectId: z.string(),
  tokens: z.number().int().nonnegative(),
});
export type StatsTopTask = z.infer<typeof statsTopTaskSchema>;

/**
 * An engine's Usage windows now: `none` for an engine without Usage windows, `not-read` while
 * they aren't read yet, `read` with the latest reading.
 */
export const statsEngineWindowsSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("none") }),
  z.object({ state: z.literal("not-read") }),
  z.object({
    state: z.literal("read"),
    fiveHour: usageWindowSchema,
    sevenDay: usageWindowSchema,
    readAt: z.iso.datetime(),
  }),
]);
export type StatsEngineWindows = z.infer<typeof statsEngineWindowsSchema>;

export const statsEngineSchema = z.object({
  engineId: engineIdSchema,
  name: z.string(),
  windows: statsEngineWindowsSchema,
});
export type StatsEngine = z.infer<typeof statsEngineSchema>;

/**
 * The basic stats (spec 2.11), from what The Office already keeps. Tokens per day and the engines'
 * windows are Office-wide; the top Tasks, Tasks done and Stage retries follow the Project filter.
 */
export const basicStatsSchema = z.object({
  /** The last 30 office days, oldest first, ending today; a day with nothing is all zero. */
  days: z.array(statsDaySchema),
  /** The start of the office day that is this week's Monday. */
  weekStartsAt: z.iso.datetime(),
  /** Up to 10, most counted tokens first. */
  topTasks: z.array(statsTopTaskSchema),
  /** The Tasks that moved to Done this week, each counted once. */
  tasksDone: z.number().int().nonnegative(),
  /** The Stage runs started this week whose Stage already had a run on the same Task. */
  stageRetries: z.number().int().nonnegative(),
  /** Every engine, in Settings › Engines' order. */
  engines: z.array(statsEngineSchema),
});
export type BasicStats = z.infer<typeof basicStatsSchema>;

/** The full stats' ranges (spec 2.11): 24 h by the hour, 7 d and 30 d by fixed steps. */
export const FULL_STATS_RANGES = ["24h", "7d", "30d"] as const;
export const fullStatsRangeSchema = z.enum(FULL_STATS_RANGES);
export type FullStatsRange = z.infer<typeof fullStatsRangeSchema>;

/** What tokens and estimated cost over time are split by, from the metrics' attributes. */
export const FULL_STATS_SPLITS = ["model", "role", "stage", "pipeline", "project"] as const;
export const fullStatsSplitSchema = z.enum(FULL_STATS_SPLITS);
export type FullStatsSplit = z.infer<typeof fullStatsSplitSchema>;

/** How many Tasks and Initiatives the most expensive lists hold at most (spec 2.11). */
export const FULL_STATS_COSTLIEST = 10;

/**
 * The query of GET /stats/full: the range (7 d by default), the split (model by default) and the
 * Projects the Project filter shows, one `project` each, every Project when none is named.
 */
export const fullStatsQuerySchema = z.object({
  range: fullStatsRangeSchema.default("7d"),
  split: fullStatsSplitSchema.default("model"),
  project: projectFilterParamSchema(),
});
export type FullStatsQuery = z.infer<typeof fullStatsQuerySchema>;

/** The ranges of Estimates against tokens used, by when a Task was Done (spec 2.11.2). */
export const STATS_ESTIMATES_RANGES = ["30d", "90d", "all"] as const;
export const statsEstimatesRangeSchema = z.enum(STATS_ESTIMATES_RANGES);
export type StatsEstimatesRange = z.infer<typeof statsEstimatesRangeSchema>;

/**
 * The query of GET /stats/estimates: the range (90 d by default) and the Projects the Project
 * filter shows, one `project` each, every Project when none is named.
 */
export const statsEstimatesQuerySchema = z.object({
  range: statsEstimatesRangeSchema.default("90d"),
  project: projectFilterParamSchema(),
});
export type StatsEstimatesQuery = z.infer<typeof statsEstimatesQuerySchema>;

/** A done Task's estimated tokens against those its Stage runs used, both since its latest Start. */
export const statsEstimatedTaskSchema = z.object({
  taskId: z.uuid(),
  title: z.string(),
  projectId: z.string(),
  /** Null for a Task with no Pipeline. */
  pipelineId: z.string().nullable(),
  estimatedTokens: z.number().positive(),
  /** Counted tokens: cache reads left out. */
  usedTokens: z.number().nonnegative(),
  /** Learnt from so many earlier Tasks, or the Planner's own. */
  basis: z.discriminatedUnion("source", [
    z.object({ source: z.literal("history"), tasks: z.number().int().positive() }),
    z.object({ source: z.literal("planner") }),
  ]),
});
export type StatsEstimatedTask = z.infer<typeof statsEstimatedTaskSchema>;

/** How many of a Pipeline's done Tasks have nothing to compare, by why. */
export const statsLeftOutTasksSchema = z.object({
  pipelineId: z.string().nullable(),
  /** Started before The Office began keeping estimates. */
  startedBefore: z.number().int().nonnegative(),
  noEstimate: z.number().int().nonnegative(),
});
export type StatsLeftOutTasks = z.infer<typeof statsLeftOutTasksSchema>;

/** Estimates against tokens used (spec 2.11.2), from The Office's own database. */
export const statsEstimatesSchema = z.object({
  /** The smallest estimate first. */
  tasks: z.array(statsEstimatedTaskSchema),
  /** One for each Pipeline that has any. */
  leftOut: z.array(statsLeftOutTasksSchema),
  /** The Pipelines of all these Tasks, by name; a null name is one no longer there. */
  pipelines: z.array(z.object({ id: z.string(), name: z.string().nullable() })),
  /** When the oldest kept estimate's Task started, Office-wide; null while none is kept. */
  keptSince: z.iso.datetime().nullable(),
});
export type StatsEstimates = z.infer<typeof statsEstimatesSchema>;

/** Counted tokens (cache reads left out) and their estimated cost in US dollars. */
export const statsSpendSchema = z.object({
  tokens: z.number().nonnegative(),
  estimatedCostUsd: z.number().nonnegative(),
});
export type StatsSpend = z.infer<typeof statsSpendSchema>;

/**
 * One step of tokens and estimated cost over time, starting `at`, by the split's values. A group
 * named "" is work the split's attribute was empty for: outside a Stage, no Pipeline, no Project.
 */
export const statsUsageBucketSchema = z.object({
  at: z.iso.datetime(),
  groups: z.array(statsSpendSchema.extend({ name: z.string() })),
});
export type StatsUsageBucket = z.infer<typeof statsUsageBucketSchema>;

/**
 * What some of a run's calls ran on, as the Task page names it: the model on the engine, by the
 * engine's name ("Removed engine" when no longer known), with the engine it stood in for when the
 * calls were a Stage run's on a Stand-in Engine.
 */
export const statsRanOnSchema = statsSpendSchema.extend({
  engineName: z.string(),
  model: z.string(),
  standInForEngineName: z.string().optional(),
});
export type StatsRanOn = z.infer<typeof statsRanOnSchema>;

/** One try of a Stage: Run 1, Run 2 (a Stage retry), and so on, in the order they first ran. */
export const statsStageTrySchema = statsSpendSchema.extend({
  try: z.number().int().positive(),
  /** Each engine and model its calls ran on, most estimated cost first. */
  ranOn: z.array(statsRanOnSchema),
});
export type StatsStageTry = z.infer<typeof statsStageTrySchema>;

export const statsStageSpendSchema = z.object({
  stageName: z.string(),
  tries: z.array(statsStageTrySchema),
});
export type StatsStageSpend = z.infer<typeof statsStageSpendSchema>;

/** A Task among the most expensive in the range, with its estimated cost per Stage and per try. */
export const statsCostliestTaskSchema = statsSpendSchema.extend({
  taskId: z.uuid(),
  title: z.string(),
  projectId: z.string(),
  stages: z.array(statsStageSpendSchema),
  /** Its calls outside a Stage: its planning, a person's own Thread on it. */
  outsideStages: statsSpendSchema,
});
export type StatsCostliestTask = z.infer<typeof statsCostliestTaskSchema>;

/** An Initiative among the most expensive in the range, with its Tasks and its own Threads. */
export const statsCostliestInitiativeSchema = statsSpendSchema.extend({
  initiativeId: z.uuid(),
  title: z.string(),
  projectIds: z.array(z.string()),
  /** Most estimated cost first; a Task that no longer exists is left out. */
  tasks: z.array(
    statsSpendSchema.extend({
      taskId: z.uuid(),
      title: z.string(),
      /** Each engine and model its calls ran on, most estimated cost first. */
      ranOn: z.array(statsRanOnSchema),
    }),
  ),
  /** The Initiative's own Threads, outside any of its Tasks. */
  ownThreads: statsSpendSchema,
});
export type StatsCostliestInitiative = z.infer<typeof statsCostliestInitiativeSchema>;

/** How full a Usage window was, from 0 to 100, at the step starting `at`. */
export const statsWindowPointSchema = z.object({
  at: z.iso.datetime(),
  percentUsed: z.number(),
});
export type StatsWindowPoint = z.infer<typeof statsWindowPointSchema>;

/** An engine's Usage windows over the range, Office-wide. */
export const statsEngineWindowsOverTimeSchema = z.object({
  engineId: engineIdSchema,
  name: z.string(),
  fiveHour: z.array(statsWindowPointSchema),
  sevenDay: z.array(statsWindowPointSchema),
});
export type StatsEngineWindowsOverTime = z.infer<typeof statsEngineWindowsOverTimeSchema>;

/** An Agent Stage run in the range, for the lane of what was running on its engine. */
export const statsRunningStageRunSchema = z.object({
  engineId: engineIdSchema,
  taskId: z.uuid(),
  title: z.string(),
  projectId: z.string(),
  stageName: z.string(),
  startedAt: z.iso.datetime(),
  /** Absent while it still runs. */
  endedAt: z.iso.datetime().optional(),
});
export type StatsRunningStageRun = z.infer<typeof statsRunningStageRunSchema>;

/** The full stats as read from Grafana, for the range asked. */
export const fullStatsReadSchema = z.object({
  state: z.literal("full"),
  address: z.string(),
  range: fullStatsRangeSchema,
  split: fullStatsSplitSchema,
  from: z.iso.datetime(),
  to: z.iso.datetime(),
  /** Oldest first, one per step of the range, a step with nothing holding no group. */
  usage: z.array(statsUsageBucketSchema),
  /** Up to 10 each, most estimated cost first. */
  costliestTasks: z.array(statsCostliestTaskSchema),
  costliestInitiatives: z.array(statsCostliestInitiativeSchema),
  /** Each engine that has Usage windows, in Settings › Engines' order. */
  windows: z.array(statsEngineWindowsOverTimeSchema),
  /** Oldest first. */
  running: z.array(statsRunningStageRunSchema),
});
export type FullStatsRead = z.infer<typeof fullStatsReadSchema>;

/**
 * The Grafana states (spec 2.11, States) in which nothing was read: `not-on` unless Bundled
 * Grafana, or the user's own endpoint with a Grafana read address, is chosen and telemetry isn't
 * set by the environment; then whether the bundled Grafana starts, couldn't start, can't be
 * reached, refused the read token or holds nothing The Office sent.
 */
const grafanaUnreadSchemas = [
  z.object({ state: z.literal("not-on") }),
  z.object({ state: z.literal("starting"), address: z.string() }),
  z.object({ state: z.literal("failed"), address: z.string(), problem: z.string() }),
  z.object({
    state: z.literal("unreachable"),
    address: z.string(),
    problem: z.string().optional(),
  }),
  z.object({ state: z.literal("rejected"), address: z.string() }),
  z.object({ state: z.literal("no-data"), address: z.string() }),
] as const;

/** GET /stats/full: a Grafana state, or the full stats Grafana answered. */
export const fullStatsSchema = z.discriminatedUnion("state", [
  ...grafanaUnreadSchemas,
  fullStatsReadSchema,
]);
export type FullStats = z.infer<typeof fullStatsSchema>;

/**
 * System health's ranges (spec 2.11, System health): 1 h from The Office's own Health readings,
 * one every 5 s; 24 h by 5 min, 7 d by the hour and 30 d by 6 h from Grafana.
 */
export const SYSTEM_HEALTH_RANGES = ["1h", "24h", "7d", "30d"] as const;
export const systemHealthRangeSchema = z.enum(SYSTEM_HEALTH_RANGES);
export type SystemHealthRange = z.infer<typeof systemHealthRangeSchema>;

/** The query of GET /stats/system-health: the range, 1 h by default. Office-wide: no Project filter. */
export const systemHealthQuerySchema = z.object({
  range: systemHealthRangeSchema.default("1h"),
});
export type SystemHealthQuery = z.infer<typeof systemHealthQuerySchema>;

/** How many statement shapes, routes and External calls the last hour's tables keep at most. */
export const SYSTEM_HEALTH_KEPT_ROWS = 500;

/** What is running now, read on every range. */
export const systemHealthLoadNowSchema = z.object({
  /** Engine sessions working now: in Stages, chats and Threads. */
  sessionsRunning: z.number().int().nonnegative(),
  /** Agent and Script Stages running now, on any Task. */
  stageRunsRunning: z.number().int().nonnegative(),
  /** Browser tabs following The Office's events now, from every signed-in device. */
  browserConnectionsOpen: z.number().int().nonnegative(),
});
export type SystemHealthLoadNow = z.infer<typeof systemHealthLoadNowSchema>;

/**
 * One Health reading (1 h) or one Grafana step (the longer ranges), ending `at`. A step gives the
 * highest event loop lag and connections waiting in it, the p95 times of all its requests, queries
 * and External calls, how many of its External calls failed, and the mean of the rest. A figure
 * nothing measured is null: no request, query or External call in the step has no p95 time, a block
 * Grafana didn't answer has nulls throughout, and so has one The Office didn't send yet.
 */
export const systemHealthPointSchema = z.object({
  at: z.iso.datetime(),
  eventLoopLagP99Ms: z.number().nonnegative().nullable(),
  eventLoopLagMaxMs: z.number().nonnegative().nullable(),
  /** The Office's CPU against one core: near 100%, its work queues up. */
  officeCpuPercent: z.number().nonnegative().nullable(),
  /** The Office's CPU as a share of all the workstation's cores. */
  officeCpuOfWorkstationPercent: z.number().nonnegative().nullable(),
  /** The process's resident memory. */
  memoryInUseBytes: z.number().nonnegative().nullable(),
  heapUsedBytes: z.number().nonnegative().nullable(),
  workstationCpuPercent: z.number().nonnegative().nullable(),
  workstationMemoryPercent: z.number().nonnegative().nullable(),
  requestsPerMinute: z.number().nonnegative().nullable(),
  requestP95Ms: z.number().nonnegative().nullable(),
  queriesPerMinute: z.number().nonnegative().nullable(),
  queryP95Ms: z.number().nonnegative().nullable(),
  /** The most queries waiting for one of the pool's connections at once. */
  connectionsWaiting: z.number().int().nonnegative().nullable(),
  externalCallsPerMinute: z.number().nonnegative().nullable(),
  externalCallP95Ms: z.number().nonnegative().nullable(),
  /** How many External calls failed in the reading or step: 0 when calls were measured, none failed. */
  failedExternalCalls: z.number().int().nonnegative().nullable(),
});
export type SystemHealthPoint = z.infer<typeof systemHealthPointSchema>;

/** A row's figures in a slowest table, over the range. */
const slowestFiguresSchema = z.object({
  count: z.number().int().nonnegative(),
  p95Ms: z.number().nonnegative(),
  maxMs: z.number().nonnegative(),
  totalMs: z.number().nonnegative(),
});

/** A route is marked slow once its p95 passes this (spec 2.11.3, Requests). */
export const SLOW_ROUTE_P95_MS = 500;

/**
 * A route among the slowest: its method and template (`GET`, `/api/tasks/:id`), never the address
 * asked for; `route` null is every request no route answered, "Unmatched".
 */
export const systemHealthSlowestRouteSchema = slowestFiguresSchema.extend({
  route: z.object({ method: z.string(), template: z.string() }).nullable(),
  /**
   * The database queries its requests made on average, each request's own; null when nothing
   * counted them, as on a longer range from before The Office did.
   */
  queriesPerRequest: z.number().nonnegative().nullable(),
});
export type SystemHealthSlowestRoute = z.infer<typeof systemHealthSlowestRouteSchema>;

/**
 * A query among the slowest, by its operation and table (`SELECT`, `stage_runs`; "" when the
 * statement names none), and on 1 h by its statement shape and where it was called from too.
 */
export const systemHealthSlowestQuerySchema = slowestFiguresSchema.extend({
  operation: z.string(),
  table: z.string(),
  /** On 1 h only: Grafana's metrics carry no shape. */
  shape: z.string().optional(),
  /**
   * On 1 h only: up to 3 places in the service's code it ran from, each
   * `apps/service/src/<file>:<line> (<function>)`; empty when none was found.
   */
  calledFrom: z.array(z.string()).optional(),
});
export type SystemHealthSlowestQuery = z.infer<typeof systemHealthSlowestQuerySchema>;

/**
 * An External call among the slowest, by its service, operation and Project's name. All three are
 * plain strings: a longer range can hold names an older release or a renamed Project used.
 */
export const systemHealthSlowestExternalCallSchema = slowestFiguresSchema.extend({
  service: z.string(),
  operation: z.string(),
  /** Null when it was for no Project. */
  project: z.string().nullable(),
  failed: z.number().int().nonnegative(),
});
export type SystemHealthSlowestExternalCall = z.infer<typeof systemHealthSlowestExternalCallSchema>;

/** A System health block that can fail on its own on the longer ranges. */
export const SYSTEM_HEALTH_BLOCKS = [
  "responsiveness",
  "cpu-and-memory",
  "requests",
  "database",
  "external-calls",
] as const;
export const systemHealthBlockSchema = z.enum(SYSTEM_HEALTH_BLOCKS);
export type SystemHealthBlock = z.infer<typeof systemHealthBlockSchema>;

/** System health's readings for the range, from the Health readings (1 h) or Grafana. */
export const systemHealthReadSchema = z.object({
  state: z.literal("read"),
  from: z.iso.datetime(),
  to: z.iso.datetime(),
  /** 5 on 1 h; Grafana's step on the longer ranges. */
  stepSeconds: z.number().int().positive(),
  /** On 1 h, when The Office started taking Health readings; the time before it is hatched. */
  readingsSince: z.iso.datetime().optional(),
  /** Oldest first, only the readings or steps that hold something: a gap is a time nothing was read. */
  points: z.array(systemHealthPointSchema),
  /** The range's totals for the blocks' heads. */
  requests: z.number().int().nonnegative(),
  requestP95Ms: z.number().nonnegative().nullable(),
  queries: z.number().int().nonnegative(),
  queryP95Ms: z.number().nonnegative().nullable(),
  externalCalls: z.number().int().nonnegative(),
  failedExternalCalls: z.number().int().nonnegative(),
  externalCallP95Ms: z.number().nonnegative().nullable(),
  /** Every route seen in the range, most total time first. */
  slowestRoutes: z.array(systemHealthSlowestRouteSchema),
  /** Every statement shape (1 h) or operation and table (longer ranges), most total time first. */
  slowestQueries: z.array(systemHealthSlowestQuerySchema),
  /** Every service, operation and Project called, most total time first. */
  slowestExternalCalls: z.array(systemHealthSlowestExternalCallSchema),
  /** The blocks whose query failed partway, shown with Unreachable's words; empty on 1 h. */
  unansweredBlocks: z.array(systemHealthBlockSchema),
  /** The Grafana read, on the longer ranges, for Unreachable's words on the unanswered blocks. */
  address: z.string().optional(),
});
export type SystemHealthRead = z.infer<typeof systemHealthReadSchema>;

/**
 * GET /stats/system-health (spec 2.11, System health's states): Load now on every range, and the
 * readings: always `read` on 1 h, and on the longer ranges a Grafana state as the full stats', or
 * what Grafana answered.
 */
export const systemHealthSchema = z.object({
  range: systemHealthRangeSchema,
  loadNow: systemHealthLoadNowSchema,
  readings: z.discriminatedUnion("state", [...grafanaUnreadSchemas, systemHealthReadSchema]),
});
export type SystemHealth = z.infer<typeof systemHealthSchema>;

/**
 * How often the System health tab reads the Files spaces block while it is visible (spec §2.17,
 * "Storage readings in System health"); never in the background.
 */
export const FILES_SPACES_HEALTH_READ_EVERY_MS = 60_000;

/** One Files space's row of System health's Files spaces block (spec §2.11.3, "Files spaces"). */
export const filesSpaceHealthSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  kind: filesSpaceStorageKindSchema,
  state: z.discriminatedUnion("state", [
    z.object({ state: z.literal("ok") }),
    z.object({ state: z.literal("unreachable"), unreachable: filesSpaceUnreachableSchema }),
  ]),
  /** The last call to its storage that succeeded; null when none has. */
  lastAnsweredAt: z.iso.datetime().nullable(),
  /** In bytes; `not-reported` for S3, or when the storage didn't answer. */
  spaceLeft: z.union([z.number().int().nonnegative(), z.literal("not-reported")]),
});
export type FilesSpaceHealth = z.infer<typeof filesSpaceHealthSchema>;

/**
 * GET /stats/system-health/files-spaces: each Files space's state and space left, read from its
 * storage now whatever the range; empty when The Office has none.
 */
export const filesSpacesHealthSchema = z.array(filesSpaceHealthSchema);
export type FilesSpacesHealth = z.infer<typeof filesSpacesHealthSchema>;

/**
 * POST /stats/grafana-check (Settings › Telemetry, Test): the user's own Grafana to check, its read
 * token left out or empty to use the saved one.
 */
export const grafanaCheckSchema = z.object({
  readAddress: z.string(),
  readToken: z.string().optional(),
});
export type GrafanaCheck = z.infer<typeof grafanaCheckSchema>;

/** A data source the full stats read: Prometheus for the metrics, Loki for the records. */
export const grafanaDataSourceKindSchema = z.enum(["prometheus", "loki"]);
export type GrafanaDataSourceKind = z.infer<typeof grafanaDataSourceKindSchema>;

/**
 * What the check found: Grafana answered with both data sources, by their names in Grafana; refused
 * the read token; can't be reached, with why in plain words; or lacks the data sources named in
 * `missing`.
 */
export const grafanaCheckAnswerSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("reachable"), prometheus: z.string(), loki: z.string() }),
  z.object({ state: z.literal("rejected") }),
  z.object({ state: z.literal("unreachable"), problem: z.string() }),
  z.object({ state: z.literal("no-data-sources"), missing: z.array(grafanaDataSourceKindSchema) }),
]);
export type GrafanaCheckAnswer = z.infer<typeof grafanaCheckAnswerSchema>;

/** Office action: the Grafana Test of Settings › Telemetry. */
export const CHECK_GRAFANA_ACTION = officeAction({
  name: "check_grafana",
  title: "Test a Grafana",
  description:
    "Checks whether Stats could read the Grafana at the read address, and answers what it found. The saved read token is used only when the address is the saved read address; any other address is checked with no token. A read token can't be given: only the user types one.",
  input: grafanaCheckSchema,
  answer: grafanaCheckAnswerSchema,
  route: { method: "POST", path: "/stats/grafana-check" },
  area: "operations",
  group: "checks",
  offLimitsToTools: false,
  subject: () => ({ kind: "office-setting", id: "telemetry" }),
});

/** Office action: Try again, starting the bundled Grafana (Settings › Telemetry). */
export const START_BUNDLED_GRAFANA_ACTION = officeAction({
  name: "start_bundled_grafana",
  title: "Start the bundled Grafana again",
  description:
    "Starts the bundled Grafana again while it is the saved telemetry choice (Try again), and answers the telemetry settings with its state. Refused while the environment sets telemetry or when the bundled Grafana isn't the saved choice.",
  input: z.object({}),
  answer: telemetrySettingsSchema,
  route: { method: "POST", path: "/settings/telemetry/bundled-grafana/start" },
  area: "operations",
  group: "checks",
  offLimitsToTools: false,
  subject: () => ({ kind: "office-setting", id: "telemetry" }),
});

/** Office action: Save in Settings › Telemetry, everything but its credentials. */
export const SAVE_TELEMETRY_ACTION = officeAction({
  name: "save_telemetry",
  title: "Change telemetry",
  description:
    "Chooses where The Office exports its traces, metrics and logs from its next start: off, the bundled Grafana, or the user's own OTLP over HTTP endpoint with an export timeout and where Stats reads its Grafana (its read address). `requestTraces` is how many of the requests' traces it exports: `few` (5 %) or `all`, for an investigation; every Task's trace is always kept. Header values and a Grafana read token are the user's alone: never give them, the saved ones stay as they are. Refused while the environment sets telemetry. Answers the telemetry settings saved.",
  input: saveTelemetrySchema,
  answer: telemetrySettingsSchema,
  route: { method: "PUT", path: "/settings/telemetry" },
  area: "officeSettings",
  group: "officeSettings",
  offLimitsToTools: true,
  subject: () => ({ kind: "office-setting", id: "telemetry" }),
});

/** Telemetry's Office actions, each declared above. */
export const TELEMETRY_OFFICE_ACTIONS = [
  SAVE_TELEMETRY_ACTION,
  CHECK_GRAFANA_ACTION,
  START_BUNDLED_GRAFANA_ACTION,
] as const;
