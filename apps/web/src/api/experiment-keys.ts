/**
 * The Experiments. What keeps one from starting is read live (spec 2.21, "The start"), so what
 * changes that reads them again: a Project's commands, who fills a Role, and an engine's use.
 */
export const EXPERIMENTS: readonly unknown[] = ["experiments"];

/** Every Experiment's tries, listed: each names the Task made from it, with that Task's state. */
export const EXPERIMENT_TRIES: readonly unknown[] = [...EXPERIMENTS, "tries"];

/** Every try read alone, with its Task too. */
export const EXPERIMENT_TRY: readonly unknown[] = [...EXPERIMENTS, "try"];
