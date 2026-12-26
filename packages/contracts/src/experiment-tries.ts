import { z } from "zod";
import {
  experimentMeasuredSchema,
  experimentStartRunSchema,
  experimentTryResultSchema,
  experimentTryTaskSchema,
} from "./experiments.js";
import { changedFileSchema } from "./projects.js";

/** One change to the code and what came of it (spec §2.21, "A try"). */
export const experimentTrySchema = z.object({
  number: z.int().positive(),
  /** not-finished: the Experiment ended during it, so it counts for nothing. */
  state: z.enum(["making", "scoring", "finished", "not-finished"]),
  /** Null until it is finished, and for one that never was. */
  result: experimentTryResultSchema.nullable(),
  startedAt: z.iso.datetime(),
  finishedAt: z.iso.datetime().nullable(),
  /** What it changes and why it should help, in the Agent's words; empty while it is made. */
  change: z.string(),
  reason: z.string(),
  /** Why it was undone or has no score; null for one kept. */
  why: z.string().nullable(),
  score: experimentMeasuredSchema.nullable(),
  /** The best's score measured beside it; null when it was held against the one kept. */
  best: experimentMeasuredSchema.nullable(),
  /** Its score as it stands beside the start's; null when it was never compared. */
  standing: z.number().nullable(),
  /** In the order of the start's `checks`; empty when none was judged. */
  checks: z.array(
    z.object({
      state: z.enum(["passed", "failed", "no-worse", "got-worse", "not-run"]),
      /** Its number in the try; null for a check that must pass, or while there is none. */
      number: experimentMeasuredSchema.nullable(),
    }),
  ),
  /** The Task made from it, the newest that isn't Dropped before a Dropped one; null for none. */
  task: experimentTryTaskSchema.nullable(),
});
export type ExperimentTry = z.infer<typeof experimentTrySchema>;

/** GET /experiments/:id/tries: as they came. */
export const experimentTriesSchema = z.object({ tries: z.array(experimentTrySchema) });
export type ExperimentTries = z.infer<typeof experimentTriesSchema>;

/** One command run while the try was scored. */
export const experimentTryRunSchema = experimentStartRunSchema.extend({
  id: z.uuid(),
  /** Whether it scored the best version beside the try, not the try itself. */
  ofBest: z.boolean(),
  /** stopped: cut off, as the Experiment was stopped during it. */
  state: z.enum(["running", "done", "failed", "stopped"]),
  startedAt: z.iso.datetime(),
});
export type ExperimentTryRun = z.infer<typeof experimentTryRunSchema>;

/** GET /experiments/:id/tries/:number: the open try, with its runs in order. */
export const experimentTryDetailSchema = experimentTrySchema.extend({
  runs: z.array(experimentTryRunSchema),
});
export type ExperimentTryDetail = z.infer<typeof experimentTryDetailSchema>;

/** The try alone, since the best it started from, or everything kept up to it, since the start. */
export const experimentTryChangesOfSchema = z.enum(["try", "all"]);
export type ExperimentTryChangesOf = z.infer<typeof experimentTryChangesOfSchema>;

/** GET /experiments/:id/tries/:number/changes?of=…: no files while the try is made. */
export const experimentTryChangesSchema = z.object({
  files: z.array(changedFileSchema),
  /** The unified diff, cut at a whole line when it is longer than the page shows. */
  diff: z.string(),
  diffCut: z.boolean(),
});
export type ExperimentTryChanges = z.infer<typeof experimentTryChangesSchema>;

/** GET /experiments/:id/tries/:number/task-draft: what the window Make a Task fills in and warns of. */
export const experimentTryTaskDraftSchema = z.object({
  title: z.string(),
  description: z.string(),
  baseBranch: z.string(),
  /** How many commits the base branch has that the Experiment didn't start from. */
  newCommits: z.int().nonnegative(),
  /** The files the change conflicts with the base branch on; empty while it still fits. */
  conflictedFiles: z.array(z.string()),
  /** Why the try was undone; null for one kept. */
  whyUndone: z.string().nullable(),
  /** How many tries kept before it its change holds too. */
  keptBefore: z.int().nonnegative(),
});
export type ExperimentTryTaskDraft = z.infer<typeof experimentTryTaskDraftSchema>;
