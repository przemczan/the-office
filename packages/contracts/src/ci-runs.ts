import { z } from "zod";
import { webEventSchema } from "./events.js";
import { PROJECT_GIT_STATE_OFFICE_ACTIONS } from "./git-state-operations.js";
import { officeAction } from "./office-actions.js";
import { PROJECT_SETTINGS_OFFICE_ACTIONS } from "./projects.js";
import { SET_UP_RUN_ENVIRONMENT_ACTION } from "./run-environments.js";
import { CHANGE_SHARED_CACHE_ACTION } from "./shared-caches.js";

/** Where a CI run stands, in words no code host owns. */
export const CI_RUN_STATUSES = [
  "queued",
  "waiting",
  "running",
  "succeeded",
  "failed",
  "cancelled",
  "skipped",
  "unknown",
] as const;
export const ciRunStatusSchema = z.enum(CI_RUN_STATUSES);
export type CiRunStatus = z.infer<typeof ciRunStatusSchema>;

/** Which jobs of a CI run run again: all of them, or only the ones that failed. */
export const CI_RUN_JOBS = ["all", "failed"] as const;
export const ciRunJobsSchema = z.enum(CI_RUN_JOBS);
export type CiRunJobs = z.infer<typeof ciRunJobsSchema>;

/**
 * What came of a failed CI run that counts (spec §2.1.1): its Task being made, opened or joined, or
 * none, as a newer run passed or The Office stopped after its limit of Tasks in a row.
 */
export const CI_FAILURE_OUTCOMES = [
  "claimed",
  "opened",
  "joined",
  "passed-since",
  "over-limit",
] as const;
export const ciFailureOutcomeSchema = z.enum(CI_FAILURE_OUTCOMES);
export type CiFailureOutcome = z.infer<typeof ciFailureOutcomeSchema>;

/** Why a failed CI run isn't the code's, as the Planner reported it, and what the user has to do. */
export const notTheCodesSchema = z.object({ reason: z.string(), toDo: z.string() });
export type NotTheCodes = z.infer<typeof notTheCodesSchema>;

/** What came of one failed CI run, as Work › CI runs shows it. */
export const ciRunFailureSchema = z.object({
  outcome: ciFailureOutcomeSchema,
  /** The Task it opened or joined, not made yet while claimed; null when it has none. */
  taskId: z.uuid().nullable(),
  notTheCodes: notTheCodesSchema.nullable(),
});
export type CiRunFailure = z.infer<typeof ciRunFailureSchema>;

/** `GET /ci-failures?taskId=`: the Task whose failed CI runs to answer. */
export const taskCiFailureQuerySchema = z.object({ taskId: z.uuid() });
export type TaskCiFailureQuery = z.infer<typeof taskCiFailureQuerySchema>;

/** One failed CI run of a Task: the one it was opened for, or one that joined it. */
export const taskCiFailureRunSchema = z.object({
  runId: z.number().int().positive(),
  number: z.number().int().positive(),
  attempt: z.number().int().positive(),
  branch: z.string(),
  commit: z.string(),
  /** Its logs on the code host. */
  url: z.url(),
  /** Its failed jobs with their failed steps; null when the code host didn't say. */
  jobs: z.array(z.object({ name: z.string(), failedSteps: z.array(z.string()) })).nullable(),
  recordedAt: z.iso.datetime({ offset: true }),
});
export type TaskCiFailureRun = z.infer<typeof taskCiFailureRunSchema>;

/** The failed CI runs a Task was made for. */
export const taskCiFailureSchema = z.object({
  projectId: z.string().min(1),
  workflow: z.string(),
  /** The run it was opened for first, then those that joined it. */
  runs: z.array(taskCiFailureRunSchema).min(1),
  /** The newest run that passed after all of them; null when none did. */
  passedSince: z
    .object({ number: z.number().int().positive(), at: z.iso.datetime({ offset: true }) })
    .nullable(),
  notTheCodes: notTheCodesSchema.nullable(),
});
export type TaskCiFailure = z.infer<typeof taskCiFailureSchema>;

/** `GET /ci-failures?taskId=`; `failure` is null for a Task no failed CI run opened. */
export const taskCiFailureAnswerSchema = z.object({ failure: taskCiFailureSchema.nullable() });
export type TaskCiFailureAnswer = z.infer<typeof taskCiFailureAnswerSchema>;

/** One run of a workflow on a Project's code host, as Work › CI runs lists it. */
export const ciRunSchema = z.object({
  /** The code host's id of the run. */
  id: z.number().int().positive(),
  projectId: z.string().min(1),
  /** Its number among its workflow's runs. */
  number: z.number().int().positive(),
  /** 1 for the first run, one more for each re-run. */
  attempt: z.number().int().positive(),
  workflow: z.string(),
  title: z.string(),
  /** What started it, such as push or pull_request, as the code host names it. */
  trigger: z.string(),
  branch: z.string().nullable(),
  /** The commit it ran on, whole. */
  commit: z.string(),
  status: ciRunStatusSchema,
  startedAt: z.iso.datetime({ offset: true }).nullable(),
  updatedAt: z.iso.datetime({ offset: true }),
  /** Its logs on the code host. */
  url: z.url(),
  /** The Task whose `office/<task id>` branch it ran on; its record may have gone since. */
  taskId: z.uuid().nullable(),
  /** What came of it when it failed and counts; null otherwise. */
  failure: ciRunFailureSchema.nullable(),
});
export type CiRun = z.infer<typeof ciRunSchema>;

/**
 * Why a Project's CI runs couldn't be listed: its code host refused to be read, in plain words, or
 * couldn't be reached, with when it failed, for the web to show in the user's own time.
 */
export const ciRunProblemSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("cannot-read"), text: z.string().min(1) }),
  z.object({
    kind: z.literal("unreachable"),
    /** The code host's name, such as GitHub. */
    codeHost: z.string().min(1),
    failedAt: z.iso.datetime({ offset: true }),
  }),
]);
export type CiRunProblem = z.infer<typeof ciRunProblemSchema>;

/** Where one Project's listing of its CI runs stands. */
export const ciRunListingSchema = z.object({
  projectId: z.string().min(1),
  /** When its runs were last listed whole; null when not since the service started. */
  checkedAt: z.iso.datetime({ offset: true }).nullable(),
  /** True when the runs shown may be out of date: the last round was skipped or failed. */
  stale: z.boolean(),
  problem: ciRunProblemSchema.nullable(),
});
export type CiRunListing = z.infer<typeof ciRunListingSchema>;

/** `GET /ci-runs?projectId=`: every Project's, or the one Project's when it is named. */
export const ciRunListQuerySchema = z.object({ projectId: z.string().min(1).optional() });
export type CiRunListQuery = z.infer<typeof ciRunListQuerySchema>;

/** `GET /ci-runs?projectId=`: the runs, newest first, and where each Project's listing stands. */
export const ciRunListSchema = z.object({
  runs: z.array(ciRunSchema),
  projects: z.array(ciRunListingSchema),
});
export type CiRunList = z.infer<typeof ciRunListSchema>;

/** What a re-run asked the code host for. */
export const ciRunRerunSchema = z.object({
  projectId: z.string().min(1),
  runId: z.number().int().positive(),
  jobs: ciRunJobsSchema,
});
export type CiRunRerun = z.infer<typeof ciRunRerunSchema>;

/** Office action: a failed or cancelled CI run runs again. */
export const RERUN_CI_RUN_ACTION = officeAction({
  name: "rerun_ci_run",
  title: "Rerun a CI run",
  description:
    "Re-runs a Project's failed or cancelled CI run on its code host, with all its jobs or only the failed ones. Refused for a run that is queued, running, succeeded or skipped, and when the code host refuses, such as without permission to write Actions.",
  input: z.object({
    projectId: z.string().min(1).describe("The id of the Project the run belongs to."),
    runId: z.coerce
      .number()
      .int()
      .positive()
      .describe("The code host's id of the run, as Work › CI runs lists it."),
    jobs: ciRunJobsSchema.describe("all re-runs every job; failed only the jobs that failed."),
  }),
  answer: ciRunRerunSchema,
  route: { method: "POST", path: "/projects/:projectId/ci-runs/:runId/rerun" },
  area: "projectsAndSettings",
  group: "projectUpkeep",
  offLimitsToTools: false,
  subject: ({ projectId }) => ({ kind: "project", id: projectId }),
});

/** The kinds of a workflow's input, in words no code host owns. */
export const WORKFLOW_INPUT_KINDS = ["text", "yes-no", "choice", "number", "environment"] as const;
export const workflowInputKindSchema = z.enum(WORKFLOW_INPUT_KINDS);
export type WorkflowInputKind = z.infer<typeof workflowInputKindSchema>;

/** One input a workflow declares for a start by hand. */
export const workflowInputSchema = z.object({
  name: z.string().min(1),
  /** Empty when it has none. */
  description: z.string(),
  required: z.boolean(),
  /** Its default as text, such as "true" for a yes-no; null when it has none. */
  default: z.string().nullable(),
  kind: workflowInputKindSchema,
  /** A choice's options, in their order; empty for the other kinds. */
  options: z.array(z.string()),
});
export type WorkflowInput = z.infer<typeof workflowInputSchema>;

/** A Workflow that can be started by hand on a branch or tag, as its file there declares it. */
export const manualWorkflowSchema = z.object({
  /** Its file's name, such as release.yml. */
  id: z.string().min(1),
  name: z.string(),
  /** Its page on the code host. */
  url: z.url(),
  inputs: z.array(workflowInputSchema),
});
export type ManualWorkflow = z.infer<typeof manualWorkflowSchema>;

/** `GET /projects/:projectId/workflows?ref=`: the branch or tag; the Project's base branch when left out. */
export const manualWorkflowListQuerySchema = z.object({ ref: z.string().min(1).optional() });
export type ManualWorkflowListQuery = z.infer<typeof manualWorkflowListQuerySchema>;

/**
 * `GET /projects/:projectId/workflows?ref=`: the Workflows that can be started by hand on the ref,
 * and why none could be listed, in plain words; null when they were.
 */
export const manualWorkflowListSchema = z.object({
  ref: z.string(),
  workflows: z.array(manualWorkflowSchema),
  problem: z.string().nullable(),
});
export type ManualWorkflowList = z.infer<typeof manualWorkflowListSchema>;

/**
 * `GET /projects/:projectId/refs`: the repository's branches and tags, the Project's base branch,
 * and why they couldn't be listed, in plain words; null when they were.
 */
export const refListSchema = z.object({
  branches: z.array(z.string()),
  tags: z.array(z.string()),
  baseBranch: z.string(),
  problem: z.string().nullable(),
});
export type RefList = z.infer<typeof refListSchema>;

/** What a start by hand asked the code host for. */
export const workflowStartSchema = z.object({
  projectId: z.string().min(1),
  workflow: z.string().min(1),
  ref: z.string().min(1),
});
export type WorkflowStart = z.infer<typeof workflowStartSchema>;

/** Office action: a Workflow that declares a start by hand starts on a branch or tag. */
export const START_WORKFLOW_ACTION = officeAction({
  name: "start_workflow",
  title: "Start a Workflow",
  description:
    "Starts a Project's Workflow by hand on a branch or tag of its repository, with the inputs the Workflow's file declares there. Refused when the file there doesn't declare a start by hand, when an input isn't declared, a required one has no value, a choice is outside its options, a yes-no isn't true or false or a number isn't a number, and when the code host refuses, such as without permission to write Actions.",
  input: z.object({
    projectId: z.string().min(1).describe("The id of the Project."),
    workflow: z
      .string()
      .min(1)
      .describe("The Workflow's file name, such as release.yml, as Work › CI runs lists it."),
    ref: z.string().min(1).describe("The branch or tag to start it on, such as main or v1.2.0."),
    inputs: z
      .record(z.string(), z.string())
      .default({})
      .describe(
        "The Workflow's inputs by name, each as text: true or false for a yes-no. Left-out inputs take their defaults.",
      ),
  }),
  answer: workflowStartSchema,
  route: { method: "POST", path: "/projects/:projectId/workflows/:workflow/start" },
  area: "projectsAndSettings",
  group: "projectUpkeep",
  offLimitsToTools: false,
  subject: ({ projectId }) => ({ kind: "project", id: projectId }),
});

/** Projects' Office actions, each declared above. */
export const PROJECT_OFFICE_ACTIONS = [
  RERUN_CI_RUN_ACTION,
  START_WORKFLOW_ACTION,
  ...PROJECT_SETTINGS_OFFICE_ACTIONS,
  SET_UP_RUN_ENVIRONMENT_ACTION,
  CHANGE_SHARED_CACHE_ACTION,
  ...PROJECT_GIT_STATE_OFFICE_ACTIONS,
] as const;

/** A Project's CI runs changed, so an open CI page refetches them. */
export const ciRunWebEventSchema = z.discriminatedUnion("type", [
  webEventSchema.extend({ type: z.literal("ci-runs.changed") }),
]);
export type CiRunWebEvent = z.infer<typeof ciRunWebEventSchema>;
